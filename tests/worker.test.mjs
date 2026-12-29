import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

function createD1Adapter(sqlite) {
  function makePrepared(sql, boundParams = []) {
    return {
      sql,
      boundParams,
      bind(...args) {
        return makePrepared(sql, args);
      },
      async first() {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...boundParams);
        return row === undefined ? null : row;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...boundParams);
        return { success: true, results };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...boundParams);
        return {
          success: true,
          meta: {
            changes: Number(info.changes || 0),
            last_row_id: Number(info.lastInsertRowid || 0)
          }
        };
      }
    };
  }

  return {
    prepare(sql) {
      return makePrepared(sql);
    },
    async batch(statements) {
      const results = [];
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        for (const s of statements) {
          const r = await s.run();
          results.push(r);
        }
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        try {
          sqlite.exec("ROLLBACK");
        } catch {}
        throw err;
      }
    }
  };
}

function makeEnv(sqlite) {
  return {
    ULTRA_LOADER: createD1Adapter(sqlite),
    ADMIN_PASSWORD: "admin-secret-password",
    SESSION_SECRET: "session-secret-for-tests-1234567890",
    MASTER_KEY: "MASTER-TEST-KEY"
  };
}

async function api(env, path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const req = new Request(`https://worker.test${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const res = await worker.fetch(req, env);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function configureTestUpi(env, adminToken, ownerUpiId = "merchant@okicici", note = "Test UPI Setup") {
  const res = await api(env, "/api/admin/payments/settings", {
    method: "POST",
    token: adminToken,
    body: { ownerUpiId, confirmUnverified: true, note }
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data;
}

async function signWebhook(secret, rawBody) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

test("1. Safe legacy migration preserves existing keys, subadmins, balances and upgrades devices PK", async () => {
  const sqlite = new DatabaseSync(":memory:");
  // Simulate old production schema before multi-key / dynamic pricing migration.
  sqlite.exec(`
    CREATE TABLE activation_keys (
      key_hash TEXT PRIMARY KEY,
      key_hint TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      max_devices INTEGER NOT NULL DEFAULT 1,
      owner_id TEXT NOT NULL DEFAULT 'MAIN',
      purchase_id TEXT
    );
    CREATE TABLE devices (
      device_id TEXT PRIMARY KEY,
      key_hash TEXT NOT NULL,
      last_seen TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE subadmins (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE wallet_transactions (
      id TEXT PRIMARY KEY,
      subadmin_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      type TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL,
      request_id TEXT UNIQUE,
      created_at TEXT NOT NULL
    );
  `);

  const futureExpiry = new Date(Date.now() + 7 * 86400000).toISOString();
  const createdAt = new Date().toISOString();
  sqlite.prepare(`
    INSERT INTO subadmins(id,username,password_hash,salt,balance,active,created_at,updated_at)
    VALUES('sub_legacy','legacyuser','hash','salt',750,1,?,?)
  `).run(createdAt, createdAt);
  sqlite.prepare(`
    INSERT INTO wallet_transactions(id,subadmin_id,amount,type,note,actor_id,request_id,created_at)
    VALUES('wtx_1','sub_legacy',-200,'key_purchase','Legacy key','SUBADMIN','req_legacy_1',?)
  `).run(createdAt);
  sqlite.prepare(`
    INSERT INTO activation_keys(key_hash,key_hint,expires_at,revoked,created_at,max_devices,owner_id,purchase_id)
    VALUES('hash_legacy_key','UL-LEGACY1',?,0,?,1,'sub_legacy','req_legacy_1')
  `).run(futureExpiry, createdAt);
  sqlite.prepare(`
    INSERT INTO devices(device_id,key_hash,last_seen,created_at)
    VALUES('dev-legacy','hash_legacy_key',?,?)
  `).run(createdAt, createdAt);

  const env = makeEnv(sqlite);
  const pricingRes = await api(env, "/api/pricing");
  assert.equal(pricingRes.status, 200);
  assert.equal(pricingRes.data.plans.length, 6);

  // Verify legacy key paid_amount & device binding were preserved and PK upgraded to composite (device_id, key_hash).
  const keyRow = sqlite.prepare("SELECT paid_amount,status,activated_at,duration_days FROM activation_keys WHERE key_hash='hash_legacy_key'").get();
  assert.equal(keyRow.paid_amount, 200);
  assert.equal(keyRow.status, "ACTIVE");
  assert.equal(keyRow.duration_days, 7);
  assert.ok(keyRow.activated_at);

  const pkInfo = sqlite.prepare("PRAGMA table_info(devices)").all().filter(c => c.pk > 0);
  assert.equal(pkInfo.length, 2);

  const legacySub = sqlite.prepare("SELECT balance FROM subadmins WHERE id='sub_legacy'").get();
  assert.equal(legacySub.balance, 750);
  const legacyDev = sqlite.prepare("SELECT * FROM devices WHERE device_id='dev-legacy' AND key_hash='hash_legacy_key'").get();
  assert.ok(legacyDev);
});

test("2-9. Complete Incremental Pricing, Balance Validation, Idempotency, Reset, Dynamic Rates, Multi-Key & Expiry", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);

  // Admin Login
  const adminLogin = await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  // Create two subadmins
  const sub1Res = await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "reseller1", password: "Password123!" }
  });
  assert.equal(sub1Res.status, 200);
  const sub1Id = sub1Res.data.id;

  const sub2Res = await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "reseller2", password: "Password123!" }
  });
  assert.equal(sub2Res.status, 200);
  const sub2Id = sub2Res.data.id;

  // Add balance with idempotency check
  const balReqId = "wallet-topup-1";
  const topup1 = await api(env, "/api/admin/subadmins/balance", {
    method: "POST",
    token: adminToken,
    body: { subadminId: sub1Id, type: "add", amount: 1000, note: "Initial deposit", requestId: balReqId }
  });
  assert.equal(topup1.status, 200);
  assert.equal(topup1.data.balance, 1000);

  const topupDup = await api(env, "/api/admin/subadmins/balance", {
    method: "POST",
    token: adminToken,
    body: { subadminId: sub1Id, type: "add", amount: 1000, note: "Initial deposit", requestId: balReqId }
  });
  assert.equal(topupDup.status, 200);
  assert.equal(topupDup.data.idempotentReplay, true);

  const sub1Login = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "reseller1", password: "Password123!" }
  });
  const sub1Token = sub1Login.data.token;

  // 2a. New key purchase deducts full 7d price ($200) even if client passes fake price=1
  const gen1 = await api(env, "/api/subadmin/keys/generate", {
    method: "POST",
    token: sub1Token,
    body: { planId: "plan_7d", price: 1, charged: 1, balance: 99999, requestId: "gen-key-1" }
  });
  assert.equal(gen1.status, 200);
  assert.equal(gen1.data.charged, 200);
  assert.equal(gen1.data.paidAmount, 200);
  assert.equal(gen1.data.balanceAfter, 800);
  const key7d = gen1.data.key;

  // 2b. Second new key does NOT receive discount from existing key (still charges full $50 for 1d)
  const gen2 = await api(env, "/api/subadmin/keys/generate", {
    method: "POST",
    token: sub1Token,
    body: { planId: "plan_1d", requestId: "gen-key-2" }
  });
  assert.equal(gen2.status, 200);
  assert.equal(gen2.data.charged, 50);
  assert.equal(gen2.data.balanceAfter, 750);
  const key1d = gen2.data.key;

  // 2c. Duplicate requestId on generate returns cached response and does NOT double-deduct
  const gen2Dup = await api(env, "/api/subadmin/keys/generate", {
    method: "POST",
    token: sub1Token,
    body: { planId: "plan_1d", requestId: "gen-key-2" }
  });
  assert.equal(gen2Dup.status, 200);
  assert.equal(gen2Dup.data.idempotentReplay, true);
  assert.equal((await api(env, "/api/subadmin/me", { token: sub1Token })).data.balance, 750);

  // 3. Incremental duration upgrades:
  // 7d (200) -> 15d (300) charges ONLY 100
  const up1 = await api(env, "/api/subadmin/keys/upgrade", {
    method: "POST",
    token: sub1Token,
    body: { key: key7d, planId: "plan_15d", requestId: "upg-1" }
  });
  assert.equal(up1.status, 200);
  assert.equal(up1.data.previouslyPaid, 200);
  assert.equal(up1.data.planPrice, 300);
  assert.equal(up1.data.additionalCharge, 100);
  assert.equal(up1.data.totalPaid, 300);
  assert.equal(up1.data.balanceAfter, 650);

  // Duplicate upgrade requestId does NOT deduct again
  const up1Dup = await api(env, "/api/subadmin/keys/upgrade", {
    method: "POST",
    token: sub1Token,
    body: { key: key7d, planId: "plan_15d", requestId: "upg-1" }
  });
  assert.equal(up1Dup.status, 200);
  assert.equal(up1Dup.data.idempotentReplay, true);
  assert.equal((await api(env, "/api/subadmin/me", { token: sub1Token })).data.balance, 650);

  // 15d (300) -> 30d (400) charges ONLY 100
  const up2 = await api(env, "/api/subadmin/keys/upgrade", {
    method: "POST",
    token: sub1Token,
    body: { key: key7d, planId: "plan_30d", requestId: "upg-2" }
  });
  assert.equal(up2.status, 200);
  assert.equal(up2.data.additionalCharge, 100);
  assert.equal(up2.data.totalPaid, 400);
  assert.equal(up2.data.balanceAfter, 550);

  // Direct 7d (200) -> 30d (400) charges ONLY 200
  const gen7dDirect = await api(env, "/api/subadmin/keys/generate", {
    method: "POST",
    token: sub1Token,
    body: { planId: "plan_7d", requestId: "gen-key-7d-direct" }
  });
  assert.equal(gen7dDirect.data.balanceAfter, 350);
  const upDirect = await api(env, "/api/subadmin/keys/upgrade", {
    method: "POST",
    token: sub1Token,
    body: { key: gen7dDirect.data.key, planId: "plan_30d", requestId: "upg-direct" }
  });
  assert.equal(upDirect.status, 200);
  assert.equal(upDirect.data.additionalCharge, 200);
  assert.equal(upDirect.data.balanceAfter, 150);

  // 1d (50) -> 7d (200) charges ONLY 150
  const up1dTo7d = await api(env, "/api/subadmin/keys/upgrade", {
    method: "POST",
    token: sub1Token,
    body: { key: key1d, planId: "plan_7d", requestId: "upg-1d-7d" }
  });
  assert.equal(up1dTo7d.status, 200);
  assert.equal(up1dTo7d.data.additionalCharge, 150);
  assert.equal(up1dTo7d.data.totalPaid, 200);
  assert.equal(up1dTo7d.data.balanceAfter, 0);

  // 4. Insufficient balance rejection leaves key, expiry, device & balance completely intact
  const prevKey1dExpiry = up1dTo7d.data.expiresAt;
  const failUpgrade = await api(env, "/api/subadmin/keys/upgrade", {
    method: "POST",
    token: sub1Token,
    body: { key: key1d, planId: "plan_15d", requestId: "upg-fail-lowbal" }
  });
  assert.equal(failUpgrade.status, 402);
  assert.equal(failUpgrade.data.requiredAmount, 100);
  assert.equal(failUpgrade.data.availableBalance, 0);

  const subKeysAfterFail = await api(env, "/api/subadmin/keys", { token: sub1Token });
  const key1dRow = subKeysAfterFail.data.keys.find(k => k.key_hint === key1d);
  assert.equal(key1dRow.paid_amount, 200);
  assert.equal(key1dRow.duration_days, 7);
  assert.equal(key1dRow.expires_at, prevKey1dExpiry);

  // 5. Dynamic Pricing: Admin edits 7d price -> $250, adds 60d custom plan ($650), disables 2d plan, sets sub2 custom 7d rate ($160)
  await api(env, "/api/admin/pricing/plan", {
    method: "POST",
    token: adminToken,
    body: { id: "plan_7d", name: "7 Days", durationDays: 7, price: 250, active: true }
  });
  const customPlanRes = await api(env, "/api/admin/pricing/plan", {
    method: "POST",
    token: adminToken,
    body: { name: "60 Days VIP", durationDays: 60, price: 650, active: true }
  });
  assert.equal(customPlanRes.status, 200);
  const custom60dId = customPlanRes.data.plan.id;

  await api(env, "/api/admin/pricing/plan/status", {
    method: "POST",
    token: adminToken,
    body: { id: "plan_2d", active: false }
  });

  await api(env, "/api/admin/pricing/subadmin", {
    method: "POST",
    token: adminToken,
    body: { subadminId: sub2Id, planId: "plan_7d", price: 160, active: true }
  });

  // Topup reseller1 ($200) and verify historical paid_amount ($200) on key1d is preserved despite 7d plan changing to $250!
  await api(env, "/api/admin/subadmins/balance", {
    method: "POST",
    token: adminToken,
    body: { subadminId: sub1Id, type: "add", amount: 200, requestId: "topup-reseller1-200" }
  });
  const keyTxRes = await api(env, `/api/admin/key-transactions?key=${encodeURIComponent(key1d)}`, { token: adminToken });
  assert.equal(keyTxRes.data.transactions.length, 2); // PURCHASE (50) + UPGRADE (150)

  // Upgrade key1d (prev paid $200) -> 15d ($300) charges ONLY $100 (original paid $200 preserved!)
  const preview1dTo15d = await api(
    env,
    `/api/subadmin/pricing/preview?key=${encodeURIComponent(key1d)}&planId=plan_15d`,
    { token: sub1Token }
  );
  assert.equal(preview1dTo15d.data.previouslyPaid, 200);
  assert.equal(preview1dTo15d.data.additionalCharge, 100);

  // Verify subadmin2 custom rate ($160 for 7d) vs disabled plan rejection
  await api(env, "/api/admin/subadmins/balance", {
    method: "POST",
    token: adminToken,
    body: { subadminId: sub2Id, type: "add", amount: 500, requestId: "topup-reseller2-500" }
  });
  const sub2Token = (await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "reseller2", password: "Password123!" }
  })).data.token;

  const sub2DisabledPlan = await api(env, "/api/subadmin/keys/generate", {
    method: "POST",
    token: sub2Token,
    body: { planId: "plan_2d", requestId: "sub2-disabled-plan" }
  });
  assert.equal(sub2DisabledPlan.status, 400);

  const sub2CustomGen = await api(env, "/api/subadmin/keys/generate", {
    method: "POST",
    token: sub2Token,
    body: { planId: "plan_7d", requestId: "sub2-custom-7d" }
  });
  assert.equal(sub2CustomGen.status, 200);
  assert.equal(sub2CustomGen.data.charged, 160);
  assert.equal(sub2CustomGen.data.balanceAfter, 340);

  // Custom 60d plan upgrade test (paid 160 -> 60d 650 requires 490; sub2 has 340 -> 402!)
  const sub2Fail60 = await api(env, "/api/subadmin/keys/upgrade", {
    method: "POST",
    token: sub2Token,
    body: { key: sub2CustomGen.data.key, planId: custom60dId, requestId: "sub2-60d-fail" }
  });
  assert.equal(sub2Fail60.status, 402);

  // 6. Multiple Keys on the Same Device + Paid Reset + Automatic Expiry Isolation
  const actKeyA = await api(env, "/api/activate", {
    method: "POST",
    body: {
      key: key1d,
      deviceId: "ANDROID-DEVICE-99",
      deviceName: "Pixel 8",
      deviceModel: "Pixel 8",
      osVersion: "Android 15",
      appVersion: "3.1"
    }
  });
  assert.equal(actKeyA.status, 200);
  assert.equal(actKeyA.data.status, "VALID");

  const actKeyB = await api(env, "/api/activate", {
    method: "POST",
    body: {
      key: key7d,
      deviceId: "ANDROID-DEVICE-99",
      deviceName: "Pixel 8",
      deviceModel: "Pixel 8",
      osVersion: "Android 15",
      appVersion: "3.1"
    }
  });
  assert.equal(actKeyB.status, 200);
  assert.equal(actKeyB.data.status, "VALID");

  // Both device registrations exist independently for ANDROID-DEVICE-99
  const boundCount = sqlite.prepare("SELECT COUNT(*) AS n FROM devices WHERE device_id='ANDROID-DEVICE-99'").get().n;
  assert.equal(boundCount, 2);

  // Paid Reset on active key1d to 15d ($300): charges ONLY $100 diff, clears ONLY key1d device row (key7d stays bound!),
  // and extends from old expiry rather than losing remaining time.
  const beforeResetExpiryMs = Date.parse(prevKey1dExpiry);
  const paidResetActive = await api(env, "/api/subadmin/keys/reset", {
    method: "POST",
    token: sub1Token,
    body: { key: key1d, planId: "plan_15d", requestId: "paid-reset-active-1" }
  });
  assert.equal(paidResetActive.status, 200);
  assert.equal(paidResetActive.data.additionalCharge, 100);
  assert.equal(paidResetActive.data.devicesReset, true);
  assert.ok(Date.parse(paidResetActive.data.expiresAt) > beforeResetExpiryMs + 7 * 86400000);

  // key1d's device binding cleared, key7d's device binding STILL exists!
  const remainingAfterReset = sqlite.prepare("SELECT COUNT(*) AS n FROM devices WHERE device_id='ANDROID-DEVICE-99'").get().n;
  assert.equal(remainingAfterReset, 1);

  // Re-bind key1d to ANDROID-DEVICE-99, then expire key1d in DB and verify automatic expiry cleanup
  await api(env, "/api/activate", {
    method: "POST",
    body: { key: key1d, deviceId: "ANDROID-DEVICE-99" }
  });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM devices WHERE device_id='ANDROID-DEVICE-99'").get().n, 2);

  const pastIso = new Date(Date.now() - 60000).toISOString();
  sqlite.prepare("UPDATE activation_keys SET expires_at=? WHERE key_hint=?").run(pastIso, key1d);

  // Trying to activate expired key1d transitions it to EXPIRED, blocks access, and removes ONLY key1d's device row
  const expiredResp = await api(env, "/api/activate", {
    method: "POST",
    body: { key: key1d, deviceId: "ANDROID-DEVICE-99" }
  });
  assert.equal(expiredResp.status, 403);
  assert.equal(expiredResp.data.status, "EXPIRED");

  const expiredKeyStatus = sqlite.prepare("SELECT status FROM activation_keys WHERE key_hint=?").get(key1d).status;
  assert.equal(expiredKeyStatus, "EXPIRED");

  // key7d on the SAME device is completely unaffected and still VALID!
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM devices WHERE device_id='ANDROID-DEVICE-99'").get().n, 1);
  const keyBStillValid = await api(env, "/api/activate", {
    method: "POST",
    body: { key: key7d, deviceId: "ANDROID-DEVICE-99" }
  });
  assert.equal(keyBStillValid.status, 200);
  assert.equal(keyBStillValid.data.status, "VALID");

  // Renewing the EXPIRED key1d with Paid Reset computes new validity from NOW, restores ACTIVE status,
  // and charges 0 if already paid >= target plan price (300 - 300 = 0).
  const renewExpired = await api(env, "/api/subadmin/keys/reset", {
    method: "POST",
    token: sub1Token,
    body: { key: key1d, planId: "plan_15d", requestId: "renew-expired-1d" }
  });
  assert.equal(renewExpired.status, 200);
  assert.equal(renewExpired.data.additionalCharge, 0);
  assert.ok(Date.parse(renewExpired.data.expiresAt) > Date.now() + 14 * 86400000);

  // Historical ledger records for key1d remain intact and append-only (PURCHASE, UPGRADE, RESET x2 = 4 records)
  const fullKey1dHistory = await api(env, `/api/admin/key-transactions?key=${encodeURIComponent(key1d)}`, { token: adminToken });
  assert.equal(fullKey1dHistory.data.transactions.length, 4);
});

test("10. Live Package Sync, Global UPI Order Creation, Client Signal Guard, Admin Confirm & Activation Sync", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);

  const adminToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;

  await configureTestUpi(env, adminToken, "merchant@okicici");

  // Create a subadmin to verify RBAC isolation
  await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "subtest", password: "Password123!" }
  });
  const subToken = (await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "subtest", password: "Password123!" }
  })).data.token;

  // Subadmin & anonymous access to admin package/purchase endpoints MUST be rejected (401)
  assert.equal((await api(env, "/api/admin/packages", { token: subToken })).status, 401);
  assert.equal((await api(env, "/api/admin/purchases", { token: subToken })).status, 401);
  assert.equal((await api(env, "/api/admin/purchases")).status, 401);

  // Public GET /api/packages returns live packages and configured UPI
  const initialPkgs = await api(env, "/api/packages");
  assert.equal(initialPkgs.status, 200);
  assert.equal(initialPkgs.data.upiConfigured, true);
  assert.equal(initialPkgs.data.upiId, "merchant@okicici");
  const v1 = initialPkgs.data.version;
  assert.ok(initialPkgs.data.packages.length >= 6);

  const createdPkg = await api(env, "/api/admin/packages", {
    method: "POST",
    token: adminToken,
    body: {
      name: "14 Days Cyber Pass",
      durationDays: 14,
      price: 249,
      currency: "INR",
      description: "High-speed portal & VPN pass",
      active: true
    }
  });
  assert.equal(createdPkg.status, 200);
  assert.ok(createdPkg.data.version > v1);
  const customPkgId = createdPkg.data.plan.id;

  const afterAddPkgs = await api(env, "/api/packages");
  assert.equal(afterAddPkgs.data.version, createdPkg.data.version);
  assert.ok(afterAddPkgs.data.packages.some(p => p.id === customPkgId && p.price === 249 && p.currency === "INR"));

  // Customer creates UPI order; tampered price & recipientUpi MUST be ignored server-side
  const deviceId = "CUST-DEV-UPI-01";
  const createOrder = await api(env, "/api/payments/create", {
    method: "POST",
    body: {
      packageId: customPkgId,
      deviceId,
      paymentMethod: "PHONEPE",
      price: 1,
      amount: 1,
      recipientUpi: "hacker@upi",
      requestId: "cust-req-001"
    }
  });
  assert.equal(createOrder.status, 200);
  assert.equal(createOrder.data.amount, 249);
  assert.equal(createOrder.data.currency, "INR");
  assert.equal(createOrder.data.recipientUpi, "merchant@okicici");
  assert.ok(createOrder.data.uniqueRemark.startsWith("ULORDER-"));
  assert.equal(createOrder.data.paymentStatus, "Pending");
  assert.equal(createOrder.data.bankVerified, false);
  assert.equal(createOrder.data.activationKey, null);
  assert.ok(createOrder.data.upiUri.includes("pa=merchant%40okicici"));
  assert.ok(createOrder.data.upiUri.includes("am=249.00"));
  assert.ok(createOrder.data.upiUri.includes(encodeURIComponent(createOrder.data.uniqueRemark)));
  const orderId = createOrder.data.orderId;

  // Idempotent replay with same requestId returns same orderId without creating duplicates
  const replayOrder = await api(env, "/api/payments/create", {
    method: "POST",
    body: {
      packageId: customPkgId,
      deviceId,
      paymentMethod: "PHONEPE",
      requestId: "cust-req-001"
    }
  });
  assert.equal(replayOrder.status, 200);
  assert.equal(replayOrder.data.idempotentReplay, true);
  assert.equal(replayOrder.data.orderId, orderId);

  // Customer returns from PhonePe and reports DETECTED_SUCCESS notification/intent signal
  // MUST keep paymentStatus='Pending', bankVerified=false, and NEVER generate a key automatically
  const signalRes = await api(env, "/api/payments/signal", {
    method: "POST",
    body: {
      orderId,
      deviceId,
      signal: "DETECTED_SUCCESS",
      source: "PHONEPE_NOTIFICATION",
      detail: "Paid ₹249.00 to Ultra Loader",
      upiTxnRef: "UTR419088776655"
    }
  });
  assert.equal(signalRes.status, 200);
  assert.equal(signalRes.data.paymentStatus, "Pending");
  assert.equal(signalRes.data.clientSignal, "DETECTED_SUCCESS");
  assert.equal(signalRes.data.bankVerified, false);
  assert.equal(signalRes.data.awaitingAdminConfirmation, true);
  assert.equal(signalRes.data.activationKey, null);

  // Polling status before admin confirmation MUST NOT return any activation key
  const statusBefore = await api(
    env,
    `/api/payments/status?orderId=${encodeURIComponent(orderId)}&deviceId=${encodeURIComponent(deviceId)}`
  );
  assert.equal(statusBefore.status, 200);
  assert.equal(statusBefore.data.paymentStatus, "Pending");
  assert.equal(statusBefore.data.activationKey, null);

  // Main Admin views filtered purchase list and confirms payment -> issues strictly 1 key
  const adminList = await api(
    env,
    "/api/admin/purchases?paymentMethod=PHONEPE&paymentStatus=Pending",
    { token: adminToken }
  );
  assert.equal(adminList.status, 200);
  assert.equal(adminList.data.purchases.length, 1);
  assert.equal(adminList.data.purchases[0].clientSignal, "DETECTED_SUCCESS");

  const confirm1 = await api(env, "/api/admin/purchases/confirm", {
    method: "POST",
    token: adminToken,
    body: {
      orderId,
      upiTxnRef: "UTR419088776655",
      adminNote: "Verified in PhonePe Business/Bank app"
    }
  });
  assert.equal(confirm1.status, 200);
  assert.ok(confirm1.data.key.startsWith("UL-"));
  const issuedKey = confirm1.data.key;

  // Duplicate confirm call MUST return same key and NOT create a second key
  const confirmDup = await api(env, "/api/admin/purchases/confirm", {
    method: "POST",
    token: adminToken,
    body: { orderId, upiTxnRef: "UTR419088776655" }
  });
  assert.equal(confirmDup.status, 200);
  assert.equal(confirmDup.data.idempotentReplay, true);
  assert.equal(confirmDup.data.key, issuedKey);

  // Wrong deviceId cannot fetch someone else's key
  const wrongDevStatus = await api(
    env,
    `/api/payments/status?orderId=${encodeURIComponent(orderId)}&deviceId=OTHER-DEVICE`
  );
  assert.equal(wrongDevStatus.status, 404);

  // Correct deviceId receives confirmed payment and generated key
  const statusAfter = await api(
    env,
    `/api/payments/status?orderId=${encodeURIComponent(orderId)}&deviceId=${encodeURIComponent(deviceId)}`
  );
  assert.equal(statusAfter.status, 200);
  assert.equal(statusAfter.data.paymentStatus, "Successful");
  assert.equal(statusAfter.data.activationStatus, "Pending");
  assert.equal(statusAfter.data.activationKey, issuedKey);

  // Activating the key binds device AND updates payment_orders.activation_status='Activated'
  const actRes = await api(env, "/api/activate", {
    method: "POST",
    body: { key: issuedKey, deviceId, deviceName: "Test Phone" }
  });
  assert.equal(actRes.status, 200);
  assert.equal(actRes.data.status, "VALID");

  const statusActivated = await api(
    env,
    `/api/payments/status?orderId=${encodeURIComponent(orderId)}&deviceId=${encodeURIComponent(deviceId)}`
  );
  assert.equal(statusActivated.data.activationStatus, "Activated");
  assert.ok(statusActivated.data.activatedAt);

  // Create a second GPay order and verify duplicate UTR rejection + Cancelled signal handling
  const gpayOrder = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: customPkgId, deviceId, paymentMethod: "GPAY", requestId: "cust-req-002" }
  });
  assert.equal(gpayOrder.status, 200);
  const gpayId = gpayOrder.data.orderId;

  const cancelSig = await api(env, "/api/payments/signal", {
    method: "POST",
    body: { orderId: gpayId, deviceId, signal: "CANCELLED", source: "UPI_INTENT" }
  });
  assert.equal(cancelSig.status, 200);
  assert.equal(cancelSig.data.paymentStatus, "Cancelled");

  const dupUtrConfirm = await api(env, "/api/admin/purchases/confirm", {
    method: "POST",
    token: adminToken,
    body: { orderId: gpayId, upiTxnRef: "UTR419088776655" }
  });
  assert.equal(dupUtrConfirm.status, 409);

  // Deleting a package with historical orders soft-deletes it so public catalog hides it but orders remain intact
  const delPkg = await api(env, "/api/admin/packages/delete", {
    method: "POST",
    token: adminToken,
    body: { id: customPkgId }
  });
  assert.equal(delPkg.status, 200);
  assert.equal(delPkg.data.softDeleted, true);

  const afterDelPkgs = await api(env, "/api/packages");
  assert.equal(afterDelPkgs.data.packages.some(p => p.id === customPkgId), false);

  const adminOrderStillExists = await api(
    env,
    `/api/admin/purchases/detail?orderId=${encodeURIComponent(orderId)}`,
    { token: adminToken }
  );
  assert.equal(adminOrderStillExists.status, 200);
  assert.equal(adminOrderStillExists.data.purchase.packageName, "14 Days Cyber Pass");

  // Gateway webhook stub cleanly reports 501 until PAYMENT_WEBHOOK_SECRET is configured
  const webhookStub = await api(env, "/api/payments/webhook", { method: "POST", body: {} });
  assert.equal(webhookStub.status, 501);
});

// ==========================================
// HELPERS FOR SCREENSHOT BINARY & MULTIPART TESTS
// ==========================================

function makeMinimalPng(width = 800, height = 1400, seed = 1, extraIdatBytes = 180) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  function chunk(typeStr, data) {
    const type = [...typeStr].map(c => c.charCodeAt(0));
    const len = data.length;
    const out = new Uint8Array(12 + len);
    out[0] = (len >>> 24) & 0xff;
    out[1] = (len >>> 16) & 0xff;
    out[2] = (len >>> 8) & 0xff;
    out[3] = len & 0xff;
    out.set(type, 4);
    out.set(data, 8);
    // dummy CRC bytes (workers/inspectImageBytes reads dimensions & chunks safely)
    out[8 + len] = 0x12; out[9 + len] = 0x34; out[10 + len] = 0x56; out[11 + len] = 0x78;
    return out;
  }
  const ihdr = new Uint8Array(13);
  ihdr[0] = (width >>> 24) & 0xff; ihdr[1] = (width >>> 16) & 0xff; ihdr[2] = (width >>> 8) & 0xff; ihdr[3] = width & 0xff;
  ihdr[4] = (height >>> 24) & 0xff; ihdr[5] = (height >>> 16) & 0xff; ihdr[6] = (height >>> 8) & 0xff; ihdr[7] = height & 0xff;
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA

  const idat = new Uint8Array(Math.max(32, extraIdatBytes));
  idat[0] = seed & 0xff;
  idat[1] = (seed >>> 8) & 0xff;
  for (let i = 2; i < idat.length; i++) idat[i] = (i * 17 + seed) & 0xff;

  const c1 = chunk("IHDR", ihdr);
  const c2 = chunk("IDAT", idat);
  const c3 = chunk("IEND", new Uint8Array(0));
  const out = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let off = 0;
  out.set(sig, off); off += sig.length;
  out.set(c1, off); off += c1.length;
  out.set(c2, off); off += c2.length;
  out.set(c3, off);
  return out;
}

function makeMinimalJpeg(width = 720, height = 1280, seed = 1) {
  const out = new Uint8Array(200);
  out[0] = 0xff; out[1] = 0xd8; // SOI
  out[2] = 0xff; out[3] = 0xe0; // APP0
  out[4] = 0x00; out[5] = 0x0e; // length 14 -> next marker at offset 4 + 14 = 18
  out[18] = 0xff; out[19] = 0xc0; // SOF0
  out[20] = 0x00; out[21] = 0x11; // len 17
  out[22] = 0x08;
  out[23] = (height >>> 8) & 0xff; out[24] = height & 0xff;
  out[25] = (width >>> 8) & 0xff; out[26] = width & 0xff;
  out[27] = 0x03;
  out[40] = seed & 0xff;
  out[198] = 0xff; out[199] = 0xd9; // EOI
  return out;
}

function makeMinimalWebp(width = 900, height = 1600, seed = 1) {
  const out = new Uint8Array(200);
  // RIFF....WEBPVP8X
  out.set([0x52, 0x49, 0x46, 0x46, 0xc0, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], 0);
  out.set([0x56, 0x50, 0x38, 0x58, 0x0a, 0x00, 0x00, 0x00], 12);
  const w1 = width - 1;
  const h1 = height - 1;
  out[24] = w1 & 0xff; out[25] = (w1 >>> 8) & 0xff; out[26] = (w1 >>> 16) & 0xff;
  out[27] = h1 & 0xff; out[28] = (h1 >>> 8) & 0xff; out[29] = (h1 >>> 16) & 0xff;
  out[40] = seed & 0xff;
  return out;
}

async function uploadMultipart(env, fields, { ip = "10.0.0.10" } = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v && typeof v === "object" && v.bytes) {
      form.append(k, new Blob([v.bytes], { type: v.type || "image/png" }), v.name || "receipt.png");
    } else if (v !== undefined) {
      form.append(k, String(v));
    }
  }
  const req = new Request("https://worker.test/api/payments/upload", {
    method: "POST",
    headers: { "CF-Connecting-IP": ip },
    body: form
  });
  const res = await worker.fetch(req, env);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

test("11. Login Page exposes Unified Status Checker & Buy UI without hardcoded UPI, QR SVG renders cleanly, & disabled packages blocked", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  const adminToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;
  await configureTestUpi(env, adminToken, "store@okicici");

  const pageRes = await worker.fetch(new Request("https://worker.test/"), env);
  assert.equal(pageRes.status, 200);
  const html = await pageRes.text();
  assert.ok(html.includes("Admin Login"));
  assert.ok(html.includes("Subadmin Login"));
  assert.ok(html.includes("BUY ACTIVATION KEY"));
  assert.ok(html.includes("CHECK STATUS"));
  assert.ok(html.includes("Download QR Image (PNG)"));
  assert.ok(html.includes("SUBMIT / SEND FOR VERIFICATION"));
  assert.ok(html.includes("অনুগ্রহ করে আপনার Transaction Tracking ID লিখে রাখুন।"));
  assert.ok(!html.includes("8116598478-2@ybl"), "Hardcoded legacy UPI ID must not exist in HTML");
  assert.ok(html.includes("ULTRA LOADER"));
  assert.ok(html.includes("VPN APP"));
  assert.equal(/ULTRA\s+VPN|TRADING/i.test(html), false);

  // Validate browser script parses cleanly & pure-JS QR SVG generator builds a valid QR SVG
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  new Function(scriptMatch[1]);
  const qrSection = scriptMatch[1].slice(
    scriptMatch[1].indexOf("// PURE-JS QR CODE SVG ENCODER"),
    scriptMatch[1].indexOf("// Initial boot")
  );
  const renderUpiQrSvg = new Function(qrSection + "\nreturn renderUpiQrSvg;")();
  const svg = renderUpiQrSvg("upi://pay?pa=store@okicici&am=200.00&cu=INR&tn=ULORDER-12345678&tr=ORD-TEST123456");
  assert.ok(svg.startsWith("<svg"));
  assert.ok(svg.includes("viewBox="));
  assert.ok(svg.includes("<path d='M"));

  // Admin disables plan_2d -> public catalog excludes it & create order rejects it
  await api(env, "/api/admin/packages/status", {
    method: "POST",
    token: adminToken,
    body: { id: "plan_2d", active: false }
  });

  const pkgs = await api(env, "/api/packages");
  assert.equal(pkgs.status, 200);
  assert.equal(pkgs.data.packages.some(p => p.id === "plan_2d"), false);

  const disabledOrder = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_2d", deviceId: "WEB-TEST-1", paymentMethod: "GPAY" }
  });
  assert.equal(disabledOrder.status, 400);
});

test("12-13. Valid Screenshot (PNG/JPEG/WebP) Auto-Check -> SCREENSHOT_MATCHED + Tracking ID (No Auto-Key), Settlement -> 1 ACTIVE Key & /api/activate", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  env.PAYMENT_WEBHOOK_SECRET = "webhook-test-secret-123";
  let receiptText = "";
  env.SCREENSHOT_ANALYZER = async () => receiptText;

  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;
  await configureTestUpi(env, admToken, "store@okicici");

  const deviceId = "WEB-CUST-VALID-01";
  const orderRes = await api(env, "/api/payments/create", {
    method: "POST",
    body: {
      packageId: "plan_7d",
      deviceId,
      customerRef: "@cyberbuyer",
      paymentMethod: "QR_OTHER_PHONE",
      amount: 1,
      recipientUpi: "fake@upi",
      requestId: "pub-order-valid-1"
    }
  });
  assert.equal(orderRes.status, 200);
  assert.equal(orderRes.data.amount, 200);
  assert.equal(orderRes.data.recipientUpi, "store@okicici");
  assert.ok(orderRes.data.qrPayload.includes("pa=store%40okicici"));
  assert.ok(orderRes.data.expiresAt);
  const orderId = orderRes.data.orderId;

  const nowIso = new Date().toISOString();
  receiptText = `PhonePe Payment Successful\nPaid ₹200.00 to store@okicici\nUTR: 419283746501\nRemark: ${orderRes.data.uniqueRemark}\nDate: ${nowIso}`;

  const up1 = await uploadMultipart(env, {
    orderId,
    deviceId,
    screenshot: { bytes: makeMinimalPng(800, 1400, 11), name: "phonepe.png", type: "image/png" }
  });
  assert.equal(up1.status, 200);
  assert.equal(up1.data.ok, true);
  assert.equal(up1.data.paymentStatus, "Pending");
  assert.equal(up1.data.verificationResult, "SCREENSHOT_MATCHED");
  assert.equal(up1.data.verificationStatus, "PENDING_PROVIDER_CONFIRMATION");
  assert.equal(up1.data.trackingStatus, "PENDING_PROVIDER_CONFIRMATION");
  assert.ok(up1.data.paymentTrackingId && up1.data.paymentTrackingId.startsWith("ULTX-"));
  assert.equal(up1.data.screenshotVerified, true);
  assert.equal(up1.data.bankVerified, false);
  assert.equal(up1.data.activationKey, null, "Screenshot alone MUST NEVER generate an activation key");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM activation_keys").get().n, 0);

  // Settle via signed webhook -> issues strictly 1 ACTIVE key
  const whPayload = JSON.stringify({
    eventId: "ev-match-1",
    event: "payment.captured",
    orderId,
    providerReference: "PG-TXN-1001",
    amount: 200,
    upiId: "store@okicici",
    utr: "419283746501"
  });
  const whSig = await signWebhook(env.PAYMENT_WEBHOOK_SECRET, whPayload);
  const whRes = await worker.fetch(new Request("https://worker.test/api/payments/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Signature": whSig },
    body: whPayload
  }), env);
  assert.equal(whRes.status, 200);
  const whData = await whRes.json();
  assert.equal(whData.paymentStatus, "Successful");
  assert.ok(whData.activationKey && whData.activationKey.startsWith("UL-"));
  const issuedKey = whData.activationKey;

  // Duplicate upload retry on settled order returns cached state and never creates a second key
  const upRetry = await uploadMultipart(env, {
    orderId,
    deviceId,
    screenshot: { bytes: makeMinimalPng(800, 1400, 12), name: "phonepe2.png", type: "image/png" }
  });
  assert.equal(upRetry.status, 200);
  assert.equal(upRetry.data.idempotentReplay, true);
  assert.equal(upRetry.data.activationKey, issuedKey);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM activation_keys").get().n, 1);

  // Issued ACTIVE key activates cleanly in Ultra Loader & keeps keyStatus='ACTIVE'
  const act = await api(env, "/api/activate", {
    method: "POST",
    body: { key: issuedKey, deviceId: "ANDROID-VERIFIED-01", deviceName: "OnePlus 12" }
  });
  assert.equal(act.status, 200);
  assert.equal(act.data.status, "VALID");
  assert.equal(act.data.keyStatus, "ACTIVE");

  const statusAfterAct = await api(
    env,
    `/api/payments/status?orderId=${encodeURIComponent(orderId)}&deviceId=${encodeURIComponent(deviceId)}`
  );
  assert.equal(statusAfterAct.status, 200);
  assert.equal(statusAfterAct.data.paymentStatus, "Successful");
  assert.equal(statusAfterAct.data.trackingStatus, "ACTIVATION_KEY_GENERATED");
  assert.equal(statusAfterAct.data.activationKey, issuedKey);
  assert.equal(statusAfterAct.data.activationStatus, "Activated");

  // Also test JPEG and WebP screenshots succeed through inspectImageBytes
  for (const [idx, fmt] of [
    ["jpeg", { bytes: makeMinimalJpeg(720, 1280, 21), name: "gpay.jpg", type: "image/jpeg" }],
    ["webp", { bytes: makeMinimalWebp(900, 1600, 31), name: "paytm.webp", type: "image/webp" }]
  ].entries()) {
    const o = await api(env, "/api/payments/create", {
      method: "POST",
      body: { packageId: "plan_1d", deviceId: `WEB-FMT-${idx}`, paymentMethod: "GPAY", requestId: `fmt-req-${idx}` }
    });
    receiptText = `Payment Completed ₹50.00 receiver store@okicici Txn ID: TXN889900112${idx} at ${new Date().toISOString()}`;
    const res = await uploadMultipart(env, { orderId: o.data.orderId, deviceId: `WEB-FMT-${idx}`, screenshot: fmt[1] });
    assert.equal(res.status, 200);
    assert.equal(res.data.paymentStatus, "Pending");
    assert.equal(res.data.verificationResult, "SCREENSHOT_MATCHED");
    assert.equal(res.data.activationKey, null);
  }
});

test("14-15. Unconfigured OCR Guard + Spoofable Client Text Blocked + Negative Verification Cases Issue ZERO Keys", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  const deviceId = "WEB-NEG-01";
  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;
  await configureTestUpi(env, admToken, "store@okicici");

  // 14. Without SCREENSHOT_ANALYZER or AI, client ocrText MUST be ignored -> REVIEW REQUIRED, ZERO key
  const oNoOcr = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_7d", deviceId, paymentMethod: "PHONEPE", requestId: "neg-noocr" }
  });
  const spoofAttempt = await uploadMultipart(env, {
    orderId: oNoOcr.data.orderId,
    deviceId,
    ocrText: `Payment Successful ₹200.00 store@okicici UTR: 999888777666 ${new Date().toISOString()}`,
    screenshot: { bytes: makeMinimalPng(800, 1400, 41), name: "spoof.png", type: "image/png" }
  });
  assert.equal(spoofAttempt.status, 422);
  assert.equal(spoofAttempt.data.paymentStatus, "Pending Review");
  assert.equal(spoofAttempt.data.verificationResult, "REVIEW REQUIRED");
  assert.equal(spoofAttempt.data.activationKey, null);

  // 15. Bind analyzer and test every failure scenario: wrong amount, wrong UPI, failed status, missing UTR, blurry, outside 5m window
  let mockText = "";
  env.SCREENSHOT_ANALYZER = async () => mockText;
  const nowIso = new Date().toISOString();
  const cases = [
    { name: "wrong amount", text: `Payment Successful ₹100.00 to store@okicici UTR: 511122223331 ${nowIso}`, expectedStatus: "Rejected" },
    { name: "wrong UPI", text: `Payment Successful ₹200.00 to attacker@okicici UTR: 511122223332 ${nowIso}`, expectedStatus: "Rejected" },
    { name: "failed status", text: `Payment Failed ₹200.00 to store@okicici UTR: 511122223333 ${nowIso}`, expectedStatus: "Rejected" },
    { name: "missing UTR", text: `Payment Successful ₹200.00 to store@okicici ${nowIso}`, expectedStatus: "Pending Review" },
    { name: "blurry/unreadable", text: "", expectedStatus: "Pending Review" },
    { name: "stale timestamp outside 5m window", text: `Payment Successful ₹200.00 to store@okicici UTR: 511122223334 2025-01-01T10:00:00Z`, expectedStatus: "Rejected" }
  ];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const ord = await api(env, "/api/payments/create", {
      method: "POST",
      body: { packageId: "plan_7d", deviceId, paymentMethod: "GPAY", requestId: `neg-case-${i}` }
    });
    mockText = c.text;
    const res = await uploadMultipart(env, {
      orderId: ord.data.orderId,
      deviceId,
      screenshot: { bytes: makeMinimalPng(800, 1400, 50 + i), name: `case_${i}.png`, type: "image/png" }
    });
    assert.equal(res.status, 422, `Failed case: ${c.name}`);
    assert.equal(res.data.paymentStatus, c.expectedStatus, `Status mismatch for case: ${c.name}`);
    assert.equal(res.data.activationKey, null, `Key leaked for case: ${c.name}`);
  }

  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM activation_keys").get().n, 0);
});

test("16-18. 5-Min Expiry (410), Duplicate UTR (409), Duplicate Screenshot SHA-256 Flag, & Malicious Upload Validation (400)", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  let receiptText = "";
  env.SCREENSHOT_ANALYZER = async () => receiptText;
  const deviceId = "WEB-SEC-01";
  const secAdminTok = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;
  await configureTestUpi(env, secAdminTok, "store@okicici");

  // 16. Expired order (> 5 minutes) rejected with 410 and ZERO key
  const expOrd = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId, paymentMethod: "PAYTM", requestId: "exp-1" }
  });
  const pastIso = new Date(Date.now() - 6 * 60_000).toISOString();
  sqlite.prepare("UPDATE payment_orders SET created_at=?, expires_at=? WHERE id=?").run(pastIso, pastIso, expOrd.data.orderId);
  const expUpload = await uploadMultipart(env, {
    orderId: expOrd.data.orderId,
    deviceId,
    screenshot: { bytes: makeMinimalPng(800, 1400, 70), name: "exp.png", type: "image/png" }
  });
  assert.equal(expUpload.status, 410);
  assert.equal(expUpload.data.paymentStatus, "Expired");
  assert.equal(expUpload.data.activationKey, null);

  // 17. Duplicate screenshot SHA-256 -> Fraud Warning + Pending Review (NOT false 409 reject), while duplicate UTR is strictly 409 rejected
  const sharedBytes = makeMinimalPng(800, 1400, 71);
  const oA = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId, paymentMethod: "PHONEPE", requestId: "dup-a" }
  });
  receiptText = `Payment Successful ₹50.00 to store@okicici UTR: 700112233445 ${new Date().toISOString()}`;
  const resA = await uploadMultipart(env, {
    orderId: oA.data.orderId,
    deviceId,
    screenshot: { bytes: sharedBytes, name: "a.png", type: "image/png" }
  });
  assert.equal(resA.status, 200);
  assert.equal(resA.data.activationKey, null);
  assert.ok(resA.data.paymentTrackingId && resA.data.paymentTrackingId.startsWith("ULTX-"));

  // Same binary with DIFFERENT genuine UTR on Order B -> saved in payment_screenshots, queued Pending Review with fraud warning
  const oB = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId, paymentMethod: "PHONEPE", requestId: "dup-b" }
  });
  receiptText = `Payment Successful ₹50.00 to store@okicici UTR: 700112233446 ${new Date().toISOString()}`;
  const resB = await uploadMultipart(env, {
    orderId: oB.data.orderId,
    deviceId,
    screenshot: { bytes: sharedBytes, name: "b.png", type: "image/png" }
  });
  assert.equal(resB.status, 422);
  assert.equal(resB.data.paymentStatus, "Pending Review");
  assert.equal(resB.data.verificationResult, "REVIEW REQUIRED");
  assert.equal(resB.data.activationKey, null);
  assert.equal(resB.data.duplicateScreenshotWarning, true);
  assert.ok(Array.isArray(resB.data.duplicateScreenshotOrders) && resB.data.duplicateScreenshotOrders.includes(oA.data.orderId));

  // Admin inspects duplicate warning on Order B, and manually approves to issue key
  const detailB = await api(env, `/api/admin/purchases/detail?orderId=${encodeURIComponent(oB.data.orderId)}`, {
    token: secAdminTok
  });
  assert.equal(detailB.status, 200);
  assert.equal(detailB.data.purchase.duplicateScreenshotWarning, true);
  assert.ok(detailB.data.matchedScreenshotOrders.includes(oA.data.orderId));

  const approveB = await api(env, "/api/admin/purchases/decision", {
    method: "POST",
    token: secAdminTok,
    body: { orderId: oB.data.orderId, action: "APPROVE", reason: "Verified 2nd genuine txn in bank statement" }
  });
  assert.equal(approveB.status, 200);
  assert.ok(approveB.data.key && approveB.data.key.startsWith("UL-"));
  assert.equal(approveB.data.purchase.paymentStatus, "Successful");
  assert.equal(approveB.data.purchase.generatedKeyHint, approveB.data.key);

  // Different binary with formatted/spaced SAME UTR on Order C -> normalized UTR check still 409 Rejected, ZERO key, Tracking ID still created
  const oC = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId, paymentMethod: "GPAY", requestId: "dup-c" }
  });
  receiptText = `Payment Successful ₹50.00 to store@okicici UTR: 7001 1223-3445 ${new Date().toISOString()}`;
  const resC = await uploadMultipart(env, {
    orderId: oC.data.orderId,
    deviceId,
    screenshot: { bytes: makeMinimalPng(800, 1400, 72), name: "c.png", type: "image/png" }
  });
  assert.equal(resC.status, 409);
  assert.equal(resC.data.paymentStatus, "Rejected");
  assert.equal(resC.data.activationKey, null);
  assert.ok(resC.data.paymentTrackingId && resC.data.paymentTrackingId.startsWith("ULTX-"));

  // 18. Upload format/dimension/URL/size rejections
  const oD = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId, paymentMethod: "BHIM", requestId: "val-d" }
  });
  const urlReject = await uploadMultipart(env, {
    orderId: oD.data.orderId,
    deviceId,
    imageUrl: "https://attacker.example/fake.png"
  });
  assert.equal(urlReject.status, 400);

  const htmlSpoofReject = await uploadMultipart(env, {
    orderId: oD.data.orderId,
    deviceId,
    screenshot: { bytes: new TextEncoder().encode("<html><body>fake screenshot payload padding to exceed min bytes check...</body></html>".repeat(3)), name: "fake.png", type: "image/png" }
  });
  assert.equal(htmlSpoofReject.status, 400);

  const tinyDimReject = await uploadMultipart(env, {
    orderId: oD.data.orderId,
    deviceId,
    screenshot: { bytes: makeMinimalPng(50, 50, 73), name: "tiny.png", type: "image/png" }
  });
  assert.equal(tinyDimReject.status, 400);

  const oversizedReject = await uploadMultipart(env, {
    orderId: oD.data.orderId,
    deviceId,
    screenshot: { bytes: makeMinimalPng(800, 1400, 74, 1600 * 1024), name: "huge.png", type: "image/png" }
  });
  assert.equal(oversizedReject.status, 400);
});

test("19-21. Main Admin Only Screenshot Viewer, Key Promote/Revoke/Enable/Reject, Audit Logs, & Public Rate Limit", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  let receiptText = "";
  env.SCREENSHOT_ANALYZER = async () => receiptText;

  const adminToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;

  await configureTestUpi(env, adminToken, "store@okicici");

  await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "subrbac", password: "Password123!" }
  });
  const subToken = (await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "subrbac", password: "Password123!" }
  })).data.token;

  // Create matched screenshot order + pending-review order
  const dev = "WEB-ADMIN-FLOW-1";
  const o1 = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_7d", deviceId: dev, customerRef: "VIP Buyer", paymentMethod: "PHONEPE", requestId: "adm-1" }
  });
  receiptText = `Payment Successful ₹200.00 to store@okicici UTR: 811223344556 ${new Date().toISOString()}`;
  const up1 = await uploadMultipart(env, {
    orderId: o1.data.orderId,
    deviceId: dev,
    screenshot: { bytes: makeMinimalPng(800, 1400, 81), name: "vip.png", type: "image/png" }
  });
  assert.equal(up1.status, 200);
  assert.equal(up1.data.activationKey, null);

  const o2 = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: dev, paymentMethod: "UPI_OTHER", requestId: "adm-2" }
  });
  receiptText = "";
  await uploadMultipart(env, {
    orderId: o2.data.orderId,
    deviceId: dev,
    screenshot: { bytes: makeMinimalPng(800, 1400, 82), name: "unclear.png", type: "image/png" }
  });

  // 19. Strictly Main Admin RBAC on screenshot viewer & purchase decision
  assert.equal((await api(env, `/api/admin/purchases/screenshot?orderId=${o1.data.orderId}&format=json`)).status, 401);
  assert.equal((await api(env, `/api/admin/purchases/screenshot?orderId=${o1.data.orderId}&format=json`, { token: subToken })).status, 401);
  assert.equal((await api(env, "/api/admin/purchases/decision", { method: "POST", token: subToken, body: { orderId: o1.data.orderId, action: "APPROVE" } })).status, 401);

  const shotJson = await api(env, `/api/admin/purchases/screenshot?orderId=${o1.data.orderId}&format=json`, { token: adminToken });
  assert.equal(shotJson.status, 200);
  assert.ok(shotJson.data.screenshot.dataUrl.startsWith("data:image/png;base64,"));

  // Main Admin confirms settlement -> bankVerified=true & strictly 1 ACTIVE key generated
  const promoteRes = await api(env, "/api/admin/purchases/decision", {
    method: "POST",
    token: adminToken,
    body: { orderId: o1.data.orderId, action: "APPROVE", reason: "Settled in YBL bank account" }
  });
  assert.equal(promoteRes.status, 200);
  const key1 = promoteRes.data.key;
  assert.ok(key1 && key1.startsWith("UL-"));
  assert.equal(promoteRes.data.purchase.keyStatus, "ACTIVE");
  assert.equal(promoteRes.data.purchase.bankVerified, true);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM activation_keys").get().n, 1);

  // 20. Filter by keyStatus=ACTIVE and search UTR
  const filteredActive = await api(
    env,
    `/api/admin/purchases?keyStatus=ACTIVE&q=811223344556`,
    { token: adminToken }
  );
  assert.equal(filteredActive.status, 200);
  assert.equal(filteredActive.data.purchases.length, 1);
  assert.equal(filteredActive.data.purchases[0].customerRef, "VIP Buyer");

  // Revoke key -> blocks /api/activate; then re-enable -> allows /api/activate
  const revokeRes = await api(env, "/api/admin/purchases/decision", {
    method: "POST",
    token: adminToken,
    body: { orderId: o1.data.orderId, action: "REVOKE", reason: "Chargeback alert" }
  });
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.data.purchase.keyStatus, "REVOKED");

  const blockedAct = await api(env, "/api/activate", {
    method: "POST",
    body: { key: key1, deviceId: "DEV-REVOKED-TEST" }
  });
  assert.equal(blockedAct.status, 403);
  assert.equal(blockedAct.data.status, "REVOKED");

  const enableRes = await api(env, "/api/admin/purchases/decision", {
    method: "POST",
    token: adminToken,
    body: { orderId: o1.data.orderId, action: "ENABLE", reason: "Verified genuine" }
  });
  assert.equal(enableRes.status, 200);
  assert.equal(enableRes.data.purchase.keyStatus, "ACTIVE");

  const okAct = await api(env, "/api/activate", {
    method: "POST",
    body: { key: key1, deviceId: "DEV-REVOKED-TEST" }
  });
  assert.equal(okAct.status, 200);
  assert.equal(okAct.data.status, "VALID");

  // Reject unclear pending-review order
  const rejectRes = await api(env, "/api/admin/purchases/decision", {
    method: "POST",
    token: adminToken,
    body: { orderId: o2.data.orderId, action: "REJECT", reason: "Blurry screenshot, money not received" }
  });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.purchase.paymentStatus, "Rejected");

  // Audit logs record full chain on order 1
  const detail1 = await api(env, `/api/admin/purchases/detail?orderId=${o1.data.orderId}`, { token: adminToken });
  assert.equal(detail1.status, 200);
  const actions = detail1.data.auditLogs.map(a => a.action);
  assert.ok(actions.includes("ORDER_CREATED"));
  assert.ok(actions.includes("AI_SCREENSHOT_MATCHED"));
  assert.ok(actions.includes("ADMIN_CONFIRM_AND_GENERATE_KEY"));
  assert.ok(actions.includes("ADMIN_REVOKE_KEY"));
  assert.ok(actions.includes("ADMIN_ENABLE_KEY"));

  // 21. Rate limit enforcement (31st order creation request from same IP within 60s -> 429)
  let hit429 = false;
  for (let i = 0; i < 32; i++) {
    const req = new Request("https://worker.test/api/payments/create", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.77" },
      body: JSON.stringify({ packageId: "plan_1d", deviceId: "RL-DEV", paymentMethod: "GPAY", requestId: `rl-${i}` })
    });
    const r = await worker.fetch(req, env);
    if (r.status === 429) {
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true);
});

// ==========================================
// DUAL-APP UNLIMITED MULTI-FILE UPLOAD HELPERS & TESTS
// ==========================================

function makeMinimalApkBytes(label = "UltraApp") {
  const header = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  const body = new TextEncoder().encode(`AndroidManifest.xml::${label}::classes.dex::resources.arsc`);
  const out = new Uint8Array(header.length + body.length + 32);
  out.set(header, 0);
  out.set(body, header.length);
  return out;
}

function makeMinimalPdfBytes(title = "Setup Guide") {
  return new TextEncoder().encode(`%PDF-1.4\n1 0 obj\n<< /Title (${title}) >>\nendobj\n%%EOF\n`);
}

function makeMinimalZipBytes(note = "config") {
  const header = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  const body = new TextEncoder().encode(`config.ovpn::${note}`);
  const out = new Uint8Array(header.length + body.length + 16);
  out.set(header, 0);
  out.set(body, header.length);
  return out;
}

function makePngWithTextChunk(width = 800, height = 1400, keyword = "Software", text = "Adobe Photoshop CC") {
  const base = makeMinimalPng(width, height, 99, 120);
  const sigLen = 8 + 25; // IHDR ends at byte 33
  const head = base.subarray(0, sigLen);
  const tail = base.subarray(sigLen);
  const rawTxt = new TextEncoder().encode(`${keyword}\0${text}`);
  const chunk = new Uint8Array(12 + rawTxt.length);
  chunk[0] = (rawTxt.length >>> 24) & 0xff;
  chunk[1] = (rawTxt.length >>> 16) & 0xff;
  chunk[2] = (rawTxt.length >>> 8) & 0xff;
  chunk[3] = rawTxt.length & 0xff;
  chunk.set([0x74, 0x45, 0x58, 0x74], 4); // tEXt
  chunk.set(rawTxt, 8);
  const out = new Uint8Array(head.length + chunk.length + tail.length);
  out.set(head, 0);
  out.set(chunk, head.length);
  out.set(tail, head.length + chunk.length);
  return out;
}

async function uploadAdminAppMultipart(env, token, formFields) {
  const form = new FormData();
  for (const [k, v] of Object.entries(formFields)) {
    if (Array.isArray(v)) {
      for (const item of v) {
        form.append(k, new Blob([item.bytes], { type: item.type || "application/octet-stream" }), item.name);
      }
    } else if (v && typeof v === "object" && v.bytes) {
      form.append(k, new Blob([v.bytes], { type: v.type || "application/octet-stream" }), v.name);
    } else if (v !== undefined) {
      form.append(k, String(v));
    }
  }
  const req = new Request("https://worker.test/api/admin/apps/upload", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form
  });
  const res = await worker.fetch(req, env);
  const data = await res.json();
  return { status: res.status, data };
}

test("22. Dual-App (ULTRA_LOADER & VPN_APP) Unlimited Multi-File Upload, Separation, Preview, Edit, Replace, Publish & RBAC", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);

  const adminToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;

  await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "subapps", password: "Password123!" }
  });
  const subToken = (await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "subapps", password: "Password123!" }
  })).data.token;

  // Subadmin / Unauth blocked from app upload & listing
  const subAttempt = await uploadAdminAppMultipart(env, subToken, {
    appSlot: "ULTRA_LOADER",
    file: { bytes: makeMinimalApkBytes("Blocked"), name: "x.apk", type: "application/vnd.android.package-archive" }
  });
  assert.equal(subAttempt.status, 401);
  assert.equal((await api(env, "/api/admin/apps", { token: subToken })).status, 401);

  // Blocked unsafe extensions & disallowed slots rejected
  const badExt = await uploadAdminAppMultipart(env, adminToken, {
    appSlot: "ULTRA_LOADER",
    file: { bytes: new TextEncoder().encode("<script>alert(1)</script>"), name: "xss.html", type: "text/html" }
  });
  assert.equal(badExt.status, 400);

  const badSlot = await uploadAdminAppMultipart(env, adminToken, {
    appSlot: "ULTRA_VPN",
    file: { bytes: makeMinimalApkBytes("WrongSlot"), name: "vpn.apk" }
  });
  assert.equal(badSlot.status, 400);

  // Upload 3 files in ULTRA LOADER simultaneously (APK + PDF + PNG) + 1 more sequentially (no cap!)
  const ultraBatch = await uploadAdminAppMultipart(env, adminToken, {
    appSlot: "ULTRA_LOADER",
    displayName: "Ultra Core Bundle",
    versionNumber: "3.1.0",
    releaseNotes: "Core APK + PDF Manual + Banner",
    publish: "true",
    files: [
      { bytes: makeMinimalApkBytes("UltraCore31"), name: "UltraLoader_v3.apk", type: "application/vnd.android.package-archive" },
      { bytes: makeMinimalPdfBytes("Ultra Install Guide"), name: "guide.pdf", type: "application/pdf" },
      { bytes: makeMinimalPng(600, 800, 5), name: "preview.png", type: "image/png" }
    ]
  });
  assert.equal(ultraBatch.status, 200);
  assert.equal(ultraBatch.data.count, 3);

  const ultraVideo = await uploadAdminAppMultipart(env, adminToken, {
    appSlot: "ULTRA_LOADER",
    displayName: "Tutorial Video",
    releaseNotes: "Walkthrough video",
    publish: "true",
    file: { bytes: new Uint8Array(64).fill(0x41), name: "tutorial.mp4", type: "video/mp4" }
  });
  assert.equal(ultraVideo.status, 200);

  // Upload 3 files into VPN APP separately (including 1 unpublished draft)
  const vpnApk = await uploadAdminAppMultipart(env, adminToken, {
    appSlot: "VPN_APP",
    displayName: "VPN Client APK",
    versionNumber: "2.0.5",
    publish: "true",
    file: { bytes: makeMinimalApkBytes("VpnClient205"), name: "vpn_client.apk", type: "application/vnd.android.package-archive" }
  });
  assert.equal(vpnApk.status, 200);

  const vpnZip = await uploadAdminAppMultipart(env, adminToken, {
    appSlot: "VPN_APP",
    displayName: "VPN Config Archive",
    publish: "true",
    file: { bytes: makeMinimalZipBytes("configs-pack"), name: "configs.zip", type: "application/zip" }
  });
  assert.equal(vpnZip.status, 200);

  const vpnDraft = await uploadAdminAppMultipart(env, adminToken, {
    appSlot: "VPN_APP",
    displayName: "VPN Beta Note",
    publish: "false",
    file: { bytes: new TextEncoder().encode("Internal beta notes"), name: "beta_notes.txt", type: "text/plain" }
  });
  assert.equal(vpnDraft.status, 200);

  // Verify strict separation & unlimited count in Admin lists
  const adminUltra = await api(env, "/api/admin/apps?slot=ULTRA_LOADER", { token: adminToken });
  assert.equal(adminUltra.data.releases.length, 4);
  assert.ok(adminUltra.data.releases.every(r => r.appSlot === "ULTRA_LOADER"));

  const adminVpn = await api(env, "/api/admin/apps?slot=VPN_APP", { token: adminToken });
  assert.equal(adminVpn.data.releases.length, 3);
  assert.ok(adminVpn.data.releases.every(r => r.appSlot === "VPN_APP"));

  // Customer /api/apps sees ALL 4 ULTRA_LOADER files + ONLY the 2 published VPN_APP files (draft hidden!)
  const pubApps = await api(env, "/api/apps");
  assert.equal(pubApps.status, 200);
  assert.equal(pubApps.data.apps.ULTRA_LOADER.length, 4);
  assert.equal(pubApps.data.apps.VPN_APP.length, 2);
  assert.equal(pubApps.data.apps.VPN_APP.some(r => r.id === vpnDraft.data.release.id), false);

  // Public download of unpublished file returns 403; Admin download & inline preview succeed!
  const draftId = vpnDraft.data.release.id;
  const pubBlocked = await worker.fetch(new Request(`https://worker.test/api/apps/download?releaseId=${draftId}`), env);
  assert.equal(pubBlocked.status, 403);

  const admPreview = await worker.fetch(new Request(`https://worker.test/api/apps/download?releaseId=${draftId}&inline=1&token=${encodeURIComponent(adminToken)}`), env);
  assert.equal(admPreview.status, 200);
  assert.equal(await admPreview.text(), "Internal beta notes");
  assert.ok(admPreview.headers.get("Content-Disposition").includes("inline"));

  // Public download of published VPN ZIP returns exact binary
  const pubZipDl = await worker.fetch(new Request(`https://worker.test/api/apps/download?releaseId=${vpnZip.data.release.id}`), env);
  assert.equal(pubZipDl.status, 200);
  assert.deepEqual(new Uint8Array(await pubZipDl.arrayBuffer()), makeMinimalZipBytes("configs-pack"));

  // Admin Edit metadata + Replace binary file + Publish/Unpublish
  const editRes = await api(env, "/api/admin/apps/update", {
    method: "POST",
    token: adminToken,
    body: { id: vpnApk.data.release.id, displayName: "VPN Client Pro", releaseNotes: "Updated notes", versionNumber: "2.0.6" }
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.data.release.displayName, "VPN Client Pro");
  assert.equal(editRes.data.release.versionNumber, "2.0.6");

  const repForm = new FormData();
  repForm.append("id", vpnZip.data.release.id);
  repForm.append("file", new Blob([makeMinimalZipBytes("updated-pack-v2")], { type: "application/zip" }), "configs_v2.zip");
  const repRes = await worker.fetch(new Request("https://worker.test/api/admin/apps/replace", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: repForm
  }), env);
  assert.equal(repRes.status, 200);

  const pubZipDl2 = await worker.fetch(new Request(`https://worker.test/api/apps/download?releaseId=${vpnZip.data.release.id}`), env);
  assert.deepEqual(new Uint8Array(await pubZipDl2.arrayBuffer()), makeMinimalZipBytes("updated-pack-v2"));

  // Soft delete -> hidden from Admin & Public -> Restore -> back -> Permanent delete removes chunks too
  await api(env, "/api/admin/bulk", {
    method: "POST",
    token: adminToken,
    body: { entityType: "APPS", action: "DELETE", ids: [draftId] }
  });
  assert.equal((await api(env, "/api/admin/apps?slot=VPN_APP", { token: adminToken })).data.releases.length, 2);
  assert.equal((await api(env, "/api/admin/deleted-records?status=APPS", { token: adminToken })).data.records.length, 1);

  await api(env, "/api/admin/bulk", {
    method: "POST",
    token: adminToken,
    body: { entityType: "APPS", action: "RESTORE", ids: [draftId] }
  });
  assert.equal((await api(env, "/api/admin/apps?slot=VPN_APP", { token: adminToken })).data.releases.length, 3);

  await api(env, "/api/admin/bulk", {
    method: "POST",
    token: adminToken,
    body: { entityType: "APPS", action: "PERMANENT_DELETE", ids: [draftId] }
  });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM app_release_chunks WHERE release_id=?").get(draftId).n, 0);
});

test("23. AI Forensics Tampering Rejection, JFIF DPI Safe Pass, Configurable Settings, & Public Key Checker", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  let receiptText = "";
  env.SCREENSHOT_ANALYZER = async () => receiptText;

  const adminToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;
  await configureTestUpi(env, adminToken, "store@okicici");

  // Tampered PNG containing "Adobe Photoshop CC" tEXt chunk MUST be REJECTED (score >= 65) -> ZERO key
  const oTamper = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: "FORENSIC-1", paymentMethod: "GPAY", requestId: "for-1" }
  });
  receiptText = `Payment Successful ₹50.00 to store@okicici UTR: 912345678901 ${new Date().toISOString()}`;
  const tamperRes = await uploadMultipart(env, {
    orderId: oTamper.data.orderId,
    deviceId: "FORENSIC-1",
    screenshot: { bytes: makePngWithTextChunk(800, 1400, "Software", "Adobe Photoshop CC"), name: "edited.png", type: "image/png" }
  });
  assert.equal(tamperRes.status, 422);
  assert.equal(tamperRes.data.verificationResult, "REJECTED");
  assert.equal(tamperRes.data.paymentStatus, "Rejected");
  assert.ok(tamperRes.data.manipulationScore >= 65);
  assert.equal(tamperRes.data.activationKey, null);

  // JFIF APP0 DPI JPEG with valid payment details passes screenshot match (no auto key) and gets key only when admin confirms
  const oClean = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_7d", deviceId: "FORENSIC-2", paymentMethod: "PHONEPE", requestId: "for-2" }
  });
  receiptText = `PhonePe Payment Successful ₹200.00 to store@okicici UTR: 922345678902 ${new Date().toISOString()}`;
  const cleanRes = await uploadMultipart(env, {
    orderId: oClean.data.orderId,
    deviceId: "FORENSIC-2",
    screenshot: { bytes: makeMinimalJpeg(720, 1280, 7), name: "clean.jpg", type: "image/jpeg" }
  });
  assert.equal(cleanRes.status, 200);
  assert.equal(cleanRes.data.paymentStatus, "Pending");
  assert.equal(cleanRes.data.verificationResult, "SCREENSHOT_MATCHED");
  assert.equal(cleanRes.data.bankVerified, false);
  assert.equal(cleanRes.data.manipulationScore, 0);
  assert.ok(cleanRes.data.verificationConfidence >= 75);
  assert.equal(cleanRes.data.activationKey, null);

  const confirmClean = await api(env, "/api/admin/purchases/confirm", {
    method: "POST",
    token: adminToken,
    body: { orderId: oClean.data.orderId, upiTxnRef: "922345678902" }
  });
  assert.equal(confirmClean.status, 200);
  const validKey = confirmClean.data.key;
  assert.ok(validKey);

  // Public /api/keys/status checks live key
  const statusOk = await api(env, `/api/keys/status?key=${encodeURIComponent(validKey)}`);
  assert.equal(statusOk.status, 200);
  assert.equal(statusOk.data.status, "ACTIVE");

  // Configurable System Settings persisted in D1
  const setRes = await api(env, "/api/admin/settings/system", {
    method: "POST",
    token: adminToken,
    body: { aiConfidenceThreshold: 88, paymentTimeToleranceSec: 240, keyPrice: 350 }
  });
  assert.equal(setRes.status, 200);
  assert.equal(setRes.data.settings.ai_confidence_threshold, 88);
  assert.equal(setRes.data.settings.payment_time_tolerance_sec, 240);
  assert.equal(setRes.data.settings.key_price, 350);
});

test("24. Admin Overview KPIs, Search/Pagination, Bulk Cancel/Soft-Delete/Restore, & Financial Retention Guard", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  const adminToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;
  await configureTestUpi(env, adminToken, "store@okicici");

  // Generate 3 keys with customerName + verify search & pagination
  for (let i = 1; i <= 3; i++) {
    await api(env, "/api/admin/keys/generate", {
      method: "POST",
      token: adminToken,
      body: { planId: "plan_1d", customerName: `AliceBuyer${i}`, maxDevices: 1, requestId: `kgen-${i}` }
    });
  }
  const pagedKeys = await api(env, "/api/admin/keys?q=AliceBuyer&page=1&pageSize=2", { token: adminToken });
  assert.equal(pagedKeys.status, 200);
  assert.equal(pagedKeys.data.keys.length, 2);
  assert.equal(pagedKeys.data.pagination.total, 3);
  assert.equal(pagedKeys.data.pagination.totalPages, 2);

  // Create 2 payment orders: one settled as Successful, one cancelled
  const oPaid = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_7d", deviceId: "DEV-RET-1", customerRef: "SettledBuyer", paymentMethod: "GPAY", requestId: "ret-1" }
  });
  await api(env, "/api/admin/purchases/confirm", {
    method: "POST",
    token: adminToken,
    body: { orderId: oPaid.data.orderId, upiTxnRef: "UTRRET11223344" }
  });

  const oCanc = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: "DEV-RET-2", customerRef: "CancelledBuyer", paymentMethod: "PAYTM", requestId: "ret-2" }
  });

  // Bulk CANCEL removes pending order from Pending Requests view
  const cancelRes = await api(env, "/api/admin/bulk", {
    method: "POST",
    token: adminToken,
    body: { entityType: "PAYMENTS", action: "CANCEL", ids: [oCanc.data.orderId], reason: "User changed mind" }
  });
  assert.equal(cancelRes.status, 200);
  const reqsView = await api(env, "/api/admin/purchases?view=requests", { token: adminToken });
  assert.equal(reqsView.data.purchases.some(p => p.orderId === oCanc.data.orderId), false);

  // Financial Retention Guard: PERMANENT_DELETE on Successful payment order MUST return 409!
  const blockedPermDel = await api(env, "/api/admin/bulk", {
    method: "POST",
    token: adminToken,
    body: { entityType: "PAYMENTS", action: "PERMANENT_DELETE", ids: [oPaid.data.orderId] }
  });
  assert.equal(blockedPermDel.status, 409);

  // Cancelled order CAN be soft-deleted, restored, and permanently deleted
  await api(env, "/api/admin/bulk", {
    method: "POST",
    token: adminToken,
    body: { entityType: "PAYMENTS", action: "DELETE", ids: [oCanc.data.orderId] }
  });
  const trashPay = await api(env, "/api/admin/deleted-records?status=PAYMENTS", { token: adminToken });
  assert.equal(trashPay.data.records.some(r => r.id === oCanc.data.orderId), true);

  await api(env, "/api/admin/bulk", {
    method: "POST",
    token: adminToken,
    body: { entityType: "PAYMENTS", action: "PERMANENT_DELETE", ids: [oCanc.data.orderId] }
  });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM payment_orders WHERE id=?").get(oCanc.data.orderId).n, 0);

  // Dashboard Overview, Customers, Key Requests & Activity Logs respond with populated KPIs
  const overview = await api(env, "/api/admin/overview", { token: adminToken });
  assert.equal(overview.status, 200);
  assert.ok(overview.data.stats.totalActiveKeys >= 4);
  assert.ok(overview.data.stats.totalCustomers >= 1);
  assert.ok(overview.data.recentActivity.length >= 1);

  const custs = await api(env, "/api/admin/customers", { token: adminToken });
  assert.equal(custs.status, 200);
  assert.ok(custs.data.customers.some(c => c.customerName === "SettledBuyer"));

  const keyReqs = await api(env, "/api/admin/key-requests", { token: adminToken });
  assert.equal(keyReqs.status, 200);
  assert.ok(keyReqs.data.requests.length >= 1);

  const logs = await api(env, "/api/admin/activity-logs", { token: adminToken });
  assert.equal(logs.status, 200);
  assert.ok(logs.data.logs.length >= 1);
});

test("25. Activation Key Enable, Disable, and Reset / Edit Validity preserve key, customer, package, devices & history", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  const adminToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;

  // 1. Generate a key with customer & package, activate on a device
  const gen = await api(env, "/api/admin/keys/generate", {
    method: "POST",
    token: adminToken,
    body: { planId: "plan_7d", maxDevices: 2, customerName: "AliceValidity", requestId: "val-gen-1" }
  });
  assert.equal(gen.status, 200);
  const key = gen.data.key;
  const origExpiryMs = Date.parse(gen.data.expiresAt);

  const act1 = await api(env, "/api/activate", {
    method: "POST",
    body: { key, deviceId: "DEV-VAL-1", deviceName: "Pixel 9" }
  });
  assert.equal(act1.status, 200);
  assert.equal(act1.data.status, "VALID");

  // 2. Temporarily DISABLE key -> blocks activation & verification, preserves device association & expiry
  const disRes = await api(env, "/api/admin/keys/status", {
    method: "POST",
    token: adminToken,
    body: { key, action: "DISABLE", note: "Temporary pause" }
  });
  assert.equal(disRes.status, 200);
  assert.equal(disRes.data.status, "DISABLED");
  assert.equal(disRes.data.disabled, true);

  const actWhileDisabled = await api(env, "/api/activate", {
    method: "POST",
    body: { key, deviceId: "DEV-VAL-1" }
  });
  assert.equal(actWhileDisabled.status, 403);
  assert.equal(actWhileDisabled.data.status, "DISABLED");

  const pubStatusDisabled = await api(env, `/api/keys/status?key=${encodeURIComponent(key)}`);
  assert.equal(pubStatusDisabled.status, 200);
  assert.equal(pubStatusDisabled.data.status, "DISABLED");

  const detailDisabled = await api(env, `/api/admin/keys/detail?key=${encodeURIComponent(key)}`, { token: adminToken });
  assert.equal(detailDisabled.status, 200);
  assert.equal(detailDisabled.data.key.status, "DISABLED");
  assert.equal(detailDisabled.data.devices.length, 1);
  assert.equal(detailDisabled.data.devices[0].device_id, "DEV-VAL-1");

  // 3. Re-ENABLE key -> restores ACTIVE and device still authenticates
  const enRes = await api(env, "/api/admin/keys/status", {
    method: "POST",
    token: adminToken,
    body: { key, action: "ENABLE" }
  });
  assert.equal(enRes.status, 200);
  assert.equal(enRes.data.status, "ACTIVE");
  assert.equal(enRes.data.disabled, false);

  const actReenabled = await api(env, "/api/activate", {
    method: "POST",
    body: { key, deviceId: "DEV-VAL-1" }
  });
  assert.equal(actReenabled.status, 200);
  assert.equal(actReenabled.data.status, "VALID");

  // 4. Add days (+10 days) via /api/admin/keys/validity -> extends expiry & preserves key, customer, package, devices
  const addDaysRes = await api(env, "/api/admin/keys/validity", {
    method: "POST",
    token: adminToken,
    body: { key, mode: "ADD_DAYS", days: 10, note: "Bonus 10 days" }
  });
  assert.equal(addDaysRes.status, 200);
  assert.equal(addDaysRes.data.key, key);
  assert.equal(addDaysRes.data.status, "ACTIVE");
  const afterAddMs = Date.parse(addDaysRes.data.expiresAt);
  assert.ok(Math.abs((afterAddMs - origExpiryMs) - 10 * 86400000) < 2000);

  // 5. Reduce days (-3 days) -> decreases validity cleanly
  const redDaysRes = await api(env, "/api/admin/keys/validity", {
    method: "POST",
    token: adminToken,
    body: { key, mode: "REDUCE_DAYS", days: 3, note: "Correction -3 days" }
  });
  assert.equal(redDaysRes.status, 200);
  assert.equal(redDaysRes.data.status, "ACTIVE");
  const afterReduceMs = Date.parse(redDaysRes.data.expiresAt);
  assert.ok(Math.abs((afterAddMs - afterReduceMs) - 3 * 86400000) < 2000);

  // 6. Set custom past expiry date -> transitions to EXPIRED & blocks /api/activate
  const pastCustomIso = new Date(Date.now() - 3600000).toISOString();
  const customPastRes = await api(env, "/api/admin/keys/validity", {
    method: "POST",
    token: adminToken,
    body: { key, mode: "CUSTOM_DATE", expiresAt: pastCustomIso }
  });
  assert.equal(customPastRes.status, 200);
  assert.equal(customPastRes.data.status, "EXPIRED");

  const actExpired = await api(env, "/api/activate", {
    method: "POST",
    body: { key, deviceId: "DEV-VAL-2" }
  });
  assert.equal(actExpired.status, 403);
  assert.equal(actExpired.data.status, "EXPIRED");

  // 7. Set custom future expiry date -> restores ACTIVE without creating a new key
  const futureCustomIso = new Date(Date.now() + 20 * 86400000).toISOString();
  const customFutureRes = await api(env, "/api/admin/keys/validity", {
    method: "POST",
    token: adminToken,
    body: { key, mode: "CUSTOM_DATE", expiresAt: futureCustomIso }
  });
  assert.equal(customFutureRes.status, 200);
  assert.equal(customFutureRes.data.status, "ACTIVE");
  assert.equal(customFutureRes.data.expiresAt, futureCustomIso);

  const actRestored = await api(env, "/api/activate", {
    method: "POST",
    body: { key, deviceId: "DEV-VAL-1" }
  });
  assert.equal(actRestored.status, 200);
  assert.equal(actRestored.data.status, "VALID");

  // 8. Verify key metadata, device preservation, and history entries
  const detailFinal = await api(env, `/api/admin/keys/detail?key=${encodeURIComponent(key)}`, { token: adminToken });
  assert.equal(detailFinal.status, 200);
  assert.equal(detailFinal.data.key.key_hint, key);
  assert.equal(detailFinal.data.key.customer_name, "AliceValidity");
  assert.equal(detailFinal.data.key.plan_id, "plan_7d");
  assert.equal(detailFinal.data.key.expires_at, futureCustomIso);
  assert.equal(detailFinal.data.devices.length, 1);
  const actions = detailFinal.data.transactions.map(t => t.action_type);
  assert.ok(actions.includes("DISABLE_KEY"));
  assert.ok(actions.includes("ENABLE_KEY"));
  assert.ok(actions.includes("VALIDITY_EDIT"));
  assert.ok(actions.includes("PURCHASE"));

  // 9. Disable an active key, then move its expiry to past while disabled, then re-enable -> must become EXPIRED per existing activation rules
  await api(env, "/api/admin/keys/status", {
    method: "POST",
    token: adminToken,
    body: { key, action: "DISABLE" }
  });
  const updPastWhileDis = await api(env, "/api/admin/keys/validity", {
    method: "POST",
    token: adminToken,
    body: { key, mode: "CUSTOM_DATE", expiresAt: pastCustomIso }
  });
  assert.equal(updPastWhileDis.status, 200);
  assert.equal(updPastWhileDis.data.status, "DISABLED");

  const reEnableExpired = await api(env, "/api/admin/keys/status", {
    method: "POST",
    token: adminToken,
    body: { key, action: "ENABLE" }
  });
  assert.equal(reEnableExpired.status, 200);
  assert.equal(reEnableExpired.data.status, "EXPIRED");

  const blockedAfterReenableExpired = await api(env, "/api/activate", {
    method: "POST",
    body: { key, deviceId: "DEV-VAL-1" }
  });
  assert.equal(blockedAfterReenableExpired.status, 403);
  assert.equal(blockedAfterReenableExpired.data.status, "EXPIRED");

  // 10. UI HTML exposes Enable, Disable, and Reset / Edit Validity controls
  const htmlRes = await worker.fetch(new Request("https://worker.test/"), env);
  const html = await htmlRes.text();
  assert.ok(html.includes("Reset / Edit Validity"));
  assert.ok(html.includes("Add Days (+)"));
  assert.ok(html.includes("Reduce Days (-)"));
  assert.ok(html.includes("Custom Expiry Date"));
  assert.ok(html.includes("Save Validity Changes"));
});

test("26. Centered Main Admin Dashboard UI, Direct Menu Cards, Back to Dashboard, & Subadmin Password Reset", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  const adminToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;

  // 1. HTML serves folder-style dashboard menu cards without hidden collapsible 3.x sidebars or horizontal tables
  const htmlRes = await worker.fetch(new Request("https://worker.test/"), env);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.ok(html.includes("dash-center"));
  assert.ok(html.includes("dash-menu-list"));
  assert.ok(html.includes("dash-menu-card"));
  assert.ok(html.includes("Back to Dashboard"));
  assert.ok(html.includes("vlist"));
  assert.equal(html.includes("adminSidebar"), false);
  assert.equal(html.includes("table-wrap"), false);

  for (const label of [
    "Activation Key Management",
    "Package Management",
    "Payment Management",
    "Application Management",
    "Sub Admin Management",
    "Customer Management",
    "Device Management",
    "Flash Message Management",
    "App Update Management",
    "Activity Logs & Deleted Records",
    "System Settings & App Config",
    "Reset Password",
    "Custom Pricing",
    "In-App OTA Update Configuration",
    "Flash Pop-up Notice Manager"
  ]) {
    assert.ok(html.includes(label), `Missing UI label: ${label}`);
  }

  // 2. Subadmin password reset works end-to-end cleanly
  const createSub = await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "subresetuser", password: "OldPassword123!" }
  });
  assert.equal(createSub.status, 200);
  const subId = createSub.data.id;

  const resetRes = await api(env, "/api/admin/subadmins/password", {
    method: "POST",
    token: adminToken,
    body: { subadminId: subId, password: "NewPassword456!" }
  });
  assert.equal(resetRes.status, 200);

  const oldLogin = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "subresetuser", password: "OldPassword123!" }
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "subresetuser", password: "NewPassword456!" }
  });
  assert.equal(newLogin.status, 200);
  assert.ok(newLogin.data.token);

  // 3. System OTA Update & Flash Notice admin config endpoints respond cleanly
  const updRes = await api(env, "/api/admin/update", {
    method: "POST",
    token: adminToken,
    body: {
      versionCode: 2,
      versionName: "2.0.0",
      downloadUrl: "https://github.com/apumsw1/Ultra-Loader/releases/download/v2.0.0/ultra-loader.apk",
      message: "Bug fixes and improvements",
      forceUpdate: false
    }
  });
  assert.equal(updRes.status, 200);

  const flashRes = await api(env, "/api/admin/flash", {
    method: "POST",
    token: adminToken,
    body: { title: "Notice", message: "Maintenance complete", active: true }
  });
  assert.equal(flashRes.status, 200);
});

test("27. Gemini Interactions API (gemini-helium) Vision OCR Parsing, Real UPI Formats, & Honest Missing-Provider Diagnostic", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  })).data.token;
  await configureTestUpi(env, admToken, "store@okicici");

  // 1. Missing vision provider returns honest diagnostic (not "blurry") and issues ZERO key
  const oNoProv = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_7d", deviceId: "DEV-NOPROV-1", paymentMethod: "PHONEPE", requestId: "noprov-1" }
  });
  const noProvRes = await uploadMultipart(env, {
    orderId: oNoProv.data.orderId,
    deviceId: "DEV-NOPROV-1",
    screenshot: { bytes: makeMinimalPng(800, 1400, 91), name: "shot.png", type: "image/png" }
  });
  assert.equal(noProvRes.status, 422);
  assert.equal(noProvRes.data.verificationResult, "REVIEW REQUIRED");
  assert.equal(noProvRes.data.activationKey, null);
  assert.ok(String(noProvRes.data.verificationReasons[0] || "").includes("vision service is not active"));

  // 2. Gemini Interactions API with PhonePe time-before-date, string amount, wrapped UPI, string "false" flags & 0..1 confidence
  const origFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedBody = null;
  let capturedHeaders = null;
  const now = new Date();
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const hh24 = now.getUTCHours();
  const ampm = hh24 >= 12 ? "pm" : "am";
  const hh12 = hh24 % 12 || 12;
  const phonePeStamp = `${hh12}:${String(now.getUTCMinutes()).padStart(2, "0")} ${ampm} on ${now.getUTCDate()} ${months[now.getUTCMonth()]} ${now.getUTCFullYear()}`;

  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedHeaders = init?.headers || {};
    capturedBody = JSON.parse(String(init?.body || "{}"));
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        status: "PAYMENT SUCCESSFUL",
        amount: "₹200.00",
        receiverUpi: "Store (store@okicici)",
        payerInfo: "Rahul Sharma",
        txnRef: "4192 8374 6599",
        paymentDate: "",
        paymentTime: "",
        confidence: 0.94,
        aiGenerated: "false",
        edited: "false",
        fontAnomaly: "false",
        misalignedText: "false",
        blurry: "false",
        indicators: [],
        rawText: `Transaction Successful\nPaid to Store (store@okicici)\n₹200.00\n${phonePeStamp}\nUTR: 4192 8374 6599`
      })
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    env.GEMINI_API_KEY = "test-key-placeholder";
    const oGem = await api(env, "/api/payments/create", {
      method: "POST",
      body: { packageId: "plan_7d", deviceId: "DEV-GEMINI-1", customerRef: "Rahul", paymentMethod: "PHONEPE", requestId: "gem-1" }
    });
    const gemRes = await uploadMultipart(env, {
      orderId: oGem.data.orderId,
      deviceId: "DEV-GEMINI-1",
      screenshot: { bytes: makeMinimalPng(800, 1400, 92), name: "phonepe_real.png", type: "image/png" }
    });

    assert.equal(capturedUrl, "https://generativelanguage.googleapis.com/v1beta/interactions");
    assert.equal(capturedHeaders["x-goog-api-key"], "test-key-placeholder");
    assert.equal(capturedHeaders["User-Agent"], "aistudio-build");
    assert.equal(capturedBody.model, "gemini-helium");
    assert.equal(capturedBody.store, false);
    assert.equal(capturedBody.response_format?.mime_type, "application/json");

    assert.equal(gemRes.status, 200);
    assert.equal(gemRes.data.paymentStatus, "Pending");
    assert.equal(gemRes.data.verificationResult, "SCREENSHOT_MATCHED");
    assert.equal(gemRes.data.verificationStatus, "PENDING_PROVIDER_CONFIRMATION");
    assert.equal(gemRes.data.bankVerified, false);
    assert.equal(gemRes.data.upiTxnRef, "419283746599");
    assert.equal(gemRes.data.activationKey, null);
    assert.ok(gemRes.data.paymentTrackingId && gemRes.data.paymentTrackingId.startsWith("ULTX-"));
    assert.ok(gemRes.data.verificationConfidence >= 90);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("28. Three-Scenario Isolation: Main Website Registration, Main Admin Management/Approval, & Sub Admin Dashboard Exclusion", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  let deliveredOtp = "";
  env.WHATSAPP_OTP_SENDER = async ({ otpCode }) => {
    deliveredOtp = otpCode;
    return { success: true, messageId: "wamid.test.28" };
  };

  // Admin login
  const admLogin = await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  });
  assert.equal(admLogin.status, 200);
  const admToken = admLogin.data.token;
  await configureTestUpi(env, admToken, "store@okicici");

  // === TEST 1: Main Website Sub Admin Registration ===
  const homeHtmlRes = await worker.fetch(new Request("https://worker.test/"), env);
  assert.equal(homeHtmlRes.status, 200);
  const homeHtml = await homeHtmlRes.text();
  assert.ok(homeHtml.includes('id="openSubadminSignupBtn"'));
  assert.ok(homeHtml.includes('openSubadminSignupModal()'));
  assert.ok(homeHtml.includes("Sub Admin Registration"));

  for (const regRoute of ["/signup", "/register", "/subadmin/signup", "/subadmin/register"]) {
    const res = await worker.fetch(new Request(`https://worker.test${regRoute}`), env);
    assert.equal(res.status, 200, `${regRoute} must remain available on Main Website`);
    const body = await res.text();
    assert.ok(body.includes("openSubadminSignupModal"));
  }

  const pubCfg = await api(env, "/api/public/config");
  assert.equal(pubCfg.status, 200);
  assert.equal(pubCfg.data.ok, true);
  assert.equal(pubCfg.data.upiConfigured, true);
  assert.equal(pubCfg.data.upiId, "store@okicici");
  assert.ok(pubCfg.data.whatsappGroupUrl.includes("chat.whatsapp.com"));
  assert.ok(Array.isArray(pubCfg.data.countries) && pubCfg.data.countries.length > 50);

  const suggestRes = await api(env, "/api/subadmin/username/suggest?firstName=Apurba&dob=2000-07-15");
  assert.equal(suggestRes.status, 200);
  assert.equal(suggestRes.data.suggestedUsername, "APURBA1507");

  const startRes = await api(env, "/api/subadmin/signup/start", {
    method: "POST",
    body: {
      mobileCountryCode: "+91",
      mobileNumber: "9876543210",
      sameAsMobile: true
    }
  });
  assert.equal(startRes.status, 200);
  assert.ok(startRes.data.sessionId);
  assert.ok(/^[0-9]{6}$/.test(deliveredOtp));

  const verifyOtpRes = await api(env, "/api/subadmin/signup/verify-otp", {
    method: "POST",
    body: { sessionId: startRes.data.sessionId, otpCode: deliveredOtp }
  });
  assert.equal(verifyOtpRes.status, 200);
  assert.equal(verifyOtpRes.data.verified, true);

  const completeRes = await api(env, "/api/subadmin/signup/complete", {
    method: "POST",
    body: {
      sessionId: startRes.data.sessionId,
      firstName: "Apurba",
      lastName: "Mandal",
      dateOfBirth: "2000-07-15",
      country: "India",
      location: "Kolkata",
      username: suggestRes.data.suggestedUsername,
      password: "Password123!"
    }
  });
  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.data.ok, true);
  assert.equal(completeRes.data.applicationStatus, "PENDING");
  const appId = completeRes.data.appId;
  const pdfToken = completeRes.data.pdfToken;

  // Applicant can download their official PDF & confirm submission
  const pdfRes = await worker.fetch(new Request(`https://worker.test/api/subadmin/application/pdf?applicationId=${encodeURIComponent(appId)}&token=${encodeURIComponent(pdfToken)}`), env);
  assert.equal(pdfRes.status, 200);
  const pdfText = await pdfRes.text();
  assert.ok(pdfText.startsWith("%PDF-"));
  assert.equal(pdfText.includes("Password123!"), false);

  const confirmRes = await api(env, "/api/subadmin/application/confirm", {
    method: "POST",
    body: { appId, token: pdfToken }
  });
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.data.applicantSubmissionStatus, "CONFIRMED");

  // Pending applicant cannot log in before Main Admin approval (403)
  const pendLogin = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "APURBA1507", password: "Password123!" }
  });
  assert.equal(pendLogin.status, 403);

  // === TEST 2: Main Admin Panel Sub Admin Registration Review + Creation/Management ===
  const appsList = await api(env, "/api/admin/subadmins/applications?status=PENDING", { token: admToken });
  assert.equal(appsList.status, 200);
  assert.ok(appsList.data.applications.some((a) => a.appId === appId && a.applicantSubmissionStatus === "CONFIRMED"));

  const appDetail = await api(env, `/api/admin/subadmins/applications/detail?id=${encodeURIComponent(appId)}`, { token: admToken });
  assert.equal(appDetail.status, 200);
  assert.equal(appDetail.data.application.username, "APURBA1507");

  const adminAppPdf = await worker.fetch(new Request(`https://worker.test/api/admin/subadmins/applications/pdf?applicationId=${encodeURIComponent(appId)}`, {
    headers: { Authorization: `Bearer ${admToken}` }
  }), env);
  assert.equal(adminAppPdf.status, 200);

  const approveApp = await api(env, "/api/admin/subadmins/applications/review", {
    method: "POST",
    token: admToken,
    body: { applicationId: appId, action: "APPROVE", adminNote: "Verified applicant" }
  });
  assert.equal(approveApp.status, 200);
  assert.equal(approveApp.data.approvalStatus, "APPROVED");

  // Main Admin can also manually create, deactivate/reactivate, reset password & delete Sub Admin accounts
  const createDisposable = await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: admToken,
    body: { username: "TEMP_SUB_1", password: "TempPassword1!" }
  });
  assert.equal(createDisposable.status, 200);

  const subList = await api(env, "/api/admin/subadmins", { token: admToken });
  assert.equal(subList.status, 200);
  const tempSub = subList.data.subadmins.find((s) => s.username === "TEMP_SUB_1");
  assert.ok(tempSub);

  const deactivateRes = await api(env, "/api/admin/subadmins/status", {
    method: "POST",
    token: admToken,
    body: { subadminId: tempSub.id, active: false }
  });
  assert.equal(deactivateRes.status, 200);

  const deactLogin = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "TEMP_SUB_1", password: "TempPassword1!" }
  });
  assert.equal(deactLogin.status, 403);

  const reactivateRes = await api(env, "/api/admin/subadmins/status", {
    method: "POST",
    token: admToken,
    body: { subadminId: tempSub.id, active: true }
  });
  assert.equal(reactivateRes.status, 200);

  const resetPwdRes = await api(env, "/api/admin/subadmins/password", {
    method: "POST",
    token: admToken,
    body: { subadminId: tempSub.id, password: "NewTempPassword2!" }
  });
  assert.equal(resetPwdRes.status, 200);

  const tempLoginOk = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "TEMP_SUB_1", password: "NewTempPassword2!" }
  });
  assert.equal(tempLoginOk.status, 200);

  const delTempRes = await api(env, "/api/admin/subadmins/delete", {
    method: "POST",
    token: admToken,
    body: { subadminId: tempSub.id }
  });
  assert.equal(delTempRes.status, 200);

  // === TEST 3: Sub Admin Dashboard Removal & Enforcement ===
  // Approved Sub Admin logs in successfully
  const subLogin = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "APURBA1507", password: "Password123!" }
  });
  assert.equal(subLogin.status, 200);
  const subToken = subLogin.data.token;

  // Sub Admin Dashboard HTML (<section id="subdash">...</section>) MUST NOT contain any Sub Admin Registration option
  const subDashMatch = homeHtml.match(/<section id="subdash"[\s\S]*?<\/section>/);
  assert.ok(subDashMatch, "HTML must include #subdash section");
  const subDashHtml = subDashMatch[0];
  for (const forbiddenInDash of [
    "openSubadminSignupModal",
    "Sub Admin Registration",
    "Sub Admin Signup",
    "REGISTRATION_FORM",
    "SUBADMIN_REGISTRATION"
  ]) {
    assert.equal(subDashHtml.includes(forbiddenInDash), false, `#subdash must NOT contain registration UI token: ${forbiddenInDash}`);
  }

  // Client guard prevents opening signup modal while logged in as Sub Admin
  assert.ok(homeHtml.includes('if(role === "subadmin")'));

  // Authenticated Sub Admin token cannot call signup/registration routes or submit REGISTRATION_FORM (403)
  for (const [subBlockedPath, subMethod, subBody] of [
    ["/api/subadmin/username/suggest?firstName=Test&dob=2000-01-01", "GET", undefined],
    ["/api/subadmin/signup/start", "POST", { mobileCountryCode: "+91", mobileNumber: "9111222333" }],
    ["/api/subadmin/signup/verify-otp", "POST", { sessionId: "S1", otpCode: "123456" }],
    ["/api/subadmin/signup/resend-otp", "POST", { sessionId: "S1" }],
    ["/api/subadmin/signup/complete", "POST", { sessionId: "S1", username: "SUB2", password: "Password123!" }],
    ["/api/subadmin/application/pdf?applicationId=APP-1&token=t", "GET", undefined],
    ["/api/subadmin/application/confirm", "POST", { appId: "APP-1", token: "t" }],
    ["/api/subadmin/forms", "POST", { formType: "REGISTRATION_FORM", subject: "Reg", details: "Sub admin reg form" }]
  ]) {
    const blockedRes = await api(env, subBlockedPath, subBody ? { method: subMethod, token: subToken, body: subBody } : { method: subMethod, token: subToken });
    assert.equal(blockedRes.status, 403, `Subadmin must receive 403 on ${subMethod} ${subBlockedPath}`);
  }

  // Sub Admin token stays isolated from Main Admin routes (401)
  const subAdminDenied = await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: subToken,
    body: { username: "PRIV_ESC", password: "Password123!" }
  });
  assert.equal(subAdminDenied.status, 401);

  const subAppsDenied = await api(env, "/api/admin/subadmins/applications", { token: subToken });
  assert.equal(subAppsDenied.status, 401);

  const dash = await api(env, "/api/subadmin/dashboard", { token: subToken });
  assert.equal(dash.status, 200);
  assert.equal(dash.data.profile.username, "APURBA1507");
  assert.equal(dash.data.paymentConfig.upiId, "store@okicici");
  assert.equal(dash.data.stats.totalKeys, 0);

  // 9. Subadmin submits balance request with multipart PNG upload
  async function postBalanceReq({ amount, utrRef, seed }) {
    const fd = new FormData();
    fd.append("amount", String(amount));
    fd.append("paymentMethod", "PHONEPE");
    if (utrRef) fd.append("utrRef", utrRef);
    const pngBytes = makeMinimalPng(600, 900, seed);
    fd.append("screenshot", new File([pngBytes], `shot_${seed}.png`, { type: "image/png" }));
    const res = await worker.fetch(new Request("https://worker.test/api/subadmin/balance/request", {
      method: "POST",
      headers: { Authorization: `Bearer ${subToken}` },
      body: fd
    }), env);
    return { status: res.status, data: await res.json() };
  }

  const br1 = await postBalanceReq({ amount: 1000, utrRef: "SUBUTR100001", seed: 11 });
  assert.equal(br1.status, 200);
  assert.equal(br1.data.status, "PENDING");
  const reqId1 = br1.data.balanceRequestId;

  // Duplicate UTR rejected even with formatting differences (409)
  const dupUtr = await postBalanceReq({ amount: 1000, utrRef: " sub utr-100001 ", seed: 12 });
  assert.equal(dupUtr.status, 409);

  // Duplicate screenshot SHA-256 with distinct UTR -> accepted as PENDING with fraud warning for Admin review
  const dupShot = await postBalanceReq({ amount: 1000, utrRef: "SUBUTR100002", seed: 11 });
  assert.equal(dupShot.status, 200);
  assert.equal(dupShot.data.status, "PENDING");
  assert.equal(dupShot.data.duplicateScreenshotWarning, true);
  assert.ok(Array.isArray(dupShot.data.matchedScreenshotRefs) && dupShot.data.matchedScreenshotRefs.includes(reqId1));

  const adminBalList = await api(env, "/api/admin/subadmins/balance-requests", { token: admToken });
  assert.equal(adminBalList.status, 200);
  const flaggedReq = adminBalList.data.balanceRequests.find((r) => r.id === dupShot.data.balanceRequestId);
  assert.ok(flaggedReq);
  assert.equal(flaggedReq.duplicateScreenshotWarning, true);
  assert.ok(flaggedReq.matchedScreenshotRefs.includes(reqId1));

  // Admin can fetch screenshot and see duplicate warning metadata
  const shotView = await api(env, `/api/admin/subadmins/balance-requests/screenshot?requestId=${encodeURIComponent(dupShot.data.balanceRequestId)}`, {
    token: admToken
  });
  assert.equal(shotView.status, 200);
  assert.ok(shotView.data.screenshot.dataUrl.startsWith("data:image/png;base64,"));
  assert.equal(shotView.data.screenshot.duplicateScreenshotWarning, true);
  assert.ok(shotView.data.screenshot.matchedScreenshotRefs.includes(reqId1));

  // 10. Admin APPROVE credits exactly once + creates wallet transaction 'balance_request_approved'
  const appBal1 = await api(env, "/api/admin/subadmins/balance-requests/review", {
    method: "POST",
    token: admToken,
    body: { requestId: reqId1, action: "APPROVE", adminNote: "Verified in bank" }
  });
  assert.equal(appBal1.status, 200);
  assert.equal(appBal1.data.newBalance, 1000);

  // Second APPROVE blocked (409), balance unchanged
  const appBal1Again = await api(env, "/api/admin/subadmins/balance-requests/review", {
    method: "POST",
    token: admToken,
    body: { requestId: reqId1, action: "APPROVE" }
  });
  assert.equal(appBal1Again.status, 409);

  const txAfterApprove = await api(env, "/api/subadmin/wallet/transactions", { token: subToken });
  assert.equal(txAfterApprove.status, 200);
  assert.equal(txAfterApprove.data.transactions.length, 1);
  assert.equal(txAfterApprove.data.transactions[0].type, "balance_request_approved");
  assert.equal(txAfterApprove.data.transactions[0].amount, 1000);

  // Rejecting a second request leaves balance unchanged
  const br2 = await postBalanceReq({ amount: 500, utrRef: "SUBUTR100003", seed: 13 });
  assert.equal(br2.status, 200);
  const rejBal2 = await api(env, "/api/admin/subadmins/balance-requests/review", {
    method: "POST",
    token: admToken,
    body: { requestId: br2.data.balanceRequestId, action: "REJECT", adminNote: "Not received" }
  });
  assert.equal(rejBal2.status, 200);
  assert.equal(rejBal2.data.status, "REJECTED");

  const meAfter = await api(env, "/api/subadmin/me", { token: subToken });
  assert.equal(meAfter.data.balance, 1000);

  // 11. Generate key succeeds with sufficient balance and fails when insufficient
  const genOk = await api(env, "/api/subadmin/keys/generate", {
    method: "POST",
    token: subToken,
    body: { requestId: "sub-key-1", planId: "plan_7d" }
  });
  assert.equal(genOk.status, 200);
  assert.ok(genOk.data.key.startsWith("UL-"));

  // 12. Admin updates Server Domain settings & public config reflects it
  const saveDomain = await api(env, "/api/admin/settings/server-domain", {
    method: "POST",
    token: admToken,
    body: {
      serverDomain: "https://ultra-loader.ultraloader.workers.dev",
      buyPageUrl: "https://ultra-loader.ultraloader.workers.dev",
      ownerUpiId: "store@okicici"
    }
  });
  assert.equal(saveDomain.status, 200);
  assert.equal(saveDomain.data.serverDomain, "https://ultra-loader.ultraloader.workers.dev");

  // 13. Suspend blocks login (403), reactivate restores login (200), history captures attempts
  const subRow = sqlite.prepare("SELECT id FROM subadmins WHERE username='APURBA1507'").get();
  const susp = await api(env, "/api/admin/subadmins/suspend", {
    method: "POST",
    token: admToken,
    body: { subadminId: subRow.id, suspend: true }
  });
  assert.equal(susp.status, 200);

  const blockedLogin = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "APURBA1507", password: "Password123!" }
  });
  assert.equal(blockedLogin.status, 403);

  const react = await api(env, "/api/admin/subadmins/suspend", {
    method: "POST",
    token: admToken,
    body: { subadminId: subRow.id, suspend: false }
  });
  assert.equal(react.status, 200);

  const hist = await api(env, "/api/admin/subadmins/login-history", { token: admToken });
  assert.equal(hist.status, 200);
  const statuses = hist.data.loginHistory.map((h) => h.status);
  assert.ok(statuses.includes("BLOCKED_PENDING"));
  assert.ok(statuses.includes("SUCCESS"));
  assert.ok(statuses.includes("BLOCKED_SUSPENDED"));
});

test("29. AI Vision Service (Gemini generateContent fallback, Workers AI fallback, Re-verify Queued Screenshot, & Settlement-to-Key E2E)", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  env.PAYMENT_WEBHOOK_SECRET = "webhook-test-secret-29";
  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;
  await configureTestUpi(env, admToken, "store@okicici");

  // 1. Health & System settings initially show aiVision.active === false when no provider is configured
  const h0 = await api(env, "/api/health");
  assert.equal(h0.status, 200);
  assert.equal(h0.data.aiVision.active, false);
  assert.equal(h0.data.aiVision.primaryProvider, "NONE");

  // 2. Upload while AI Vision is inactive -> retained in manual review queue (REVIEW REQUIRED, Pending Review, ZERO key)
  const queuedOrder = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_7d", deviceId: "DEV-REVERIFY-1", customerRef: "QueuedUser", paymentMethod: "GPAY", requestId: "rev-q-1" }
  });
  const qUpload = await uploadMultipart(env, {
    orderId: queuedOrder.data.orderId,
    deviceId: "DEV-REVERIFY-1",
    screenshot: { bytes: makeMinimalPng(800, 1400, 101), name: "queued.png", type: "image/png" }
  });
  assert.equal(qUpload.status, 422);
  assert.equal(qUpload.data.verificationResult, "REVIEW REQUIRED");
  assert.equal(qUpload.data.paymentStatus, "Pending Review");
  assert.equal(qUpload.data.activationKey, null);

  // 3. Activate Workers AI binding -> health reports active (@cf/moondream/moondream3.1-9B-A2B), and Admin re-verifies -> SCREENSHOT_MATCHED (awaiting settlement), then Admin approves -> key
  const nowIso = new Date().toISOString();
  env.AI = {
    async run(model, input) {
      assert.equal(model, "@cf/moondream/moondream3.1-9B-A2B");
      assert.equal(input.task, "query");
      assert.ok(String(input.image || "").startsWith("data:image/png;base64,"));
      assert.ok(String(input.question || "").includes("store@okicici"));
      assert.equal(input.reasoning, false);
      return {
        success: true,
        errors: [],
        result: {
          answer: JSON.stringify({
            status: "SUCCESS",
            amount: 200,
            receiverUpi: "store@okicici",
            payerInfo: "Queued User",
            txnRef: "419900112233",
            paymentDate: nowIso.slice(0, 10),
            paymentTime: nowIso.slice(11, 19) + "Z",
            assessment: "GENUINE",
            genuine: true,
            suspicious: false,
            incomplete: false,
            unreadable: false,
            unrelated: false,
            confidence: 95,
            aiGenerated: false,
            edited: false,
            fontAnomaly: false,
            misalignedText: false,
            blurry: false,
            indicators: [],
            rawText: `Google Pay Payment Successful\nPaid ₹200.00 to store@okicici\nUPI transaction ID: 419900112233\n${nowIso}`
          })
        }
      };
    }
  };

  const hWorkers = await api(env, "/api/health");
  assert.equal(hWorkers.data.aiVision.active, true);
  assert.equal(hWorkers.data.aiVision.primaryProvider, "WORKERS_AI");
  assert.equal(hWorkers.data.aiVision.workersAiModel, "@cf/moondream/moondream3.1-9B-A2B");

  const reverifyRes = await api(env, "/api/admin/purchases/reverify", {
    method: "POST",
    token: admToken,
    body: { orderId: queuedOrder.data.orderId }
  });
  assert.equal(reverifyRes.status, 200);
  assert.equal(reverifyRes.data.ok, true);
  assert.equal(reverifyRes.data.verificationResult, "SCREENSHOT_MATCHED");
  assert.equal(reverifyRes.data.activationKey, null);

  // 4. When Workers AI is not bound, optional Gemini API with /interactions returning 404 cleanly falls back to gemini-2.5-flash:generateContent -> matches screenshot, then webhook issues key
  const savedAiBinding = env.AI;
  delete env.AI;
  const origFetch = globalThis.fetch;
  const calledUrls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    calledUrls.push(u);
    if (u.includes("/interactions")) {
      return new Response(JSON.stringify({ error: { code: 404, message: "Not found" } }), { status: 404 });
    }
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              status: "SUCCESS",
              amount: 50,
              receiverUpi: "store@okicici",
              payerInfo: "Ananya Sen",
              txnRef: "528877665544",
              paymentDate: nowIso.slice(0, 10),
              paymentTime: nowIso.slice(11, 19) + "Z",
              confidence: 96,
              aiGenerated: false,
              edited: false,
              fontAnomaly: false,
              misalignedText: false,
              blurry: false,
              indicators: [],
              rawText: `PhonePe Payment Successful\nPaid ₹50.00 to Store (store@okicici)\nUTR: 528877665544\n${nowIso}`
            })
          }]
        }
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    env.GEMINI_API_KEY = "test-gemini-key";
    const sysCfg = await api(env, "/api/admin/settings/system", { token: admToken });
    assert.equal(sysCfg.status, 200);
    assert.equal(sysCfg.data.aiVision.active, true);
    assert.equal(sysCfg.data.aiVision.primaryProvider, "GEMINI_VISION");

    const ordGem = await api(env, "/api/payments/create", {
      method: "POST",
      body: { packageId: "plan_1d", deviceId: "DEV-GC-FALLBACK-1", paymentMethod: "PHONEPE", requestId: "gc-fb-1" }
    });
    const upGem = await uploadMultipart(env, {
      orderId: ordGem.data.orderId,
      deviceId: "DEV-GC-FALLBACK-1",
      screenshot: { bytes: makeMinimalPng(800, 1400, 102), name: "gcfb.png", type: "image/png" }
    });
    assert.equal(upGem.status, 200);
    assert.equal(upGem.data.paymentStatus, "Pending");
    assert.equal(upGem.data.verificationResult, "SCREENSHOT_MATCHED");
    assert.equal(upGem.data.upiTxnRef, "528877665544");
    assert.equal(upGem.data.activationKey, null);
    assert.ok(calledUrls.some(u => u.includes("models/gemini-2.5-flash:generateContent")));

    // Signed webhook settles Gemini-matched order and issues ACTIVE key
    const whBody = JSON.stringify({
      eventId: "ev-gem-29",
      event: "payment.captured",
      orderId: ordGem.data.orderId,
      providerReference: "PG-GEM-29",
      amount: 50,
      upiId: "store@okicici",
      utr: "528877665544"
    });
    const whSig = await signWebhook(env.PAYMENT_WEBHOOK_SECRET, whBody);
    const whOk = await worker.fetch(new Request("https://worker.test/api/payments/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Webhook-Signature": whSig },
      body: whBody
    }), env);
    assert.equal(whOk.status, 200);
    const whJson = await whOk.json();
    assert.ok(whJson.activationKey && whJson.activationKey.startsWith("UL-"));

    // Activate generated key immediately in /api/activate
    const actGem = await api(env, "/api/activate", {
      method: "POST",
      body: { key: whJson.activationKey, deviceId: "DEV-GC-FALLBACK-1", deviceName: "Pixel 9" }
    });
    assert.equal(actGem.status, 200);
    assert.equal(actGem.data.status, "VALID");

    // 5. Duplicate UTR reuse with different image is rejected (409) and issues ZERO key
    const ordDupUtr = await api(env, "/api/payments/create", {
      method: "POST",
      body: { packageId: "plan_1d", deviceId: "DEV-GC-FALLBACK-2", paymentMethod: "GPAY", requestId: "gc-dup-1" }
    });
    const dupUtrRes = await uploadMultipart(env, {
      orderId: ordDupUtr.data.orderId,
      deviceId: "DEV-GC-FALLBACK-2",
      screenshot: { bytes: makeMinimalPng(800, 1400, 103), name: "dup_utr.png", type: "image/png" }
    });
    assert.equal(dupUtrRes.status, 409);
    assert.equal(dupUtrRes.data.paymentStatus, "Rejected");
    assert.equal(dupUtrRes.data.activationKey, null);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 6. When Workers AI is attached alongside optional Gemini, Workers AI is PRIMARY and succeeds without calling Gemini
  let geminiFetchCount = 0;
  globalThis.fetch = async () => {
    geminiFetchCount++;
    return new Response("Should not be called when Workers AI is active", { status: 500 });
  };
  try {
    env.AI = savedAiBinding || {
      async run() {
        return {
          response: {
            status: "SUCCESS",
            amount: 50,
            receiverUpi: "store@okicici",
            payerInfo: "Primary Workers AI User",
            txnRef: "639988776655",
            paymentDate: nowIso.slice(0, 10),
            paymentTime: nowIso.slice(11, 19) + "Z",
            confidence: 93,
            aiGenerated: false,
            edited: false,
            blurry: false,
            rawText: `Payment Successful ₹50.00 to store@okicici UTR: 639988776655 ${nowIso}`
          }
        };
      }
    };
    const sysCfgPrimary = await api(env, "/api/admin/settings/system", { token: admToken });
    assert.equal(sysCfgPrimary.status, 200);
    assert.equal(sysCfgPrimary.data.aiVision.primaryProvider, "WORKERS_AI");

    const ordWaiPri = await api(env, "/api/payments/create", {
      method: "POST",
      body: { packageId: "plan_1d", deviceId: "DEV-WAI-FB-1", paymentMethod: "PAYTM", requestId: "wai-fb-1" }
    });
    env.AI = {
      async run() {
        return {
          answer: JSON.stringify({
            status: "SUCCESS",
            amount: 50,
            receiverUpi: "store@okicici",
            payerInfo: "Primary Workers AI User",
            txnRef: "639988776655",
            paymentDate: nowIso.slice(0, 10),
            paymentTime: nowIso.slice(11, 19) + "Z",
            confidence: 93,
            aiGenerated: false,
            edited: false,
            blurry: false,
            rawText: `Payment Successful ₹50.00 to store@okicici UTR: 639988776655 ${nowIso}`
          })
        };
      }
    };
    const upWaiPri = await uploadMultipart(env, {
      orderId: ordWaiPri.data.orderId,
      deviceId: "DEV-WAI-FB-1",
      screenshot: { bytes: makeMinimalPng(800, 1400, 104), name: "waipri.png", type: "image/png" }
    });
    assert.equal(upWaiPri.status, 200);
    assert.equal(upWaiPri.data.paymentStatus, "Pending");
    assert.equal(upWaiPri.data.verificationResult, "SCREENSHOT_MATCHED");
    assert.ok(upWaiPri.data.paymentTrackingId && upWaiPri.data.paymentTrackingId.startsWith("ULTX-"));
    assert.equal(upWaiPri.data.activationKey, null);
    assert.equal(geminiFetchCount, 0, "Workers AI is primary so Gemini must not be invoked when Workers AI is active");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("30. Safe D1 Migration on Populated Legacy UNIQUE(sha256_hash) Database Preserves All Records", async () => {
  const sqlite = new DatabaseSync(":memory:");
  // Seed legacy schema BEFORE init() with strict UNIQUE on payment_screenshots.sha256_hash and old ?s=sh WA URL
  sqlite.exec(`
    CREATE TABLE ul_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL);
    CREATE TABLE payment_screenshots (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      sha256_hash TEXT NOT NULL UNIQUE,
      image_data TEXT NOT NULL,
      uploaded_at TEXT NOT NULL
    );
  `);
  const legacyPng = makeMinimalPng(600, 900, 205);
  const legacyHash = await (async () => {
    const dig = await crypto.subtle.digest("SHA-256", legacyPng);
    return Array.from(new Uint8Array(dig)).map((b) => b.toString(16).padStart(2, "0")).join("");
  })();
  sqlite.prepare(`
    INSERT INTO payment_screenshots(id, order_id, mime_type, byte_size, width, height, sha256_hash, image_data, uploaded_at)
    VALUES('SHOT-LEGACY-1', 'ORD-LEGACY-1', 'image/png', ?, 600, 900, ?, 'LEGACY_B64_DATA', '2026-01-01T00:00:00.000Z')
  `).run(legacyPng.length, legacyHash);
  sqlite.prepare(`
    INSERT INTO ul_settings(setting_key, setting_value)
    VALUES('subadmin_whatsapp_group_url', 'https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=sh&p=a&iam=2')
  `).run();

  const env = makeEnv(sqlite);
  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;
  await configureTestUpi(env, admToken, "store@okicici");
  env.SCREENSHOT_ANALYZER = async () => `Payment Successful ₹50.00 to store@okicici UTR: 998877665544 ${new Date().toISOString()}`;

  // Trigger init(db) + check migrated WhatsApp URL
  const pubCfg = await api(env, "/api/public/config");
  assert.equal(pubCfg.status, 200);
  assert.equal(pubCfg.data.whatsappGroupUrl, "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2");

  // Legacy screenshot row is intact with exact original data
  const preserved = sqlite.prepare("SELECT * FROM payment_screenshots WHERE id='SHOT-LEGACY-1'").get();
  assert.ok(preserved);
  assert.equal(preserved.order_id, "ORD-LEGACY-1");
  assert.equal(preserved.image_data, "LEGACY_B64_DATA");

  // sha256_hash is no longer uniquely constrained, while order_id still is
  const indexes = sqlite.prepare("PRAGMA index_list('payment_screenshots')").all();
  for (const idx of indexes) {
    if (Number(idx.unique) === 1) {
      const cols = sqlite.prepare(`PRAGMA index_info('${idx.name}')`).all().map((c) => c.name);
      assert.ok(!cols.includes("sha256_hash"), "sha256_hash must not remain in a UNIQUE index");
    }
  }
  assert.ok(indexes.some((idx) => idx.name === "idx_payment_screenshots_sha256"));

  // Uploading a second order with the exact same image bytes succeeds without throwing UNIQUE constraint error
  const ord2 = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: "DEV-MIG-2", paymentMethod: "PHONEPE", requestId: "mig-2" }
  });
  const up2 = await uploadMultipart(env, {
    orderId: ord2.data.orderId,
    deviceId: "DEV-MIG-2",
    screenshot: { bytes: legacyPng, name: "mig2.png", type: "image/png" }
  });
  assert.equal(up2.status, 422);
  assert.equal(up2.data.paymentStatus, "Pending Review");
  assert.equal(up2.data.duplicateScreenshotWarning, true);
  assert.ok(up2.data.duplicateScreenshotOrders.includes("ORD-LEGACY-1"));

  // Both legacy and new rows exist in payment_screenshots
  const countRow = sqlite.prepare("SELECT COUNT(*) AS c FROM payment_screenshots WHERE sha256_hash=?").get(legacyHash);
  assert.equal(Number(countRow.c), 2);
});

test("31. Public HTML, WhatsApp Group Configurable Setting, & Support Links Verification", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);

  const htmlRes = await worker.fetch(new Request("https://worker.test/"), env);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.ok(html.includes("https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2"));
  assert.ok(html.includes("SUPPORT / JOIN WHATSAPP GROUP"));
  assert.ok(html.includes("DUPLICATE IMAGE WARNING"));
  assert.ok(!html.includes("t.me/ultraloader"));
  assert.ok(!html.includes("?s=sh&p=a&iam=2"));

  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;

  const customWaUrl = "https://chat.whatsapp.com/CustomGroupInvite12345";
  const saveWa = await api(env, "/api/admin/settings/whatsapp-group", {
    method: "POST",
    token: admToken,
    body: { whatsappGroupUrl: customWaUrl }
  });
  assert.equal(saveWa.status, 200);
  assert.equal(saveWa.data.whatsappGroupUrl, customWaUrl);

  const cfgAfter = await api(env, "/api/public/config");
  assert.equal(cfgAfter.status, 200);
  assert.equal(cfgAfter.data.whatsappGroupUrl, customWaUrl);
});

test("32. Cloudflare Workers AI (@cf/moondream/moondream3.1-9B-A2B): All Verification, Security, Error Handling & Review Queue Flows", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  env.WORKERS_AI_TIMEOUT_MS = "80";

  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;
  await configureTestUpi(env, admToken, "store@okicici");

  const calledModels = [];
  let aiBehavior = null;
  env.AI = {
    async run(model, input) {
      calledModels.push(model);
      return await aiBehavior(model, input);
    }
  };

  // Helper to create an order + upload a PNG screenshot
  const submitShot = async (suffix, pkgId = "plan_1d") => {
    const ord = await api(env, "/api/payments/create", {
      method: "POST",
      body: {
        packageId: pkgId,
        deviceId: `DEV-MD-${suffix}`,
        customerRef: `User ${suffix}`,
        paymentMethod: "PHONEPE",
        requestId: `req-md-${suffix}`
      }
    });
    assert.equal(ord.status, 200);
    const up = await uploadMultipart(env, {
      orderId: ord.data.orderId,
      deviceId: `DEV-MD-${suffix}`,
      screenshot: { bytes: makeMinimalPng(800, 1400, suffix.charCodeAt(0) + suffix.length), name: `shot_${suffix}.png`, type: "image/png" }
    });
    return { ord: ord.data, up };
  };

  const nowIso = new Date().toISOString();

  // 1. Valid payment screenshot via Moondream -> SCREENSHOT_MATCHED (awaiting settlement/admin confirmation, ZERO auto key)
  aiBehavior = async (model, input) => {
    assert.equal(model, "@cf/moondream/moondream3.1-9B-A2B");
    assert.equal(input.task, "query");
    assert.ok(input.image.startsWith("data:image/png;base64,"));
    assert.equal(input.stream, false);
    return {
      answer: JSON.stringify({
        status: "SUCCESS",
        amount: 50,
        receiverUpi: "store@okicici",
        receiverName: "Verified Merchant",
        payerInfo: "Rahul Kumar / rahul@okaxis",
        txnRef: "711122223331",
        paymentDate: nowIso.slice(0, 10),
        paymentTime: nowIso.slice(11, 19) + "Z",
        assessment: "GENUINE",
        genuine: true,
        suspicious: false,
        incomplete: false,
        unreadable: false,
        unrelated: false,
        confidence: 96,
        aiGenerated: false,
        edited: false,
        fontAnomaly: false,
        misalignedText: false,
        blurry: false,
        indicators: [],
        rawText: `PhonePe Paid ₹50.00 to store@okicici from Rahul Kumar UTR 711122223331 ${nowIso}`
      })
    };
  };

  const case1 = await submitShot("VALID1");
  assert.equal(case1.up.status, 200);
  assert.equal(case1.up.data.paymentStatus, "Pending");
  assert.equal(case1.up.data.verificationResult, "SCREENSHOT_MATCHED");
  assert.equal(case1.up.data.activationKey, null);
  assert.ok(case1.up.data.paymentTrackingId && case1.up.data.paymentTrackingId.startsWith("ULTX-"));

  // 2a. Invalid / unrelated screenshot (even if someone tries genuine/status tricks) -> Rejected, ZERO key
  aiBehavior = async () => ({
    result: {
      answer: JSON.stringify({
        status: "UNKNOWN",
        amount: 0,
        receiverUpi: "",
        payerInfo: "",
        txnRef: "",
        paymentDate: "",
        paymentTime: "",
        assessment: "UNRELATED",
        genuine: false,
        suspicious: false,
        incomplete: false,
        unreadable: false,
        unrelated: true,
        confidence: 90,
        aiGenerated: false,
        edited: false,
        blurry: false,
        indicators: ["Not a UPI payment screenshot"],
        rawText: "Landscape mountain wallpaper photo"
      })
    }
  });
  const case2 = await submitShot("UNREL2");
  assert.equal(case2.up.status, 422);
  assert.equal(case2.up.data.paymentStatus, "Rejected");
  assert.equal(case2.up.data.verificationResult, "REJECTED");
  assert.equal(case2.up.data.activationKey, null);

  // 2b. Positive AI status ("SUCCESS", genuine: true) with WRONG amount / WRONG UPI MUST NOT auto-approve!
  aiBehavior = async () => ({
    answer: JSON.stringify({
      status: "SUCCESS",
      amount: 10, // mismatch for plan_1d (50)
      receiverUpi: "store@okicici",
      payerInfo: "Fake Amount User",
      txnRef: "711122223332",
      paymentDate: nowIso.slice(0, 10),
      paymentTime: nowIso.slice(11, 19) + "Z",
      assessment: "GENUINE",
      genuine: true,
      confidence: 99,
      rawText: `Paid ₹10.00 to store@okicici UTR 711122223332 ${nowIso}`
    })
  });
  const case2b = await submitShot("BADAMT2");
  assert.equal(case2b.up.status, 422);
  assert.equal(case2b.up.data.paymentStatus, "Rejected");
  assert.equal(case2b.up.data.activationKey, null);

  // 3a. Unreadable screenshot -> Pending Review, ZERO key
  aiBehavior = async () => ({
    answer: JSON.stringify({
      status: "UNKNOWN",
      amount: 0,
      receiverUpi: "",
      txnRef: "",
      paymentDate: "",
      paymentTime: "",
      assessment: "UNREADABLE",
      genuine: true,
      unreadable: true,
      blurry: true,
      confidence: 20,
      indicators: ["Image heavily blurred"],
      rawText: ""
    })
  });
  const case3a = await submitShot("UNREAD3");
  assert.equal(case3a.up.status, 422);
  assert.equal(case3a.up.data.paymentStatus, "Pending Review");
  assert.equal(case3a.up.data.verificationResult, "REVIEW REQUIRED");
  assert.equal(case3a.up.data.activationKey, null);

  // 3b. Suspicious screenshot (even with matching fields + SUCCESS) -> MUST go to Pending Review, ZERO key
  aiBehavior = async () => ({
    answer: JSON.stringify({
      status: "SUCCESS",
      amount: 50,
      receiverUpi: "store@okicici",
      payerInfo: "Suspect User",
      txnRef: "711122223333",
      paymentDate: nowIso.slice(0, 10),
      paymentTime: nowIso.slice(11, 19) + "Z",
      assessment: "SUSPICIOUS",
      genuine: false,
      suspicious: true,
      confidence: 88,
      indicators: ["Unusual status badge shading"],
      rawText: `Paid ₹50.00 to store@okicici UTR 711122223333 ${nowIso}`
    })
  });
  const case3b = await submitShot("SUSP3");
  assert.equal(case3b.up.status, 422);
  assert.equal(case3b.up.data.paymentStatus, "Pending Review");
  assert.equal(case3b.up.data.verificationResult, "REVIEW REQUIRED");
  assert.equal(case3b.up.data.activationKey, null);

  // 4. Duplicate UTR -> 409 Rejected, ZERO key
  aiBehavior = async () => ({
    answer: JSON.stringify({
      status: "SUCCESS",
      amount: 50,
      receiverUpi: "store@okicici",
      payerInfo: "Dup UTR User",
      txnRef: "7111-2222 3331", // normalized duplicate of VALID1's 711122223331
      paymentDate: nowIso.slice(0, 10),
      paymentTime: nowIso.slice(11, 19) + "Z",
      genuine: true,
      confidence: 95,
      rawText: `Paid ₹50.00 to store@okicici UTR 7111-2222 3331 ${nowIso}`
    })
  });
  const case4 = await submitShot("DUPUTR4");
  assert.equal(case4.up.status, 409);
  assert.equal(case4.up.data.paymentStatus, "Rejected");
  assert.equal(case4.up.data.activationKey, null);

  // 5a. Cloudflare error 5028 (model unavailable/deprecated) -> saved & queued to Pending Review + logged without secrets, NO fallback to llava/text model
  aiBehavior = async () => ({
    success: false,
    errors: [{ code: 5028, message: "Model deprecated or unavailable (Bearer secretTokenABC123)" }]
  });
  const case5a = await submitShot("ERR5028");
  assert.equal(case5a.up.status, 422);
  assert.equal(case5a.up.data.paymentStatus, "Pending Review");
  assert.equal(case5a.up.data.verificationResult, "REVIEW REQUIRED");
  assert.equal(case5a.up.data.activationKey, null);
  const shot5a = sqlite.prepare("SELECT * FROM payment_screenshots WHERE order_id=?").get(case5a.ord.orderId);
  assert.ok(shot5a && shot5a.image_data, "Screenshot must be retained when AI service returns 5028");

  // 5b. Cloudflare 5000-series service error -> Pending Review + logged
  aiBehavior = async () => {
    const err = new Error("Workers AI internal error 5006 AIzaLeakSecret9999999");
    err.code = 5006;
    throw err;
  };
  const case5b = await submitShot("ERR5006");
  assert.equal(case5b.up.status, 422);
  assert.equal(case5b.up.data.paymentStatus, "Pending Review");
  assert.equal(case5b.up.data.activationKey, null);

  // 5c. Workers AI timeout -> Pending Review + WORKERS_AI_TIMEOUT logged
  aiBehavior = async () => new Promise((resolve) => setTimeout(() => resolve({ answer: "too late" }), 200));
  const case5c = await submitShot("TIMEOUT5");
  assert.equal(case5c.up.status, 422);
  assert.equal(case5c.up.data.paymentStatus, "Pending Review");
  assert.equal(case5c.up.data.activationKey, null);

  // 6. Malformed & empty AI responses -> Pending Review, ZERO key, logged cleanly
  aiBehavior = async () => ({ answer: "{not_valid_json: [broken" });
  const case6a = await submitShot("MALFORM6");
  assert.equal(case6a.up.status, 422);
  assert.equal(case6a.up.data.paymentStatus, "Pending Review");
  assert.equal(case6a.up.data.activationKey, null);

  aiBehavior = async () => ({ answer: "   " });
  const case6b = await submitShot("EMPTY6");
  assert.equal(case6b.up.status, 422);
  assert.equal(case6b.up.data.paymentStatus, "Pending Review");
  assert.equal(case6b.up.data.activationKey, null);

  // 7. Pending Review -> Admin manual approval generates ACTIVE activation key cleanly
  const manualApprove = await api(env, "/api/admin/purchases/decision", {
    method: "POST",
    token: admToken,
    body: { orderId: case5a.ord.orderId, action: "APPROVE", upiTxnRef: "998811223344", reason: "Verified manually in bank statement" }
  });
  assert.equal(manualApprove.status, 200);
  assert.equal(manualApprove.data.ok, true);
  assert.ok(manualApprove.data.key.startsWith("UL-"));
  assert.equal(manualApprove.data.purchase.paymentStatus, "Successful");

  // 8. Admin Logs show sanitized diagnostics for 5028/5006/timeout/malformed WITHOUT secrets, and NEVER invoked llava
  assert.ok(calledModels.every(m => !String(m).includes("llava")), "Deprecated llava model must never be called");
  const adminLogs = sqlite.prepare("SELECT action, summary, details_json FROM admin_activity_logs ORDER BY id DESC LIMIT 30").all();
  const actionsSet = new Set(adminLogs.map(r => r.action));
  assert.ok(actionsSet.has("WORKERS_AI_MODEL_5028_UNAVAILABLE"));
  assert.ok(actionsSet.has("WORKERS_AI_SERVICE_5XXX"));
  assert.ok(actionsSet.has("WORKERS_AI_TIMEOUT"));
  assert.ok(actionsSet.has("WORKERS_AI_MALFORMED_RESPONSE"));
  const serializedLogs = JSON.stringify(adminLogs);
  assert.ok(!serializedLogs.includes("secretTokenABC123"), "Secrets/Bearer tokens must be redacted from admin logs");
  assert.ok(!serializedLogs.includes("AIzaLeakSecret9999999"), "API keys must be redacted from admin logs");

  // System settings blocks deprecated llava & text-only models, and /api/admin/settings/ai-check checks live catalog
  const badSaveLlava = await api(env, "/api/admin/settings/system", {
    method: "POST",
    token: admToken,
    body: { aiConfidenceThreshold: 75, paymentTimeToleranceSec: 120, keyPrice: 200, workersAiModel: "@cf/llava-hf/llava-1.5-7b-hf" }
  });
  assert.equal(badSaveLlava.status, 400);

  const badSaveTextOnly = await api(env, "/api/admin/settings/system", {
    method: "POST",
    token: admToken,
    body: { aiConfidenceThreshold: 75, paymentTimeToleranceSec: 120, keyPrice: 200, workersAiModel: "@cf/meta/llama-3.1-8b-instruct" }
  });
  assert.equal(badSaveTextOnly.status, 400);

  aiBehavior = async () => ({ answer: "OK" });
  const checkOk = await api(env, "/api/admin/settings/ai-check", {
    method: "POST",
    token: admToken,
    body: { workersAiModel: "@cf/moondream/moondream3.1-9B-A2B" }
  });
  assert.equal(checkOk.status, 200);
  assert.equal(checkOk.data.available, true);
  assert.equal(checkOk.data.model, "@cf/moondream/moondream3.1-9B-A2B");

  aiBehavior = async () => ({ success: false, errors: [{ code: 5028, message: "Model unavailable in account" }] });
  const check5028 = await api(env, "/api/admin/settings/ai-check", {
    method: "POST",
    token: admToken,
    body: { workersAiModel: "@cf/moondream/moondream3.1-9B-A2B" }
  });
  assert.equal(check5028.status, 422);
  assert.equal(check5028.data.available, false);
  assert.equal(check5028.data.cfCode, 5028);
});

test("33. Payment Management UPI ID Centralization & Sub Admin Forms Submenu E2E Lifecycle", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  const nowIso = new Date().toISOString();
  let aiReceiverUpi = "updatedmerchant@okicici";
  env.AI = {
    async run(model, input) {
      assert.equal(model, "@cf/moondream/moondream3.1-9B-A2B");
      assert.equal(input.task, "query");
      assert.ok(typeof input.image === "string" && input.image.startsWith("data:image/png;base64,"));
      return {
        answer: JSON.stringify({
          status: "SUCCESS",
          amount: 50,
          receiverUpi: aiReceiverUpi,
          receiverName: "Ultra Loader",
          payerInfo: "Rahul Kumar / rahul@okaxis",
          txnRef: aiReceiverUpi === "updatedmerchant@okicici" ? "901122334455" : "901122334456",
          paymentDate: nowIso.slice(0, 10),
          paymentTime: nowIso.slice(11, 19) + "Z",
          assessment: "GENUINE",
          genuine: true,
          suspicious: false,
          incomplete: false,
          unreadable: false,
          unrelated: false,
          confidence: 96,
          aiGenerated: false,
          edited: false,
          fontAnomaly: false,
          misalignedText: false,
          blurry: false,
          indicators: [],
          rawText: `PhonePe Paid ₹50.00 to Ultra Loader (${aiReceiverUpi}) from Rahul Kumar UTR ${aiReceiverUpi === "updatedmerchant@okicici" ? "901122334455" : "901122334456"} ${nowIso}`
        })
      };
    }
  };

  // Boot DB & logins
  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;
  assert.ok(admToken);

  // Create Sub Admin #1 and Sub Admin #2
  const cr1 = await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: admToken,
    body: { username: "subform1", password: "SubFormPass1!" }
  });
  assert.equal(cr1.status, 200);
  const cr2 = await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: admToken,
    body: { username: "subform2", password: "SubFormPass2!" }
  });
  assert.equal(cr2.status, 200);
  const sub1Token = (await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "subform1", password: "SubFormPass1!" }
  })).data.token;
  const sub2Token = (await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "subform2", password: "SubFormPass2!" }
  })).data.token;
  assert.ok(sub1Token && sub2Token);

  // 1. Authorization checks (unauthenticated & subadmin token rejected with 401 on Main Admin routes)
  for (const [path, method, body] of [
    ["/api/admin/payments/settings", "GET", undefined],
    ["/api/admin/payments/settings", "POST", { ownerUpiId: "unauth@ybl" }],
    ["/api/admin/subadmins/forms", "GET", undefined],
    ["/api/admin/subadmins/forms/detail?id=X&sourceType=FORM", "GET", undefined],
    ["/api/admin/subadmins/forms/attachment?id=X&sourceType=FORM", "GET", undefined],
    ["/api/admin/subadmins/forms/review", "POST", { id: "X", sourceType: "FORM", action: "APPROVE" }]
  ]) {
    const rUnauth = await api(env, path, body === undefined ? { method } : { method, body });
    assert.equal(rUnauth.status, 401, `Unauth ${path} must return 401`);
    const rSub = await api(env, path, body === undefined ? { method, token: sub1Token } : { method, token: sub1Token, body });
    assert.equal(rSub.status, 401, `Subadmin ${path} must return 401`);
  }

  // 2. Initial Payment Settings check (unconfigured by default) + invalid UPI rejection + configure updatedmerchant@okicici
  const initPayCfg = await api(env, "/api/admin/payments/settings", { token: admToken });
  assert.equal(initPayCfg.status, 200);
  assert.equal(initPayCfg.data.upiConfigured, false);
  assert.equal(initPayCfg.data.ownerUpiId, "");

  const badUpi = await api(env, "/api/admin/payments/settings", {
    method: "POST",
    token: admToken,
    body: { ownerUpiId: "not_a_valid_upi", confirmUnverified: true }
  });
  assert.equal(badUpi.status, 400);

  // Update Receiver UPI ID via Payment Management Settings
  const updUpi = await api(env, "/api/admin/payments/settings", {
    method: "POST",
    token: admToken,
    body: { ownerUpiId: "updatedmerchant@okicici", confirmUnverified: true, note: "Switched primary merchant handle" }
  });
  assert.equal(updUpi.status, 200);
  assert.equal(updUpi.data.ok, true);
  assert.equal(updUpi.data.ownerUpiId, "updatedmerchant@okicici");

  // Verify audit log recorded PAYMENTS / UPDATE_OWNER_UPI
  const upiLog = sqlite.prepare("SELECT module, action, summary FROM admin_activity_logs WHERE action='UPDATE_OWNER_UPI' ORDER BY id DESC LIMIT 1").get();
  assert.ok(upiLog && upiLog.module === "PAYMENTS" && upiLog.summary.includes("updatedmerchant@okicici"));

  // 3. Verify updated UPI ID propagates immediately to Public, Packages, Admin Purchases, Payment Create, Sub Admin Dashboard & Balance Requests
  const pubCfg = await api(env, "/api/public/config");
  assert.equal(pubCfg.status, 200);
  assert.equal(pubCfg.data.upiId, "updatedmerchant@okicici");

  const pkgsRes = await api(env, "/api/packages");
  assert.equal(pkgsRes.status, 200);
  assert.equal(pkgsRes.data.upiId, "updatedmerchant@okicici");

  const admPkgs = await api(env, "/api/admin/packages", { token: admToken });
  assert.equal(admPkgs.status, 200);
  assert.equal(admPkgs.data.upiId, "updatedmerchant@okicici");

  const admPurch = await api(env, "/api/admin/purchases", { token: admToken });
  assert.equal(admPurch.status, 200);
  assert.equal(admPurch.data.recipientUpi, "updatedmerchant@okicici");

  const subDash = await api(env, "/api/subadmin/dashboard", { token: sub1Token });
  assert.equal(subDash.status, 200);
  assert.equal(subDash.data.paymentConfig.upiId, "updatedmerchant@okicici");

  // Saving server domain WITHOUT ownerUpiId must keep updatedmerchant@okicici
  const domSave = await api(env, "/api/admin/settings/server-domain", {
    method: "POST",
    token: admToken,
    body: { serverDomain: "https://ultra-loader.ultraloader.workers.dev", buyPageUrl: "https://ultra-loader.ultraloader.workers.dev" }
  });
  assert.equal(domSave.status, 200);
  const pubCfgAfterDom = await api(env, "/api/public/config");
  assert.equal(pubCfgAfterDom.data.upiId, "updatedmerchant@okicici");

  // Customer creates payment order -> receives updatedmerchant@okicici
  const firstPkg = pkgsRes.data.packages.find(p => Number(p.price) === 50) || pkgsRes.data.packages[0];
  const ordRes = await api(env, "/api/payments/create", {
    method: "POST",
    body: {
      packageId: firstPkg.id,
      deviceId: "DEV-UPI-CENTRAL-1",
      customerRef: "UPI Check Buyer",
      paymentMethod: "GPAY",
      requestId: "req-upi-central-1"
    }
  });
  assert.equal(ordRes.status, 200);
  assert.equal(ordRes.data.recipientUpi, "updatedmerchant@okicici");
  assert.ok(ordRes.data.upiUri.includes("pa=updatedmerchant%40okicici"));

  // AI screenshot verification matches updated receiver UPI (records Pending Provider Confirmation, zero auto key)
  const shotVerify = await uploadMultipart(env, {
    orderId: ordRes.data.orderId,
    deviceId: "DEV-UPI-CENTRAL-1",
    utrRef: "901122334455",
    screenshot: { bytes: makeMinimalPng(800, 1400, 41), name: "pay.png", type: "image/png" }
  });
  assert.equal(shotVerify.status, 200, JSON.stringify(shotVerify.data));
  assert.equal(shotVerify.data.paymentStatus, "Pending");
  assert.equal(shotVerify.data.verificationResult, "SCREENSHOT_MATCHED");
  assert.equal(shotVerify.data.activationKey, null);

  // Screenshot showing stale old UPI must be rejected now that active UPI is updatedmerchant@okicici
  aiReceiverUpi = "oldstale@ybl";
  const staleOrdRes = await api(env, "/api/payments/create", {
    method: "POST",
    body: {
      packageId: firstPkg.id,
      deviceId: "DEV-UPI-STALE-1",
      customerRef: "Stale UPI Buyer",
      paymentMethod: "GPAY",
      requestId: "req-upi-stale-1"
    }
  });
  assert.equal(staleOrdRes.status, 200);
  const staleShot = await uploadMultipart(env, {
    orderId: staleOrdRes.data.orderId,
    deviceId: "DEV-UPI-STALE-1",
    utrRef: "901122334456",
    screenshot: { bytes: makeMinimalPng(800, 1400, 44), name: "stale.png", type: "image/png" }
  });
  assert.equal(staleShot.status, 422);
  assert.equal(staleShot.data.paymentStatus, "Rejected");
  assert.equal(staleShot.data.activationKey, null);

  // Subadmin balance request reflects updatedmerchant@okicici
  const balForm = new FormData();
  balForm.append("amount", "500");
  balForm.append("paymentMethod", "GPAY");
  balForm.append("utrRef", "881122334455");
  balForm.append("screenshot", new File([makeMinimalPng(540, 880, 42)], "bal.png", { type: "image/png" }));
  const balFetchRes = await worker.fetch(new Request("https://ultra-loader.test/api/subadmin/balance/request", {
    method: "POST",
    headers: { Authorization: `Bearer ${sub1Token}` },
    body: balForm
  }), env);
  const balReqRes = { status: balFetchRes.status, data: await balFetchRes.json() };
  assert.equal(balReqRes.status, 200);
  assert.equal(balReqRes.data.recipientUpi, "updatedmerchant@okicici");

  // 4. Rendered HTML checks: Payment Settings in payments, Sub Admin Forms in subadmins, no #adminOwnerUpi, valid JS
  const htmlRes = await worker.fetch(new Request("https://ultra-loader.test/"), env, {});
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.ok(html.includes("pay_settings") && html.includes("payOwnerUpiInput"), "Payment Settings UI must exist");
  assert.ok(html.includes("usr_subadmin_forms") && html.includes("Sub Admin Forms"), "Sub Admin Forms submenu must exist");
  assert.ok(!html.includes("adminOwnerUpi"), "Legacy Sub Admin Management UPI input must be removed");
  const modIdx = html.indexOf("const MODULE_TABS = {");
  assert.ok(modIdx > 0, "MODULE_TABS definition must exist");
  const payIdx = html.indexOf("payments: [", modIdx);
  const subIdx = html.indexOf("subadmins: [", modIdx);
  const appsIdx = html.indexOf("apps: [", modIdx);
  const payTabSection = html.slice(payIdx, subIdx);
  assert.ok(payTabSection.includes("pay_settings") && !payTabSection.includes("usr_subadmin_forms"), "Sub Admin Forms must NOT be in Payment Management");
  const subTabSection = html.slice(subIdx, appsIdx);
  assert.ok(subTabSection.includes("usr_subadmin_forms"), "Sub Admin Forms must be inside Sub Admin Management");

  // 5. Sub Admin Forms submission -> automatic listing -> detail/previous requests/attachment -> note/under_review/approve/reject -> Sub Admin sync
  const kycFormData = new FormData();
  kycFormData.append("formType", "KYC_VERIFICATION");
  kycFormData.append("subject", "PAN & Merchant ID Verification");
  kycFormData.append("details", "Submitting KYC verification document for higher daily payout limits.");
  kycFormData.append("attachment", new File([makeMinimalPng(400, 300, 43)], "kyc_doc.png", { type: "image/png" }));
  const submitKycFetch = await worker.fetch(new Request("https://ultra-loader.test/api/subadmin/forms", {
    method: "POST",
    headers: { Authorization: `Bearer ${sub1Token}` },
    body: kycFormData
  }), env);
  const submitKyc = { status: submitKycFetch.status, data: await submitKycFetch.json() };
  assert.equal(submitKyc.status, 200);
  assert.equal(submitKyc.data.ok, true);
  assert.equal(submitKyc.data.form.formType, "KYC_VERIFICATION");
  assert.equal(submitKyc.data.form.status, "PENDING");
  assert.equal(submitKyc.data.form.hasAttachment, true);
  const kycFormId = submitKyc.data.form.id;

  const submitSupport = await api(env, "/api/subadmin/forms", {
    method: "POST",
    token: sub1Token,
    body: {
      formType: "SUPPORT_REQUEST",
      subject: "Enable bulk key export",
      details: "Requesting bulk key export permission for enterprise batch."
    }
  });
  assert.equal(submitSupport.status, 200);
  const supportFormId = submitSupport.data.form.id;

  // Subadmin lists their own forms & downloads their own attachment (and sub2 cannot access sub1's attachment)
  const sub1Forms = await api(env, "/api/subadmin/forms", { token: sub1Token });
  assert.equal(sub1Forms.status, 200);
  assert.ok(sub1Forms.data.forms.some(f => f.id === kycFormId));
  assert.ok(sub1Forms.data.forms.some(f => f.id === supportFormId));

  const sub1AttOk = await api(env, `/api/subadmin/forms/attachment?formId=${encodeURIComponent(kycFormId)}`, { token: sub1Token });
  assert.equal(sub1AttOk.status, 200);
  assert.ok(sub1AttOk.data.attachment.dataUrl.startsWith("data:image/png;base64,"));

  const sub2AttBlocked = await api(env, `/api/subadmin/forms/attachment?formId=${encodeURIComponent(kycFormId)}`, { token: sub2Token });
  assert.equal(sub2AttBlocked.status, 404);

  // Admin Sub Admin Forms menu lists submitted forms + balance request automatically
  const admFormsAll = await api(env, "/api/admin/subadmins/forms", { token: admToken });
  assert.equal(admFormsAll.status, 200);
  const kycItem = admFormsAll.data.forms.find(f => f.id === kycFormId);
  const balItem = admFormsAll.data.forms.find(f => f.id === balReqRes.data.balanceRequestId);
  assert.ok(kycItem, "Submitted KYC form must appear automatically in Sub Admin Forms submenu");
  assert.equal(kycItem.username, "subform1");
  assert.equal(kycItem.formType, "KYC_VERIFICATION");
  assert.equal(kycItem.hasAttachment, true);
  assert.equal(kycItem.status, "PENDING");
  assert.ok(balItem && balItem.formType === "BALANCE_REQUEST_FORM", "Balance request must also be visible in Sub Admin Forms");

  // Search/filter by formType
  const admFormsKycOnly = await api(env, "/api/admin/subadmins/forms?formType=KYC_VERIFICATION&q=subform1", { token: admToken });
  assert.equal(admFormsKycOnly.status, 200);
  assert.equal(admFormsKycOnly.data.forms.length, 1);
  assert.equal(admFormsKycOnly.data.forms[0].id, kycFormId);

  // View Details + Previous Requests + Attachment
  const admDetail = await api(env, `/api/admin/subadmins/forms/detail?id=${encodeURIComponent(kycFormId)}&sourceType=FORM`, { token: admToken });
  assert.equal(admDetail.status, 200);
  assert.equal(admDetail.data.form.id, kycFormId);
  assert.ok(admDetail.data.previousRequests.some(p => p.id === supportFormId), "Previous requests must include sibling forms by same subadmin");
  assert.ok(admDetail.data.previousRequests.some(p => p.id === balReqRes.data.balanceRequestId), "Previous requests must include balance requests by same subadmin");

  const admAtt = await api(env, `/api/admin/subadmins/forms/attachment?id=${encodeURIComponent(kycFormId)}&sourceType=FORM`, { token: admToken });
  assert.equal(admAtt.status, 200);
  assert.equal(admAtt.data.attachment.fileName, "kyc_doc.png");
  assert.ok(admAtt.data.attachment.dataUrl.startsWith("data:image/png;base64,"));

  // Admin actions: ADD_NOTE -> UNDER_REVIEW -> APPROVE (KYC) and REJECT (Support)
  const addNoteRes = await api(env, "/api/admin/subadmins/forms/review", {
    method: "POST",
    token: admToken,
    body: { id: kycFormId, sourceType: "FORM", action: "ADD_NOTE", adminNote: "Checking PAN clarity" }
  });
  assert.equal(addNoteRes.status, 200);
  assert.equal(addNoteRes.data.status, "PENDING");
  assert.equal(addNoteRes.data.adminNote, "Checking PAN clarity");

  const underRevRes = await api(env, "/api/admin/subadmins/forms/review", {
    method: "POST",
    token: admToken,
    body: { id: kycFormId, sourceType: "FORM", action: "UNDER_REVIEW", adminNote: "In compliance queue" }
  });
  assert.equal(underRevRes.status, 200);
  assert.equal(underRevRes.data.status, "UNDER_REVIEW");

  const approveRes = await api(env, "/api/admin/subadmins/forms/review", {
    method: "POST",
    token: admToken,
    body: { id: kycFormId, sourceType: "FORM", action: "APPROVE", adminNote: "KYC verified and approved" }
  });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.status, "APPROVED");

  // Re-approving finalized form must return 409
  const reApprove = await api(env, "/api/admin/subadmins/forms/review", {
    method: "POST",
    token: admToken,
    body: { id: kycFormId, sourceType: "FORM", action: "APPROVE" }
  });
  assert.equal(reApprove.status, 409);

  const rejectRes = await api(env, "/api/admin/subadmins/forms/review", {
    method: "POST",
    token: admToken,
    body: { id: supportFormId, sourceType: "FORM", action: "REJECT", adminNote: "Bulk export unavailable for standard tier" }
  });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.status, "REJECTED");

  // Sync check: Sub Admin Dashboard and Sub Admin Forms show updated statuses, notes, and full status timeline
  const subDashAfter = await api(env, "/api/subadmin/dashboard", { token: sub1Token });
  assert.equal(subDashAfter.status, 200);
  const kycSynced = subDashAfter.data.submittedForms.find(f => f.id === kycFormId);
  const supSynced = subDashAfter.data.submittedForms.find(f => f.id === supportFormId);
  assert.equal(kycSynced.status, "APPROVED");
  assert.equal(kycSynced.adminNote, "KYC verified and approved");
  assert.ok(Array.isArray(kycSynced.statusHistory) && kycSynced.statusHistory.length >= 4);
  assert.equal(supSynced.status, "REJECTED");
  assert.equal(supSynced.adminNote, "Bulk export unavailable for standard tier");
});

test("34. Global UPI PSP Verification, Unconfigured 503 Guard, Signed Webhook Atomic Key Issuance, Private R2 Storage, & 60-Day Retention", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const r2Store = new Map();
  const env = makeEnv(sqlite);
  env.PAYMENT_WEBHOOK_SECRET = "prod-webhook-secret-34";
  env.UPI_VERIFY_API_URL = "https://psp.example.test/vpa/validate";
  env.UPI_VERIFY_API_KEY = "psp-key-1";
  env.SCREENSHOTS_R2 = {
    async put(key, val, meta) { r2Store.set(key, { bytes: new Uint8Array(val), meta }); },
    async get(key) {
      const entry = r2Store.get(key);
      if (!entry) return null;
      return {
        httpMetadata: entry.meta?.httpMetadata || {},
        async arrayBuffer() { return entry.bytes.buffer; }
      };
    },
    async delete(key) { r2Store.delete(key); }
  };

  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;

  // 1-2. Fresh unconfigured UPI blocks payment creation with 503 UPI_NOT_CONFIGURED & reports unconfigured in public config
  const uncfgPub = await api(env, "/api/public/config");
  assert.equal(uncfgPub.data.upiConfigured, false);
  assert.equal(uncfgPub.data.upiId, "");

  const uncfgCreate = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: "DEV-34-1", paymentMethod: "QR_OTHER_PHONE", requestId: "req-34-uncfg" }
  });
  assert.equal(uncfgCreate.status, 503);
  assert.equal(uncfgCreate.data.code, "UPI_NOT_CONFIGURED");

  // 3. Invalid UPI syntax rejected
  const badVerify = await api(env, "/api/admin/payments/upi/verify", {
    method: "POST",
    token: admToken,
    body: { upiId: "invalid_vpa" }
  });
  assert.equal(badVerify.status, 400);

  // 4. PSP verification returning receiver name vs unavailable provider never fabricates names
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("psp.example.test")) {
      return new Response(JSON.stringify({ valid: true, account_holder_name: "ACME DIGITAL PAYMENTS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    return new Response("not found", { status: 404 });
  };
  let verifiedResp;
  try {
    verifiedResp = await api(env, "/api/admin/payments/upi/verify", {
      method: "POST",
      token: admToken,
      body: { upiId: "acmedigital@okhdfcbank" }
    });
  } finally {
    globalThis.fetch = origFetch;
  }
  assert.equal(verifiedResp.status, 200);
  assert.equal(verifiedResp.data.verified, true);
  assert.equal(verifiedResp.data.receiverName, "ACME DIGITAL PAYMENTS");
  assert.ok(verifiedResp.data.verificationToken);

  // Confirm & save verified UPI
  const saveVer = await api(env, "/api/admin/payments/settings", {
    method: "POST",
    token: admToken,
    body: { ownerUpiId: "acmedigital@okhdfcbank", verificationToken: verifiedResp.data.verificationToken, note: "Verified PSP save" }
  });
  assert.equal(saveVer.status, 200);
  assert.equal(saveVer.data.payeeName, "ACME DIGITAL PAYMENTS");
  assert.equal(saveVer.data.verificationStatus, "VERIFIED");

  // Unverified PSP lookup when provider URL removed -> returns honest unavailable status & requires confirmUnverified=true
  delete env.UPI_VERIFY_API_URL;
  const unavailVer = await api(env, "/api/admin/payments/upi/verify", {
    method: "POST",
    token: admToken,
    body: { upiId: "fallback@okaxis" }
  });
  assert.equal(unavailVer.status, 200);
  assert.equal(unavailVer.data.verified, false);
  assert.equal(unavailVer.data.statusMessage, "UPI NAME VERIFICATION UNAVAILABLE");

  const saveNeedChk = await api(env, "/api/admin/payments/settings", {
    method: "POST",
    token: admToken,
    body: { ownerUpiId: "fallback@okaxis", confirmUnverified: false }
  });
  assert.equal(saveNeedChk.status, 409);

  // Restore verified acmedigital@okhdfcbank & switch back to verify snapshot preservation on existing orders
  const ord1 = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_7d", deviceId: "DEV-34-ORD1", paymentMethod: "QR_OTHER_PHONE", payerNameReference: "Sonia Das", requestId: "ord-34-1" }
  });
  assert.equal(ord1.status, 200);
  assert.equal(ord1.data.recipientUpi, "acmedigital@okhdfcbank");
  assert.equal(ord1.data.recipientName, "ACME DIGITAL PAYMENTS");
  assert.ok(ord1.data.uniqueRemark.startsWith("ULORDER-"));
  assert.ok(Date.parse(ord1.data.expiresAt) - Date.parse(ord1.data.createdAt) === 5 * 60 * 1000);

  // Changing global UPI preserves ord1's historical snapshot while new orders get new UPI
  await configureTestUpi(env, admToken, "newmerchant@ybl", "Rotated handle");
  const ord1AfterSwitch = await api(env, `/api/payments/status?orderId=${ord1.data.orderId}&deviceId=DEV-34-ORD1`);
  assert.equal(ord1AfterSwitch.data.recipientUpi, "acmedigital@okhdfcbank");

  const ord2 = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: "DEV-34-ORD2", paymentMethod: "PHONEPE", requestId: "ord-34-2" }
  });
  assert.equal(ord2.data.recipientUpi, "newmerchant@ybl");

  // 8-9. Screenshot matching (including when optional payerNameReference/payerInfo omitted) stores binary privately in R2, sets PENDING_PROVIDER_CONFIRMATION & ZERO key
  env.SCREENSHOT_ANALYZER = async () => `Payment Successful ₹200.00 to acmedigital@okhdfcbank UTR: 887766554433 Remark: ${ord1.data.uniqueRemark} ${new Date().toISOString()}`;
  const upR2 = await uploadMultipart(env, {
    orderId: ord1.data.orderId,
    deviceId: "DEV-34-ORD1",
    screenshot: { bytes: makeMinimalPng(800, 1400, 155), name: "r2_shot.png", type: "image/png" }
  });
  assert.equal(upR2.status, 200);
  assert.equal(upR2.data.verificationStatus, "PENDING_PROVIDER_CONFIRMATION");
  assert.equal(upR2.data.activationKey, null);
  assert.equal(r2Store.size, 1);

  const shotRow = sqlite.prepare("SELECT storage_backend, object_key, purged_at FROM payment_screenshots WHERE order_id=?").get(ord1.data.orderId);
  assert.equal(shotRow.storage_backend, "R2");
  assert.ok(shotRow.object_key.startsWith(`screenshots/${ord1.data.orderId}/`));

  // Admin can view private R2 screenshot; public cannot
  assert.equal((await api(env, `/api/admin/purchases/screenshot?orderId=${ord1.data.orderId}&format=json`)).status, 401);
  const admR2Shot = await api(env, `/api/admin/purchases/screenshot?orderId=${ord1.data.orderId}&format=json`, { token: admToken });
  assert.equal(admR2Shot.status, 200);
  assert.ok(admR2Shot.data.screenshot.dataUrl.startsWith("data:image/png;base64,"));

  // 10-14. Invalid HMAC signature rejected (401); wrong amount webhook rejected (422); valid HMAC settles & issues 1 key; duplicate webhook idempotent replay
  const badSigRes = await worker.fetch(new Request("https://worker.test/api/payments/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Signature": "0000deadbeef" },
    body: JSON.stringify({ eventId: "ev-bad-sig", event: "payment.captured", orderId: ord1.data.orderId, amount: 200 })
  }), env);
  assert.equal(badSigRes.status, 401);

  const mismatchBody = JSON.stringify({
    eventId: "ev-bad-amt",
    event: "payment.captured",
    orderId: ord1.data.orderId,
    providerReference: "PG-MISMATCH",
    amount: 50,
    upiId: "acmedigital@okhdfcbank"
  });
  const mismatchSig = await signWebhook(env.PAYMENT_WEBHOOK_SECRET, mismatchBody);
  const mismatchRes = await worker.fetch(new Request("https://worker.test/api/payments/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Signature": mismatchSig },
    body: mismatchBody
  }), env);
  assert.equal(mismatchRes.status, 422);

  const validWhBody = JSON.stringify({
    eventId: "ev-ok-34",
    event: "payment.captured",
    orderId: ord1.data.orderId,
    providerReference: "PG-OK-34",
    amount: 200,
    upiId: "acmedigital@okhdfcbank",
    utr: "887766554433"
  });
  const validWhSig = await signWebhook(env.PAYMENT_WEBHOOK_SECRET, validWhBody);
  const whOk1 = await worker.fetch(new Request("https://worker.test/api/payments/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Signature": validWhSig },
    body: validWhBody
  }), env);
  assert.equal(whOk1.status, 200);
  const whData1 = await whOk1.json();
  assert.equal(whData1.paymentStatus, "Successful");
  assert.ok(whData1.activationKey.startsWith("UL-"));

  // Replay webhook with same eventId -> idempotent replay, strictly 1 key
  const whOk2 = await worker.fetch(new Request("https://worker.test/api/payments/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Signature": validWhSig },
    body: validWhBody
  }), env);
  assert.equal(whOk2.status, 200);
  const whData2 = await whOk2.json();
  assert.equal(whData2.idempotentReplay, true);
  assert.equal(whData2.activationKey, whData1.activationKey);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM activation_keys").get().n, 1);

  // 15-18. 60-day screenshot retention cron purges binary from R2/D1 while keeping payment_orders, payment_tracking_records, & activation_keys intact
  const old61DaysIso = new Date(Date.now() - 61 * 86400_000).toISOString();
  sqlite.prepare("UPDATE payment_screenshots SET uploaded_at=? WHERE order_id=?").run(old61DaysIso, ord1.data.orderId);
  await worker.scheduled({}, env);

  const purgedRow = sqlite.prepare("SELECT purged_at, image_data FROM payment_screenshots WHERE order_id=?").get(ord1.data.orderId);
  assert.ok(purgedRow.purged_at);
  assert.equal(purgedRow.image_data, "");
  assert.equal(r2Store.size, 0);

  // Permanent tracking, order, and activation key records survive binary purge cleanly
  assert.ok(sqlite.prepare("SELECT generated_key_hint FROM payment_orders WHERE id=?").get(ord1.data.orderId).generated_key_hint);
  assert.ok(sqlite.prepare("SELECT payment_tracking_id FROM payment_tracking_records WHERE order_id=?").get(ord1.data.orderId));
});

test("35. Payment Tracking ID, Unified Status Checker (Key & Tracking ID), 3-Lang Notices, Support Group, & Cross-User 403 Isolation", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  env.PAYMENT_WEBHOOK_SECRET = "prod-webhook-secret-35";
  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;
  await configureTestUpi(env, admToken, "tracker@okicici");

  const customWa = "https://chat.whatsapp.com/ConfiguredGroupKeepIntact";
  await api(env, "/api/admin/settings/whatsapp-group", {
    method: "POST",
    token: admToken,
    body: { whatsappGroupUrl: customWa }
  });

  // 1-4. Valid & inconclusive screenshots both generate permanent ULTX- Payment Tracking ID
  let mockOcr = "";
  env.SCREENSHOT_ANALYZER = async () => mockOcr;
  const userA = "WEB-USER-TRACK-A";
  const userB = "WEB-USER-TRACK-B";

  const oMatched = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_7d", deviceId: userA, customerRef: "Buyer A", paymentMethod: "QR_OTHER_PHONE", requestId: "tr-a-1" }
  });
  mockOcr = `Payment Successful ₹200.00 to tracker@okicici UTR: 112233445566 Remark: ${oMatched.data.uniqueRemark} ${new Date().toISOString()}`;
  const upA = await uploadMultipart(env, {
    orderId: oMatched.data.orderId,
    deviceId: userA,
    screenshot: { bytes: makeMinimalPng(800, 1400, 211), name: "track_a.png", type: "image/png" }
  });
  assert.equal(upA.status, 200);
  const trackA = upA.data.paymentTrackingId;
  assert.ok(/^ULTX-[A-Z0-9]{8}$/.test(trackA));
  assert.equal(upA.data.trackingStatus, "PENDING_PROVIDER_CONFIRMATION");
  assert.equal(upA.data.activationKey, null);

  // Rejected screenshot STILL gets a permanent Payment Tracking ID so user can trace rejection & get support
  const oRej = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: userA, paymentMethod: "GPAY", requestId: "tr-a-rej" }
  });
  mockOcr = `Payment Successful ₹10.00 to wrong@upi UTR: 112233445599 ${new Date().toISOString()}`;
  const upRej = await uploadMultipart(env, {
    orderId: oRej.data.orderId,
    deviceId: userA,
    screenshot: { bytes: makeMinimalPng(800, 1400, 212), name: "track_rej.png", type: "image/png" }
  });
  assert.equal(upRej.status, 422);
  const trackRej = upRej.data.paymentTrackingId;
  assert.ok(/^ULTX-[A-Z0-9]{8}$/.test(trackRej));
  assert.equal(upRej.data.trackingStatus, "REJECTED");

  // 5 & 12. Security Isolation: Cross-user lookup by userB or unauthenticated user MUST return 403 and leak ZERO payment info!
  const crossUserLookup = await api(
    env,
    `/api/status/check?id=${encodeURIComponent(trackA)}&deviceId=${encodeURIComponent(userB)}`
  );
  assert.equal(crossUserLookup.status, 403);
  assert.equal(crossUserLookup.data.orderId, undefined);
  assert.equal(crossUserLookup.data.activationKey, undefined);
  assert.equal(crossUserLookup.data.amount, undefined);

  const unauthLookup = await api(env, `/api/status/check?id=${encodeURIComponent(trackA)}`);
  assert.equal(unauthLookup.status, 403);

  // Owning user (userA) checks unified status endpoint with Tracking ID -> PENDING VERIFICATION + metadata
  const ownerCheckBefore = await api(
    env,
    `/api/status/check?id=${encodeURIComponent(trackA)}&deviceId=${encodeURIComponent(userA)}`
  );
  assert.equal(ownerCheckBefore.status, 200);
  assert.equal(ownerCheckBefore.data.lookupType, "PAYMENT_TRACKING");
  assert.equal(ownerCheckBefore.data.paymentTrackingId, trackA);
  assert.equal(ownerCheckBefore.data.trackingStatusCustomerLabel, "PENDING VERIFICATION");
  assert.equal(ownerCheckBefore.data.activationKey, null);

  // Invalid / unknown Tracking ID or Key returns 404 "Record Not Found"
  const notFoundRes = await api(env, `/api/status/check?id=ULTX-NOTFOUND&deviceId=${encodeURIComponent(userA)}`);
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.data.error, "Record Not Found");

  // 7-10. Admin searches by Tracking ID, adds manual review note, and approves -> unified checker returns SUCCESSFUL + Key
  const admSearchTrack = await api(
    env,
    `/api/admin/purchases?q=${encodeURIComponent(trackA)}`,
    { token: admToken }
  );
  assert.equal(admSearchTrack.status, 200);
  assert.equal(admSearchTrack.data.purchases.length, 1);
  assert.equal(admSearchTrack.data.purchases[0].paymentTrackingId, trackA);

  const noteSave = await api(env, "/api/admin/purchases/review-note", {
    method: "POST",
    token: admToken,
    body: { orderId: oMatched.data.orderId, note: "Verified in bank feed, key ready" }
  });
  assert.equal(noteSave.status, 200);

  const approveA = await api(env, "/api/admin/purchases/decision", {
    method: "POST",
    token: admToken,
    body: { orderId: oMatched.data.orderId, action: "APPROVE", upiTxnRef: "112233445566" }
  });
  assert.equal(approveA.status, 200);
  const issuedKeyA = approveA.data.key;
  assert.ok(issuedKeyA && issuedKeyA.startsWith("UL-"));

  // Customer checks Tracking ID after refresh/close via unified checker -> sees SUCCESSFUL + Activation Key + review note
  const ownerCheckAfter = await api(
    env,
    `/api/status/check?id=${encodeURIComponent(trackA)}&deviceId=${encodeURIComponent(userA)}`
  );
  assert.equal(ownerCheckAfter.status, 200);
  assert.equal(ownerCheckAfter.data.trackingStatus, "ACTIVATION_KEY_GENERATED");
  assert.equal(ownerCheckAfter.data.trackingStatusCustomerLabel, "SUCCESSFUL");
  assert.equal(ownerCheckAfter.data.activationKey, issuedKeyA);
  assert.equal(ownerCheckAfter.data.manualReviewNote, "Verified in bank feed, key ready");

  // Unified checker ALSO accepts Activation Key directly -> returns validity, package, activation date, expiry, remaining validity, existing activation status
  await api(env, "/api/activate", { method: "POST", body: { key: issuedKeyA, deviceId: userA } });
  const keyLookup = await api(env, `/api/status/check?id=${encodeURIComponent(issuedKeyA)}`);
  assert.equal(keyLookup.status, 200);
  assert.equal(keyLookup.data.lookupType, "ACTIVATION_KEY");
  assert.equal(keyLookup.data.status, "ACTIVE");
  assert.equal(keyLookup.data.planName, "7 Days");
  assert.ok(keyLookup.data.remainingValidity);
  assert.equal(keyLookup.data.existingActivationStatus, "ACTIVATED (1/1 devices)");

  // Rejected tracking ID check reveals REJECTED status + reason + preserves configured WhatsApp group URL in /api/public/config
  const rejCheck = await api(
    env,
    `/api/status/check?id=${encodeURIComponent(trackRej)}&deviceId=${encodeURIComponent(userA)}`
  );
  assert.equal(rejCheck.status, 200);
  assert.equal(rejCheck.data.trackingStatus, "REJECTED");
  assert.equal(rejCheck.data.activationKey, null);
  assert.ok(rejCheck.data.trackingStatusMessage);

  // Survival after 60-day screenshot retention purge
  sqlite.prepare("UPDATE payment_screenshots SET uploaded_at=? WHERE order_id=?")
    .run(new Date(Date.now() - 62 * 86400_000).toISOString(), oMatched.data.orderId);
  await worker.scheduled({}, env);
  const survivedAfterPurge = await api(
    env,
    `/api/status/check?id=${encodeURIComponent(trackA)}&deviceId=${encodeURIComponent(userA)}`
  );
  assert.equal(survivedAfterPurge.status, 200);
  assert.equal(survivedAfterPurge.data.activationKey, issuedKeyA);

  // HTML includes exact verbatim 3-language notices, anti-scam safety instructions, and configured WhatsApp URL without replacing it
  const pubCfg = await api(env, "/api/public/config");
  assert.equal(pubCfg.data.whatsappGroupUrl, customWa);
  const html = await (await worker.fetch(new Request("https://worker.test/"), env)).text();
  assert.ok(html.includes("অনুগ্রহ করে আপনার Transaction Tracking ID লিখে রাখুন।"));
  assert.ok(html.includes("Please note down your Transaction Tracking ID."));
  assert.ok(html.includes("कृपया अपना Transaction Tracking ID नोट कर लें।"));
  assert.ok(html.includes("NEVER share your full bank account number, UPI PIN, OTP, or password."));
});

test("36. Workers AI Primary Provider, Optional Gemini Status, Selected Model Execution, Real Health Check, & Preserved Settings", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);
  env.WORKERS_AI_TIMEOUT_MS = "150";

  // Pre-seed custom DB settings BEFORE first init() / request to prove existing DB values are never overwritten
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS ul_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL);
    INSERT INTO ul_settings(setting_key, setting_value) VALUES('ai_confidence_threshold', '84');
    INSERT INTO ul_settings(setting_key, setting_value) VALUES('payment_time_tolerance_sec', '300');
    INSERT INTO ul_settings(setting_key, setting_value) VALUES('key_price', '275');
  `);

  const runLog = [];
  let aiResponder = null;
  env.AI = {
    async run(model, input) {
      runLog.push({ model, input });
      return await aiResponder(model, input);
    }
  };

  const admToken = (await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: env.ADMIN_PASSWORD }
  })).data.token;
  await configureTestUpi(env, admToken, "store@okicici");

  // 1 & 2 & 3 & 4 & 9: Workers AI is primary & default (@cf/moondream/moondream3.1-9B-A2B), Gemini is OPTIONAL / NOT CONFIGURED, existing DB settings preserved
  const sys0 = await api(env, "/api/admin/settings/system", { token: admToken });
  assert.equal(sys0.status, 200);
  assert.equal(sys0.data.settings.ai_confidence_threshold, 84);
  assert.equal(sys0.data.settings.payment_time_tolerance_sec, 300);
  assert.equal(sys0.data.settings.key_price, 275);
  assert.equal(sys0.data.settings.workers_ai_vision_model, "@cf/moondream/moondream3.1-9B-A2B");
  assert.equal(sys0.data.settings.screenshot_retention_days, 60);
  assert.equal(sys0.data.aiVision.active, true);
  assert.equal(sys0.data.aiVision.primaryProvider, "WORKERS_AI");
  assert.equal(sys0.data.aiVision.defaultProvider, "WORKERS_AI");
  assert.equal(sys0.data.aiVision.defaultWorkersAiModel, "@cf/moondream/moondream3.1-9B-A2B");
  assert.equal(sys0.data.aiVision.workersAiBound, true);
  assert.equal(sys0.data.aiVision.workersAiModel, "@cf/moondream/moondream3.1-9B-A2B");
  assert.equal(sys0.data.aiVision.geminiConfigured, false);
  assert.equal(sys0.data.aiVision.geminiOptional, true);
  assert.equal(sys0.data.aiVision.geminiStatus, "OPTIONAL / NOT CONFIGURED");

  const paySet0 = await api(env, "/api/admin/payments/settings", { token: admToken });
  assert.equal(paySet0.status, 200);
  assert.equal(paySet0.data.screenshotRetentionDays, 60);

  // HTML displays Workers AI as primary, Gemini as OPTIONAL / NOT CONFIGURED, Screenshot Retention Days input, and the real health test control
  const html = await (await worker.fetch(new Request("https://worker.test/"), env)).text();
  assert.ok(html.includes("OPTIONAL / NOT CONFIGURED"));
  assert.ok(html.includes("Test Workers AI Connection"));
  assert.ok(html.includes("aiHealthResult"));
  assert.ok(html.includes("Screenshot Retention Days"));
  assert.ok(html.includes("setRetentionDays"));

  // 7 & 9: Admin switches Workers AI model to @cf/meta/llama-3.2-11b-vision-instruct via partial update; existing threshold/tolerance/price/retention remain preserved
  const saveLlama = await api(env, "/api/admin/settings/system", {
    method: "POST",
    token: admToken,
    body: { workersAiModel: "@cf/meta/llama-3.2-11b-vision-instruct" }
  });
  assert.equal(saveLlama.status, 200);
  assert.equal(saveLlama.data.settings.workers_ai_vision_model, "@cf/meta/llama-3.2-11b-vision-instruct");
  assert.equal(saveLlama.data.settings.ai_confidence_threshold, 84);
  assert.equal(saveLlama.data.settings.payment_time_tolerance_sec, 300);
  assert.equal(saveLlama.data.settings.key_price, 275);
  assert.equal(saveLlama.data.settings.screenshot_retention_days, 60);
  assert.equal(saveLlama.data.aiVision.workersAiModel, "@cf/meta/llama-3.2-11b-vision-instruct");

  // 8: Real connection/model health test actually calls env.AI.run with the selected Llama 3.2 vision schema and returns latency + sampleResponse
  aiResponder = async (model, input) => {
    assert.equal(model, "@cf/meta/llama-3.2-11b-vision-instruct");
    assert.ok(Array.isArray(input.messages), "Llama 3.2 health probe must use chat messages vision schema");
    return { response: "OK" };
  };
  const healthOk = await api(env, "/api/admin/settings/ai-check", {
    method: "POST",
    token: admToken,
    body: { workersAiModel: "@cf/meta/llama-3.2-11b-vision-instruct" }
  });
  assert.equal(healthOk.status, 200);
  assert.equal(healthOk.data.ok, true);
  assert.equal(healthOk.data.healthy, true);
  assert.equal(healthOk.data.provider, "WORKERS_AI");
  assert.equal(healthOk.data.model, "@cf/meta/llama-3.2-11b-vision-instruct");
  assert.equal(healthOk.data.code, "AVAILABLE_VIA_BINDING");
  assert.equal(typeof healthOk.data.latencyMs, "number");
  assert.equal(healthOk.data.sampleResponse, "OK");
  assert.equal(healthOk.data.geminiStatus, "OPTIONAL / NOT CONFIGURED");

  // Real health test detects empty/malformed response as failure (422)
  aiResponder = async () => ({ response: "" });
  const healthEmpty = await api(env, "/api/admin/settings/ai-check", {
    method: "POST",
    token: admToken,
    body: { workersAiModel: "@cf/meta/llama-3.2-11b-vision-instruct" }
  });
  assert.equal(healthEmpty.status, 422);
  assert.equal(healthEmpty.data.healthy, false);
  assert.equal(healthEmpty.data.code, "WORKERS_AI_MALFORMED_RESPONSE");

  // 7: Selected model (@cf/meta/llama-3.2-11b-vision-instruct) is actually used by backend upload-screenshot API
  const nowIso = new Date().toISOString();
  aiResponder = async (model, input) => {
    assert.equal(model, "@cf/meta/llama-3.2-11b-vision-instruct");
    assert.ok(Array.isArray(input.messages));
    return {
      response: JSON.stringify({
        status: "SUCCESS",
        amount: 50,
        receiverUpi: "store@okicici",
        payerInfo: "Llama User",
        txnRef: "811122223331",
        paymentDate: nowIso.slice(0, 10),
        paymentTime: nowIso.slice(11, 19) + "Z",
        assessment: "GENUINE",
        genuine: true,
        confidence: 95,
        rawText: `Paid ₹50.00 to store@okicici UTR 811122223331 ${nowIso}`
      })
    };
  };
  const ordLlama = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: "DEV-LLAMA-1", paymentMethod: "GPAY", requestId: "llama-1" }
  });
  const upLlama = await uploadMultipart(env, {
    orderId: ordLlama.data.orderId,
    deviceId: "DEV-LLAMA-1",
    screenshot: { bytes: makeMinimalPng(800, 1400, 121), name: "llama_ok.png", type: "image/png" }
  });
  assert.equal(upLlama.status, 200);
  assert.equal(upLlama.data.verificationResult, "SCREENSHOT_MATCHED");
  assert.equal(upLlama.data.activationKey, null);
  assert.equal(runLog[runLog.length - 1].model, "@cf/meta/llama-3.2-11b-vision-instruct");

  // 5 & 6: When Workers AI fails (even if GEMINI_API_KEY is also set), save screenshot and send to Pending Manual Review with ZERO auto-key
  env.GEMINI_API_KEY = "optional-gemini-key";
  aiResponder = async () => {
    const err = new Error("Workers AI upstream 5003 failure");
    err.code = 5003;
    throw err;
  };
  const ordFail = await api(env, "/api/payments/create", {
    method: "POST",
    body: { packageId: "plan_1d", deviceId: "DEV-WAI-FAIL-1", paymentMethod: "PHONEPE", requestId: "wai-fail-1" }
  });
  const upFail = await uploadMultipart(env, {
    orderId: ordFail.data.orderId,
    deviceId: "DEV-WAI-FAIL-1",
    screenshot: { bytes: makeMinimalPng(800, 1400, 122), name: "wai_fail.png", type: "image/png" }
  });
  assert.equal(upFail.status, 422);
  assert.equal(upFail.data.paymentStatus, "Pending Review");
  assert.equal(upFail.data.verificationStatus, "MANUAL_REVIEW");
  assert.equal(upFail.data.verificationResult, "REVIEW REQUIRED");
  assert.equal(upFail.data.activationKey, null);

  const savedShot = sqlite.prepare("SELECT * FROM payment_screenshots WHERE order_id=?").get(ordFail.data.orderId);
  assert.ok(savedShot && savedShot.image_data, "Screenshot must be saved when Workers AI fails");
  const trackFail = sqlite.prepare("SELECT verification_status FROM payment_tracking_records WHERE order_id=?").get(ordFail.data.orderId);
  assert.equal(trackFail.verification_status, "MANUAL_REVIEW");
  const keysCountBeforeApprove = sqlite.prepare("SELECT COUNT(*) AS c FROM activation_keys WHERE order_id=?").get(ordFail.data.orderId);
  assert.equal(Number(keysCountBeforeApprove.c), 0, "Zero keys may be generated when AI verification fails");

  // Re-verify after switching back to default @cf/moondream/moondream3.1-9B-A2B -> uses Moondream and matches
  await api(env, "/api/admin/settings/system", {
    method: "POST",
    token: admToken,
    body: { workersAiModel: "@cf/moondream/moondream3.1-9B-A2B" }
  });
  aiResponder = async (model, input) => {
    assert.equal(model, "@cf/moondream/moondream3.1-9B-A2B");
    assert.equal(input.task, "query");
    return {
      answer: JSON.stringify({
        status: "SUCCESS",
        amount: 50,
        receiverUpi: "store@okicici",
        payerInfo: "Recovered User",
        txnRef: "811122223339",
        paymentDate: nowIso.slice(0, 10),
        paymentTime: nowIso.slice(11, 19) + "Z",
        assessment: "GENUINE",
        genuine: true,
        confidence: 96,
        rawText: `Paid ₹50.00 to store@okicici UTR 811122223339 ${nowIso}`
      })
    };
  };
  const reverifyOk = await api(env, "/api/admin/purchases/reverify", {
    method: "POST",
    token: admToken,
    body: { orderId: ordFail.data.orderId }
  });
  assert.equal(reverifyOk.status, 200);
  assert.equal(reverifyOk.data.verificationResult, "SCREENSHOT_MATCHED");
  assert.equal(reverifyOk.data.activationKey, null);

  // Admin manual approval completes workflow and issues 1 ACTIVE key
  const approveOk = await api(env, "/api/admin/purchases/decision", {
    method: "POST",
    token: admToken,
    body: { orderId: ordFail.data.orderId, action: "APPROVE", upiTxnRef: "811122223339" }
  });
  assert.equal(approveOk.status, 200);
  assert.ok(approveOk.data.key && approveOk.data.key.startsWith("UL-"));

  // Screenshot Retention Days validation, update, and scheduled cleanup enforcement
  const badRetention = await api(env, "/api/admin/settings/system", {
    method: "POST",
    token: admToken,
    body: { screenshotRetentionDays: 0 }
  });
  assert.equal(badRetention.status, 400);

  const age35DaysIso = new Date(Date.now() - 35 * 86400_000).toISOString();
  sqlite.prepare("UPDATE payment_screenshots SET uploaded_at=? WHERE order_id=?").run(age35DaysIso, ordFail.data.orderId);
  // With default 60 days, 35-day-old screenshot is NOT purged
  await worker.scheduled({}, env);
  assert.ok(sqlite.prepare("SELECT image_data, purged_at FROM payment_screenshots WHERE order_id=?").get(ordFail.data.orderId).image_data);

  // Set retention to 30 days (partial update) and verify both API and scheduled cleanup honor it while keeping other settings intact
  const saveRet30 = await api(env, "/api/admin/settings/system", {
    method: "POST",
    token: admToken,
    body: { screenshotRetentionDays: 30 }
  });
  assert.equal(saveRet30.status, 200);
  assert.equal(saveRet30.data.settings.screenshot_retention_days, 30);
  assert.equal(saveRet30.data.settings.ai_confidence_threshold, 84);
  const paySet30 = await api(env, "/api/admin/payments/settings", { token: admToken });
  assert.equal(paySet30.data.screenshotRetentionDays, 30);

  await worker.scheduled({}, env);
  const purged35 = sqlite.prepare("SELECT image_data, purged_at FROM payment_screenshots WHERE order_id=?").get(ordFail.data.orderId);
  assert.ok(purged35.purged_at, "Screenshot older than 30-day configured retention must be purged");
  assert.equal(purged35.image_data, "");
});

test("37. Cyber Green 3D Login UI, Reduced Motion, Password Toggles & Admin/Subadmin Auth Flows", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const env = makeEnv(sqlite);

  const pageRes = await worker.fetch(new Request("https://worker.test/"), env);
  assert.equal(pageRes.status, 200);
  const html = await pageRes.text();

  // Verify Cyber Green multi-layer login architecture & required interactive IDs
  const requiredTokens = [
    'id="ulCyberBg"',
    'id="ulCyberGrid"',
    'id="ulCyberCanvas"',
    'id="ulLogoStage"',
    'id="ulLogo3d"',
    'id="ulLoginCardWrap"',
    'id="ulMotionToggle"',
    'id="tabAdminLogin"',
    'id="tabSubadminLogin"',
    'id="adminLoginPane"',
    'id="subadminLoginPane"',
    'id="apass"',
    'id="adminLoginBtn"',
    'id="loginmsg"',
    'id="suser"',
    'id="spass"',
    'id="subLoginBtn"',
    'id="subloginmsg"',
    'id="openPublicBuyBtn"',
    'id="loginJoinWaBtn"',
    'toggleCyberPassword(\'apass\', this)',
    'toggleCyberPassword(\'spass\', this)',
    'switchLoginRole(\'admin\')',
    'switchLoginRole(\'subadmin\')',
    'prefers-reduced-motion: reduce',
    'aria-selected="true"',
    'aria-live="polite"',
    '#00ff88',
    '#030604',
    'AUTH GATEWAY READY'
  ];
  for (const tok of requiredTokens) {
    assert.ok(html.includes(tok), `Login UI HTML must include: ${tok}`);
  }
  assert.equal(/ULTRA\s+VPN|TRADING/i.test(html), false);
  assert.ok(html.includes('id="openSubadminSignupBtn"'));
  assert.ok(html.includes("openSubadminSignupModal()"));
  const subDashSection = (html.match(/<section id="subdash"[\s\S]*?<\/section>/) || [""])[0];
  assert.ok(subDashSection.length > 0);
  for (const forbiddenInSubDash of [
    "openSubadminSignupModal",
    "Sub Admin Signup",
    "Sub Admin Registration",
    "REGISTRATION_FORM"
  ]) {
    assert.equal(subDashSection.includes(forbiddenInSubDash), false, `#subdash must NOT contain registration token: ${forbiddenInSubDash}`);
  }

  // Verify single <script> tag parses cleanly and exposes animation + auth functions
  const scriptMatches = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
  assert.equal(scriptMatches.length, 1, "HTML must keep single inline <script> block");
  const scriptBody = scriptMatches[0].slice("<script>".length, -"</script>".length);
  new Function(scriptBody);
  for (const fnName of [
    "initCyberLoginEffects",
    "cleanupCyberLoginEffects",
    "switchLoginRole",
    "toggleCyberPassword",
    "setAuthBtnState",
    "setAuthMsgState",
    "adminLogin",
    "subLogin"
  ]) {
    assert.ok(scriptBody.includes(`function ${fnName}(`), `Missing client function: ${fnName}`);
  }

  // Verify real Admin Login & invalid password handling
  const badAdmin = await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "wrong-admin-password" }
  });
  assert.equal(badAdmin.status, 401);

  const okAdmin = await api(env, "/api/admin/login", {
    method: "POST",
    body: { password: "admin-secret-password" }
  });
  assert.equal(okAdmin.status, 200);
  assert.equal(okAdmin.data.ok, true);
  assert.ok(okAdmin.data.token);
  const adminToken = okAdmin.data.token;

  // Create Subadmins in APPROVED, PENDING, REJECTED, and SUSPENDED states
  await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "cyber_sub_ok", password: "SubPassword123!" }
  });
  await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "cyber_sub_susp", password: "SubPassword123!" }
  });
  sqlite.prepare("UPDATE subadmins SET active = 0, approval_status = 'SUSPENDED' WHERE username = ?").run("cyber_sub_susp");

  await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "cyber_sub_pend", password: "SubPassword123!" }
  });
  sqlite.prepare("UPDATE subadmins SET active = 0, approval_status = 'PENDING' WHERE username = ?").run("cyber_sub_pend");

  await api(env, "/api/admin/subadmins", {
    method: "POST",
    token: adminToken,
    body: { username: "cyber_sub_rej", password: "SubPassword123!" }
  });
  sqlite.prepare("UPDATE subadmins SET active = 0, approval_status = 'REJECTED', rejection_reason = 'Incomplete docs' WHERE username = ?").run("cyber_sub_rej");

  // Subadmin invalid credentials -> 401
  const badSub = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "cyber_sub_ok", password: "wrong-password" }
  });
  assert.equal(badSub.status, 401);

  // Subadmin status gating -> 403 for PENDING, REJECTED, SUSPENDED
  const pendSub = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "cyber_sub_pend", password: "SubPassword123!" }
  });
  assert.equal(pendSub.status, 403);
  assert.match(pendSub.data.error, /pending/i);

  const rejSub = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "cyber_sub_rej", password: "SubPassword123!" }
  });
  assert.equal(rejSub.status, 403);
  assert.match(rejSub.data.error, /rejected/i);

  const suspSub = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "cyber_sub_susp", password: "SubPassword123!" }
  });
  assert.equal(suspSub.status, 403);
  assert.match(suspSub.data.error, /suspended/i);

  // Approved Subadmin login succeeds and stays isolated from Admin-only endpoints
  const okSub = await api(env, "/api/subadmin/login", {
    method: "POST",
    body: { username: "cyber_sub_ok", password: "SubPassword123!" }
  });
  assert.equal(okSub.status, 200);
  assert.equal(okSub.data.ok, true);
  assert.ok(okSub.data.token);

  const subAdminAccessDenied = await api(env, "/api/admin/overview", { token: okSub.data.token });
  assert.equal(subAdminAccessDenied.status, 401);

  const adminOverviewOk = await api(env, "/api/admin/overview", { token: adminToken });
  assert.equal(adminOverviewOk.status, 200);
});







