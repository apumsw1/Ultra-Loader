import { ADMIN_PAGE } from "./ui.js";
import {
  handlePublicConfigApi,
  handleSubadminDashboardApi,
  handleAdminSubadminExtensions
} from "./subadmin.js";
import {
  MAX_SCREENSHOT_BYTES,
  ORDER_WINDOW_MS,
  DEFAULT_SCREENSHOT_RETENTION_DAYS,
  DEFAULT_TIME_TOLERANCE_SEC,
  DEFAULT_AI_CONFIDENCE_THRESHOLD,
  DEFAULT_WORKERS_AI_VISION_MODEL,
  SUPPORTED_WORKERS_AI_VISION_MODELS,
  MAX_APK_BYTES,
  APK_CHUNK_BYTES,
  isValidUpiId,
  normalizeRemark,
  generateUniquePaymentRemark,
  cleanStr,
  normalizeUtr,
  utrNormSql,
  sha256Bytes,
  bytesToBase64,
  base64ToBytes,
  inspectImageBytes,
  resolveWorkersAiVisionModel,
  checkWorkersAiModelAvailability,
  getAiVisionStatus,
  analyzeScreenshotEvidence,
  evaluateVerificationChecks,
  inspectApkBytes,
  inspectAppUploadFile
} from "./forensics.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Device-Id"
};

const enc = new TextEncoder();

const PAYMENT_METHODS = new Set(["PHONEPE", "GPAY", "PAYTM", "BHIM", "UPI_OTHER", "QR_OTHER_PHONE"]);
const VALID_CURRENCIES = new Set(["INR", "USD"]);
const PAYMENT_SIGNALS = new Set(["DETECTED_SUCCESS", "PENDING", "CANCELLED", "FAILED"]);
const ALLOWED_PAYMENT_STATUSES = new Set([
  "Pending",
  "Provisional",
  "Pending Review",
  "Successful",
  "Cancelled",
  "Failed",
  "Rejected",
  "Expired"
]);
const APP_SLOTS = {
  ULTRA_LOADER: "ULTRA LOADER",
  VPN_APP: "VPN APP"
};
function resolveAppSlot(raw) {
  const s = str(raw, 40).toUpperCase().replace(/\s+/g, "_");
  if (s === "ULTRA_LOADER" || s === "ULTRALOADER") return { appSlot: "ULTRA_LOADER", appName: "ULTRA LOADER" };
  if (s === "VPN_APP" || s === "VPNAPP") return { appSlot: "VPN_APP", appName: "VPN APP" };
  return null;
}
const PACKAGE_VERSION_KEY = "packages_version";
const PACKAGE_UPDATED_AT_KEY = "packages_updated_at";

const DEFAULT_PRICING_PLANS = [
  { id: "plan_1d", name: "1 Day", durationDays: 1, durationMinutes: 1440, price: 50, currency: "INR", sortOrder: 1 },
  { id: "plan_2d", name: "2 Days", durationDays: 2, durationMinutes: 2880, price: 100, currency: "INR", sortOrder: 2 },
  { id: "plan_3d", name: "3 Days", durationDays: 3, durationMinutes: 4320, price: 150, currency: "INR", sortOrder: 3 },
  { id: "plan_7d", name: "7 Days", durationDays: 7, durationMinutes: 10080, price: 200, currency: "INR", sortOrder: 4 },
  { id: "plan_15d", name: "15 Days", durationDays: 15, durationMinutes: 21600, price: 300, currency: "INR", sortOrder: 5 },
  { id: "plan_30d", name: "30 Days", durationDays: 30, durationMinutes: 43200, price: 400, currency: "INR", sortOrder: 6 }
];

const json = (data, status = 200, extraHeaders = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    ...CORS,
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders
  }
});

const nowISO = () => new Date().toISOString();

function parsePaging(urlObj, defaultSize = 12, maxSize = 100) {
  const page = Math.max(1, Number.parseInt(urlObj.searchParams.get("page") || "1", 10) || 1);
  const rawSize = Number.parseInt(urlObj.searchParams.get("pageSize") || String(defaultSize), 10) || defaultSize;
  const pageSize = Math.max(1, Math.min(maxSize, rawSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function paginateSlice(items, page, pageSize) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    rows: items.slice(start, start + pageSize),
    pagination: { page: safePage, pageSize, total, totalPages }
  };
}

function paginateMeta(total, page, pageSize) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return {
    page: Math.min(page, totalPages),
    pageSize,
    total,
    totalPages
  };
}

async function cleanupExpiredDeviceRegistries(db, now = nowISO()) {
  const results = await db.batch([
    db.prepare(`
      UPDATE activation_keys
      SET status = 'EXPIRED'
      WHERE COALESCE(deleted, 0) = 0 AND revoked = 0 AND COALESCE(disabled, 0) = 0 AND expires_at <= ? AND status <> 'EXPIRED'
    `).bind(now),

    db.prepare(`
      UPDATE activation_keys
      SET status = 'REVOKED'
      WHERE COALESCE(deleted, 0) = 0 AND revoked = 1 AND status <> 'REVOKED'
    `),

    db.prepare(`
      DELETE FROM devices
      WHERE key_hash IN (
        SELECT key_hash
        FROM activation_keys
        WHERE expires_at <= ? OR revoked = 1 OR COALESCE(deleted, 0) = 1
      )
    `).bind(now),

    db.prepare(`
      UPDATE activation_keys
      SET status = 'DISABLED'
      WHERE COALESCE(deleted, 0) = 0 AND revoked = 0 AND COALESCE(disabled, 0) = 1 AND status <> 'DISABLED'
    `)
  ]);

  return Number(results[2]?.meta?.changes || 0);
}

const str = (v, max = 500) => String(v ?? "").trim().slice(0, max);

function b64u(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function unb64u(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  s += "=".repeat((4 - s.length % 4) % 4);
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(d)]
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");
}

async function hmac(s, secret) {
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  return new Uint8Array(
    await crypto.subtle.sign("HMAC", k, enc.encode(s))
  );
}

async function tokenFor(payload, secret) {
  const p = b64u(enc.encode(JSON.stringify({
    ...payload,
    exp: Date.now() + 8 * 60 * 60 * 1000
  })));

  return p + "." + b64u(await hmac(p, secret));
}

async function verifyToken(token, secret) {
  try {
    const a = token.split(".");
    if (a.length !== 2) return null;

    const expected = await hmac(a[0], secret);
    const got = unb64u(a[1]);

    if (expected.length !== got.length) return null;

    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
      diff |= expected[i] ^ got[i];
    }

    if (diff) return null;

    const p = JSON.parse(
      new TextDecoder().decode(unb64u(a[0]))
    );

    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

function makeKey(customSuffix = "") {
  const suffix = str(customSuffix, 80).replace(/^UL-/i, "").toUpperCase();

  if (suffix) {
    if (!/^[A-Z0-9][A-Z0-9-]{2,79}$/.test(suffix)) {
      throw new Error("Custom key suffix must be 3–80 letters, numbers or hyphens");
    }
    return "UL-" + suffix;
  }

  return "UL-" + [...crypto.getRandomValues(new Uint8Array(18))]
    .map(x => x.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

async function prepareOrderActivationKey(order, nowMs = Date.now(), maxDevices = 1) {
  const key = makeKey();
  const keyHash = await sha256(key);
  const durationMinutes = Math.max(1, Number(order.duration_minutes_snapshot || 1440));
  const durationDays = Math.max(1, Number(order.duration_days_snapshot || 1));
  const expiresAt = new Date(nowMs + durationMinutes * 60000).toISOString();
  const paidAmount = Number(order.amount || 0);
  return { key, keyHash, durationMinutes, durationDays, expiresAt, paidAmount, maxDevices };
}

function buildOrderKeyIssueStmts(db, {
  order,
  keyData,
  now,
  actorType = "SYSTEM",
  actorId = "AI_SCREENSHOT_VERIFIER",
  actionType = "CUSTOMER_AI_SCREENSHOT_PURCHASE",
  txRequestId = "",
  note = ""
}) {
  const reqId = txRequestId || `order_${order.id}_${Date.now()}`;
  const txNote = note || `Purchase (${order.payment_method}, Order ${order.id}${order.upi_txn_ref ? ", UTR: " + order.upi_txn_ref : ""})`;
  return [
    db.prepare(`
      INSERT INTO activation_keys(
        key_hash,key_hint,expires_at,revoked,created_at,max_devices,owner_id,purchase_id,
        paid_amount,duration_minutes,duration_days,plan_id,plan_name,customer_name,order_id,status,activated_at,last_reset_at
      )
      SELECT ?,?,?,0,?,?,'MAIN',?,?,?,?,?,?,?,?,'ACTIVE','',''
      WHERE changes()>0
    `).bind(
      keyData.keyHash,
      keyData.key,
      keyData.expiresAt,
      now,
      keyData.maxDevices,
      order.id,
      keyData.paidAmount,
      keyData.durationMinutes,
      keyData.durationDays,
      order.package_id,
      order.package_name_snapshot || "",
      order.customer_ref || "",
      order.id
    ),
    db.prepare(`
      INSERT INTO key_transactions(
        id,request_id,key_hash,key_hint,owner_id,actor_type,actor_id,action_type,
        plan_id,plan_name,previous_duration_minutes,new_duration_minutes,
        previous_paid_amount,plan_price,charged_amount,new_total_paid,
        previous_expires_at,new_expires_at,balance_before,balance_after,note,created_at
      )
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
      WHERE changes()>0
    `).bind(
      crypto.randomUUID(),
      reqId,
      keyData.keyHash,
      keyData.key,
      "MAIN",
      actorType,
      actorId,
      actionType,
      order.package_id,
      order.package_name_snapshot,
      0,
      keyData.durationMinutes,
      0,
      keyData.paidAmount,
      keyData.paidAmount,
      keyData.paidAmount,
      "",
      keyData.expiresAt,
      0,
      0,
      txNote,
      now
    )
  ];
}

function durationMinutesFromBody(body) {
  if (body.durationMinutes !== undefined && body.durationMinutes !== null && body.durationMinutes !== "") {
    const minutes = Number(body.durationMinutes);
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 3650 * 1440) {
      throw new Error("Validity must be 1 minute to 3650 days");
    }
    return minutes;
  }

  if (body.durationDays !== undefined && body.durationDays !== null && body.durationDays !== "") {
    const days = Number(body.durationDays);
    if (!Number.isSafeInteger(days) || days < 1 || days > 3650) {
      throw new Error("Validity must be 1 to 3650 days");
    }
    return days * 1440;
  }

  if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "") {
    const expiry = Date.parse(body.expiresAt);
    const remaining = expiry - Date.now();
    if (!Number.isFinite(expiry) || remaining < 1 || remaining > 3650 * 86400000) {
      throw new Error("Expiry must be a future date within 3650 days");
    }
    return Math.ceil(remaining / 60000);
  }

  throw new Error("Provide planId, durationMinutes, durationDays, or expiresAt");
}

async function passwordHash(password, salt) {
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt: enc.encode(salt),
    iterations: 100000,
    hash: "SHA-256"
  }, material, 256);

  return [...new Uint8Array(bits)]
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");
}

async function readBody(req) {
  try {
    return await req.json();
  } catch {
    throw new Error("Invalid JSON request");
  }
}

function validDuration(body) {
  const n = Date.now();

  if (body.durationMinutes !== undefined && body.durationMinutes !== null && body.durationMinutes !== "") {
    const m = Number(body.durationMinutes);

    if (!Number.isSafeInteger(m) || m < 1 || m > 3650 * 1440) {
      throw new Error("Validity must be 1 minute to 3650 days");
    }

    return new Date(n + m * 60000).toISOString();
  }

  if (body.durationDays !== undefined && body.durationDays !== null && body.durationDays !== "") {
    const d = Number(body.durationDays);
    if (!Number.isSafeInteger(d) || d < 1 || d > 3650) {
      throw new Error("Validity must be 1 to 3650 days");
    }
    return new Date(n + d * 86400000).toISOString();
  }

  if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "") {
    const t = Date.parse(body.expiresAt);

    if (!Number.isFinite(t) || t <= n || t > n + 3650 * 86400000) {
      throw new Error("Expiry must be a future date within 3650 days");
    }

    return new Date(t).toISOString();
  }

  throw new Error("Provide durationMinutes, durationDays or expiresAt");
}

async function tableInfo(db, table) {
  const r = await db.prepare(`PRAGMA table_info(${table})`).all();
  return r.results || [];
}

async function columns(db, table) {
  const info = await tableInfo(db, table);
  return new Set(info.map(x => x.name));
}

async function ensureColumn(db, table, name, definition) {
  const c = await columns(db, table);

  if (!c.has(name)) {
    await db.prepare(
      `ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`
    ).run();
  }
}

async function migrateDevicesMultiKey(db) {
  const info = await tableInfo(db, "devices");
  const pkCols = info.filter(col => Number(col.pk) > 0);
  if (pkCols.length >= 2) {
    return;
  }

  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS devices_v2 (
      device_id TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      last_seen TEXT NOT NULL,
      created_at TEXT NOT NULL,
      device_name TEXT NOT NULL DEFAULT '',
      device_model TEXT NOT NULL DEFAULT '',
      os_version TEXT NOT NULL DEFAULT '',
      app_version TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (device_id, key_hash)
    )`),
    db.prepare(`INSERT OR IGNORE INTO devices_v2(
      device_id,key_hash,last_seen,created_at,device_name,device_model,os_version,app_version
    )
    SELECT
      device_id,
      key_hash,
      last_seen,
      created_at,
      COALESCE(device_name,''),
      COALESCE(device_model,''),
      COALESCE(os_version,''),
      COALESCE(app_version,'')
    FROM devices`),
    db.prepare("DROP TABLE devices"),
    db.prepare("ALTER TABLE devices_v2 RENAME TO devices"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_last_seen ON devices(last_seen)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_key ON devices(key_hash)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_device ON devices(device_id)")
  ]);
}

async function migratePaymentScreenshotsNonUniqueHash(db) {
  let needsRebuild = false;
  try {
    const idxListRes = await db.prepare("PRAGMA index_list('payment_screenshots')").all();
    const indexes = idxListRes.results || [];
    for (const idx of indexes) {
      if (Number(idx.unique) !== 1) continue;
      const idxName = String(idx.name || "");
      if (!/^[A-Za-z0-9_]+$/.test(idxName)) continue;
      const idxInfoRes = await db.prepare(`PRAGMA index_info('${idxName}')`).all();
      const colNames = (idxInfoRes.results || []).map(c => String(c.name || ""));
      if (colNames.includes("sha256_hash")) {
        needsRebuild = true;
        break;
      }
    }
  } catch {}

  if (!needsRebuild) {
    try {
      const ddlRow = await db.prepare(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='payment_screenshots'"
      ).first();
      const ddl = String(ddlRow?.sql || "");
      if (/sha256_hash\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(ddl)) {
        needsRebuild = true;
      }
    } catch {}
  }

  if (!needsRebuild) return;

  await db.batch([
    db.prepare("DROP TABLE IF EXISTS payment_screenshots_v2"),
    db.prepare(`CREATE TABLE payment_screenshots_v2 (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      sha256_hash TEXT NOT NULL,
      image_data TEXT NOT NULL,
      ocr_text TEXT NOT NULL DEFAULT '',
      extracted_json TEXT NOT NULL DEFAULT '{}',
      uploaded_at TEXT NOT NULL
    )`),
    db.prepare(`INSERT OR IGNORE INTO payment_screenshots_v2(
      id, order_id, mime_type, byte_size, width, height, sha256_hash, image_data, ocr_text, extracted_json, uploaded_at
    )
    SELECT
      id,
      order_id,
      mime_type,
      byte_size,
      width,
      height,
      sha256_hash,
      image_data,
      COALESCE(ocr_text, ''),
      COALESCE(extracted_json, '{}'),
      uploaded_at
    FROM payment_screenshots`),
    db.prepare("DROP TABLE payment_screenshots"),
    db.prepare("ALTER TABLE payment_screenshots_v2 RENAME TO payment_screenshots"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_screenshots_order ON payment_screenshots(order_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_screenshots_sha256 ON payment_screenshots(sha256_hash)")
  ]);
}

async function init(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS activation_keys (
    key_hash TEXT PRIMARY KEY,
    key_hint TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS devices (
    device_id TEXT NOT NULL,
    key_hash TEXT NOT NULL,
    last_seen TEXT NOT NULL,
    created_at TEXT NOT NULL,
    device_name TEXT NOT NULL DEFAULT '',
    device_model TEXT NOT NULL DEFAULT '',
    os_version TEXT NOT NULL DEFAULT '',
    app_version TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (device_id, key_hash)
  )`).run();

  await ensureColumn(db, "devices", "device_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "devices", "device_model", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "devices", "os_version", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "devices", "app_version", "TEXT NOT NULL DEFAULT ''");
  await migrateDevicesMultiKey(db);

  await db.prepare(`CREATE TABLE IF NOT EXISTS app_updates (
    id INTEGER PRIMARY KEY CHECK(id=1),
    version_code INTEGER NOT NULL DEFAULT 1,
    version_name TEXT NOT NULL DEFAULT '1.0',
    download_url TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    force_update INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS flash_messages (
    id INTEGER PRIMARY KEY CHECK(id=1),
    title TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 0,
    file_url TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();

  await ensureColumn(db, "flash_messages", "title", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "flash_messages", "message", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "flash_messages", "active", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "flash_messages", "file_url", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "flash_messages", "file_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "flash_messages", "updated_at", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`
    INSERT OR IGNORE INTO flash_messages(id,title,message,active,file_url,file_name,updated_at)
    VALUES(1,'','',0,'','',?)
  `).bind(nowISO()).run();

  await ensureColumn(db, "activation_keys", "max_devices", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(db, "activation_keys", "owner_id", "TEXT NOT NULL DEFAULT 'MAIN'");
  await ensureColumn(db, "activation_keys", "purchase_id", "TEXT");
  await ensureColumn(db, "activation_keys", "paid_amount", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "activation_keys", "duration_minutes", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "activation_keys", "duration_days", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "activation_keys", "plan_id", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "plan_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "customer_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "order_id", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "status", "TEXT NOT NULL DEFAULT 'ACTIVE'");
  await ensureColumn(db, "activation_keys", "activated_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "last_reset_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "deleted", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "activation_keys", "deleted_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "deleted_by", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "disabled", "INTEGER NOT NULL DEFAULT 0");

  await db.prepare(`CREATE TABLE IF NOT EXISTS pricing_plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    duration_days INTEGER NOT NULL,
    duration_minutes INTEGER NOT NULL,
    price INTEGER NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'INR',
    deleted INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NOT NULL DEFAULT '',
    deleted_by TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "pricing_plans", "description", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "pricing_plans", "currency", "TEXT NOT NULL DEFAULT 'INR'");
  await ensureColumn(db, "pricing_plans", "deleted", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "pricing_plans", "deleted_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "pricing_plans", "deleted_by", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`CREATE TABLE IF NOT EXISTS package_history (
    id TEXT PRIMARY KEY,
    package_id TEXT NOT NULL,
    package_name TEXT NOT NULL,
    action TEXT NOT NULL,
    actor TEXT NOT NULL DEFAULT 'MAIN',
    price INTEGER NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    active INTEGER NOT NULL DEFAULT 1,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS payment_orders (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL UNIQUE,
    device_id TEXT NOT NULL,
    customer_ref TEXT NOT NULL DEFAULT '',
    package_id TEXT NOT NULL,
    package_name_snapshot TEXT NOT NULL,
    duration_days_snapshot INTEGER NOT NULL,
    duration_minutes_snapshot INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    payment_method TEXT NOT NULL,
    recipient_upi TEXT NOT NULL DEFAULT '',
    recipient_name TEXT NOT NULL DEFAULT '',
    recipient_name_verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
    expected_amount INTEGER NOT NULL DEFAULT 0,
    unique_remark TEXT,
    payer_name_reference TEXT NOT NULL DEFAULT '',
    verification_mode TEXT NOT NULL DEFAULT 'UPI_ADMIN_CONFIRM',
    verification_status TEXT NOT NULL DEFAULT 'PENDING',
    payment_status TEXT NOT NULL DEFAULT 'Pending',
    activation_status TEXT NOT NULL DEFAULT 'Pending',
    verification_result TEXT NOT NULL DEFAULT 'NONE',
    verification_reasons TEXT NOT NULL DEFAULT '',
    verification_confidence INTEGER NOT NULL DEFAULT 0,
    manipulation_score INTEGER NOT NULL DEFAULT 0,
    ai_analysis_json TEXT NOT NULL DEFAULT '{}',
    payer_info TEXT NOT NULL DEFAULT '',
    client_signal TEXT NOT NULL DEFAULT 'NONE',
    client_signal_source TEXT NOT NULL DEFAULT '',
    client_signal_detail TEXT NOT NULL DEFAULT '',
    upi_txn_ref TEXT,
    transaction_id TEXT,
    utr TEXT,
    provider_reference TEXT NOT NULL DEFAULT '',
    payment_date TEXT NOT NULL DEFAULT '',
    payment_time TEXT NOT NULL DEFAULT '',
    payment_timestamp TEXT NOT NULL DEFAULT '',
    screenshot_id TEXT NOT NULL DEFAULT '',
    screenshot_uploaded_at TEXT NOT NULL DEFAULT '',
    payment_tracking_id TEXT,
    confirmed_by TEXT NOT NULL DEFAULT '',
    admin_note TEXT NOT NULL DEFAULT '',
    activation_key_id TEXT NOT NULL DEFAULT '',
    generated_key_hash TEXT NOT NULL DEFAULT '',
    generated_key_hint TEXT NOT NULL DEFAULT '',
    paid_at TEXT NOT NULL DEFAULT '',
    verified_at TEXT NOT NULL DEFAULT '',
    key_generated_at TEXT NOT NULL DEFAULT '',
    activated_at TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL DEFAULT '',
    cancelled_at TEXT NOT NULL DEFAULT '',
    deleted INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NOT NULL DEFAULT '',
    deleted_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "payment_orders", "recipient_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "recipient_name_verification_status", "TEXT NOT NULL DEFAULT 'UNVERIFIED'");
  await ensureColumn(db, "payment_orders", "expected_amount", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "payment_orders", "unique_remark", "TEXT");
  await ensureColumn(db, "payment_orders", "payer_name_reference", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "verification_status", "TEXT NOT NULL DEFAULT 'PENDING'");
  await ensureColumn(db, "payment_orders", "transaction_id", "TEXT");
  await ensureColumn(db, "payment_orders", "utr", "TEXT");
  await ensureColumn(db, "payment_orders", "provider_reference", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "activation_key_id", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "verified_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "verification_result", "TEXT NOT NULL DEFAULT 'NONE'");
  await ensureColumn(db, "payment_orders", "verification_reasons", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "verification_confidence", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "payment_orders", "manipulation_score", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "payment_orders", "ai_analysis_json", "TEXT NOT NULL DEFAULT '{}'");
  await ensureColumn(db, "payment_orders", "payer_info", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "payment_date", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "payment_time", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "payment_timestamp", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "screenshot_id", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "screenshot_uploaded_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "payment_tracking_id", "TEXT");
  await ensureColumn(db, "payment_orders", "duplicate_screenshot_warning", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "payment_orders", "duplicate_screenshot_refs", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "expires_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "cancelled_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "deleted", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "payment_orders", "deleted_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "deleted_by", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`CREATE TABLE IF NOT EXISTS payment_tracking_records (
    payment_tracking_id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    package_id TEXT NOT NULL DEFAULT '',
    package_name TEXT NOT NULL DEFAULT '',
    expected_amount INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    recipient_upi TEXT NOT NULL DEFAULT '',
    unique_remark TEXT NOT NULL DEFAULT '',
    screenshot_object_key TEXT NOT NULL DEFAULT '',
    screenshot_submitted_at TEXT NOT NULL DEFAULT '',
    verification_status TEXT NOT NULL DEFAULT 'SUBMITTED',
    verification_reason TEXT NOT NULL DEFAULT '',
    extracted_transaction_id TEXT NOT NULL DEFAULT '',
    extracted_utr TEXT NOT NULL DEFAULT '',
    extracted_amount INTEGER NOT NULL DEFAULT 0,
    extracted_remark TEXT NOT NULL DEFAULT '',
    provider_reference TEXT NOT NULL DEFAULT '',
    manual_review_note TEXT NOT NULL DEFAULT '',
    activation_key_id TEXT NOT NULL DEFAULT '',
    activation_key_generated_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS upi_configuration (
    id INTEGER PRIMARY KEY CHECK(id=1),
    active_upi_id TEXT NOT NULL DEFAULT '',
    receiver_name TEXT NOT NULL DEFAULT '',
    verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
    verification_provider TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT ''
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS payment_webhook_events (
    event_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT '',
    order_id TEXT NOT NULL DEFAULT '',
    transaction_id TEXT NOT NULL DEFAULT '',
    utr TEXT NOT NULL DEFAULT '',
    amount INTEGER NOT NULL DEFAULT 0,
    payload_hash TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PROCESSED',
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS payment_screenshots (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    sha256_hash TEXT NOT NULL,
    storage_backend TEXT NOT NULL DEFAULT 'D1',
    object_key TEXT NOT NULL DEFAULT '',
    image_data TEXT NOT NULL DEFAULT '',
    ocr_text TEXT NOT NULL DEFAULT '',
    extracted_json TEXT NOT NULL DEFAULT '{}',
    purged_at TEXT NOT NULL DEFAULT '',
    uploaded_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "payment_screenshots", "storage_backend", "TEXT NOT NULL DEFAULT 'D1'");
  await ensureColumn(db, "payment_screenshots", "object_key", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_screenshots", "ocr_text", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_screenshots", "extracted_json", "TEXT NOT NULL DEFAULT '{}'");
  await ensureColumn(db, "payment_screenshots", "purged_at", "TEXT NOT NULL DEFAULT ''");
  await migratePaymentScreenshotsNonUniqueHash(db);

  await db.prepare(`CREATE TABLE IF NOT EXISTS purchase_audit_logs (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    key_hash TEXT NOT NULL DEFAULT '',
    key_hint TEXT NOT NULL DEFAULT '',
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS activation_key_requests (
    id TEXT PRIMARY KEY,
    requester_type TEXT NOT NULL DEFAULT 'PUBLIC',
    requester_id TEXT NOT NULL DEFAULT '',
    customer_ref TEXT NOT NULL DEFAULT '',
    device_id TEXT NOT NULL DEFAULT '',
    plan_id TEXT NOT NULL DEFAULT '',
    plan_name TEXT NOT NULL DEFAULT '',
    amount INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'PENDING',
    order_id TEXT NOT NULL DEFAULT '',
    key_hash TEXT NOT NULL DEFAULT '',
    key_hint TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    deleted INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NOT NULL DEFAULT '',
    deleted_by TEXT NOT NULL DEFAULT '',
    cancelled_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS app_releases (
    id TEXT PRIMARY KEY,
    app_slot TEXT NOT NULL,
    app_name TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    version_number TEXT NOT NULL DEFAULT '',
    version_code INTEGER NOT NULL DEFAULT 1,
    release_notes TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL,
    file_type TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    file_size INTEGER NOT NULL,
    sha256_hash TEXT NOT NULL,
    storage_mode TEXT NOT NULL DEFAULT 'D1_CHUNKS',
    storage_key TEXT NOT NULL DEFAULT '',
    is_published INTEGER NOT NULL DEFAULT 0,
    download_enabled INTEGER NOT NULL DEFAULT 1,
    uploaded_by TEXT NOT NULL DEFAULT 'MAIN',
    deleted INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NOT NULL DEFAULT '',
    deleted_by TEXT NOT NULL DEFAULT '',
    released_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "app_releases", "display_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "app_releases", "file_type", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "app_releases", "deleted", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "app_releases", "deleted_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "app_releases", "deleted_by", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`CREATE TABLE IF NOT EXISTS app_release_chunks (
    release_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    chunk_data TEXT NOT NULL,
    PRIMARY KEY (release_id, chunk_index)
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS admin_activity_logs (
    id TEXT PRIMARY KEY,
    actor TEXT NOT NULL DEFAULT 'MAIN',
    module TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS public_rate_limits (
    bucket_key TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    hit_count INTEGER NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS subadmin_pricing_overrides (
    subadmin_id TEXT NOT NULL,
    plan_id TEXT NOT NULL,
    price INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (subadmin_id, plan_id)
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS subadmins (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    balance INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "subadmins", "first_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "last_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "mobile_number", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "mobile_country_code", "TEXT NOT NULL DEFAULT '+91'");
  await ensureColumn(db, "subadmins", "whatsapp_number", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "whatsapp_country_code", "TEXT NOT NULL DEFAULT '+91'");
  await ensureColumn(db, "subadmins", "mobile_verification_status", "TEXT NOT NULL DEFAULT 'UNVERIFIED'");
  await ensureColumn(db, "subadmins", "whatsapp_verification_status", "TEXT NOT NULL DEFAULT 'UNVERIFIED'");
  await ensureColumn(db, "subadmins", "date_of_birth", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "country", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "location", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "approval_status", "TEXT NOT NULL DEFAULT 'APPROVED'");
  await ensureColumn(db, "subadmins", "account_status", "TEXT NOT NULL DEFAULT 'ACTIVE'");
  await ensureColumn(db, "subadmins", "applicant_submission_status", "TEXT NOT NULL DEFAULT 'PENDING'");
  await ensureColumn(db, "subadmins", "applicant_confirmed_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "approved_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "rejected_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "subadmins", "rejection_reason", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`CREATE TABLE IF NOT EXISTS subadmin_signup_sessions (
    id TEXT PRIMARY KEY,
    mobile_number TEXT NOT NULL,
    mobile_country_code TEXT NOT NULL DEFAULT '+91',
    whatsapp_number TEXT NOT NULL,
    whatsapp_country_code TEXT NOT NULL DEFAULT '+91',
    same_as_mobile INTEGER NOT NULL DEFAULT 0,
    mobile_verified INTEGER NOT NULL DEFAULT 0,
    whatsapp_verified INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    consumed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS whatsapp_otps (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    whatsapp_number TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    status TEXT NOT NULL DEFAULT 'PENDING',
    delivery_status TEXT NOT NULL DEFAULT 'PENDING',
    delivery_error TEXT NOT NULL DEFAULT '',
    meta_message_id TEXT NOT NULL DEFAULT '',
    last_sent_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS subadmin_applications (
    id TEXT PRIMARY KEY,
    subadmin_id TEXT NOT NULL,
    application_status TEXT NOT NULL DEFAULT 'PENDING',
    pdf_token_hash TEXT NOT NULL DEFAULT '',
    registration_date TEXT NOT NULL,
    review_date TEXT NOT NULL DEFAULT '',
    reviewed_by TEXT NOT NULL DEFAULT '',
    rejection_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "subadmin_applications", "admin_note", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`CREATE TABLE IF NOT EXISTS subadmin_forms (
    id TEXT PRIMARY KEY,
    subadmin_id TEXT NOT NULL,
    form_type TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    details_json TEXT NOT NULL DEFAULT '{}',
    details_text TEXT NOT NULL DEFAULT '',
    attachment_name TEXT NOT NULL DEFAULT '',
    attachment_mime TEXT NOT NULL DEFAULT '',
    attachment_size INTEGER NOT NULL DEFAULT 0,
    attachment_data TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PENDING',
    admin_note TEXT NOT NULL DEFAULT '',
    status_history_json TEXT NOT NULL DEFAULT '[]',
    reviewed_by TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_subadmin_forms_subadmin ON subadmin_forms(subadmin_id, created_at)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_subadmin_forms_status ON subadmin_forms(status, form_type, created_at)`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS subadmin_balance_requests (
    id TEXT PRIMARY KEY,
    subadmin_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'UPI',
    recipient_upi TEXT NOT NULL DEFAULT '',
    screenshot_id TEXT NOT NULL DEFAULT '',
    utr_ref TEXT NOT NULL DEFAULT '',
    duplicate_screenshot_warning INTEGER NOT NULL DEFAULT 0,
    duplicate_screenshot_refs TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
    admin_note TEXT NOT NULL DEFAULT '',
    approved_by TEXT NOT NULL DEFAULT '',
    approved_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "subadmin_balance_requests", "duplicate_screenshot_warning", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "subadmin_balance_requests", "duplicate_screenshot_refs", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`CREATE TABLE IF NOT EXISTS subadmin_login_history (
    id TEXT PRIMARY KEY,
    subadmin_id TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'SUCCESS',
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS wallet_transactions (
    id TEXT PRIMARY KEY,
    subadmin_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    type TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    actor_id TEXT NOT NULL,
    request_id TEXT UNIQUE,
    created_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "wallet_transactions", "username_snapshot", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "wallet_transactions", "key_hash", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "wallet_transactions", "key_hint", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "wallet_transactions", "balance_before", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "wallet_transactions", "balance_after", "INTEGER NOT NULL DEFAULT 0");

  await db.prepare(`CREATE TABLE IF NOT EXISTS key_transactions (
    id TEXT PRIMARY KEY,
    request_id TEXT UNIQUE,
    key_hash TEXT NOT NULL,
    key_hint TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    actor_type TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    plan_id TEXT NOT NULL DEFAULT '',
    plan_name TEXT NOT NULL DEFAULT '',
    previous_duration_minutes INTEGER NOT NULL DEFAULT 0,
    new_duration_minutes INTEGER NOT NULL DEFAULT 0,
    previous_paid_amount INTEGER NOT NULL DEFAULT 0,
    plan_price INTEGER NOT NULL DEFAULT 0,
    charged_amount INTEGER NOT NULL DEFAULT 0,
    new_total_paid INTEGER NOT NULL DEFAULT 0,
    previous_expires_at TEXT NOT NULL DEFAULT '',
    new_expires_at TEXT NOT NULL DEFAULT '',
    balance_before INTEGER NOT NULL DEFAULT 0,
    balance_after INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS billing_requests (
    request_id TEXT PRIMARY KEY,
    actor_type TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    key_hash TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'COMPLETED',
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS ul_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL
  )`).run();

  await db.prepare(`
    INSERT OR IGNORE INTO ul_settings(setting_key,setting_value)
    VALUES('key_price','200')
  `).run();

  const existingUpiCfg = await db.prepare("SELECT id FROM upi_configuration WHERE id=1").first();
  if (!existingUpiCfg) {
    const legacySetting = await db.prepare(
      "SELECT setting_value FROM ul_settings WHERE setting_key='owner_upi_id'"
    ).first();
    const legacyVal = str(legacySetting?.setting_value || "", 120);
    if (legacyVal && isValidUpiId(legacyVal)) {
      await db.prepare(`
        INSERT OR IGNORE INTO upi_configuration(
          id, active_upi_id, receiver_name, verification_status, verification_provider, updated_at, updated_by
        ) VALUES(1, ?, '', 'UNVERIFIED', '', ?, 'MIGRATION')
      `).bind(legacyVal, nowISO()).run();
    }
  }

  await db.prepare(`
    INSERT OR IGNORE INTO ul_settings(setting_key,setting_value)
    VALUES('ai_confidence_threshold', ?)
  `).bind(String(DEFAULT_AI_CONFIDENCE_THRESHOLD)).run();

  await db.prepare(`
    INSERT OR IGNORE INTO ul_settings(setting_key,setting_value)
    VALUES('payment_time_tolerance_sec', ?)
  `).bind(String(DEFAULT_TIME_TOLERANCE_SEC)).run();

  await db.prepare(`
    INSERT OR IGNORE INTO ul_settings(setting_key,setting_value)
    VALUES('workers_ai_vision_model', ?)
  `).bind(DEFAULT_WORKERS_AI_VISION_MODEL).run();

  await db.prepare(`
    INSERT OR IGNORE INTO ul_settings(setting_key,setting_value)
    VALUES('screenshot_retention_days', ?)
  `).bind(String(DEFAULT_SCREENSHOT_RETENTION_DAYS)).run();

  await db.prepare(`
    INSERT OR IGNORE INTO ul_settings(setting_key,setting_value)
    VALUES(?, '1')
  `).bind(PACKAGE_VERSION_KEY).run();

  await db.prepare(`
    INSERT OR IGNORE INTO ul_settings(setting_key,setting_value)
    VALUES(?, ?)
  `).bind(PACKAGE_UPDATED_AT_KEY, nowISO()).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS key_requests (
    request_id TEXT PRIMARY KEY,
    subadmin_id TEXT NOT NULL,
    key_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();

  await db.prepare("CREATE INDEX IF NOT EXISTS idx_keys_owner ON activation_keys(owner_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_keys_deleted_status ON activation_keys(deleted, status, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_key ON devices(key_hash)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_device ON devices(device_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_last_seen ON devices(last_seen)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_wallet_sub ON wallet_transactions(subadmin_id,created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_key_tx_key ON key_transactions(key_hash,created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_key_tx_owner ON key_transactions(owner_id,created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_package_history_created ON package_history(package_id, created_at)").run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_unique_remark ON payment_orders(unique_remark) WHERE unique_remark IS NOT NULL AND unique_remark <> ''").run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_tx ON payment_orders(upi_txn_ref) WHERE upi_txn_ref IS NOT NULL AND upi_txn_ref <> ''").run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_transaction_id ON payment_orders(transaction_id) WHERE transaction_id IS NOT NULL AND transaction_id <> ''").run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_utr ON payment_orders(utr) WHERE utr IS NOT NULL AND utr <> ''").run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_key ON payment_orders(generated_key_hash) WHERE generated_key_hash IS NOT NULL AND generated_key_hash <> ''").run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_tracking_id ON payment_orders(payment_tracking_id) WHERE payment_tracking_id IS NOT NULL AND payment_tracking_id <> ''").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_orders_device ON payment_orders(device_id, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_orders_deleted_status ON payment_orders(deleted, payment_status, activation_status, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_tracking_user ON payment_tracking_records(user_id, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_tracking_status ON payment_tracking_records(verification_status, updated_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_screenshots_order ON payment_screenshots(order_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_screenshots_sha256 ON payment_screenshots(sha256_hash)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_purchase_audit_order ON purchase_audit_logs(order_id, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_key_req_status ON activation_key_requests(deleted, status, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_app_releases_slot ON app_releases(app_slot, deleted, is_published, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_admin_activity_created ON admin_activity_logs(module, created_at)").run();

  await db.prepare(`
    UPDATE ul_settings
    SET setting_value = 'https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2'
    WHERE setting_key = 'subadmin_whatsapp_group_url'
      AND setting_value = 'https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=sh&p=a&iam=2'
  `).run();

  const seededFlag = await db.prepare(
    "SELECT setting_value FROM ul_settings WHERE setting_key='pricing_seeded_v1'"
  ).first();

  if (!seededFlag) {
    const t = nowISO();
    const stmts = DEFAULT_PRICING_PLANS.map(p =>
      db.prepare(`
        INSERT OR IGNORE INTO pricing_plans(
          id,name,duration_days,duration_minutes,price,is_default,active,sort_order,created_at,updated_at
        ) VALUES(?,?,?,?,?,1,1,?,?,?)
      `).bind(p.id, p.name, p.durationDays, p.durationMinutes, p.price, p.sortOrder, t, t)
    );
    stmts.push(
      db.prepare("INSERT OR IGNORE INTO ul_settings(setting_key,setting_value) VALUES('pricing_seeded_v1','1')")
    );
    await db.batch(stmts);
  }

  const backfillFlag = await db.prepare(
    "SELECT setting_value FROM ul_settings WHERE setting_key='keys_pricing_backfill_v1'"
  ).first();

  if (!backfillFlag) {
    const now = nowISO();
    await db.batch([
      db.prepare(`
        UPDATE activation_keys
        SET status = CASE
          WHEN revoked = 1 THEN 'REVOKED'
          WHEN expires_at <= ? THEN 'EXPIRED'
          ELSE 'ACTIVE'
        END
      `).bind(now),
      db.prepare(`
        UPDATE activation_keys
        SET paid_amount = COALESCE((
          SELECT ABS(w.amount)
          FROM wallet_transactions w
          WHERE w.request_id = activation_keys.purchase_id AND w.amount < 0
          LIMIT 1
        ), paid_amount)
        WHERE paid_amount = 0 AND purchase_id IS NOT NULL AND purchase_id <> ''
      `),
      db.prepare(`
        UPDATE activation_keys
        SET duration_minutes = MAX(1, CAST(ROUND((julianday(expires_at) - julianday(created_at)) * 1440.0) AS INTEGER)),
            duration_days = MAX(1, CAST((MAX(1, ROUND((julianday(expires_at) - julianday(created_at)) * 1440.0)) + 1439) / 1440 AS INTEGER))
        WHERE duration_minutes = 0
      `),
      db.prepare(`
        UPDATE activation_keys
        SET activated_at = COALESCE((
          SELECT MIN(d.created_at) FROM devices d WHERE d.key_hash = activation_keys.key_hash
        ), '')
        WHERE activated_at = ''
      `),
      db.prepare("INSERT OR IGNORE INTO ul_settings(setting_key,setting_value) VALUES('keys_pricing_backfill_v1','1')")
    ]);
  }
}

async function auth(req, env) {
  const h = req.headers.get("Authorization") || "";
  const t = h.replace(/^Bearer\s+/i, "");
  return t ? verifyToken(t, env.SESSION_SECRET) : null;
}

async function getPrice(db) {
  const r = await db.prepare(
    "SELECT setting_value FROM ul_settings WHERE setting_key='key_price'"
  ).first();

  return Math.max(0, Number(r?.setting_value ?? 200));
}

async function getSystemSettings(db, env = null) {
  const rows = await db.prepare(
    "SELECT setting_key, setting_value FROM ul_settings WHERE setting_key IN ('key_price','ai_confidence_threshold','payment_time_tolerance_sec','workers_ai_vision_model','screenshot_retention_days')"
  ).all();
  const map = new Map((rows.results || []).map(r => [r.setting_key, r.setting_value]));
  const rawWorkersModel = str(map.get("workers_ai_vision_model") || "", 120);
  const resolvedModel = rawWorkersModel && SUPPORTED_WORKERS_AI_VISION_MODELS.includes(rawWorkersModel)
    ? rawWorkersModel
    : "";
  const rawRetention = Number(map.get("screenshot_retention_days") ?? env?.SCREENSHOT_RETENTION_DAYS ?? DEFAULT_SCREENSHOT_RETENTION_DAYS);
  const retentionDays = Number.isFinite(rawRetention)
    ? Math.max(1, Math.min(3650, Math.round(rawRetention)))
    : DEFAULT_SCREENSHOT_RETENTION_DAYS;
  return {
    key_price: Math.max(0, Number(map.get("key_price") ?? 200)),
    ai_confidence_threshold: Math.max(40, Math.min(99, Number(map.get("ai_confidence_threshold") ?? DEFAULT_AI_CONFIDENCE_THRESHOLD))),
    payment_time_tolerance_sec: Math.max(30, Math.min(900, Number(map.get("payment_time_tolerance_sec") ?? DEFAULT_TIME_TOLERANCE_SEC))),
    workers_ai_vision_model: resolvedModel || DEFAULT_WORKERS_AI_VISION_MODEL,
    screenshot_retention_days: retentionDays
  };
}

async function getActiveUpiConfig(db) {
  try {
    const row = await db.prepare(
      "SELECT active_upi_id, receiver_name, verification_status, verification_provider, updated_at, updated_by FROM upi_configuration WHERE id=1"
    ).first();
    const activeUpi = str(row?.active_upi_id || "", 120);
    if (activeUpi && isValidUpiId(activeUpi)) {
      return {
        upiId: activeUpi,
        receiverName: str(row?.receiver_name || "", 160),
        verificationStatus: str(row?.verification_status || "UNVERIFIED", 40) || "UNVERIFIED",
        verificationProvider: str(row?.verification_provider || "", 60),
        updatedAt: str(row?.updated_at || "", 60),
        updatedBy: str(row?.updated_by || "", 60),
        configured: true
      };
    }
  } catch {}
  try {
    const row = await db.prepare(
      "SELECT setting_value FROM ul_settings WHERE setting_key='owner_upi_id'"
    ).first();
    const val = str(row?.setting_value || "", 120);
    if (val && isValidUpiId(val)) {
      return {
        upiId: val,
        receiverName: "",
        verificationStatus: "UNVERIFIED",
        verificationProvider: "",
        updatedAt: "",
        updatedBy: "",
        configured: true
      };
    }
  } catch {}
  return {
    upiId: "",
    receiverName: "",
    verificationStatus: "UNCONFIGURED",
    verificationProvider: "",
    updatedAt: "",
    updatedBy: "",
    configured: false
  };
}

async function getOwnerUpiId(db) {
  const cfg = await getActiveUpiConfig(db);
  return cfg.upiId;
}

async function verifyUpiVpaWithProvider(upiId, env) {
  const cleanUpi = str(upiId, 120);
  if (!isValidUpiId(cleanUpi)) {
    return {
      ok: false,
      configured: false,
      verified: false,
      upiId: cleanUpi,
      receiverName: "",
      verificationStatus: "INVALID_FORMAT",
      provider: "",
      message: "Enter a valid UPI ID format (e.g. merchant@okaxis)."
    };
  }

  if (typeof env?.UPI_VERIFY_API === "function") {
    try {
      const out = await env.UPI_VERIFY_API(cleanUpi);
      if (out?.verified && str(out.receiverName || "", 160)) {
        return {
          ok: true,
          configured: true,
          verified: true,
          upiId: cleanUpi,
          receiverName: str(out.receiverName, 160),
          verificationStatus: "VERIFIED",
          provider: str(out.provider || "CUSTOM_PSP", 60),
          message: "UPI ID verified via PSP provider."
        };
      }
      return {
        ok: false,
        configured: out?.configured !== false,
        verified: false,
        upiId: cleanUpi,
        receiverName: "",
        verificationStatus: out?.configured === false ? "UNAVAILABLE" : "UNVERIFIED",
        provider: str(out?.provider || "CUSTOM_PSP", 60),
        message: str(out?.message || "UPI NAME VERIFICATION UNAVAILABLE", 200)
      };
    } catch (e) {
      return {
        ok: false,
        configured: true,
        verified: false,
        upiId: cleanUpi,
        receiverName: "",
        verificationStatus: "UNAVAILABLE",
        provider: "CUSTOM_PSP",
        message: `UPI NAME VERIFICATION UNAVAILABLE (${str(e?.message || "provider error", 120)})`
      };
    }
  }

  const customUrl = str(env?.UPI_VERIFY_API_URL || "", 500);
  if (customUrl && /^https:\/\//i.test(customUrl)) {
    try {
      const headers = { "Content-Type": "application/json" };
      const token = str(env?.UPI_VERIFY_API_TOKEN || "", 400);
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(customUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ vpa: cleanUpi, upiId: cleanUpi })
      });
      const data = await resp.json().catch(() => null);
      const name = str(
        data?.receiverName ||
        data?.accountHolderName ||
        data?.account_holder_name ||
        data?.customer_name ||
        data?.name_at_bank ||
        data?.vpa_name ||
        data?.beneficiary_name ||
        data?.name ||
        "",
        160
      );
      const valid = resp.ok && (data?.valid === true || data?.verified === true || data?.success === true) && Boolean(name);
      if (valid) {
        return {
          ok: true,
          configured: true,
          verified: true,
          upiId: cleanUpi,
          receiverName: name,
          verificationStatus: "VERIFIED",
          provider: str(data?.provider || "PSP_API", 60),
          message: "UPI ID verified via PSP API."
        };
      }
      return {
        ok: false,
        configured: true,
        verified: false,
        upiId: cleanUpi,
        receiverName: "",
        verificationStatus: "UNVERIFIED",
        provider: "PSP_API",
        message: "UPI NAME VERIFICATION UNAVAILABLE"
      };
    } catch {
      return {
        ok: false,
        configured: true,
        verified: false,
        upiId: cleanUpi,
        receiverName: "",
        verificationStatus: "UNAVAILABLE",
        provider: "PSP_API",
        message: "UPI NAME VERIFICATION UNAVAILABLE"
      };
    }
  }

  const cfId = str(env?.CASHFREE_CLIENT_ID || "", 200);
  const cfSecret = str(env?.CASHFREE_CLIENT_SECRET || "", 200);
  if (cfId && cfSecret) {
    try {
      const base = str(env?.CASHFREE_API_BASE || "https://api.cashfree.com", 200).replace(/\/+$/, "");
      const resp = await fetch(`${base}/verification/upi/validate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-client-id": cfId,
          "x-client-secret": cfSecret
        },
        body: JSON.stringify({ vpa: cleanUpi })
      });
      const data = await resp.json().catch(() => null);
      const name = str(data?.name_at_bank || data?.account_holder_name || "", 160);
      if (resp.ok && (data?.status === "VALID" || data?.valid === true) && name) {
        return {
          ok: true,
          configured: true,
          verified: true,
          upiId: cleanUpi,
          receiverName: name,
          verificationStatus: "VERIFIED",
          provider: "CASHFREE",
          message: "UPI ID verified via Cashfree VPA Validation."
        };
      }
      return {
        ok: false,
        configured: true,
        verified: false,
        upiId: cleanUpi,
        receiverName: "",
        verificationStatus: "UNVERIFIED",
        provider: "CASHFREE",
        message: "UPI NAME VERIFICATION UNAVAILABLE"
      };
    } catch {
      return {
        ok: false,
        configured: true,
        verified: false,
        upiId: cleanUpi,
        receiverName: "",
        verificationStatus: "UNAVAILABLE",
        provider: "CASHFREE",
        message: "UPI NAME VERIFICATION UNAVAILABLE"
      };
    }
  }

  const rzpKey = str(env?.RAZORPAY_KEY_ID || "", 200);
  const rzpSecret = str(env?.RAZORPAY_KEY_SECRET || "", 200);
  if (rzpKey && rzpSecret) {
    try {
      const basic = btoa(`${rzpKey}:${rzpSecret}`);
      const resp = await fetch("https://api.razorpay.com/v1/payments/validate/vpa", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Basic ${basic}`
        },
        body: JSON.stringify({ vpa: cleanUpi })
      });
      const data = await resp.json().catch(() => null);
      const name = str(data?.customer_name || "", 160);
      if (resp.ok && data?.success === true && name) {
        return {
          ok: true,
          configured: true,
          verified: true,
          upiId: cleanUpi,
          receiverName: name,
          verificationStatus: "VERIFIED",
          provider: "RAZORPAY",
          message: "UPI ID verified via Razorpay VPA Validation."
        };
      }
      return {
        ok: false,
        configured: true,
        verified: false,
        upiId: cleanUpi,
        receiverName: "",
        verificationStatus: "UNVERIFIED",
        provider: "RAZORPAY",
        message: "UPI NAME VERIFICATION UNAVAILABLE"
      };
    } catch {
      return {
        ok: false,
        configured: true,
        verified: false,
        upiId: cleanUpi,
        receiverName: "",
        verificationStatus: "UNAVAILABLE",
        provider: "RAZORPAY",
        message: "UPI NAME VERIFICATION UNAVAILABLE"
      };
    }
  }

  return {
    ok: false,
    configured: false,
    verified: false,
    upiId: cleanUpi,
    receiverName: "",
    verificationStatus: "UNAVAILABLE",
    provider: "",
    message: "UPI NAME VERIFICATION UNAVAILABLE"
  };
}

async function storeScreenshotBinary(env, { shotId, orderId, imageBytes, mimeType }) {
  const objectKey = `screenshots/${orderId}/${shotId}`;
  if (env?.SCREENSHOTS_R2 && typeof env.SCREENSHOTS_R2.put === "function") {
    await env.SCREENSHOTS_R2.put(objectKey, imageBytes, {
      httpMetadata: { contentType: mimeType || "image/png" },
      customMetadata: { orderId, shotId }
    });
    return {
      storageBackend: "R2",
      objectKey,
      imageData: ""
    };
  }
  return {
    storageBackend: "D1",
    objectKey: "",
    imageData: bytesToBase64(imageBytes)
  };
}

async function loadScreenshotBytes(env, shot) {
  if (!shot) return { missing: true, purged: false, bytes: null };
  if (shot.purged_at) return { missing: false, purged: true, bytes: null };
  if (shot.storage_backend === "R2" && shot.object_key && env?.SCREENSHOTS_R2 && typeof env.SCREENSHOTS_R2.get === "function") {
    const obj = await env.SCREENSHOTS_R2.get(shot.object_key);
    if (!obj) return { missing: true, purged: false, bytes: null };
    const buf = await obj.arrayBuffer();
    return { missing: false, purged: false, bytes: new Uint8Array(buf) };
  }
  if (shot.image_data) {
    return { missing: false, purged: false, bytes: base64ToBytes(shot.image_data) };
  }
  return { missing: true, purged: false, bytes: null };
}

async function cleanupExpiredScreenshots(db, env, nowMs = Date.now()) {
  const sysCfg = await getSystemSettings(db, env);
  const retentionDays = Math.max(1, Number(sysCfg.screenshot_retention_days || env?.SCREENSHOT_RETENTION_DAYS || DEFAULT_SCREENSHOT_RETENTION_DAYS));
  const cutoffIso = new Date(nowMs - retentionDays * 86400 * 1000).toISOString();
  const now = new Date(nowMs).toISOString();

  const rows = await db.prepare(`
    SELECT ps.id, ps.order_id, ps.storage_backend, ps.object_key,
           po.payment_status, po.verification_status
    FROM payment_screenshots ps
    LEFT JOIN payment_orders po ON po.id = ps.order_id
    WHERE COALESCE(ps.purged_at,'') = ''
      AND ps.uploaded_at <= ?
      AND (
        po.id IS NULL
        OR (
          po.payment_status IN ('Successful', 'Rejected', 'Cancelled', 'Expired', 'Failed')
          AND COALESCE(po.verification_status,'') NOT IN ('MANUAL_REVIEW', 'DISPUTED', 'PENDING_PROVIDER_CONFIRMATION')
        )
      )
    LIMIT 200
  `).bind(cutoffIso).all();

  const targets = rows.results || [];
  let purgedCount = 0;
  for (const r of targets) {
    if (r.storage_backend === "R2" && r.object_key && env?.SCREENSHOTS_R2 && typeof env.SCREENSHOTS_R2.delete === "function") {
      await env.SCREENSHOTS_R2.delete(r.object_key).catch(() => {});
    }
    await db.prepare(
      "UPDATE payment_screenshots SET image_data='', ocr_text='', purged_at=? WHERE id=?"
    ).bind(now, r.id).run();
    purgedCount++;
  }
  return purgedCount;
}

function recordPurchaseAuditStmt(db, {
  orderId,
  keyHash = "",
  keyHint = "",
  actor,
  action,
  reason = "",
  details = {},
  createdAt = nowISO()
}) {
  return db.prepare(`
    INSERT INTO purchase_audit_logs(
      id, order_id, key_hash, key_hint, actor, action, reason, details_json, created_at
    ) VALUES(?,?,?,?,?,?,?,?,?)
  `).bind(
    crypto.randomUUID(),
    orderId,
    keyHash || "",
    keyHint || "",
    actor,
    action,
    str(reason, 500),
    JSON.stringify(details || {}),
    createdAt
  );
}

function recordAdminActivityStmt(db, {
  actor = "MAIN",
  module,
  action,
  targetType = "",
  targetId = "",
  summary = "",
  details = {},
  createdAt = nowISO()
}) {
  return db.prepare(`
    INSERT INTO admin_activity_logs(
      id, actor, module, action, target_type, target_id, summary, details_json, created_at
    ) VALUES(?,?,?,?,?,?,?,?,?)
  `).bind(
    crypto.randomUUID(),
    str(actor, 60) || "MAIN",
    str(module, 60),
    str(action, 80),
    str(targetType, 60),
    str(targetId, 120),
    str(summary, 400),
    JSON.stringify(details || {}),
    createdAt
  );
}

function recordPackageHistoryStmt(db, {
  packageId,
  packageName,
  action,
  actor = "MAIN",
  price = 0,
  durationDays = 0,
  currency = "INR",
  active = true,
  details = {},
  createdAt = nowISO()
}) {
  return db.prepare(`
    INSERT INTO package_history(
      id, package_id, package_name, action, actor, price, duration_days, currency, active, details_json, created_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
  `).bind(
    crypto.randomUUID(),
    packageId,
    str(packageName, 120),
    str(action, 40),
    str(actor, 60),
    Math.max(0, Number(price || 0)),
    Math.max(0, Number(durationDays || 0)),
    normalizeCurrency(currency),
    active ? 1 : 0,
    JSON.stringify(details || {}),
    createdAt
  );
}

function formatAppRelease(row) {
  if (!row) return null;
  const resolvedSlot = resolveAppSlot(row.app_slot);
  return {
    id: row.id,
    appSlot: resolvedSlot ? resolvedSlot.appSlot : row.app_slot,
    appName: resolvedSlot ? resolvedSlot.appName : row.app_name,
    displayName: row.display_name || row.file_name || row.app_name,
    versionNumber: row.version_number || "",
    versionCode: Number(row.version_code || 1),
    releaseNotes: row.release_notes || "",
    fileName: row.file_name,
    fileType: row.file_type || "",
    mimeType: row.mime_type || "application/octet-stream",
    fileSize: Number(row.file_size || 0),
    sha256Hash: row.sha256_hash || "",
    isPublished: Number(row.is_published) === 1,
    downloadEnabled: Number(row.download_enabled) === 1,
    uploadedBy: row.uploaded_by || "MAIN",
    releasedAt: row.released_at || row.created_at || "",
    createdAt: row.created_at || "",
    updatedAt: row.updated_at || ""
  };
}

async function checkPublicRateLimit(db, req, bucket, maxHits, windowMs = 60_000) {
  const ipRaw = req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For") || "local";
  const ip = str(ipRaw.split(",")[0], 80) || "local";
  const bucketKey = `${bucket}:${ip}`;
  const now = Date.now();
  const row = await db.prepare(
    "SELECT window_start, hit_count FROM public_rate_limits WHERE bucket_key=?"
  ).bind(bucketKey).first();

  if (!row || (now - Number(row.window_start || 0)) >= windowMs) {
    await db.prepare(`
      INSERT INTO public_rate_limits(bucket_key, window_start, hit_count)
      VALUES(?, ?, 1)
      ON CONFLICT(bucket_key) DO UPDATE SET window_start=excluded.window_start, hit_count=1
    `).bind(bucketKey, now).run();
    return { allowed: true, remaining: maxHits - 1 };
  }

  const nextHits = Number(row.hit_count || 0) + 1;
  if (nextHits > maxHits) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((Number(row.window_start) + windowMs - now) / 1000))
    };
  }

  await db.prepare(
    "UPDATE public_rate_limits SET hit_count=? WHERE bucket_key=?"
  ).bind(nextHits, bucketKey).run();
  return { allowed: true, remaining: maxHits - nextHits };
}

function normalizeCurrency(raw) {
  const c = str(raw || "INR", 10).toUpperCase();
  return VALID_CURRENCIES.has(c) ? c : "INR";
}

function buildUpiIntentUri({
  upiId = "",
  payeeName = "",
  orderId,
  uniqueRemark = "",
  packageName,
  amount,
  currency = "INR"
}) {
  const params = new URLSearchParams();
  params.set("pa", upiId);
  if (str(payeeName, 120)) {
    params.set("pn", str(payeeName, 120));
  }
  if (str(uniqueRemark, 80)) {
    params.set("tn", str(uniqueRemark, 80));
  } else {
    params.set("tn", `Ultra Loader ${packageName}`.slice(0, 80));
  }
  if (str(orderId, 80)) {
    params.set("tr", str(orderId, 80));
  }
  params.set("am", String(Number(amount).toFixed(2)));
  params.set("cu", normalizeCurrency(currency));
  return `upi://pay?${params.toString().replace(/\+/g, "%20")}`;
}

function resolvePaymentVerificationAdapter(env) {
  if (env?.PAYMENT_WEBHOOK_SECRET) {
    return {
      mode: "GATEWAY_WEBHOOK",
      isBankVerifiedWebhookReady: true,
      provider: str(env.PAYMENT_GATEWAY_PROVIDER || "GATEWAY", 40)
    };
  }
  return {
    mode: "UPI_ADMIN_CONFIRM",
    isBankVerifiedWebhookReady: false,
    provider: "UPI_INTENT_MANUAL_ADMIN"
  };
}

async function getPackagesVersionMeta(db) {
  const rows = await db.prepare(
    "SELECT setting_key, setting_value FROM ul_settings WHERE setting_key IN (?, ?)"
  ).bind(PACKAGE_VERSION_KEY, PACKAGE_UPDATED_AT_KEY).all();
  let version = 1;
  let updatedAt = "";
  for (const r of (rows.results || [])) {
    if (r.setting_key === PACKAGE_VERSION_KEY) {
      version = Math.max(1, Number(r.setting_value || 1));
    } else if (r.setting_key === PACKAGE_UPDATED_AT_KEY) {
      updatedAt = String(r.setting_value || "");
    }
  }
  return { version, updatedAt };
}

async function bumpPackagesVersion(db) {
  const cur = await getPackagesVersionMeta(db);
  const nextVersion = cur.version + 1;
  const now = nowISO();
  await db.batch([
    db.prepare(`
      INSERT INTO ul_settings(setting_key, setting_value) VALUES(?, ?)
      ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value
    `).bind(PACKAGE_VERSION_KEY, String(nextVersion)),
    db.prepare(`
      INSERT INTO ul_settings(setting_key, setting_value) VALUES(?, ?)
      ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value
    `).bind(PACKAGE_UPDATED_AT_KEY, now)
  ]);
  return { version: nextVersion, updatedAt: now };
}

function computeLiveKeyStatus(row) {
  if (!row || !row.generated_key_hash) return "NONE";
  if (Number(row.key_revoked) === 1 || row.key_status === "REVOKED") return "REVOKED";
  if (row.key_expires_at && Date.parse(row.key_expires_at) <= Date.now()) return "EXPIRED";
  if (row.key_status === "PROVISIONAL") return "PROVISIONAL";
  return row.key_status || "ACTIVE";
}

const TRACKING_ID_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const TRACKING_STATUS_META = {
  SUBMITTED: {
    customerLabel: "Pending",
    title: "Screenshot Submitted",
    message: "Your payment screenshot has been securely submitted and saved. Verification will begin shortly."
  },
  PROCESSING: {
    customerLabel: "Processing",
    title: "Verification In Progress",
    message: "We are currently verifying your payment screenshot and transaction details."
  },
  SCREENSHOT_MATCHED: {
    customerLabel: "PENDING VERIFICATION",
    title: "Screenshot Matched — Awaiting Confirmation",
    message: "Your screenshot details matched the order. Awaiting verified payment confirmation before generating your Activation Key."
  },
  PENDING_PROVIDER_CONFIRMATION: {
    customerLabel: "PENDING VERIFICATION",
    title: "Awaiting Provider / Admin Confirmation",
    message: "Your payment proof matched our initial checks. Waiting for payment provider confirmation or Main Admin approval to issue your Activation Key."
  },
  MANUAL_REVIEW: {
    customerLabel: "UNDER MANUAL REVIEW",
    title: "Under Manual Admin Review",
    message: "Your payment requires a quick manual verification check by our administrator. Your submission is safely saved."
  },
  VERIFIED: {
    customerLabel: "Verified",
    title: "Payment Verified",
    message: "Your payment has been verified."
  },
  ACTIVATION_KEY_GENERATED: {
    customerLabel: "SUCCESSFUL",
    title: "Payment Verified — Activation Key Ready",
    message: "Your payment is confirmed and your Activation Key has been generated. Copy your key below to activate Ultra Loader."
  },
  REJECTED: {
    customerLabel: "Rejected",
    title: "Payment Verification Rejected",
    message: "This payment submission could not be approved. Please review the reason below or contact our WhatsApp support team with your Payment Tracking ID."
  },
  EXPIRED: {
    customerLabel: "Expired",
    title: "Order Payment Window Expired",
    message: "The 5-minute payment window expired before payment was confirmed. If money was deducted, share your Payment Tracking ID with WhatsApp Support."
  }
};

function generatePaymentTrackingId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += TRACKING_ID_CHARS[bytes[i] % TRACKING_ID_CHARS.length];
  }
  return `ULTX-${suffix}`;
}

function formatRemainingValidity(expiresAt) {
  const expMs = Date.parse(expiresAt || "");
  if (!Number.isFinite(expMs)) return { remainingMs: 0, remainingValidity: "Unknown" };
  const diff = expMs - Date.now();
  if (diff <= 0) return { remainingMs: 0, remainingValidity: "Expired" };
  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (days === 0 && mins >= 0) parts.push(`${mins}m`);
  return { remainingMs: diff, remainingValidity: parts.join(" ") || "< 1m" };
}

function deriveTrackingStatus(row, trackingRow = null) {
  const isConfirmedPaid = row?.payment_status === "Successful" && (
    row?.confirmed_by === "MAIN" ||
    row?.verification_mode === "GATEWAY_WEBHOOK" ||
    row?.verification_status === "VERIFIED"
  );
  if (isConfirmedPaid && row?.generated_key_hash) return "ACTIVATION_KEY_GENERATED";
  if (isConfirmedPaid) return "VERIFIED";

  const trackedStatus = str(trackingRow?.verification_status || row?.tracking_verification_status || row?.verification_status || "", 50).toUpperCase();
  if (row?.payment_status === "Rejected" || trackedStatus === "REJECTED" || row?.verification_result === "REJECTED") {
    return "REJECTED";
  }
  if (row?.payment_status === "Cancelled" || trackedStatus === "CANCELLED") {
    return "REJECTED";
  }
  if (row?.payment_status === "Expired" || trackedStatus === "EXPIRED") {
    return "EXPIRED";
  }
  const expiresAt = row?.expires_at || "";
  if (expiresAt && Date.parse(expiresAt) <= Date.now() && !row?.screenshot_id && row?.payment_status !== "Pending Review") {
    return "EXPIRED";
  }
  if (TRACKING_STATUS_META[trackedStatus]) return trackedStatus;
  if (row?.verification_result === "SCREENSHOT_MATCHED") return "PENDING_PROVIDER_CONFIRMATION";
  if (row?.payment_status === "Pending Review") return "MANUAL_REVIEW";
  if (row?.screenshot_id) return "SUBMITTED";
  return "SUBMITTED";
}

function upsertTrackingRecordStmt(db, {
  trackingId,
  orderId,
  userId,
  packageId = "",
  packageName = "",
  expectedAmount = 0,
  currency = "INR",
  recipientUpi = "",
  uniqueRemark = "",
  screenshotObjectKey = "",
  screenshotSubmittedAt = "",
  verificationStatus = "SUBMITTED",
  verificationReason = "",
  extractedTransactionId = "",
  extractedUtr = "",
  extractedAmount = 0,
  extractedRemark = "",
  providerReference = "",
  manualReviewNote = "",
  activationKeyId = "",
  activationKeyGeneratedAt = "",
  now = nowISO()
}) {
  return db.prepare(`
    INSERT INTO payment_tracking_records(
      payment_tracking_id, order_id, user_id, package_id, package_name,
      expected_amount, currency, recipient_upi, unique_remark,
      screenshot_object_key, screenshot_submitted_at, verification_status, verification_reason,
      extracted_transaction_id, extracted_utr, extracted_amount, extracted_remark,
      provider_reference, manual_review_note, activation_key_id, activation_key_generated_at,
      created_at, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(order_id) DO UPDATE SET
      screenshot_object_key=CASE WHEN excluded.screenshot_object_key<>'' THEN excluded.screenshot_object_key ELSE payment_tracking_records.screenshot_object_key END,
      screenshot_submitted_at=CASE WHEN excluded.screenshot_submitted_at<>'' THEN excluded.screenshot_submitted_at ELSE payment_tracking_records.screenshot_submitted_at END,
      verification_status=excluded.verification_status,
      verification_reason=CASE WHEN excluded.verification_reason<>'' THEN excluded.verification_reason ELSE payment_tracking_records.verification_reason END,
      extracted_transaction_id=CASE WHEN excluded.extracted_transaction_id<>'' THEN excluded.extracted_transaction_id ELSE payment_tracking_records.extracted_transaction_id END,
      extracted_utr=CASE WHEN excluded.extracted_utr<>'' THEN excluded.extracted_utr ELSE payment_tracking_records.extracted_utr END,
      extracted_amount=CASE WHEN excluded.extracted_amount>0 THEN excluded.extracted_amount ELSE payment_tracking_records.extracted_amount END,
      extracted_remark=CASE WHEN excluded.extracted_remark<>'' THEN excluded.extracted_remark ELSE payment_tracking_records.extracted_remark END,
      provider_reference=CASE WHEN excluded.provider_reference<>'' THEN excluded.provider_reference ELSE payment_tracking_records.provider_reference END,
      manual_review_note=CASE WHEN excluded.manual_review_note<>'' THEN excluded.manual_review_note ELSE payment_tracking_records.manual_review_note END,
      activation_key_id=CASE WHEN excluded.activation_key_id<>'' THEN excluded.activation_key_id ELSE payment_tracking_records.activation_key_id END,
      activation_key_generated_at=CASE WHEN excluded.activation_key_generated_at<>'' THEN excluded.activation_key_generated_at ELSE payment_tracking_records.activation_key_generated_at END,
      updated_at=excluded.updated_at
  `).bind(
    trackingId,
    orderId,
    userId,
    packageId,
    packageName,
    Math.round(Number(expectedAmount || 0)),
    normalizeCurrency(currency),
    recipientUpi,
    uniqueRemark,
    screenshotObjectKey,
    screenshotSubmittedAt,
    verificationStatus,
    str(verificationReason, 1000),
    extractedTransactionId,
    extractedUtr,
    Math.round(Number(extractedAmount || 0)),
    extractedRemark,
    providerReference,
    str(manualReviewNote, 500),
    activationKeyId,
    activationKeyGeneratedAt,
    now,
    now
  );
}

function syncTrackingOnOrderUpdateStmt(db, {
  orderId,
  verificationStatus,
  verificationReason = "",
  extractedTransactionId = "",
  extractedUtr = "",
  providerReference = "",
  manualReviewNote = "",
  activationKeyId = "",
  activationKeyGeneratedAt = "",
  now = nowISO()
}) {
  return db.prepare(`
    UPDATE payment_tracking_records
    SET verification_status=?,
        verification_reason=CASE WHEN ?<>'' THEN ? ELSE verification_reason END,
        extracted_transaction_id=CASE WHEN ?<>'' THEN ? ELSE extracted_transaction_id END,
        extracted_utr=CASE WHEN ?<>'' THEN ? ELSE extracted_utr END,
        provider_reference=CASE WHEN ?<>'' THEN ? ELSE provider_reference END,
        manual_review_note=CASE WHEN ?<>'' THEN ? ELSE manual_review_note END,
        activation_key_id=CASE WHEN ?<>'' THEN ? ELSE activation_key_id END,
        activation_key_generated_at=CASE WHEN ?<>'' THEN ? ELSE activation_key_generated_at END,
        updated_at=?
    WHERE order_id=?
  `).bind(
    verificationStatus,
    str(verificationReason, 1000), str(verificationReason, 1000),
    extractedTransactionId, extractedTransactionId,
    extractedUtr, extractedUtr,
    providerReference, providerReference,
    str(manualReviewNote, 500), str(manualReviewNote, 500),
    activationKeyId, activationKeyId,
    activationKeyGeneratedAt, activationKeyGeneratedAt,
    now,
    orderId
  );
}

function formatPaymentOrder(row, includeKey = false) {
  if (!row) return null;
  const nowMs = Date.now();
  const isConfirmedPaid = row.payment_status === "Successful" && (
    row.confirmed_by === "MAIN" ||
    row.verification_mode === "GATEWAY_WEBHOOK" ||
    row.verification_status === "VERIFIED"
  );
  const screenshotMatched = row.verification_result === "SCREENSHOT_MATCHED" || row.verification_status === "PENDING_PROVIDER_CONFIRMATION" || row.verification_status === "SCREENSHOT_MATCHED";
  const keyStatus = row.key_status !== undefined
    ? computeLiveKeyStatus(row)
    : (row.generated_key_hash ? (isConfirmedPaid ? "ACTIVE" : "NONE") : "NONE");
  const expiresAt = row.expires_at || (row.created_at ? new Date(Date.parse(row.created_at) + ORDER_WINDOW_MS).toISOString() : "");
  const isExpired = !isConfirmedPaid && row.payment_status !== "Successful" && row.payment_status !== "Rejected" && row.payment_status !== "Cancelled" && !!expiresAt && Date.parse(expiresAt) <= nowMs;
  let reasons = [];
  if (row.verification_reasons) {
    try {
      const parsed = JSON.parse(row.verification_reasons);
      reasons = Array.isArray(parsed) ? parsed : [String(parsed)];
    } catch {
      reasons = [String(row.verification_reasons)];
    }
  }
  let duplicateScreenshotOrders = [];
  if (row.duplicate_screenshot_refs) {
    try {
      const parsedRefs = JSON.parse(row.duplicate_screenshot_refs);
      duplicateScreenshotOrders = Array.isArray(parsedRefs) ? parsedRefs.filter(Boolean).map(String) : [];
    } catch {
      duplicateScreenshotOrders = row.duplicate_screenshot_refs ? [String(row.duplicate_screenshot_refs)] : [];
    }
  }
  const duplicateScreenshotWarning = Boolean(Number(row.duplicate_screenshot_warning || 0)) || duplicateScreenshotOrders.length > 0;
  const canExposeKey = includeKey && !!row.generated_key_hint && keyStatus !== "REVOKED" && isConfirmedPaid;
  const bankVerified = row.verification_mode === "GATEWAY_WEBHOOK" || row.confirmed_by === "MAIN" || row.verification_status === "VERIFIED";
  const derivedPayStatus = (isExpired && (row.payment_status === "Pending" || row.payment_status === "Pending Review"))
    ? "Expired"
    : (row.payment_status || "Pending");
  const trackingStatus = deriveTrackingStatus(row);
  const trackingMeta = TRACKING_STATUS_META[trackingStatus] || TRACKING_STATUS_META.SUBMITTED;
  return {
    orderId: row.id,
    paymentTrackingId: row.payment_tracking_id || "",
    trackingStatus,
    trackingStatusTitle: trackingMeta.title,
    trackingStatusCustomerLabel: trackingMeta.customerLabel,
    trackingStatusMessage: trackingMeta.message,
    manualReviewNote: row.tracking_manual_review_note || row.admin_note || "",
    screenshotObjectKey: row.tracking_screenshot_object_key || row.screenshot_object_key || "",
    requestId: row.request_id,
    deviceId: row.device_id,
    customerRef: row.customer_ref || "",
    packageId: row.package_id,
    packageName: row.package_name_snapshot,
    durationDays: Number(row.duration_days_snapshot || 0),
    durationMinutes: Number(row.duration_minutes_snapshot || 0),
    expectedAmount: Number(row.expected_amount || row.amount || 0),
    amount: Number(row.amount || 0),
    currency: normalizeCurrency(row.currency),
    paymentMethod: row.payment_method,
    recipientUpi: row.recipient_upi || "",
    recipientName: row.recipient_name || "",
    recipientNameVerificationStatus: row.recipient_name_verification_status || "UNVERIFIED",
    uniqueRemark: row.unique_remark || "",
    payerNameReference: row.payer_name_reference || "",
    verificationMode: row.verification_mode || "UPI_ADMIN_CONFIRM",
    verificationStatus: (isExpired && (row.verification_status === "PENDING" || !row.verification_status))
      ? "EXPIRED"
      : (row.verification_status || "PENDING"),
    paymentStatus: derivedPayStatus,
    activationStatus: row.activation_status || "Pending",
    verificationResult: row.verification_result || "NONE",
    verificationReasons: reasons,
    verificationConfidence: Number(row.verification_confidence || 0),
    manipulationScore: Number(row.manipulation_score || 0),
    duplicateScreenshotWarning,
    duplicateScreenshotOrders,
    payerInfo: row.payer_info || "",
    clientSignal: row.client_signal || "NONE",
    clientSignalSource: row.client_signal_source || "",
    clientSignalDetail: row.client_signal_detail || "",
    upiTxnRef: row.upi_txn_ref || "",
    transactionId: row.transaction_id || row.upi_txn_ref || "",
    utr: row.utr || row.upi_txn_ref || "",
    providerReference: row.provider_reference || "",
    paymentDate: row.payment_date || "",
    paymentTime: row.payment_time || "",
    paymentTimestamp: row.payment_timestamp || "",
    screenshotId: row.screenshot_id || "",
    hasScreenshot: !!row.screenshot_id,
    screenshotUploadedAt: row.screenshot_uploaded_at || "",
    confirmedBy: row.confirmed_by || "",
    adminNote: row.admin_note || "",
    activationKeyId: row.activation_key_id || row.generated_key_hash || "",
    generatedKeyHint: canExposeKey ? (row.generated_key_hint || "") : "",
    keyStatus,
    activationKey: canExposeKey ? row.generated_key_hint : null,
    bankVerified,
    screenshotVerified: (screenshotMatched || isConfirmedPaid) && !!row.screenshot_id && row.payment_status !== "Rejected" && keyStatus !== "REVOKED",
    screenshotMatched,
    provisionalApproved: false,
    adminConfirmed: row.confirmed_by === "MAIN",
    cancelledAt: row.cancelled_at || "",
    expiresAt,
    expired: isExpired,
    serverNow: new Date(nowMs).toISOString(),
    paidAt: row.paid_at || "",
    verifiedAt: row.verified_at || "",
    keyGeneratedAt: row.key_generated_at || "",
    activatedAt: row.activated_at || "",
    createdAt: row.created_at || "",
    updatedAt: row.updated_at || ""
  };
}

async function listEffectivePlans(db, subadminId = null, includeInactive = false) {
  const globalRows = await db.prepare(
    includeInactive
      ? "SELECT * FROM pricing_plans WHERE COALESCE(deleted,0)=0 ORDER BY sort_order ASC, duration_minutes ASC"
      : "SELECT * FROM pricing_plans WHERE COALESCE(deleted,0)=0 AND active=1 ORDER BY sort_order ASC, duration_minutes ASC"
  ).all();

  const plans = globalRows.results || [];
  let overrideMap = new Map();

  if (subadminId) {
    const ov = await db.prepare(
      "SELECT plan_id,price,active FROM subadmin_pricing_overrides WHERE subadmin_id=?"
    ).bind(subadminId).all();
    for (const row of (ov.results || [])) {
      overrideMap.set(row.plan_id, row);
    }
  }

  const out = [];
  for (const p of plans) {
    const o = overrideMap.get(p.id);
    const effectiveActive = o ? (Number(p.active) === 1 && Number(o.active) === 1) : Number(p.active) === 1;
    if (!includeInactive && !effectiveActive) continue;
    const effectivePrice = o ? Math.max(0, Number(o.price)) : Math.max(0, Number(p.price));
    out.push({
      id: p.id,
      name: p.name,
      description: String(p.description || ""),
      currency: normalizeCurrency(p.currency),
      durationDays: Number(p.duration_days),
      durationMinutes: Number(p.duration_minutes),
      basePrice: Number(p.price),
      price: effectivePrice,
      hasCustomRate: !!o,
      isDefault: Number(p.is_default) === 1,
      active: effectiveActive,
      globalActive: Number(p.active) === 1,
      overrideActive: o ? Number(o.active) === 1 : null,
      sortOrder: Number(p.sort_order),
      updatedAt: p.updated_at
    });
  }
  return out;
}

async function resolveServerPlan(db, body, subadminId = null) {
  const effectivePlans = await listEffectivePlans(db, subadminId, false);
  const requestedPlanId = str(body.planId, 80);

  if (requestedPlanId) {
    const matched = effectivePlans.find(p => p.id === requestedPlanId);
    if (!matched) {
      throw new Error("Selected pricing plan is unavailable or disabled");
    }
    return {
      planId: matched.id,
      planName: matched.name,
      currency: matched.currency || "INR",
      durationDays: matched.durationDays,
      durationMinutes: matched.durationMinutes,
      price: matched.price,
      customExpiresAt: null
    };
  }

  const minutes = durationMinutesFromBody(body);
  const customExpiresAt = (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "")
    ? validDuration({ expiresAt: body.expiresAt })
    : null;

  if (effectivePlans.length === 0) {
    throw new Error("No active pricing plans configured");
  }

  const exact = effectivePlans.find(p => p.durationMinutes === minutes);
  if (exact) {
    return {
      planId: exact.id,
      planName: exact.name,
      durationDays: exact.durationDays,
      durationMinutes: exact.durationMinutes,
      price: exact.price,
      customExpiresAt
    };
  }

  const days = Math.max(1, Math.ceil(minutes / 1440));
  const sorted = [...effectivePlans].sort((a, b) => a.durationMinutes - b.durationMinutes);
  const covering = sorted.find(p => p.durationMinutes >= minutes);

  if (covering) {
    return {
      planId: covering.id,
      planName: covering.name,
      durationDays: days,
      durationMinutes: minutes,
      price: covering.price,
      customExpiresAt
    };
  }

  const maxPlan = sorted[sorted.length - 1];
  const blocks = Math.ceil(minutes / maxPlan.durationMinutes);
  return {
    planId: maxPlan.id,
    planName: `${days} Days (Custom)`,
    durationDays: days,
    durationMinutes: minutes,
    price: blocks * maxPlan.price,
    customExpiresAt
  };
}

async function acquireIdempotency(db, requestId, actorType, actorId, operation) {
  const cleanId = str(requestId, 100);
  if (!cleanId) {
    throw new Error("requestId is required for safe billing operation");
  }

  const insertRes = await db.prepare(`
    INSERT OR IGNORE INTO billing_requests(
      request_id,actor_type,actor_id,operation,key_hash,status,response_json,created_at
    ) VALUES(?,?,?,?,'','PENDING','{}',?)
  `).bind(cleanId, actorType, actorId, operation, nowISO()).run();

  if (Number(insertRes.meta?.changes || 0) > 0) {
    return { acquired: true, requestId: cleanId };
  }

  const existing = await db.prepare(
    "SELECT actor_type,actor_id,operation,status,response_json FROM billing_requests WHERE request_id=?"
  ).bind(cleanId).first();

  if (!existing || existing.actor_type !== actorType || existing.actor_id !== actorId || existing.operation !== operation) {
    return {
      acquired: false,
      statusCode: 409,
      payload: { error: "This requestId was already used for another operation" }
    };
  }

  if (existing.status === "PENDING") {
    return {
      acquired: false,
      statusCode: 409,
      payload: { error: "Request is already being processed; retry shortly" }
    };
  }

  let saved = {};
  try {
    saved = JSON.parse(existing.response_json || "{}");
  } catch {
    saved = {};
  }

  return {
    acquired: false,
    statusCode: 200,
    payload: {
      ...saved,
      idempotentReplay: true
    }
  };
}

async function releasePendingIdempotency(db, requestId) {
  if (!requestId) return;
  await db.prepare(
    "DELETE FROM billing_requests WHERE request_id=? AND status='PENDING'"
  ).bind(requestId).run().catch(() => {});
}

async function adminOnly(req, env) {
  const p = await auth(req, env);
  return p?.role === "admin" ? p : null;
}

async function subOnly(req, env, db) {
  const p = await auth(req, env);

  if (p?.role !== "subadmin" || !p.subadminId) return null;

  const a = await db.prepare(
    "SELECT id,username,balance,active,approval_status,account_status FROM subadmins WHERE id=?"
  ).bind(p.subadminId).first();

  if (!a || !a.active) return null;
  if (a.approval_status && a.approval_status !== "APPROVED") return null;
  if (a.account_status && a.account_status !== "ACTIVE") return null;
  return { ...p, account: a };
}

async function adminLogin(req, env) {
  const b = await readBody(req);

  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return json({ error: "Admin secrets are not configured" }, 503);
  }

  if (typeof b.password !== "string" || b.password !== env.ADMIN_PASSWORD) {
    return json({ error: "Incorrect password" }, 401);
  }

  return json({
    ok: true,
    token: await tokenFor({ role: "admin" }, env.SESSION_SECRET)
  });
}

async function listKeys(db, ownerId = null, filters = null) {
  await cleanupExpiredDeviceRegistries(db, nowISO());

  const sql = `SELECT k.key_hash,k.key_hint,k.expires_at,k.revoked,COALESCE(k.disabled,0) AS disabled,k.created_at,k.max_devices,k.owner_id,
    k.paid_amount,k.duration_minutes,k.duration_days,k.plan_id,k.plan_name,k.customer_name,k.order_id,
    k.status,k.activated_at,k.last_reset_at,
    s.username AS creator_username,
    (SELECT COUNT(*) FROM devices d WHERE d.key_hash=k.key_hash) AS device_count,
    COALESCE((SELECT GROUP_CONCAT(d.device_id, ', ') FROM devices d WHERE d.key_hash=k.key_hash), '') AS device_ids,
    COALESCE(NULLIF(k.activated_at,''), (SELECT MIN(d.created_at) FROM devices d WHERE d.key_hash=k.key_hash), '') AS first_activated_at
    FROM activation_keys k LEFT JOIN subadmins s ON s.id=k.owner_id
    WHERE COALESCE(k.deleted,0)=0 ${ownerId ? "AND k.owner_id=?" : ""}
    ORDER BY k.created_at DESC LIMIT 2000`;

  const r = ownerId
    ? await db.prepare(sql).bind(ownerId).all()
    : await db.prepare(sql).all();

  const mapped = (r.results || []).map(k => ({
    key_hint: k.key_hint,
    expires_at: k.expires_at,
    revoked: k.revoked,
    disabled: Number(k.disabled || 0),
    created_at: k.created_at,
    activated_at: k.first_activated_at || "",
    last_reset_at: k.last_reset_at || "",
    max_devices: k.max_devices,
    device_count: k.device_count,
    device_ids: k.device_ids || "",
    owner_id: k.owner_id,
    paid_amount: Number(k.paid_amount || 0),
    duration_minutes: Number(k.duration_minutes || 0),
    duration_days: Number(k.duration_days || 0),
    plan_id: k.plan_id || "",
    plan_name: k.plan_name || k.plan_id || "",
    customer_name: k.customer_name || "",
    order_id: k.order_id || "",
    creator_type: k.owner_id === "MAIN" ? "MAIN ADMIN" : "SUBADMIN",
    creator_username: k.creator_username || "",
    status: k.revoked
      ? "REVOKED"
      : Number(k.disabled) === 1
        ? "DISABLED"
        : Date.parse(k.expires_at) > Date.now()
          ? (k.status === "PROVISIONAL" ? "PROVISIONAL" : "ACTIVE")
          : "EXPIRED"
  }));

  if (!filters) return mapped;

  const qLower = str(filters.q, 120).toLowerCase();
  const statusFilter = str(filters.fixedStatus || filters.status, 30).toUpperCase();
  const fromIso = filters.fromDate ? (filters.fromDate.length === 10 ? `${filters.fromDate}T00:00:00.000Z` : filters.fromDate) : "";
  const toIso = filters.toDate ? (filters.toDate.length === 10 ? `${filters.toDate}T23:59:59.999Z` : filters.toDate) : "";

  const filtered = mapped.filter(k => {
    if (statusFilter && k.status !== statusFilter) return false;
    if (fromIso && k.created_at < fromIso) return false;
    if (toIso && k.created_at > toIso) return false;
    if (qLower) {
      const hay = `${k.key_hint} ${k.plan_name} ${k.plan_id} ${k.customer_name} ${k.order_id} ${k.device_ids} ${k.creator_username}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });
  return filtered;
}

async function resolveRestoredKeyStatus(db, existing) {
  let restoredStatus = "ACTIVE";
  if (existing.purchase_id) {
    const linked = await db.prepare(
      "SELECT payment_status, verification_result FROM payment_orders WHERE id=?"
    ).bind(existing.purchase_id).first();
    if (linked && linked.verification_result === "PROVISIONAL_APPROVED" && linked.payment_status !== "Successful") {
      restoredStatus = "PROVISIONAL";
    }
  }
  return Date.parse(existing.expires_at) > Date.now() ? restoredStatus : "EXPIRED";
}

async function setRevoked(db, key, revoked, ownerId = null) {
  const hash = await sha256(key);
  const existing = ownerId
    ? await db.prepare("SELECT key_hint,expires_at,purchase_id,owner_id,duration_minutes,paid_amount,plan_id,plan_name FROM activation_keys WHERE key_hash=? AND owner_id=? AND COALESCE(deleted,0)=0").bind(hash, ownerId).first()
    : await db.prepare("SELECT key_hint,expires_at,purchase_id,owner_id,duration_minutes,paid_amount,plan_id,plan_name FROM activation_keys WHERE key_hash=? AND COALESCE(deleted,0)=0").bind(hash).first();

  if (!existing) return false;

  const nextStatus = revoked ? "REVOKED" : await resolveRestoredKeyStatus(db, existing);
  const now = nowISO();

  const sql = ownerId
    ? "UPDATE activation_keys SET revoked=?,disabled=CASE WHEN ?=0 THEN 0 ELSE COALESCE(disabled,0) END,status=? WHERE key_hash=? AND owner_id=? AND COALESCE(deleted,0)=0"
    : "UPDATE activation_keys SET revoked=?,disabled=CASE WHEN ?=0 THEN 0 ELSE COALESCE(disabled,0) END,status=? WHERE key_hash=? AND COALESCE(deleted,0)=0";

  const update = ownerId
    ? db.prepare(sql).bind(revoked ? 1 : 0, revoked ? 1 : 0, nextStatus, hash, ownerId)
    : db.prepare(sql).bind(revoked ? 1 : 0, revoked ? 1 : 0, nextStatus, hash);

  const stmts = [update];
  if (revoked) {
    stmts.push(
      ownerId
        ? db.prepare("DELETE FROM devices WHERE key_hash IN (SELECT key_hash FROM activation_keys WHERE key_hash=? AND owner_id=?)").bind(hash, ownerId)
        : db.prepare("DELETE FROM devices WHERE key_hash=?").bind(hash)
    );
  }
  stmts.push(
    db.prepare(`
      INSERT INTO key_transactions(
        id,request_id,key_hash,key_hint,owner_id,actor_type,actor_id,action_type,
        plan_id,plan_name,previous_duration_minutes,new_duration_minutes,
        previous_paid_amount,plan_price,charged_amount,new_total_paid,
        previous_expires_at,new_expires_at,balance_before,balance_after,note,created_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).bind(
      crypto.randomUUID(),
      crypto.randomUUID(),
      hash,
      existing.key_hint,
      existing.owner_id,
      ownerId ? "SUBADMIN" : "MAIN",
      ownerId || "MAIN",
      revoked ? "REVOKE_KEY" : "ENABLE_KEY",
      existing.plan_id || "",
      existing.plan_name || "",
      Number(existing.duration_minutes || 0),
      Number(existing.duration_minutes || 0),
      Number(existing.paid_amount || 0),
      Number(existing.paid_amount || 0),
      0,
      Number(existing.paid_amount || 0),
      existing.expires_at,
      existing.expires_at,
      0,
      0,
      revoked ? "Key revoked" : "Key enabled",
      now
    )
  );
  if (!ownerId) {
    stmts.push(
      recordAdminActivityStmt(db, {
        module: "ACTIVATION",
        action: revoked ? "REVOKE_KEY" : "ENABLE_KEY",
        targetType: "KEY",
        targetId: existing.key_hint,
        summary: `${revoked ? "Revoked" : "Enabled"} key ${existing.key_hint}`,
        createdAt: now
      })
    );
  }

  const results = await db.batch(stmts);
  return Number(results[0]?.meta?.changes || 0) > 0;
}

async function setKeyDisabled(db, key, disabled, { ownerId = null, note = "" } = {}) {
  const hash = await sha256(key);
  const existing = ownerId
    ? await db.prepare("SELECT * FROM activation_keys WHERE key_hash=? AND owner_id=? AND COALESCE(deleted,0)=0").bind(hash, ownerId).first()
    : await db.prepare("SELECT * FROM activation_keys WHERE key_hash=? AND COALESCE(deleted,0)=0").bind(hash).first();

  if (!existing) return null;

  const now = nowISO();
  const nextRevoked = disabled ? Number(existing.revoked || 0) : 0;
  const nextDisabled = disabled ? 1 : 0;
  const nextStatus = disabled
    ? "DISABLED"
    : await resolveRestoredKeyStatus(db, existing);

  const sql = ownerId
    ? "UPDATE activation_keys SET disabled=?,revoked=?,status=? WHERE key_hash=? AND owner_id=? AND COALESCE(deleted,0)=0"
    : "UPDATE activation_keys SET disabled=?,revoked=?,status=? WHERE key_hash=? AND COALESCE(deleted,0)=0";
  const update = ownerId
    ? db.prepare(sql).bind(nextDisabled, nextRevoked, nextStatus, hash, ownerId)
    : db.prepare(sql).bind(nextDisabled, nextRevoked, nextStatus, hash);

  const txNote = str(note, 200) || (disabled
    ? "Key temporarily disabled by Main Admin (device associations preserved)"
    : "Key enabled by Main Admin");

  const stmts = [
    update,
    db.prepare(`
      INSERT INTO key_transactions(
        id,request_id,key_hash,key_hint,owner_id,actor_type,actor_id,action_type,
        plan_id,plan_name,previous_duration_minutes,new_duration_minutes,
        previous_paid_amount,plan_price,charged_amount,new_total_paid,
        previous_expires_at,new_expires_at,balance_before,balance_after,note,created_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).bind(
      crypto.randomUUID(),
      crypto.randomUUID(),
      hash,
      existing.key_hint,
      existing.owner_id,
      ownerId ? "SUBADMIN" : "MAIN",
      ownerId || "MAIN",
      disabled ? "DISABLE_KEY" : "ENABLE_KEY",
      existing.plan_id || "",
      existing.plan_name || "",
      Number(existing.duration_minutes || 0),
      Number(existing.duration_minutes || 0),
      Number(existing.paid_amount || 0),
      Number(existing.paid_amount || 0),
      0,
      Number(existing.paid_amount || 0),
      existing.expires_at,
      existing.expires_at,
      0,
      0,
      txNote,
      now
    )
  ];

  if (!ownerId) {
    stmts.push(
      recordAdminActivityStmt(db, {
        module: "ACTIVATION",
        action: disabled ? "DISABLE_KEY" : "ENABLE_KEY",
        targetType: "KEY",
        targetId: existing.key_hint,
        summary: `${disabled ? "Disabled" : "Enabled"} key ${existing.key_hint} (status: ${nextStatus})`,
        createdAt: now
      })
    );
  }

  const results = await db.batch(stmts);
  if (Number(results[0]?.meta?.changes || 0) <= 0) return null;
  return {
    key: existing.key_hint,
    status: nextStatus,
    disabled: nextDisabled === 1,
    revoked: nextRevoked === 1
  };
}

async function processKeyUpgradeOrReset(db, {
  action,
  key,
  body,
  ownerFilterId,
  actorType,
  actorId,
  requestId,
  chargeWallet
}) {
  const cleanKey = str(key, 200);
  if (!cleanKey) {
    return { statusCode: 400, payload: { error: "Activation key is required" } };
  }

  const hash = await sha256(cleanKey);
  const existing = ownerFilterId
    ? await db.prepare("SELECT * FROM activation_keys WHERE key_hash=? AND owner_id=?").bind(hash, ownerFilterId).first()
    : await db.prepare("SELECT * FROM activation_keys WHERE key_hash=?").bind(hash).first();

  if (!existing) {
    return { statusCode: 404, payload: { error: ownerFilterId ? "Your key was not found" : "Activation key not found" } };
  }

  if (action === "UPGRADE" && Number(existing.revoked) === 1) {
    return { statusCode: 400, payload: { error: "Revoked keys cannot be upgraded; reset or enable first" } };
  }

  const pricingOwner = chargeWallet
    ? ownerFilterId
    : (existing.owner_id && existing.owner_id !== "MAIN" ? existing.owner_id : null);

  let target;
  try {
    target = await resolveServerPlan(db, body, pricingOwner);
  } catch (e) {
    return { statusCode: 400, payload: { error: e.message || "Invalid duration or pricing plan" } };
  }

  const prevDurationMin = Math.max(0, Number(existing.duration_minutes || 0));
  const prevPaid = Math.max(0, Number(existing.paid_amount || 0));
  const oldExpiryMs = Date.parse(existing.expires_at);
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const isStillActive = Number.isFinite(oldExpiryMs) && oldExpiryMs > nowMs && Number(existing.revoked) === 0;

  if (action === "UPGRADE" && isStillActive && prevDurationMin > 0 && target.durationMinutes <= prevDurationMin) {
    return {
      statusCode: 400,
      payload: { error: "Select a longer duration plan to upgrade an active key" }
    };
  }

  const additionalCharge = chargeWallet ? Math.max(0, target.price - prevPaid) : 0;
  const newTotalPaid = Math.max(prevPaid, target.price);

  let newExpiryMs;
  if (target.customExpiresAt) {
    newExpiryMs = Date.parse(target.customExpiresAt);
  } else if (isStillActive) {
    const baselineMin = prevDurationMin > 0
      ? prevDurationMin
      : Math.max(0, Math.ceil((oldExpiryMs - nowMs) / 60000));
    const extraMinutes = Math.max(0, target.durationMinutes - baselineMin);
    newExpiryMs = oldExpiryMs + extraMinutes * 60000;
  } else {
    newExpiryMs = nowMs + target.durationMinutes * 60000;
  }

  const newExpiresAt = new Date(newExpiryMs).toISOString();
  const newDurationMinutes = Math.max(prevDurationMin, target.durationMinutes);
  const newDurationDays = Math.max(1, Math.ceil(newDurationMinutes / 1440));

  let balanceBefore = 0;
  let balanceAfter = 0;
  let subUsername = "";

  if (chargeWallet) {
    const sub = await db.prepare(
      "SELECT id,username,balance,active FROM subadmins WHERE id=?"
    ).bind(actorId).first();
    if (!sub || !sub.active) {
      return { statusCode: 403, payload: { error: "Subadmin account is inactive" } };
    }
    balanceBefore = Number(sub.balance);
    subUsername = sub.username || "";
    if (balanceBefore < additionalCharge) {
      return {
        statusCode: 402,
        payload: {
          error: `Insufficient balance. Required: $${additionalCharge}, Available: $${balanceBefore}`,
          requiredAmount: additionalCharge,
          availableBalance: balanceBefore,
          planPrice: target.price,
          previouslyPaid: prevPaid
        }
      };
    }
    balanceAfter = balanceBefore - additionalCharge;
  }

  const responsePayload = {
    ok: true,
    action,
    key: existing.key_hint,
    planId: target.planId,
    planName: target.planName,
    planPrice: target.price,
    previouslyPaid: prevPaid,
    additionalCharge,
    charged: additionalCharge,
    totalPaid: newTotalPaid,
    previousExpiresAt: existing.expires_at,
    expiresAt: newExpiresAt,
    durationMinutes: newDurationMinutes,
    durationDays: newDurationDays,
    devicesReset: action === "RESET",
    balanceAfter: chargeWallet ? balanceAfter : null
  };

  const txNote = action === "UPGRADE"
    ? `Key upgraded (${target.planName}) — paid $${additionalCharge} diff (new plan $${target.price} - prev paid $${prevPaid})`
    : `Key paid reset (${target.planName}) — paid $${additionalCharge} diff (plan $${target.price} - prev paid $${prevPaid})`;

  const stmts = [];
  if (chargeWallet && additionalCharge > 0) {
    stmts.push(
      db.prepare(`
        UPDATE subadmins
        SET balance = balance - ?, updated_at = ?
        WHERE id = ? AND active = 1 AND balance >= ?
      `).bind(additionalCharge, now, actorId, additionalCharge)
    );
    stmts.push(
      db.prepare(`
        UPDATE activation_keys
        SET expires_at=?, revoked=0, disabled=0, status='ACTIVE', duration_minutes=?, duration_days=?, plan_id=?, paid_amount=?,
            last_reset_at=CASE WHEN ?='RESET' THEN ? ELSE last_reset_at END
        WHERE key_hash=? AND changes()>0
      `).bind(newExpiresAt, newDurationMinutes, newDurationDays, target.planId, newTotalPaid, action, now, hash)
    );
  } else {
    stmts.push(
      db.prepare(`
        UPDATE activation_keys
        SET expires_at=?, revoked=0, disabled=0, status='ACTIVE', duration_minutes=?, duration_days=?, plan_id=?, paid_amount=?,
            last_reset_at=CASE WHEN ?='RESET' THEN ? ELSE last_reset_at END
        WHERE key_hash=?
      `).bind(newExpiresAt, newDurationMinutes, newDurationDays, target.planId, newTotalPaid, action, now, hash)
    );
  }

  stmts.push(
    db.prepare(`
      INSERT INTO key_transactions(
        id,request_id,key_hash,key_hint,owner_id,actor_type,actor_id,action_type,
        plan_id,plan_name,previous_duration_minutes,new_duration_minutes,
        previous_paid_amount,plan_price,charged_amount,new_total_paid,
        previous_expires_at,new_expires_at,balance_before,balance_after,note,created_at
      )
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
      WHERE changes()>0
    `).bind(
      crypto.randomUUID(),
      requestId,
      hash,
      existing.key_hint,
      existing.owner_id,
      actorType,
      actorId,
      action,
      target.planId,
      target.planName,
      prevDurationMin,
      newDurationMinutes,
      prevPaid,
      target.price,
      additionalCharge,
      newTotalPaid,
      existing.expires_at,
      newExpiresAt,
      balanceBefore,
      balanceAfter,
      txNote,
      now
    )
  );

  if (chargeWallet && additionalCharge > 0) {
    stmts.push(
      db.prepare(`
        INSERT INTO wallet_transactions(
          id,subadmin_id,amount,type,note,actor_id,request_id,username_snapshot,
          key_hash,key_hint,balance_before,balance_after,created_at
        )
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE changes()>0
      `).bind(
        crypto.randomUUID(),
        actorId,
        -additionalCharge,
        action === "UPGRADE" ? "key_upgrade" : "key_reset",
        txNote,
        "SUBADMIN",
        requestId,
        subUsername,
        hash,
        existing.key_hint,
        balanceBefore,
        balanceAfter,
        now
      )
    );
  }

  stmts.push(
    db.prepare(`
      UPDATE billing_requests
      SET status='COMPLETED', key_hash=?, response_json=?
      WHERE request_id=? AND changes()>0
    `).bind(hash, JSON.stringify(responsePayload), requestId)
  );

  if (action === "RESET") {
    stmts.push(
      db.prepare(`
        DELETE FROM devices
        WHERE key_hash=?
          AND EXISTS (SELECT 1 FROM billing_requests WHERE request_id=? AND status='COMPLETED')
      `).bind(hash, requestId)
    );
  }

  const batchResults = await db.batch(stmts);
  if (!(batchResults[0]?.meta?.changes > 0)) {
    return {
      statusCode: chargeWallet && additionalCharge > 0 ? 402 : 409,
      payload: {
        error: chargeWallet && additionalCharge > 0
          ? "Insufficient balance or concurrent update rejected"
          : "Operation failed; retry"
      }
    };
  }

  return { statusCode: 200, payload: responsePayload };
}

async function adminRoutes(req, env, db, path) {
  const admin = await adminOnly(req, env);

  if (!admin) return json({ error: "Unauthorized" }, 401);

  const method = req.method;

  if (path === "/api/admin/flash/upload" && method === "POST") {
    if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) {
      return json({
        error: "GITHUB_TOKEN and GITHUB_REPO secrets are not configured on the Worker; paste a GitHub Releases APK/ZIP URL directly instead."
      }, 503);
    }

    let form;
    try {
      form = await req.formData();
    } catch {
      return json({ error: "Invalid multipart form data" }, 400);
    }

    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function" || !file.name) {
      return json({ error: "Please select an APK or ZIP file" }, 400);
    }

    if (!/\.(apk|zip)$/i.test(file.name)) {
      return json({ error: "Only .apk or .zip files are allowed" }, 400);
    }

    if (file.size <= 0 || file.size > 100 * 1024 * 1024) {
      return json({ error: "File size must be between 1 byte and 100 MB" }, 400);
    }

    const safeName = str(file.name.replace(/[^A-Za-z0-9._-]/g, "_"), 120);
    const repo = str(env.GITHUB_REPO, 120);
    const tag = str(env.GITHUB_RELEASE_TAG || "flash-assets", 80);
    const ghHeaders = {
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
      "Accept": "application/vnd.github+json",
      "User-Agent": "UltraLoader-Worker/1.0"
    };

    let releaseRes = await fetch(
      `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`,
      { headers: ghHeaders }
    );

    if (releaseRes.status === 404) {
      releaseRes = await fetch(
        `https://api.github.com/repos/${repo}/releases`,
        {
          method: "POST",
          headers: { ...ghHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({
            tag_name: tag,
            name: "Flash Pop-up Assets",
            draft: false,
            prerelease: false
          })
        }
      );
    }

    if (!releaseRes.ok) {
      const errText = await releaseRes.text().catch(() => "");
      return json({
        error: `GitHub release error (HTTP ${releaseRes.status})`,
        detail: errText.slice(0, 300)
      }, 502);
    }

    const release = await releaseRes.json();
    const existingAsset = (release.assets || []).find(a => a.name === safeName);
    if (existingAsset?.id) {
      await fetch(
        `https://api.github.com/repos/${repo}/releases/assets/${existingAsset.id}`,
        { method: "DELETE", headers: ghHeaders }
      );
    }

    const uploadBase = String(release.upload_url || "").replace(/\{.*$/, "");
    if (!uploadBase) {
      return json({ error: "GitHub release upload URL missing" }, 502);
    }

    const contentType = safeName.toLowerCase().endsWith(".apk")
      ? "application/vnd.android.package-archive"
      : "application/zip";

    const uploadRes = await fetch(
      `${uploadBase}?name=${encodeURIComponent(safeName)}`,
      {
        method: "POST",
        headers: {
          ...ghHeaders,
          "Content-Type": contentType
        },
        body: await file.arrayBuffer()
      }
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text().catch(() => "");
      return json({
        error: `GitHub asset upload failed (HTTP ${uploadRes.status})`,
        detail: errText.slice(0, 300)
      }, 502);
    }

    const asset = await uploadRes.json();
    return json({
      ok: true,
      fileUrl: asset.browser_download_url,
      fileName: asset.name || safeName
    });
  }

  if (path === "/api/admin/purchases/screenshot" && method === "GET") {
    const u = new URL(req.url);
    const orderId = str(u.searchParams.get("orderId"), 100);
    const format = str(u.searchParams.get("format"), 20).toLowerCase();
    if (!orderId) return json({ error: "orderId is required" }, 400);

    const shot = await db.prepare(
      "SELECT * FROM payment_screenshots WHERE order_id=?"
    ).bind(orderId).first();
    if (!shot) return json({ error: "No uploaded screenshot found for this order" }, 404);
    if (shot.purged_at) {
      return json({
        error: "Screenshot binary was purged after the retention window; financial and transaction records are retained.",
        purgedAt: shot.purged_at
      }, 410);
    }

    const loaded = await loadScreenshotBytes(env, shot);
    if (loaded.purged) {
      return json({
        error: "Screenshot binary was purged after the retention window; financial and transaction records are retained.",
        purgedAt: shot.purged_at
      }, 410);
    }
    if (loaded.missing || !loaded.bytes) {
      return json({ error: "Screenshot binary unavailable" }, 404);
    }

    if (format === "json") {
      return json({
        ok: true,
        screenshot: {
          id: shot.id,
          orderId: shot.order_id,
          mimeType: shot.mime_type,
          byteSize: shot.byte_size,
          width: shot.width,
          height: shot.height,
          sha256Hash: shot.sha256_hash,
          storageBackend: shot.storage_backend || "D1",
          objectKey: shot.object_key || "",
          ocrText: shot.ocr_text || "",
          extractedJson: shot.extracted_json || "{}",
          uploadedAt: shot.uploaded_at,
          dataUrl: `data:${shot.mime_type || "image/png"};base64,${bytesToBase64(loaded.bytes)}`
        }
      }, 200, { "Cache-Control": "no-store" });
    }

    return new Response(loaded.bytes, {
      status: 200,
      headers: {
        ...CORS,
        "Content-Type": shot.mime_type || "image/png",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }

  if (path === "/api/admin/apps/upload" && method === "POST") {
    let form;
    try {
      form = await req.formData();
    } catch {
      return json({ error: "Invalid multipart form data" }, 400);
    }

    const slotMeta = resolveAppSlot(form.get("appSlot") || form.get("slot"));
    if (!slotMeta) {
      return json({ error: "appSlot must be ULTRA_LOADER or VPN_APP" }, 400);
    }

    const rawDisplay = str(form.get("displayName") || "", 120);
    const versionNumber = str(form.get("versionNumber") || "", 60);
    const rawCode = Number.parseInt(String(form.get("versionCode") || "1"), 10);
    const versionCode = Number.isInteger(rawCode) && rawCode >= 1 ? rawCode : 1;
    const releaseNotes = str(form.get("releaseNotes") || form.get("description") || "", 4000);
    const publishNow = String(form.get("publish") ?? "true").toLowerCase() !== "false";
    const downloadEnabled = String(form.get("downloadEnabled") ?? "true").toLowerCase() !== "false";

    const collected = [];
    for (const f of form.getAll("files")) {
      if (f && typeof f.arrayBuffer === "function" && f.name) collected.push(f);
    }
    const singleA = form.get("file");
    const singleB = form.get("apk");
    if (singleA && typeof singleA.arrayBuffer === "function" && singleA.name && !collected.includes(singleA)) {
      collected.push(singleA);
    }
    if (singleB && typeof singleB.arrayBuffer === "function" && singleB.name && !collected.includes(singleB)) {
      collected.push(singleB);
    }

    if (!collected.length) {
      return json({ error: "Please attach at least one file to upload" }, 400);
    }

    const createdReleases = [];
    const batchStmts = [];
    const now = nowISO();

    for (let idx = 0; idx < collected.length; idx++) {
      const f = collected[idx];
      const fileBytes = new Uint8Array(await f.arrayBuffer());
      let info;
      try {
        info = inspectAppUploadFile(fileBytes, f.name, f.type || "");
      } catch (e) {
        return json({ error: e.message || `Invalid file: ${f.name}` }, 400);
      }

      const sha = await sha256Bytes(fileBytes);
      const releaseId = "REL-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
      const displayName = collected.length === 1
        ? (rawDisplay || info.fileName.replace(/\.[^/.]+$/, "") || info.fileName)
        : (rawDisplay ? `${rawDisplay} - ${info.fileName}` : (info.fileName.replace(/\.[^/.]+$/, "") || info.fileName));

      let chunkIndex = 0;
      for (let off = 0; off < fileBytes.length; off += APK_CHUNK_BYTES) {
        const slice = fileBytes.subarray(off, Math.min(fileBytes.length, off + APK_CHUNK_BYTES));
        batchStmts.push(
          db.prepare("INSERT INTO app_release_chunks(release_id, chunk_index, chunk_data) VALUES(?,?,?)")
            .bind(releaseId, chunkIndex++, bytesToBase64(slice))
        );
      }

      batchStmts.push(
        db.prepare(`
          INSERT INTO app_releases(
            id, app_slot, app_name, display_name, version_number, version_code, release_notes,
            file_name, file_type, mime_type, file_size, sha256_hash, storage_mode, storage_key,
            is_published, download_enabled, uploaded_by, deleted, deleted_at, deleted_by,
            released_at, created_at, updated_at
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'D1_CHUNKS','',?,?, 'MAIN', 0, '', '', ?,?,?)
        `).bind(
          releaseId,
          slotMeta.appSlot,
          slotMeta.appName,
          str(displayName, 120),
          versionNumber,
          versionCode,
          releaseNotes,
          info.fileName,
          info.fileType,
          info.mimeType,
          info.fileSize,
          sha,
          publishNow ? 1 : 0,
          downloadEnabled ? 1 : 0,
          now,
          now,
          now
        ),
        recordAdminActivityStmt(db, {
          module: "APPS",
          action: "UPLOAD_FILE",
          targetType: slotMeta.appSlot,
          targetId: releaseId,
          summary: `Uploaded ${info.fileType} '${displayName}' (${info.fileName}) to ${slotMeta.appName}`,
          details: { appSlot: slotMeta.appSlot, displayName, fileName: info.fileName, fileSize: info.fileSize, isPublished: publishNow },
          createdAt: now
        })
      );

      createdReleases.push({
        id: releaseId,
        appSlot: slotMeta.appSlot,
        appName: slotMeta.appName,
        displayName,
        versionNumber,
        versionCode,
        releaseNotes,
        fileName: info.fileName,
        fileType: info.fileType,
        mimeType: info.mimeType,
        fileSize: info.fileSize,
        sha256Hash: sha,
        isPublished: publishNow,
        downloadEnabled,
        uploadedBy: "MAIN",
        releasedAt: now,
        createdAt: now,
        updatedAt: now
      });
    }

    await db.batch(batchStmts);
    return json({
      ok: true,
      count: createdReleases.length,
      release: createdReleases[0],
      releases: createdReleases
    });
  }

  if (path === "/api/admin/apps/replace" && method === "POST") {
    let form;
    try {
      form = await req.formData();
    } catch {
      return json({ error: "Invalid multipart form data" }, 400);
    }

    const releaseId = str(form.get("id") || form.get("releaseId"), 80);
    const file = form.get("file") || form.get("apk");
    if (!releaseId || !file || typeof file.arrayBuffer !== "function" || !file.name) {
      return json({ error: "id and replacement file are required" }, 400);
    }

    const existing = await db.prepare(
      "SELECT * FROM app_releases WHERE id=? AND COALESCE(deleted,0)=0"
    ).bind(releaseId).first();
    if (!existing) {
      return json({ error: "Application file record not found" }, 404);
    }

    const fileBytes = new Uint8Array(await file.arrayBuffer());
    let info;
    try {
      info = inspectAppUploadFile(fileBytes, file.name, file.type || "");
    } catch (e) {
      return json({ error: e.message || "Invalid replacement file" }, 400);
    }

    const sha = await sha256Bytes(fileBytes);
    const now = nowISO();
    const nextDisplayName = str(form.get("displayName") || "", 120) || existing.display_name || info.fileName;
    const nextNotes = form.get("releaseNotes") !== null
      ? str(form.get("releaseNotes"), 4000)
      : (existing.release_notes || "");
    const nextVersion = form.get("versionNumber") !== null
      ? str(form.get("versionNumber"), 60)
      : (existing.version_number || "");

    const stmts = [
      db.prepare("DELETE FROM app_release_chunks WHERE release_id=?").bind(releaseId)
    ];
    let chunkIndex = 0;
    for (let off = 0; off < fileBytes.length; off += APK_CHUNK_BYTES) {
      const slice = fileBytes.subarray(off, Math.min(fileBytes.length, off + APK_CHUNK_BYTES));
      stmts.push(
        db.prepare("INSERT INTO app_release_chunks(release_id, chunk_index, chunk_data) VALUES(?,?,?)")
          .bind(releaseId, chunkIndex++, bytesToBase64(slice))
      );
    }
    stmts.push(
      db.prepare(`
        UPDATE app_releases
        SET display_name=?, version_number=?, release_notes=?, file_name=?, file_type=?,
            mime_type=?, file_size=?, sha256_hash=?, updated_at=?
        WHERE id=?
      `).bind(
        nextDisplayName,
        nextVersion,
        nextNotes,
        info.fileName,
        info.fileType,
        info.mimeType,
        info.fileSize,
        sha,
        now,
        releaseId
      ),
      recordAdminActivityStmt(db, {
        module: "APPS",
        action: "REPLACE_FILE",
        targetType: existing.app_slot,
        targetId: releaseId,
        summary: `Replaced file '${nextDisplayName}' (${info.fileName}, ${info.fileSize} bytes) in ${existing.app_name}`,
        createdAt: now
      })
    );
    await db.batch(stmts);
    const updated = await db.prepare("SELECT * FROM app_releases WHERE id=?").bind(releaseId).first();
    return json({ ok: true, release: formatAppRelease(updated) });
  }

  const b = method === "POST" ? await readBody(req) : {};

  if (path === "/api/admin/overview" && method === "GET") {
    const now = nowISO();
    await cleanupExpiredDeviceRegistries(db, now);
    const [custRow, keyRow, payRow, pkgRow, appRow, recentLogs] = await Promise.all([
      db.prepare(`
        SELECT COUNT(*) AS n FROM (
          SELECT DISTINCT device_id FROM payment_orders WHERE COALESCE(deleted,0)=0
          UNION
          SELECT DISTINCT device_id FROM devices
        )
      `).first(),
      db.prepare(`
        SELECT SUM(CASE WHEN revoked=0 AND COALESCE(disabled,0)=0 AND expires_at>? THEN 1 ELSE 0 END) AS active_keys
        FROM activation_keys WHERE COALESCE(deleted,0)=0
      `).bind(now).first(),
      db.prepare(`
        SELECT
          SUM(CASE WHEN payment_status IN ('Pending','Pending Review') THEN 1 ELSE 0 END) AS pending_req,
          COUNT(*) AS total_tx
        FROM payment_orders WHERE COALESCE(deleted,0)=0
      `).first(),
      db.prepare("SELECT COUNT(*) AS n FROM pricing_plans WHERE COALESCE(deleted,0)=0").first(),
      db.prepare("SELECT COUNT(*) AS n FROM app_releases WHERE COALESCE(deleted,0)=0 AND is_published=1").first(),
      db.prepare("SELECT * FROM admin_activity_logs ORDER BY created_at DESC LIMIT 12").all()
    ]);
    return json({
      ok: true,
      stats: {
        totalCustomers: Number(custRow?.n || 0),
        totalActiveKeys: Number(keyRow?.active_keys || 0),
        pendingPaymentRequests: Number(payRow?.pending_req || 0),
        totalTransactions: Number(payRow?.total_tx || 0),
        totalPackages: Number(pkgRow?.n || 0),
        publishedAppVersions: Number(appRow?.n || 0)
      },
      recentActivity: recentLogs.results || []
    });
  }

  if (path === "/api/admin/keys" && method === "GET") {
    const u = new URL(req.url);
    const filters = {
      q: str(u.searchParams.get("q"), 120),
      status: str(u.searchParams.get("status"), 30),
      fromDate: str(u.searchParams.get("fromDate"), 40),
      toDate: str(u.searchParams.get("toDate"), 40)
    };
    const filtered = await listKeys(db, null, filters);
    if (u.searchParams.has("page") || u.searchParams.has("pageSize")) {
      const { page, pageSize } = parsePaging(u, 12, 100);
      const paged = paginateSlice(filtered, page, pageSize);
      return json({ keys: paged.rows, pagination: paged.pagination });
    }
    return json({ keys: filtered, pagination: paginateMeta(filtered.length, 1, Math.max(1, filtered.length || 12)) });
  }

  if (path === "/api/admin/keys/detail" && method === "GET") {
    const keyHint = str(new URL(req.url).searchParams.get("key"), 200);
    if (!keyHint) return json({ error: "key is required" }, 400);
    await cleanupExpiredDeviceRegistries(db, nowISO());
    const kh = await sha256(keyHint);
    const row = await db.prepare("SELECT * FROM activation_keys WHERE key_hash=? AND COALESCE(deleted,0)=0").bind(kh).first();
    if (!row) return json({ error: "Activation key not found" }, 404);
    const liveStatus = Number(row.revoked) === 1
      ? "REVOKED"
      : Number(row.disabled) === 1
        ? "DISABLED"
        : Date.parse(row.expires_at) <= Date.now()
          ? "EXPIRED"
          : (row.status === "PROVISIONAL" ? "PROVISIONAL" : "ACTIVE");
    const enrichedKey = {
      ...row,
      disabled: Number(row.disabled || 0),
      revoked: Number(row.revoked || 0),
      status: liveStatus
    };
    const [devs, txs, ord] = await Promise.all([
      db.prepare("SELECT * FROM devices WHERE key_hash=? ORDER BY last_seen DESC").bind(kh).all(),
      db.prepare("SELECT * FROM key_transactions WHERE key_hash=? ORDER BY created_at DESC LIMIT 100").bind(kh).all(),
      db.prepare("SELECT id,payment_status,amount,currency,upi_txn_ref,created_at FROM payment_orders WHERE generated_key_hash=?").bind(kh).first()
    ]);
    return json({ ok: true, key: enrichedKey, devices: devs.results || [], transactions: txs.results || [], paymentOrder: ord || null });
  }

  if (path === "/api/admin/keys/update" && method === "POST") {
    const key = str(b.key, 200);
    if (!key) return json({ error: "key is required" }, 400);
    const kh = await sha256(key);
    const existing = await db.prepare("SELECT * FROM activation_keys WHERE key_hash=? AND COALESCE(deleted,0)=0").bind(kh).first();
    if (!existing) return json({ error: "Activation key not found" }, 404);
    const maxDevices = b.maxDevices !== undefined ? Number(b.maxDevices) : Number(existing.max_devices || 1);
    if (!Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 99999) {
      return json({ error: "Device limit must be 1–99999" }, 400);
    }
    let nextExpiry = existing.expires_at;
    if (b.expiresAt) {
      const ms = Date.parse(b.expiresAt);
      if (!Number.isFinite(ms)) return json({ error: "Invalid expiresAt timestamp" }, 400);
      nextExpiry = new Date(ms).toISOString();
    }
    const customerName = b.customerName !== undefined ? str(b.customerName, 120) : (existing.customer_name || "");
    const nextStatus = Number(existing.revoked) === 1
      ? "REVOKED"
      : Number(existing.disabled) === 1
        ? "DISABLED"
        : (Date.parse(nextExpiry) > Date.now() ? (existing.status === "PROVISIONAL" ? "PROVISIONAL" : "ACTIVE") : "EXPIRED");
    const now = nowISO();
    await db.batch([
      db.prepare("UPDATE activation_keys SET max_devices=?, expires_at=?, customer_name=?, status=? WHERE key_hash=?")
        .bind(maxDevices, nextExpiry, customerName, nextStatus, kh),
      recordAdminActivityStmt(db, {
        module: "ACTIVATION",
        action: "UPDATE_KEY",
        targetType: "KEY",
        targetId: existing.key_hint,
        summary: `Updated key ${existing.key_hint} (maxDevices=${maxDevices})`,
        createdAt: now
      })
    ]);
    return json({ ok: true, key: existing.key_hint, maxDevices, expiresAt: nextExpiry, customerName, status: nextStatus });
  }

  if (path === "/api/admin/devices" && method === "GET") {
    await cleanupExpiredDeviceRegistries(db, nowISO());
    const u = new URL(req.url);
    const qLower = str(u.searchParams.get("q"), 120).toLowerCase();
    const r = await db.prepare(`SELECT d.device_id,d.device_name,d.device_model,d.os_version,d.app_version,
      d.created_at,d.last_seen,k.key_hint,k.owner_id,k.expires_at,s.username AS creator_username
      FROM devices d LEFT JOIN activation_keys k ON k.key_hash=d.key_hash
      LEFT JOIN subadmins s ON s.id=k.owner_id
      WHERE COALESCE(k.deleted,0)=0
      ORDER BY d.last_seen DESC LIMIT 2000`).all();
    let devices = (r.results || []).map(d => ({
      ...d,
      creator_type: d.owner_id === "MAIN" ? "MAIN ADMIN" : d.owner_id ? "SUBADMIN" : "MASTER KEY"
    }));
    if (qLower) {
      devices = devices.filter(d => `${d.device_id} ${d.device_name} ${d.device_model} ${d.key_hint} ${d.os_version}`.toLowerCase().includes(qLower));
    }
    if (u.searchParams.has("page") || u.searchParams.has("pageSize")) {
      const { page, pageSize } = parsePaging(u, 12, 100);
      const paged = paginateSlice(devices, page, pageSize);
      return json({ devices: paged.rows, pagination: paged.pagination });
    }
    return json({ devices, pagination: paginateMeta(devices.length, 1, Math.max(1, devices.length || 12)) });
  }

  if (path === "/api/admin/keys/generate" && method === "POST") {
    const max = Number(b.maxDevices ?? 1);

    if (!Number.isInteger(max) || max < 1 || max > 99999) {
      return json({ error: "Device limit must be 1–99999" }, 400);
    }

    const requestId = str(b.requestId, 100) || crypto.randomUUID();
    const lock = await acquireIdempotency(db, requestId, "MAIN", "MAIN", "KEY_GENERATE");
    if (!lock.acquired) {
      return json(lock.payload, lock.statusCode);
    }

    try {
      const plan = await resolveServerPlan(db, b, null);
      const key = makeKey(b.customSuffix);
      const hash = await sha256(key);
      const duplicate = await db.prepare(
        "SELECT key_hash FROM activation_keys WHERE key_hash=?"
      ).bind(hash).first();
      if (duplicate) {
        await releasePendingIdempotency(db, requestId);
        return json({ error: "This custom activation key already exists" }, 409);
      }

      const now = nowISO();
      const expiresAt = plan.customExpiresAt || new Date(Date.now() + plan.durationMinutes * 60000).toISOString();
      const payload = {
        ok: true,
        created: 1,
        key,
        expiresAt,
        maxDevices: max,
        planId: plan.planId,
        planName: plan.planName,
        planPrice: plan.price,
        charged: 0,
        paidAmount: plan.price
      };

      const customerName = str(b.customerName || "", 120);
      await db.batch([
        db.prepare(`INSERT INTO activation_keys(
          key_hash,key_hint,expires_at,revoked,created_at,max_devices,owner_id,purchase_id,
          paid_amount,duration_minutes,duration_days,plan_id,plan_name,customer_name,status,activated_at,last_reset_at
        ) VALUES(?,?,?,0,?,?,?,?,?,?,?,?,?,?, 'ACTIVE', '', '')`)
          .bind(hash, key, expiresAt, now, max, "MAIN", requestId, plan.price, plan.durationMinutes, plan.durationDays, plan.planId, plan.planName, customerName),

        db.prepare(`INSERT INTO key_transactions(
          id,request_id,key_hash,key_hint,owner_id,actor_type,actor_id,action_type,
          plan_id,plan_name,previous_duration_minutes,new_duration_minutes,
          previous_paid_amount,plan_price,charged_amount,new_total_paid,
          previous_expires_at,new_expires_at,balance_before,balance_after,note,created_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .bind(
            crypto.randomUUID(),
            requestId,
            hash,
            key,
            "MAIN",
            "MAIN",
            "MAIN",
            "PURCHASE",
            plan.planId,
            plan.planName,
            0,
            plan.durationMinutes,
            0,
            plan.price,
            0,
            plan.price,
            "",
            expiresAt,
            0,
            0,
            `Main Admin key generated (${plan.planName}, plan price $${plan.price})`,
            now
          ),

        db.prepare(`
          UPDATE billing_requests
          SET status='COMPLETED', key_hash=?, response_json=?
          WHERE request_id=?
        `).bind(hash, JSON.stringify(payload), requestId),

        recordAdminActivityStmt(db, {
          module: "ACTIVATION",
          action: "GENERATE_KEY",
          targetType: "KEY",
          targetId: key,
          summary: `Generated key ${key} (${plan.planName}${customerName ? ", customer: " + customerName : ""})`,
          createdAt: now
        })
      ]);

      return json(payload);
    } catch (e) {
      await releasePendingIdempotency(db, requestId);
      const message = e?.message || "Key generation failed";
      return json({ error: message }, /already exists/i.test(message) ? 409 : 400);
    }
  }

  if (path === "/api/admin/keys/upgrade" && method === "POST") {
    const requestId = str(b.requestId, 100) || crypto.randomUUID();
    const lock = await acquireIdempotency(db, requestId, "MAIN", "MAIN", "KEY_UPGRADE");
    if (!lock.acquired) return json(lock.payload, lock.statusCode);

    try {
      const outcome = await processKeyUpgradeOrReset(db, {
        action: "UPGRADE",
        key: b.key,
        body: b,
        ownerFilterId: null,
        actorType: "MAIN",
        actorId: "MAIN",
        requestId,
        chargeWallet: false
      });
      if (outcome.statusCode !== 200) {
        await releasePendingIdempotency(db, requestId);
      }
      return json(outcome.payload, outcome.statusCode);
    } catch (e) {
      await releasePendingIdempotency(db, requestId);
      return json({ error: e.message || "Invalid upgrade request" }, 400);
    }
  }

  if (path === "/api/admin/keys/reset" && method === "POST") {
    const requestId = str(b.requestId, 100) || crypto.randomUUID();
    const lock = await acquireIdempotency(db, requestId, "MAIN", "MAIN", "KEY_RESET");
    if (!lock.acquired) return json(lock.payload, lock.statusCode);

    try {
      const outcome = await processKeyUpgradeOrReset(db, {
        action: "RESET",
        key: b.key,
        body: b,
        ownerFilterId: null,
        actorType: "MAIN",
        actorId: "MAIN",
        requestId,
        chargeWallet: false
      });
      if (outcome.statusCode !== 200) {
        await releasePendingIdempotency(db, requestId);
      }
      return json(outcome.payload, outcome.statusCode);
    } catch (e) {
      await releasePendingIdempotency(db, requestId);
      return json({ error: e.message || "Invalid reset request" }, 400);
    }
  }

  if (path === "/api/admin/keys/validity" && method === "POST") {
    const key = str(b.key, 200);
    if (!key) return json({ error: "Activation key is required" }, 400);
    const hash = await sha256(key);
    const existing = await db.prepare(
      "SELECT * FROM activation_keys WHERE key_hash=? AND COALESCE(deleted,0)=0"
    ).bind(hash).first();
    if (!existing) return json({ error: "Activation key not found" }, 404);

    const oldExpiryMs = Date.parse(existing.expires_at);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();

    const modeRaw = str(b.mode, 30).toUpperCase();
    let mode = modeRaw;
    if (!mode) {
      if (b.expiresAt !== undefined && b.expiresAt !== null && String(b.expiresAt).trim() !== "") {
        mode = "CUSTOM_DATE";
      } else if (Number(b.deltaDays) < 0) {
        mode = "REDUCE_DAYS";
      } else if (Number(b.deltaDays) > 0) {
        mode = "ADD_DAYS";
      }
    }

    let newExpiryMs;
    let actionLabel = "";

    if (mode === "ADD_DAYS") {
      const days = b.days !== undefined ? Number(b.days) : Number(b.deltaDays);
      if (!Number.isFinite(days) || days <= 0 || days > 36500) {
        return json({ error: "Days to add must be between 1 and 36500" }, 400);
      }
      const baseMs = (Number.isFinite(oldExpiryMs) && oldExpiryMs > nowMs) ? oldExpiryMs : nowMs;
      newExpiryMs = baseMs + Math.round(days * 86400000);
      actionLabel = `Added ${days} day(s) to key validity`;
    } else if (mode === "REDUCE_DAYS") {
      const rawDays = b.days !== undefined ? Number(b.days) : Math.abs(Number(b.deltaDays));
      if (!Number.isFinite(rawDays) || rawDays <= 0 || rawDays > 36500) {
        return json({ error: "Days to reduce must be between 1 and 36500" }, 400);
      }
      const baseMs = Number.isFinite(oldExpiryMs) ? oldExpiryMs : nowMs;
      newExpiryMs = baseMs - Math.round(rawDays * 86400000);
      actionLabel = `Reduced ${rawDays} day(s) from key validity`;
    } else if (mode === "CUSTOM_DATE") {
      const rawExp = str(b.expiresAt, 80);
      if (!rawExp) return json({ error: "Custom expiry date is required" }, 400);
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawExp)
        ? Date.parse(`${rawExp}T23:59:59.000Z`)
        : Date.parse(rawExp);
      if (!Number.isFinite(parsed)) {
        return json({ error: "Invalid custom expiry date" }, 400);
      }
      newExpiryMs = parsed;
      actionLabel = `Set custom expiry date (${new Date(newExpiryMs).toISOString()})`;
    } else {
      return json({ error: "mode must be ADD_DAYS, REDUCE_DAYS, or CUSTOM_DATE" }, 400);
    }

    const newExpiresAt = new Date(newExpiryMs).toISOString();
    let nextStatus;
    if (Number(existing.revoked) === 1) {
      nextStatus = "REVOKED";
    } else if (Number(existing.disabled) === 1) {
      nextStatus = "DISABLED";
    } else if (newExpiryMs <= nowMs) {
      nextStatus = "EXPIRED";
    } else if (existing.status === "PROVISIONAL") {
      nextStatus = "PROVISIONAL";
    } else {
      nextStatus = "ACTIVE";
    }

    const customNote = str(b.note, 200);
    const txNote = customNote ? `${actionLabel} — ${customNote}` : actionLabel;

    await db.batch([
      db.prepare(
        "UPDATE activation_keys SET expires_at=?, status=?, last_reset_at=? WHERE key_hash=?"
      ).bind(newExpiresAt, nextStatus, now, hash),
      db.prepare(`
        INSERT INTO key_transactions(
          id,request_id,key_hash,key_hint,owner_id,actor_type,actor_id,action_type,
          plan_id,plan_name,previous_duration_minutes,new_duration_minutes,
          previous_paid_amount,plan_price,charged_amount,new_total_paid,
          previous_expires_at,new_expires_at,balance_before,balance_after,note,created_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).bind(
        crypto.randomUUID(),
        str(b.requestId, 100) || crypto.randomUUID(),
        hash,
        existing.key_hint,
        existing.owner_id,
        "MAIN",
        "MAIN",
        "VALIDITY_EDIT",
        existing.plan_id || "",
        existing.plan_name || "",
        Number(existing.duration_minutes || 0),
        Number(existing.duration_minutes || 0),
        Number(existing.paid_amount || 0),
        Number(existing.paid_amount || 0),
        0,
        Number(existing.paid_amount || 0),
        existing.expires_at,
        newExpiresAt,
        0,
        0,
        txNote,
        now
      ),
      recordAdminActivityStmt(db, {
        module: "ACTIVATION",
        action: "EDIT_KEY_VALIDITY",
        targetType: "KEY",
        targetId: existing.key_hint,
        summary: `${actionLabel} for ${existing.key_hint} (${existing.expires_at.slice(0, 10)} -> ${newExpiresAt.slice(0, 10)})`,
        createdAt: now
      })
    ]);

    return json({
      ok: true,
      key: existing.key_hint,
      previousExpiresAt: existing.expires_at,
      expiresAt: newExpiresAt,
      status: nextStatus,
      disabled: Number(existing.disabled) === 1,
      revoked: Number(existing.revoked) === 1
    });
  }

  if (path === "/api/admin/keys/status" && method === "POST") {
    const key = str(b.key, 200);
    const action = str(b.action, 20).toUpperCase();
    if (!key) {
      return json({ error: "Key is required" }, 400);
    }

    if (action === "ENABLE" || b.disabled === false || b.revoked === false) {
      const outcome = await setKeyDisabled(db, key, false, { note: str(b.note, 200) });
      if (!outcome) return json({ error: "Activation key not found" }, 404);
      return json({ ok: true, ...outcome });
    }

    if (action === "DISABLE" || b.disabled === true) {
      const outcome = await setKeyDisabled(db, key, true, { note: str(b.note, 200) });
      if (!outcome) return json({ error: "Activation key not found" }, 404);
      return json({ ok: true, ...outcome });
    }

    if (action === "REVOKE" || b.revoked === true) {
      if (!await setRevoked(db, key, true)) {
        return json({ error: "Activation key not found" }, 404);
      }
      return json({ ok: true, key, status: "REVOKED", revoked: true, disabled: false });
    }

    return json({ error: "Provide action (ENABLE, DISABLE, REVOKE) or disabled/revoked boolean" }, 400);
  }

  if (path === "/api/admin/keys/delete" && method === "POST") {
    const key = str(b.key, 200);
    if (!key) return json({ error: "Key is required" }, 400);
    const hash = await sha256(key);
    const found = await db.prepare(
      "SELECT key_hash, key_hint FROM activation_keys WHERE key_hash=? AND COALESCE(deleted,0)=0"
    ).bind(hash).first();
    if (!found) return json({ error: "Activation key not found" }, 404);

    const now = nowISO();
    await db.batch([
      db.prepare("DELETE FROM devices WHERE key_hash=?").bind(hash),
      db.prepare("UPDATE activation_keys SET deleted=1, deleted_at=?, deleted_by='MAIN', revoked=1, status='REVOKED' WHERE key_hash=?").bind(now, hash),
      recordAdminActivityStmt(db, {
        module: "ACTIVATION",
        action: "SOFT_DELETE_KEY",
        targetType: "KEY",
        targetId: found.key_hint,
        summary: `Soft deleted key ${found.key_hint}`,
        createdAt: now
      })
    ]);
    return json({ ok: true, deleted: true, softDeleted: true, historyPreserved: true });
  }

  if (path === "/api/admin/key-requests" && method === "GET") {
    const u = new URL(req.url);
    const qLower = str(u.searchParams.get("q"), 120).toLowerCase();
    const statusFilter = str(u.searchParams.get("status"), 30).toUpperCase();
    const fromIso = str(u.searchParams.get("fromDate"), 40);
    const toIso = str(u.searchParams.get("toDate"), 40);

    const rows = await db.prepare(`
      SELECT po.id AS id,
             CASE WHEN po.customer_ref<>'' THEN po.customer_ref ELSE po.device_id END AS customer_ref,
             po.device_id,
             po.package_id AS plan_id,
             po.package_name_snapshot AS plan_name,
             po.amount,
             po.currency,
             po.payment_status,
             po.verification_result,
             po.generated_key_hint AS key_hint,
             po.created_at,
             CASE
               WHEN po.generated_key_hash<>'' AND po.payment_status='Successful' THEN 'APPROVED'
               WHEN po.payment_status='Cancelled' THEN 'CANCELLED'
               WHEN po.payment_status IN ('Rejected','Failed','Expired') THEN 'REJECTED'
               ELSE 'PENDING'
             END AS req_status
      FROM payment_orders po
      WHERE COALESCE(po.deleted,0)=0
      ORDER BY po.created_at DESC LIMIT 1000
    `).all();

    let list = (rows.results || []).map(r => ({
      id: r.id,
      requesterType: "PUBLIC_BUY",
      customerRef: r.customer_ref,
      customer_ref: r.customer_ref,
      deviceId: r.device_id,
      device_id: r.device_id,
      planId: r.plan_id,
      plan_id: r.plan_id,
      planName: r.plan_name,
      plan_name: r.plan_name,
      amount: Number(r.amount || 0),
      currency: r.currency || "INR",
      paymentStatus: r.payment_status,
      verificationResult: r.verification_result,
      status: r.req_status,
      keyHint: r.key_hint || "",
      key_hint: r.key_hint || "",
      createdAt: r.created_at,
      created_at: r.created_at
    })).filter(r => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (fromIso && r.createdAt < (fromIso.length === 10 ? `${fromIso}T00:00:00.000Z` : fromIso)) return false;
      if (toIso && r.createdAt > (toIso.length === 10 ? `${toIso}T23:59:59.999Z` : toIso)) return false;
      if (qLower && !`${r.id} ${r.customerRef} ${r.deviceId} ${r.planName} ${r.keyHint}`.toLowerCase().includes(qLower)) return false;
      return true;
    });

    const { page, pageSize } = parsePaging(u, 12, 100);
    const paged = paginateSlice(list, page, pageSize);
    return json({ ok: true, requests: paged.rows, pagination: paged.pagination });
  }

  async function upsertGlobalPackage(b) {
    const rawId = str(b.id, 60);
    const name = str(b.name, 80);
    const description = str(b.description || "", 300);
    const currency = normalizeCurrency(b.currency);
    const durationDays = Number(b.durationDays);
    const durationMinutes = b.durationMinutes !== undefined && b.durationMinutes !== null && b.durationMinutes !== ""
      ? Number(b.durationMinutes)
      : durationDays * 1440;
    const price = Number(b.price);
    const active = b.active !== false;
    const sortOrder = Number.isInteger(Number(b.sortOrder))
      ? Number(b.sortOrder)
      : (Number.isSafeInteger(durationDays) && durationDays >= 1 ? durationDays : Math.ceil(durationMinutes / 1440));

    if (!name) return { status: 400, payload: { error: "Package name is required" } };
    if (!Number.isSafeInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 3650 * 1440) {
      return { status: 400, payload: { error: "Duration must be 1 minute to 3650 days" } };
    }
    const resolvedDays = Number.isSafeInteger(durationDays) && durationDays >= 1
      ? durationDays
      : Math.max(1, Math.ceil(durationMinutes / 1440));
    if (!Number.isSafeInteger(price) || price < 0 || price > 10000000) {
      return { status: 400, payload: { error: "Package price must be 0–10000000" } };
    }

    const now = nowISO();
    const id = rawId || `plan_custom_${resolvedDays}d_${crypto.randomUUID().slice(0, 8)}`;
    const prev = await db.prepare("SELECT id FROM pricing_plans WHERE id=?").bind(id).first();

    await db.batch([
      db.prepare(`
        INSERT INTO pricing_plans(
          id,name,duration_days,duration_minutes,price,description,currency,deleted,is_default,active,sort_order,created_at,updated_at
        ) VALUES(?,?,?,?,?,?,?,0,0,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name,
          duration_days=excluded.duration_days,
          duration_minutes=excluded.duration_minutes,
          price=excluded.price,
          description=excluded.description,
          currency=excluded.currency,
          deleted=0,
          active=excluded.active,
          sort_order=excluded.sort_order,
          updated_at=excluded.updated_at
      `).bind(id, name, resolvedDays, durationMinutes, price, description, currency, active ? 1 : 0, sortOrder, now, now),
      recordPackageHistoryStmt(db, {
        packageId: id,
        packageName: name,
        action: prev ? "UPDATED" : "CREATED",
        price,
        durationDays: resolvedDays,
        currency,
        active,
        details: { durationMinutes, description },
        createdAt: now
      }),
      recordAdminActivityStmt(db, {
        module: "PACKAGES",
        action: prev ? "UPDATE_PACKAGE" : "CREATE_PACKAGE",
        targetType: "PACKAGE",
        targetId: id,
        summary: `${prev ? "Updated" : "Created"} package '${name}' (${currency} ${price}, ${resolvedDays}d)`,
        createdAt: now
      })
    ]);

    const versionMeta = await bumpPackagesVersion(db);
    return {
      status: 200,
      payload: {
        ok: true,
        version: versionMeta.version,
        plan: {
          id,
          name,
          description,
          currency,
          durationDays: resolvedDays,
          durationMinutes,
          price,
          active,
          sortOrder,
          updatedAt: now
        }
      }
    };
  }

  if (path === "/api/admin/pricing" && method === "GET") {
    const plans = await listEffectivePlans(db, null, true);
    const meta = await getPackagesVersionMeta(db);
    const overrides = await db.prepare(`
      SELECT o.subadmin_id, o.plan_id, o.price, o.active, o.updated_at,
             s.username AS subadmin_username, p.name AS plan_name
      FROM subadmin_pricing_overrides o
      LEFT JOIN subadmins s ON s.id = o.subadmin_id
      LEFT JOIN pricing_plans p ON p.id = o.plan_id
      WHERE COALESCE(p.deleted, 0) = 0
      ORDER BY s.username ASC, p.sort_order ASC
    `).all();
    return json({
      plans,
      version: meta.version,
      updatedAt: meta.updatedAt,
      subadminRates: overrides.results || []
    });
  }

  if (path === "/api/admin/pricing/plan" && method === "POST") {
    const res = await upsertGlobalPackage(b);
    return json(res.payload, res.status);
  }

  if (path === "/api/admin/pricing/plan/status" && method === "POST") {
    const id = str(b.id, 60);
    if (!id || typeof b.active !== "boolean") {
      return json({ error: "Plan id and active boolean are required" }, 400);
    }
    const now = nowISO();
    const pkg = await db.prepare("SELECT * FROM pricing_plans WHERE id=? AND COALESCE(deleted,0)=0").bind(id).first();
    if (!pkg) return json({ error: "Plan not found" }, 404);
    await db.batch([
      db.prepare("UPDATE pricing_plans SET active=?, updated_at=? WHERE id=?").bind(b.active ? 1 : 0, now, id),
      recordPackageHistoryStmt(db, {
        packageId: id,
        packageName: pkg.name,
        action: b.active ? "ENABLED" : "DISABLED",
        price: pkg.price,
        durationDays: pkg.duration_days,
        currency: pkg.currency,
        active: b.active,
        createdAt: now
      }),
      recordAdminActivityStmt(db, {
        module: "PACKAGES",
        action: b.active ? "ENABLE_PACKAGE" : "DISABLE_PACKAGE",
        targetType: "PACKAGE",
        targetId: id,
        summary: `${b.active ? "Enabled" : "Disabled"} package '${pkg.name}'`,
        createdAt: now
      })
    ]);
    const versionMeta = await bumpPackagesVersion(db);
    return json({ ok: true, id, active: b.active, version: versionMeta.version });
  }

  if (path === "/api/admin/packages" && method === "GET") {
    const u = new URL(req.url);
    const meta = await getPackagesVersionMeta(db);
    let packages = await listEffectivePlans(db, null, true);
    const qLower = str(u.searchParams.get("q"), 120).toLowerCase();
    const st = str(u.searchParams.get("status"), 20).toUpperCase();
    if (st === "ENABLED" || st === "ACTIVE") packages = packages.filter(p => p.active);
    if (st === "DISABLED") packages = packages.filter(p => !p.active);
    if (qLower) packages = packages.filter(p => `${p.id} ${p.name} ${p.description} ${p.currency}`.toLowerCase().includes(qLower));
    const upiCfg = await getActiveUpiConfig(db);
    if (u.searchParams.has("page") || u.searchParams.has("pageSize")) {
      const { page, pageSize } = parsePaging(u, 12, 100);
      const paged = paginateSlice(packages, page, pageSize);
      return json({
        ok: true,
        version: meta.version,
        updatedAt: meta.updatedAt,
        upiId: upiCfg.upiId,
        receiverName: upiCfg.receiverName,
        upiVerificationStatus: upiCfg.verificationStatus,
        upiConfigured: upiCfg.configured,
        packages: paged.rows,
        pagination: paged.pagination
      });
    }
    return json({
      ok: true,
      version: meta.version,
      updatedAt: meta.updatedAt,
      upiId: upiCfg.upiId,
      receiverName: upiCfg.receiverName,
      upiVerificationStatus: upiCfg.verificationStatus,
      upiConfigured: upiCfg.configured,
      packages,
      pagination: paginateMeta(packages.length, 1, Math.max(1, packages.length || 12))
    });
  }

  if (path === "/api/admin/packages/history" && method === "GET") {
    const u = new URL(req.url);
    const qLower = str(u.searchParams.get("q"), 120).toLowerCase();
    const rows = await db.prepare("SELECT * FROM package_history ORDER BY created_at DESC LIMIT 1000").all();
    let history = rows.results || [];
    if (qLower) history = history.filter(h => `${h.package_id} ${h.package_name} ${h.action}`.toLowerCase().includes(qLower));
    const { page, pageSize } = parsePaging(u, 12, 100);
    const paged = paginateSlice(history, page, pageSize);
    return json({ ok: true, history: paged.rows, pagination: paged.pagination });
  }

  if (path === "/api/admin/packages" && method === "POST") {
    const res = await upsertGlobalPackage(b);
    return json(res.payload, res.status);
  }

  if (path === "/api/admin/packages/status" && method === "POST") {
    const id = str(b.id, 60);
    if (!id || typeof b.active !== "boolean") {
      return json({ error: "Package id and active boolean are required" }, 400);
    }
    const now = nowISO();
    const pkg = await db.prepare("SELECT * FROM pricing_plans WHERE id=? AND COALESCE(deleted,0)=0").bind(id).first();
    if (!pkg) return json({ error: "Package not found" }, 404);
    await db.batch([
      db.prepare("UPDATE pricing_plans SET active=?, updated_at=? WHERE id=?").bind(b.active ? 1 : 0, now, id),
      recordPackageHistoryStmt(db, {
        packageId: id,
        packageName: pkg.name,
        action: b.active ? "ENABLED" : "DISABLED",
        price: pkg.price,
        durationDays: pkg.duration_days,
        currency: pkg.currency,
        active: b.active,
        createdAt: now
      }),
      recordAdminActivityStmt(db, {
        module: "PACKAGES",
        action: b.active ? "ENABLE_PACKAGE" : "DISABLE_PACKAGE",
        targetType: "PACKAGE",
        targetId: id,
        summary: `${b.active ? "Enabled" : "Disabled"} package '${pkg.name}'`,
        createdAt: now
      })
    ]);
    const versionMeta = await bumpPackagesVersion(db);
    return json({ ok: true, id, active: b.active, version: versionMeta.version });
  }

  if (path === "/api/admin/packages/delete" && method === "POST") {
    const id = str(b.id, 60);
    if (!id) return json({ error: "Package id is required" }, 400);

    const existing = await db.prepare(
      "SELECT * FROM pricing_plans WHERE id=? AND COALESCE(deleted,0)=0"
    ).bind(id).first();
    if (!existing) return json({ error: "Package not found" }, 404);

    const now = nowISO();
    await db.batch([
      db.prepare("UPDATE pricing_plans SET deleted=1, deleted_at=?, deleted_by='MAIN', active=0, updated_at=? WHERE id=?").bind(now, now, id),
      db.prepare("DELETE FROM subadmin_pricing_overrides WHERE plan_id=?").bind(id),
      recordPackageHistoryStmt(db, {
        packageId: id,
        packageName: existing.name,
        action: "SOFT_DELETED",
        price: existing.price,
        durationDays: existing.duration_days,
        currency: existing.currency,
        active: false,
        createdAt: now
      }),
      recordAdminActivityStmt(db, {
        module: "PACKAGES",
        action: "SOFT_DELETE_PACKAGE",
        targetType: "PACKAGE",
        targetId: id,
        summary: `Soft deleted package '${existing.name}'`,
        createdAt: now
      })
    ]);

    const versionMeta = await bumpPackagesVersion(db);
    return json({
      ok: true,
      id,
      deleted: true,
      softDeleted: true,
      version: versionMeta.version
    });
  }

  if (path === "/api/admin/purchases" && method === "GET") {
    await cleanupExpiredDeviceRegistries(db, nowISO());
    const u = new URL(req.url);
    const q = str(u.searchParams.get("q"), 120);
    const view = str(u.searchParams.get("view"), 30).toLowerCase();
    const packageId = str(u.searchParams.get("packageId"), 80);
    const paymentMethod = str(u.searchParams.get("paymentMethod"), 30).toUpperCase();
    const paymentStatus = str(u.searchParams.get("paymentStatus") || u.searchParams.get("status"), 30);
    const verificationResult = str(u.searchParams.get("verificationResult"), 40).toUpperCase();
    const keyStatus = str(u.searchParams.get("keyStatus"), 20).toUpperCase();
    const activationStatus = str(u.searchParams.get("activationStatus"), 20);
    const fromDate = str(u.searchParams.get("fromDate"), 40);
    const toDate = str(u.searchParams.get("toDate"), 40);

    const where = ["COALESCE(po.deleted,0)=0"];
    const params = [];

    if (view === "requests") {
      where.push("po.payment_status IN ('Pending','Pending Review')");
    } else if (view === "ai") {
      where.push("po.screenshot_id<>''");
    } else if (view === "rejected") {
      where.push("po.payment_status IN ('Rejected','Failed','Cancelled','Expired')");
    }

    if (q) {
      const like = `%${q}%`;
      where.push("(po.id LIKE ? OR COALESCE(po.payment_tracking_id,'') LIKE ? OR COALESCE(ptr.payment_tracking_id,'') LIKE ? OR po.device_id LIKE ? OR po.customer_ref LIKE ? OR COALESCE(po.upi_txn_ref,'') LIKE ? OR COALESCE(po.transaction_id,'') LIKE ? OR COALESCE(po.utr,'') LIKE ? OR COALESCE(ptr.extracted_transaction_id,'') LIKE ? OR COALESCE(ptr.extracted_utr,'') LIKE ? OR COALESCE(po.unique_remark,'') LIKE ? OR COALESCE(po.payer_name_reference,'') LIKE ? OR po.generated_key_hint LIKE ? OR po.package_name_snapshot LIKE ?)");
      params.push(like, like, like, like, like, like, like, like, like, like, like, like, like, like);
    }
    if (packageId) {
      where.push("po.package_id=?");
      params.push(packageId);
    }
    if (paymentMethod && PAYMENT_METHODS.has(paymentMethod)) {
      where.push("po.payment_method=?");
      params.push(paymentMethod);
    }
    if (paymentStatus && ALLOWED_PAYMENT_STATUSES.has(paymentStatus)) {
      where.push("po.payment_status=?");
      params.push(paymentStatus);
    }
    if (verificationResult) {
      where.push("po.verification_result=?");
      params.push(verificationResult);
    }
    if (keyStatus === "NONE") {
      where.push("po.generated_key_hash=''");
    } else if (["PROVISIONAL", "ACTIVE", "REVOKED", "EXPIRED"].includes(keyStatus)) {
      where.push("k.status=?");
      params.push(keyStatus);
    }
    if (activationStatus && ["Pending", "Activated"].includes(activationStatus)) {
      where.push("po.activation_status=?");
      params.push(activationStatus);
    }
    if (fromDate) {
      where.push("po.created_at>=?");
      params.push(fromDate.length === 10 ? `${fromDate}T00:00:00.000Z` : fromDate);
    }
    if (toDate) {
      where.push("po.created_at<=?");
      params.push(toDate.length === 10 ? `${toDate}T23:59:59.999Z` : toDate);
    }

    const sql = `
      SELECT po.*,
             k.status AS key_status,
             k.revoked AS key_revoked,
             k.expires_at AS key_expires_at,
             ptr.verification_status AS tracking_verification_status,
             ptr.manual_review_note AS tracking_manual_review_note,
             ptr.screenshot_object_key AS tracking_screenshot_object_key
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
      LEFT JOIN payment_tracking_records ptr ON ptr.order_id = po.id
      WHERE ${where.join(" AND ")}
      ORDER BY po.created_at DESC LIMIT 2000
    `;
    const rows = params.length
      ? await db.prepare(sql).bind(...params).all()
      : await db.prepare(sql).all();

    const allPurchases = (rows.results || []).map(r => formatPaymentOrder(r, true));
    const statsRow = await db.prepare(`
      SELECT
        COUNT(*) AS total_orders,
        SUM(CASE WHEN payment_status='Pending' THEN 1 ELSE 0 END) AS pending_orders,
        SUM(CASE WHEN verification_status IN ('MANUAL_REVIEW','PENDING_PROVIDER_CONFIRMATION') OR verification_result IN ('REVIEW REQUIRED','PENDING_REVIEW','SCREENSHOT_MATCHED') OR payment_status='Pending Review' THEN 1 ELSE 0 END) AS pending_review_orders,
        SUM(CASE WHEN verification_status='PENDING_PROVIDER_CONFIRMATION' OR verification_result='SCREENSHOT_MATCHED' THEN 1 ELSE 0 END) AS pending_provider_confirmation_orders,
        SUM(CASE WHEN verification_result IN ('SCREENSHOT_VERIFIED','VERIFIED','PROVISIONAL_APPROVED','ADMIN_CONFIRMED') OR verification_status='VERIFIED' THEN 1 ELSE 0 END) AS verified_orders,
        SUM(CASE WHEN payment_status='Rejected' OR verification_status='REJECTED' THEN 1 ELSE 0 END) AS rejected_orders,
        SUM(CASE WHEN payment_status='Expired' OR verification_status='EXPIRED' THEN 1 ELSE 0 END) AS expired_orders,
        SUM(CASE WHEN payment_status='Pending' AND client_signal='DETECTED_SUCCESS' THEN 1 ELSE 0 END) AS pending_detected_signals,
        SUM(CASE WHEN payment_status='Successful' THEN 1 ELSE 0 END) AS successful_orders,
        SUM(CASE WHEN payment_status='Successful' THEN amount ELSE 0 END) AS confirmed_revenue
      FROM payment_orders
      WHERE COALESCE(deleted,0)=0
    `).first();

    const summary = {
      totalOrders: Number(statsRow?.total_orders || 0),
      pendingOrders: Number(statsRow?.pending_orders || 0),
      pendingReviewOrders: Number(statsRow?.pending_review_orders || 0),
      pendingProviderConfirmationOrders: Number(statsRow?.pending_provider_confirmation_orders || 0),
      provisionalOrders: Number(statsRow?.pending_provider_confirmation_orders || 0),
      verifiedOrders: Number(statsRow?.verified_orders || 0),
      rejectedOrders: Number(statsRow?.rejected_orders || 0),
      expiredOrders: Number(statsRow?.expired_orders || 0),
      pendingDetectedSignals: Number(statsRow?.pending_detected_signals || 0),
      successfulOrders: Number(statsRow?.successful_orders || 0),
      confirmedRevenue: Number(statsRow?.confirmed_revenue || 0)
    };

    const upiCfg = await getActiveUpiConfig(db);
    if (u.searchParams.has("page") || u.searchParams.has("pageSize")) {
      const { page, pageSize } = parsePaging(u, 12, 100);
      const paged = paginateSlice(allPurchases, page, pageSize);
      return json({
        ok: true,
        recipientUpi: upiCfg.upiId,
        upiConfig: upiCfg,
        purchases: paged.rows,
        pagination: paged.pagination,
        summary
      });
    }

    return json({
      ok: true,
      recipientUpi: upiCfg.upiId,
      upiConfig: upiCfg,
      purchases: allPurchases,
      pagination: paginateMeta(allPurchases.length, 1, Math.max(1, allPurchases.length || 12)),
      summary
    });
  }

  if (path === "/api/admin/purchases/detail" && method === "GET") {
    await cleanupExpiredDeviceRegistries(db, nowISO());
    const orderId = str(new URL(req.url).searchParams.get("orderId"), 100);
    if (!orderId) return json({ error: "orderId is required" }, 400);

    const row = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
             ptr.verification_status AS tracking_verification_status,
             ptr.manual_review_note AS tracking_manual_review_note,
             ptr.screenshot_object_key AS tracking_screenshot_object_key
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
      LEFT JOIN payment_tracking_records ptr ON ptr.order_id = po.id
      WHERE po.id=?
    `).bind(orderId).first();
    if (!row) return json({ error: "Order not found" }, 404);

    let keyInfo = null;
    let boundDevices = [];
    if (row.generated_key_hash) {
      keyInfo = await db.prepare(
        "SELECT key_hint,expires_at,revoked,created_at,max_devices,owner_id,paid_amount,duration_minutes,duration_days,plan_id,plan_name,status,activated_at FROM activation_keys WHERE key_hash=?"
      ).bind(row.generated_key_hash).first();
      const devRows = await db.prepare(
        "SELECT device_id,device_name,device_model,os_version,app_version,created_at,last_seen FROM devices WHERE key_hash=? ORDER BY last_seen DESC"
      ).bind(row.generated_key_hash).all();
      boundDevices = devRows.results || [];
    }

    const screenshotMeta = await db.prepare(
      "SELECT id,order_id,mime_type,byte_size,width,height,sha256_hash,storage_backend,object_key,purged_at,ocr_text,extracted_json,uploaded_at FROM payment_screenshots WHERE order_id=?"
    ).bind(orderId).first();

    const trackingRecord = await db.prepare(
      "SELECT * FROM payment_tracking_records WHERE order_id=?"
    ).bind(orderId).first();

    const matchedScreenshotRows = screenshotMeta?.sha256_hash
      ? await db.prepare(
          "SELECT order_id FROM payment_screenshots WHERE sha256_hash=? AND order_id<>? ORDER BY uploaded_at DESC LIMIT 20"
        ).bind(screenshotMeta.sha256_hash, orderId).all()
      : { results: [] };
    const liveMatchedOrders = (matchedScreenshotRows.results || []).map(r => r.order_id).filter(Boolean);

    const auditRows = await db.prepare(
      "SELECT * FROM purchase_audit_logs WHERE order_id=? ORDER BY created_at DESC LIMIT 100"
    ).bind(orderId).all();

    let aiAnalysis = null;
    try { aiAnalysis = JSON.parse(row.ai_analysis_json || "null"); } catch { aiAnalysis = null; }

    const formattedPurchase = formatPaymentOrder(row, true);
    if (liveMatchedOrders.length > 0 && !formattedPurchase.duplicateScreenshotWarning) {
      formattedPurchase.duplicateScreenshotWarning = true;
      formattedPurchase.duplicateScreenshotOrders = liveMatchedOrders;
    }

    return json({
      ok: true,
      purchase: formattedPurchase,
      trackingRecord: trackingRecord || null,
      aiAnalysis,
      keyInfo,
      devices: boundDevices,
      screenshotMeta: screenshotMeta || null,
      matchedScreenshotOrders: [...new Set([...(formattedPurchase.duplicateScreenshotOrders || []), ...liveMatchedOrders])],
      auditLogs: auditRows.results || []
    });
  }

  async function executeAdminConfirmOrder({ orderId, upiTxnRef, adminNote, maxDevices = 1 }) {
    const cleanTxnRef = normalizeUtr(upiTxnRef);
    const order = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
      WHERE po.id=?
    `).bind(orderId).first();
    if (!order) return { status: 404, payload: { error: "Purchase order not found" } };

    if (order.generated_key_hash && order.generated_key_hint) {
      if (order.payment_status === "Successful" && order.key_status === "ACTIVE" && (order.confirmed_by === "MAIN" || order.verification_mode === "GATEWAY_WEBHOOK")) {
        return {
          status: 200,
          payload: {
            ok: true,
            idempotentReplay: true,
            key: order.generated_key_hint,
            purchase: formatPaymentOrder(order, true)
          }
        };
      }

      if (cleanTxnRef) {
        const dupUtr = await db.prepare(
          `SELECT id FROM payment_orders WHERE (${utrNormSql("upi_txn_ref")}=? OR ${utrNormSql("transaction_id")}=? OR ${utrNormSql("utr")}=?) AND id<>?`
        ).bind(cleanTxnRef, cleanTxnRef, cleanTxnRef, orderId).first();
        const dupBalUtr = await db.prepare(
          `SELECT id FROM subadmin_balance_requests WHERE ${utrNormSql("utr_ref")}=? AND COALESCE(utr_ref,'')<>''`
        ).bind(cleanTxnRef).first();
        if (dupUtr || dupBalUtr) {
          return { status: 409, payload: { error: "This UPI Transaction Ref / UTR is already linked to another order" } };
        }
      }

      const now = nowISO();
      const targetKeyStatus = (order.key_expires_at && Date.parse(order.key_expires_at) <= Date.now()) ? "EXPIRED" : "ACTIVE";
      await db.batch([
        db.prepare(`
          UPDATE payment_orders
          SET payment_status='Successful',
              verification_status='VERIFIED',
              verification_mode='UPI_ADMIN_CONFIRM',
              verification_result='ADMIN_CONFIRMED',
              upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
              transaction_id=CASE WHEN ?<>'' THEN ? ELSE COALESCE(transaction_id, upi_txn_ref) END,
              utr=CASE WHEN ?<>'' THEN ? ELSE COALESCE(utr, upi_txn_ref) END,
              activation_key_id=generated_key_hash,
              confirmed_by='MAIN',
              admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
              verified_at=CASE WHEN verified_at='' THEN ? ELSE verified_at END,
              paid_at=CASE WHEN paid_at='' THEN ? ELSE paid_at END,
              updated_at=?
          WHERE id=?
        `).bind(
          cleanTxnRef, cleanTxnRef,
          cleanTxnRef, cleanTxnRef,
          cleanTxnRef, cleanTxnRef,
          adminNote, adminNote,
          now, now, now, orderId
        ),
        db.prepare(`
          UPDATE activation_keys
          SET revoked=0, status=?
          WHERE key_hash=?
        `).bind(targetKeyStatus, order.generated_key_hash),
        recordPurchaseAuditStmt(db, {
          orderId,
          keyHash: order.generated_key_hash,
          keyHint: order.generated_key_hint,
          actor: "MAIN",
          action: "ADMIN_PROMOTE_TO_ACTIVE",
          reason: adminNote || "Main Admin confirmed payment and promoted key to ACTIVE",
          details: { upiTxnRef: cleanTxnRef || order.upi_txn_ref || "", targetKeyStatus },
          createdAt: now
        }),
        syncTrackingOnOrderUpdateStmt(db, {
          orderId,
          verificationStatus: "ACTIVATION_KEY_GENERATED",
          verificationReason: adminNote || "Main Admin confirmed payment and activated key.",
          extractedTransactionId: cleanTxnRef || "",
          extractedUtr: cleanTxnRef || "",
          manualReviewNote: adminNote || "",
          activationKeyId: order.generated_key_hash,
          activationKeyGeneratedAt: order.key_generated_at || now,
          now
        })
      ]);

      const updated = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
               ptr.verification_status AS tracking_verification_status,
               ptr.manual_review_note AS tracking_manual_review_note,
               ptr.screenshot_object_key AS tracking_screenshot_object_key
        FROM payment_orders po
        LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
        LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
        WHERE po.id=?
      `).bind(orderId).first();
      return {
        status: 200,
        payload: {
          ok: true,
          promotedFromProvisional: true,
          key: order.generated_key_hint,
          expiresAt: updated?.key_expires_at || "",
          purchase: formatPaymentOrder(updated, true)
        }
      };
    }

    if (cleanTxnRef) {
      const dupUtr = await db.prepare(
        `SELECT id FROM payment_orders WHERE (${utrNormSql("upi_txn_ref")}=? OR ${utrNormSql("transaction_id")}=? OR ${utrNormSql("utr")}=?) AND id<>?`
      ).bind(cleanTxnRef, cleanTxnRef, cleanTxnRef, orderId).first();
      const dupBalUtr = await db.prepare(
        `SELECT id FROM subadmin_balance_requests WHERE ${utrNormSql("utr_ref")}=? AND COALESCE(utr_ref,'')<>''`
      ).bind(cleanTxnRef).first();
      if (dupUtr || dupBalUtr) {
        return { status: 409, payload: { error: "This UPI Transaction Ref / UTR is already linked to another order" } };
      }
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const keyData = await prepareOrderActivationKey(order, nowMs, maxDevices);
    const txRequestId = `order_confirm_${orderId}`;
    const effectiveTxnRef = cleanTxnRef || normalizeUtr(order.transaction_id || order.utr || order.upi_txn_ref || "");
    const orderWithUtr = { ...order, upi_txn_ref: effectiveTxnRef };

    const batchResults = await db.batch([
      db.prepare(`
        UPDATE payment_orders
        SET payment_status='Successful',
            verification_status='VERIFIED',
            verification_mode='UPI_ADMIN_CONFIRM',
            verification_result='ADMIN_CONFIRMED',
            upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
            transaction_id=CASE WHEN ?<>'' THEN ? ELSE COALESCE(transaction_id, upi_txn_ref) END,
            utr=CASE WHEN ?<>'' THEN ? ELSE COALESCE(utr, upi_txn_ref) END,
            confirmed_by='MAIN',
            admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
            activation_key_id=?,
            generated_key_hash=?,
            generated_key_hint=?,
            verified_at=?,
            paid_at=CASE WHEN paid_at='' THEN ? ELSE paid_at END,
            key_generated_at=?,
            updated_at=?
        WHERE id=?
          AND generated_key_hash=''
          AND payment_status IN ('Pending','Pending Review','Cancelled','Failed','Rejected','Expired')
      `).bind(
        cleanTxnRef, cleanTxnRef,
        cleanTxnRef, cleanTxnRef,
        cleanTxnRef, cleanTxnRef,
        adminNote, adminNote,
        keyData.keyHash, keyData.keyHash, keyData.key,
        now, now, now, now,
        orderId
      ),
      ...buildOrderKeyIssueStmts(db, {
        order: orderWithUtr,
        keyData,
        now,
        actorType: "MAIN",
        actorId: "MAIN",
        actionType: "CUSTOMER_PURCHASE",
        txRequestId,
        note: `Customer UPI Purchase (${order.payment_method}, Order ${orderId}${effectiveTxnRef ? ", UTR: " + effectiveTxnRef : ""})`
      }),
      recordPurchaseAuditStmt(db, {
        orderId,
        keyHash: keyData.keyHash,
        keyHint: keyData.key,
        actor: "MAIN",
        action: "ADMIN_CONFIRM_AND_GENERATE_KEY",
        reason: adminNote || "Main Admin confirmed payment and generated ACTIVE key",
        details: { upiTxnRef: effectiveTxnRef, maxDevices },
        createdAt: now
      }),
      syncTrackingOnOrderUpdateStmt(db, {
        orderId,
        verificationStatus: "ACTIVATION_KEY_GENERATED",
        verificationReason: adminNote || "Payment approved by Main Admin and Activation Key generated.",
        extractedTransactionId: effectiveTxnRef,
        extractedUtr: effectiveTxnRef,
        manualReviewNote: adminNote || "",
        activationKeyId: keyData.keyHash,
        activationKeyGeneratedAt: now,
        now
      })
    ]);
    const key = keyData.key;
    const expiresAt = keyData.expiresAt;

    if (!(batchResults[0]?.meta?.changes > 0)) {
      const latest = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
               ptr.verification_status AS tracking_verification_status,
               ptr.manual_review_note AS tracking_manual_review_note,
               ptr.screenshot_object_key AS tracking_screenshot_object_key
        FROM payment_orders po
        LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
        LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
        WHERE po.id=?
      `).bind(orderId).first();
      if (latest?.generated_key_hash && latest?.generated_key_hint) {
        return {
          status: 200,
          payload: {
            ok: true,
            idempotentReplay: true,
            key: latest.generated_key_hint,
            purchase: formatPaymentOrder(latest, true)
          }
        };
      }
      return { status: 409, payload: { error: "Could not confirm order; retry" } };
    }

    const updated = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
             ptr.verification_status AS tracking_verification_status,
             ptr.manual_review_note AS tracking_manual_review_note,
             ptr.screenshot_object_key AS tracking_screenshot_object_key
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
      LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
      WHERE po.id=?
    `).bind(orderId).first();
    return {
      status: 200,
      payload: {
        ok: true,
        key,
        expiresAt,
        purchase: formatPaymentOrder(updated, true)
      }
    };
  }

  if (path === "/api/admin/purchases/confirm" && method === "POST") {
    const orderId = str(b.orderId, 100);
    const upiTxnRef = str(b.upiTxnRef || "", 120);
    const adminNote = str(b.adminNote || "", 400);
    const maxDevices = b.maxDevices !== undefined ? Number(b.maxDevices) : 1;

    if (!orderId) return json({ error: "orderId is required" }, 400);
    if (!Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 99999) {
      return json({ error: "maxDevices must be 1–99999" }, 400);
    }

    const res = await executeAdminConfirmOrder({ orderId, upiTxnRef, adminNote, maxDevices });
    return json(res.payload, res.status);
  }

  if (path === "/api/admin/purchases/decision" && method === "POST") {
    const orderId = str(b.orderId, 100);
    const action = str(b.action, 40).toUpperCase();
    const reason = str(b.reason || b.manualReviewNote || b.adminNote || "", 400);
    const upiTxnRef = str(b.upiTxnRef || "", 120);

    if (!orderId || !["APPROVE", "CONFIRM", "REVOKE", "ENABLE", "REJECT", "CANCEL"].includes(action)) {
      return json({ error: "Valid orderId and action (APPROVE, REVOKE, ENABLE, REJECT, CANCEL) required" }, 400);
    }

    if (action === "APPROVE" || action === "CONFIRM") {
      const res = await executeAdminConfirmOrder({
        orderId,
        upiTxnRef,
        adminNote: reason,
        maxDevices: b.maxDevices !== undefined ? Number(b.maxDevices) : 1
      });
      if (res.status === 200) {
        await recordAdminActivityStmt(db, {
          module: "PAYMENTS",
          action: "APPROVE_PAYMENT",
          targetType: "ORDER",
          targetId: orderId,
          summary: `Approved order ${orderId}`,
          createdAt: nowISO()
        }).run().catch(() => {});
      }
      return json(res.payload, res.status);
    }

    const order = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
    if (!order) return json({ error: "Purchase order not found" }, 404);
    const now = nowISO();

    if (action === "REVOKE") {
      if (!order.generated_key_hash) {
        return json({ error: "Order has no generated key to revoke" }, 400);
      }
      await db.batch([
        db.prepare("UPDATE activation_keys SET revoked=1, status='REVOKED' WHERE key_hash=?").bind(order.generated_key_hash),
        db.prepare("DELETE FROM devices WHERE key_hash=?").bind(order.generated_key_hash),
        db.prepare(`
          UPDATE payment_orders
          SET verification_status='REVOKED',
              verification_result='REVOKED',
              confirmed_by='MAIN',
              admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
              updated_at=?
          WHERE id=?
        `).bind(reason, reason, now, orderId),
        syncTrackingOnOrderUpdateStmt(db, {
          orderId,
          verificationStatus: "REJECTED",
          verificationReason: reason || "Main Admin revoked generated activation key.",
          manualReviewNote: reason,
          now
        }),
        recordPurchaseAuditStmt(db, {
          orderId,
          keyHash: order.generated_key_hash,
          keyHint: order.generated_key_hint,
          actor: "MAIN",
          action: "ADMIN_REVOKE_KEY",
          reason: reason || "Main Admin revoked generated key",
          createdAt: now
        }),
        recordAdminActivityStmt(db, {
          module: "PAYMENTS",
          action: "REVOKE_ORDER_KEY",
          targetType: "ORDER",
          targetId: orderId,
          summary: `Revoked key ${order.generated_key_hint} on order ${orderId}`,
          createdAt: now
        })
      ]);
      const updated = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
               ptr.verification_status AS tracking_verification_status,
               ptr.manual_review_note AS tracking_manual_review_note
        FROM payment_orders po
        LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
        LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
        WHERE po.id=?
      `).bind(orderId).first();
      return json({ ok: true, purchase: formatPaymentOrder(updated, true) });
    }

    if (action === "ENABLE") {
      if (!order.generated_key_hash) {
        return json({ error: "Order has no generated key to enable" }, 400);
      }
      await setRevoked(db, order.generated_key_hint, false, null);
      await db.batch([
        db.prepare(`
          UPDATE payment_orders
          SET verification_status='VERIFIED',
              verification_result=CASE WHEN confirmed_by='MAIN' THEN 'ADMIN_CONFIRMED' ELSE 'VERIFIED' END,
              admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
              updated_at=?
          WHERE id=?
        `).bind(reason, reason, now, orderId),
        syncTrackingOnOrderUpdateStmt(db, {
          orderId,
          verificationStatus: "ACTIVATION_KEY_GENERATED",
          verificationReason: reason || "Main Admin re-enabled activation key.",
          manualReviewNote: reason,
          now
        }),
        recordPurchaseAuditStmt(db, {
          orderId,
          keyHash: order.generated_key_hash,
          keyHint: order.generated_key_hint,
          actor: "MAIN",
          action: "ADMIN_ENABLE_KEY",
          reason: reason || "Main Admin re-enabled key",
          createdAt: now
        }),
        recordAdminActivityStmt(db, {
          module: "PAYMENTS",
          action: "ENABLE_ORDER_KEY",
          targetType: "ORDER",
          targetId: orderId,
          summary: `Re-enabled key ${order.generated_key_hint} on order ${orderId}`,
          createdAt: now
        })
      ]);
      const updated = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
               ptr.verification_status AS tracking_verification_status,
               ptr.manual_review_note AS tracking_manual_review_note
        FROM payment_orders po
        LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
        LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
        WHERE po.id=?
      `).bind(orderId).first();
      return json({ ok: true, purchase: formatPaymentOrder(updated, true) });
    }

    if (action === "CANCEL") {
      if (order.payment_status === "Successful") {
        return json({ error: "Settled Successful orders cannot be cancelled; use REVOKE or REJECT." }, 409);
      }
      const stmts = [];
      if (order.generated_key_hash) {
        stmts.push(
          db.prepare("UPDATE activation_keys SET revoked=1, status='REVOKED' WHERE key_hash=?").bind(order.generated_key_hash),
          db.prepare("DELETE FROM devices WHERE key_hash=?").bind(order.generated_key_hash)
        );
      }
      stmts.push(
        db.prepare(`
          UPDATE payment_orders
          SET payment_status='Cancelled',
              verification_status='CANCELLED',
              verification_result='CANCELLED',
              cancelled_at=?,
              confirmed_by='MAIN',
              admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
              updated_at=?
          WHERE id=?
        `).bind(now, reason, reason, now, orderId),
        syncTrackingOnOrderUpdateStmt(db, {
          orderId,
          verificationStatus: "REJECTED",
          verificationReason: reason || "Order cancelled by Main Admin.",
          manualReviewNote: reason,
          now
        }),
        recordPurchaseAuditStmt(db, {
          orderId,
          keyHash: order.generated_key_hash,
          keyHint: order.generated_key_hint,
          actor: "MAIN",
          action: "ADMIN_CANCEL_ORDER",
          reason: reason || "Main Admin cancelled order",
          createdAt: now
        }),
        recordAdminActivityStmt(db, {
          module: "PAYMENTS",
          action: "CANCEL_ORDER",
          targetType: "ORDER",
          targetId: orderId,
          summary: `Cancelled order ${orderId}`,
          createdAt: now
        })
      );
      await db.batch(stmts);
      const updated = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
               ptr.verification_status AS tracking_verification_status,
               ptr.manual_review_note AS tracking_manual_review_note
        FROM payment_orders po
        LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
        LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
        WHERE po.id=?
      `).bind(orderId).first();
      return json({ ok: true, purchase: formatPaymentOrder(updated, true) });
    }

    const stmts = [];
    if (order.generated_key_hash) {
      stmts.push(
        db.prepare("UPDATE activation_keys SET revoked=1, status='REVOKED' WHERE key_hash=?").bind(order.generated_key_hash),
        db.prepare("DELETE FROM devices WHERE key_hash=?").bind(order.generated_key_hash)
      );
    }
    stmts.push(
      db.prepare(`
        UPDATE payment_orders
        SET payment_status='Rejected',
            verification_status='REJECTED',
            verification_result='REJECTED',
            confirmed_by='MAIN',
            admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
            updated_at=?
        WHERE id=?
      `).bind(reason, reason, now, orderId),
      syncTrackingOnOrderUpdateStmt(db, {
        orderId,
        verificationStatus: "REJECTED",
        verificationReason: reason || "Main Admin rejected payment verification.",
        manualReviewNote: reason,
        now
      }),
      recordPurchaseAuditStmt(db, {
        orderId,
        keyHash: order.generated_key_hash,
        keyHint: order.generated_key_hint,
        actor: "MAIN",
        action: "ADMIN_REJECT_ORDER",
        reason: reason || "Main Admin rejected purchase order",
        createdAt: now
      }),
      recordAdminActivityStmt(db, {
        module: "PAYMENTS",
        action: "REJECT_ORDER",
        targetType: "ORDER",
        targetId: orderId,
        summary: `Rejected order ${orderId}`,
        createdAt: now
      })
    );
    await db.batch(stmts);
    const updated = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
             ptr.verification_status AS tracking_verification_status,
             ptr.manual_review_note AS tracking_manual_review_note
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
      LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
      WHERE po.id=?
    `).bind(orderId).first();
    return json({ ok: true, purchase: formatPaymentOrder(updated, true) });
  }

  if (path === "/api/admin/purchases/review-note" && method === "POST") {
    const orderId = str(b.orderId, 100);
    const manualReviewNote = str(b.manualReviewNote ?? b.adminNote ?? b.note ?? "", 500);
    if (!orderId) return json({ error: "orderId is required" }, 400);
    const existing = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
    if (!existing) return json({ error: "Purchase order not found" }, 404);
    const now = nowISO();
    await db.batch([
      db.prepare("UPDATE payment_orders SET admin_note=?, updated_at=? WHERE id=?").bind(manualReviewNote, now, orderId),
      db.prepare("UPDATE payment_tracking_records SET manual_review_note=?, updated_at=? WHERE order_id=?").bind(manualReviewNote, now, orderId),
      recordPurchaseAuditStmt(db, {
        orderId,
        actor: "MAIN",
        action: "ADMIN_REVIEW_NOTE_UPDATED",
        reason: manualReviewNote || "Cleared manual review note",
        createdAt: now
      })
    ]);
    const updated = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
             ptr.verification_status AS tracking_verification_status,
             ptr.manual_review_note AS tracking_manual_review_note
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
      LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
      WHERE po.id=?
    `).bind(orderId).first();
    return json({ ok: true, purchase: formatPaymentOrder(updated, true) });
  }

  if (path === "/api/admin/purchases/reject" && method === "POST") {
    const orderId = str(b.orderId, 100);
    const nextStatus = str(b.status, 30);
    const adminNote = str(b.adminNote || b.manualReviewNote || "", 400);

    if (!orderId || !["Cancelled", "Failed", "Pending", "Rejected"].includes(nextStatus)) {
      return json({ error: "Valid orderId and status (Failed, Cancelled, Rejected, Pending) required" }, 400);
    }

    const existing = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
    if (!existing) return json({ error: "Purchase order not found" }, 404);
    if (existing.payment_status === "Successful" || existing.generated_key_hash) {
      return json({ error: "Confirmed paid orders with a generated key cannot be marked failed or cancelled here; use decision REVOKE/REJECT instead." }, 409);
    }

    const now = nowISO();
    const nextVr = nextStatus === "Rejected" ? "REJECTED" : (nextStatus === "Pending" ? existing.verification_result : existing.verification_result);
    const nextVs = nextStatus === "Pending" ? "PENDING" : nextStatus.toUpperCase();
    const nextTrackStatus = nextStatus === "Pending" ? "SUBMITTED" : "REJECTED";
    await db.batch([
      db.prepare(`
        UPDATE payment_orders
        SET payment_status=?,
            verification_status=?,
            verification_result=?,
            admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
            updated_at=?
        WHERE id=? AND generated_key_hash=''
      `).bind(nextStatus, nextVs, nextVr, adminNote, adminNote, now, orderId),
      syncTrackingOnOrderUpdateStmt(db, {
        orderId,
        verificationStatus: nextTrackStatus,
        verificationReason: adminNote || `Marked ${nextStatus} by Main Admin.`,
        manualReviewNote: adminNote,
        now
      }),
      recordPurchaseAuditStmt(db, {
        orderId,
        actor: "MAIN",
        action: `ADMIN_MARK_${nextStatus.toUpperCase()}`,
        reason: adminNote || `Main Admin marked order ${nextStatus}`,
        createdAt: now
      })
    ]);

    const updated = await db.prepare(`
      SELECT po.*, ptr.verification_status AS tracking_verification_status, ptr.manual_review_note AS tracking_manual_review_note
      FROM payment_orders po LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id WHERE po.id=?
    `).bind(orderId).first();
    return json({ ok: true, purchase: formatPaymentOrder(updated, false) });
  }

  if (path === "/api/admin/purchases/reverify" && method === "POST") {
    const orderId = str(b.orderId, 100);
    if (!orderId) return json({ error: "orderId is required" }, 400);

    const order = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
      WHERE po.id=?
    `).bind(orderId).first();
    if (!order) return json({ error: "Purchase order not found" }, 404);
    if (order.generated_key_hash && order.generated_key_hint) {
      return json({
        ok: true,
        idempotentReplay: true,
        activationKey: order.generated_key_hint,
        purchase: formatPaymentOrder(order, true)
      });
    }
    if (order.payment_status === "Cancelled" || order.payment_status === "Successful") {
      return json({ error: `Order is already ${order.payment_status}` }, 409);
    }

    const shot = await db.prepare("SELECT * FROM payment_screenshots WHERE order_id=?").bind(orderId).first();
    if (!shot) {
      return json({ error: "No saved screenshot found for this order" }, 404);
    }
    if (shot.purged_at) {
      return json({ error: "Screenshot binary was purged after the retention window." }, 410);
    }

    const loaded = await loadScreenshotBytes(env, shot);
    if (loaded.missing || !loaded.bytes) {
      return json({ error: "No saved screenshot found for this order" }, 404);
    }

    let imageBytes = loaded.bytes;
    let imageInfo;
    try {
      imageInfo = inspectImageBytes(imageBytes);
    } catch (e) {
      return json({ error: e.message || "Stored screenshot image is invalid" }, 400);
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const sysCfg = await getSystemSettings(db);
    const { analyzerSource, analyzerDiagnostic, analyzerError, modelUsed, parsed, forensics } = await analyzeScreenshotEvidence({
      env,
      order,
      bytes: imageBytes,
      imageInfo,
      clientOcrText: "",
      workersAiModel: sysCfg.workers_ai_vision_model
    });

    const normUtr = normalizeUtr(parsed.utr || parsed.txnRef);
    const normTxnId = normalizeUtr(parsed.transactionId || parsed.txnRef || normUtr);
    const normTxnRef = normUtr || normTxnId;
    parsed.txnRef = normTxnRef;
    parsed.utr = normUtr;
    parsed.transactionId = normTxnId;

    const dupCandidates = [...new Set([normUtr, normTxnId].filter(Boolean))];
    if (dupCandidates.length > 0) {
      let matchedRefId = "";
      for (const candidate of dupCandidates) {
        const dupUtr = await db.prepare(
          `SELECT id FROM payment_orders WHERE (${utrNormSql("upi_txn_ref")}=? OR ${utrNormSql("transaction_id")}=? OR ${utrNormSql("utr")}=?) AND id<>?`
        ).bind(candidate, candidate, candidate, orderId).first();
        const dupBalUtr = await db.prepare(
          `SELECT id FROM subadmin_balance_requests WHERE ${utrNormSql("utr_ref")}=? AND COALESCE(utr_ref,'')<>''`
        ).bind(candidate).first();
        if (dupUtr || dupBalUtr) {
          matchedRefId = dupUtr?.id || dupBalUtr?.id;
          break;
        }
      }
      if (matchedRefId) {
        const reasonMsg = `Duplicate Transaction ID / UTR (${normTxnRef}) already used in ${matchedRefId}.`;
        await db.batch([
          db.prepare(`
            UPDATE payment_orders
            SET payment_status='Rejected',
                verification_status='REJECTED',
                verification_result='REJECTED',
                verification_reasons=?,
                updated_at=?
            WHERE id=? AND generated_key_hash=''
          `).bind(JSON.stringify([reasonMsg]), now, orderId),
          syncTrackingOnOrderUpdateStmt(db, {
            orderId,
            verificationStatus: "REJECTED",
            verificationReason: reasonMsg,
            extractedTransactionId: normTxnId || "",
            extractedUtr: normUtr || "",
            now
          }),
          recordPurchaseAuditStmt(db, {
            orderId,
            actor: "MAIN",
            action: "ADMIN_REVERIFY_DUPLICATE_UTR_REJECTED",
            reason: reasonMsg,
            details: { txnRef: normTxnRef, transactionId: normTxnId, utr: normUtr, matchedOrderId: matchedRefId },
            createdAt: now
          })
        ]);
        const updatedDup = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
        return json({ ok: false, error: reasonMsg, purchase: formatPaymentOrder(updatedDup, false) }, 409);
      }
    }

    const dupShotsRes = await db.prepare(
      "SELECT order_id FROM payment_screenshots WHERE sha256_hash=? AND order_id<>? ORDER BY uploaded_at DESC LIMIT 20"
    ).bind(shot.sha256_hash, orderId).all();
    const matchedScreenshotOrderIds = (dupShotsRes.results || []).map(r => r.order_id).filter(Boolean);
    const hasDupShotWarning = matchedScreenshotOrderIds.length > 0;

    const evalRes = evaluateVerificationChecks({
      order,
      parsed,
      forensics,
      nowMs,
      analyzerSource,
      analyzerDiagnostic,
      modelUsed,
      confidenceThreshold: sysCfg.ai_confidence_threshold,
      pastToleranceSec: sysCfg.payment_time_tolerance_sec
    });

    const dupWarningMsg = hasDupShotWarning
      ? `Duplicate image warning: identical screenshot file was also submitted on ${matchedScreenshotOrderIds.join(", ")}. Manual admin review required.`
      : "";
    const effectiveApproved = evalRes.approved && !hasDupShotWarning;
    const effectiveResultCode = hasDupShotWarning && !evalRes.hardRejection ? "REVIEW REQUIRED" : evalRes.resultCode;
    const effectiveReasons = hasDupShotWarning
      ? [dupWarningMsg, ...(evalRes.approved ? [] : evalRes.reasons)]
      : evalRes.reasons;
    const nextAiAnalysis = {
      ...(evalRes.aiAnalysis || {}),
      duplicateScreenshotWarning: hasDupShotWarning,
      duplicateScreenshotOrders: matchedScreenshotOrderIds
    };

    const extractedSummary = {
      analyzerSource,
      analyzerDiagnostic,
      analyzerError,
      modelUsed,
      status: parsed.status,
      detectedAmount: parsed.detectedAmount,
      receiverUpi: parsed.receiverUpi,
      receiverName: parsed.receiverName || "",
      payerInfo: parsed.payerInfo,
      paymentRemark: parsed.paymentRemark || "",
      paymentApp: parsed.paymentApp || "",
      transactionId: normTxnId,
      utr: normUtr,
      txnRef: normTxnRef,
      parsedTime: parsed.parsedTime,
      forensics,
      duplicateScreenshotWarning: hasDupShotWarning,
      duplicateScreenshotOrders: matchedScreenshotOrderIds,
      timestampComparison: evalRes.timestampComparison,
      verificationConfidence: evalRes.verificationConfidence,
      manipulationScore: evalRes.manipulationScore
    };

    if (!effectiveApproved) {
      const nextPayStatus = evalRes.hardRejection ? "Rejected" : "Pending Review";
      const nextVerifStatus = evalRes.hardRejection ? "REJECTED" : "MANUAL_REVIEW";
      const reverifyStmts = [
        db.prepare("UPDATE payment_screenshots SET ocr_text=?, extracted_json=? WHERE id=?").bind(
          parsed.rawText || "",
          JSON.stringify(extractedSummary),
          shot.id
        ),
        db.prepare(`
          UPDATE payment_orders
          SET payment_status=?,
              verification_status=?,
              verification_mode='AI_SCREENSHOT_CHECK',
              verification_result=?,
              verification_reasons=?,
              verification_confidence=?,
              manipulation_score=?,
              duplicate_screenshot_warning=?,
              duplicate_screenshot_refs=?,
              ai_analysis_json=?,
              payer_info=?,
              upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
              transaction_id=CASE WHEN ?<>'' THEN ? ELSE transaction_id END,
              utr=CASE WHEN ?<>'' THEN ? ELSE utr END,
              payment_date=?,
              payment_time=?,
              payment_timestamp=?,
              updated_at=?
          WHERE id=? AND generated_key_hash=''
        `).bind(
          nextPayStatus,
          nextVerifStatus,
          effectiveResultCode,
          JSON.stringify(effectiveReasons),
          evalRes.verificationConfidence,
          evalRes.manipulationScore,
          hasDupShotWarning ? 1 : 0,
          JSON.stringify(matchedScreenshotOrderIds),
          JSON.stringify(nextAiAnalysis),
          parsed.payerInfo || "",
          normTxnRef || "", normTxnRef || "",
          normTxnId || "", normTxnId || "",
          normUtr || "", normUtr || "",
          parsed.parsedTime?.dateLabel || "",
          parsed.parsedTime?.timeLabel || "",
          parsed.parsedTime?.iso || "",
          now,
          orderId
        ),
        syncTrackingOnOrderUpdateStmt(db, {
          orderId,
          verificationStatus: nextVerifStatus,
          verificationReason: effectiveReasons.join(" "),
          extractedTransactionId: normTxnId || "",
          extractedUtr: normUtr || "",
          now
        }),
        recordPurchaseAuditStmt(db, {
          orderId,
          actor: "MAIN",
          action: hasDupShotWarning
            ? "ADMIN_REVERIFY_DUPLICATE_IMAGE_WARNING"
            : analyzerSource.endsWith("_ERROR")
              ? "ADMIN_REVERIFY_AI_ERROR_MANUAL_REVIEW"
              : "ADMIN_REVERIFY_INCONCLUSIVE",
          reason: effectiveReasons.join(" "),
          details: extractedSummary,
          createdAt: now
        })
      ];
      if (analyzerSource.endsWith("_ERROR") || analyzerError) {
        reverifyStmts.push(
          recordAdminActivityStmt(db, {
            module: "PAYMENTS",
            action: analyzerError?.code || "AI_VISION_SERVICE_ERROR",
            targetType: "ORDER",
            targetId: orderId,
            summary: `AI screenshot re-verify error on ${orderId}: ${analyzerDiagnostic || analyzerSource}`,
            details: { modelUsed, analyzerSource, analyzerError },
            createdAt: now
          })
        );
      }
      await db.batch(reverifyStmts);
      const updatedFail = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
      return json({
        ok: false,
        error: effectiveReasons[0] || "Verification requires manual review",
        purchase: formatPaymentOrder(updatedFail, false)
      }, 422);
    }

    // Security guarantee: screenshot evidence alone never settles Successful or issues an activation key.
    await db.batch([
      db.prepare("UPDATE payment_screenshots SET ocr_text=?, extracted_json=? WHERE id=?").bind(
        parsed.rawText || "",
        JSON.stringify(extractedSummary),
        shot.id
      ),
      db.prepare(`
        UPDATE payment_orders
        SET payment_status='Pending',
            verification_status='PENDING_PROVIDER_CONFIRMATION',
            verification_mode='AI_SCREENSHOT_MATCHED',
            verification_result='SCREENSHOT_MATCHED',
            verification_reasons=?,
            verification_confidence=?,
            manipulation_score=?,
            ai_analysis_json=?,
            payer_info=?,
            upi_txn_ref=?,
            transaction_id=?,
            utr=?,
            payment_date=?,
            payment_time=?,
            payment_timestamp=?,
            updated_at=?
        WHERE id=? AND generated_key_hash=''
      `).bind(
        JSON.stringify(evalRes.reasons),
        evalRes.verificationConfidence,
        evalRes.manipulationScore,
        JSON.stringify(evalRes.aiAnalysis || extractedSummary),
        parsed.payerInfo || "",
        normTxnRef,
        normTxnId || normTxnRef,
        normUtr || normTxnRef,
        parsed.parsedTime?.dateLabel || now.slice(0, 10),
        parsed.parsedTime?.timeLabel || now.slice(11, 16),
        parsed.parsedTime?.iso || now,
        now,
        orderId
      ),
      syncTrackingOnOrderUpdateStmt(db, {
        orderId,
        verificationStatus: "PENDING_PROVIDER_CONFIRMATION",
        verificationReason: evalRes.reasons[0] || "Screenshot matched; awaiting provider/admin confirmation.",
        extractedTransactionId: normTxnId || normTxnRef,
        extractedUtr: normUtr || normTxnRef,
        now
      }),
      recordPurchaseAuditStmt(db, {
        orderId,
        actor: "MAIN",
        action: "ADMIN_REVERIFY_MATCHED_AWAITING_CONFIRMATION",
        reason: "Screenshot matched order details; awaiting verified provider webhook or Main Admin final approval.",
        details: extractedSummary,
        createdAt: now
      })
    ]);
    const updatedMatched = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
      FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=?
    `).bind(orderId).first();
    const formattedMatched = formatPaymentOrder(updatedMatched, false);
    return json({
      ok: true,
      ...formattedMatched,
      awaitingProviderConfirmation: true,
      activationKey: null,
      purchase: formattedMatched
    });
  }

  if (path === "/api/admin/pricing/subadmin" && method === "POST") {
    const subadminId = str(b.subadminId, 80);
    const planId = str(b.planId, 60);
    const remove = b.remove === true;

    if (!subadminId || !planId) {
      return json({ error: "subadminId and planId are required" }, 400);
    }

    const sub = await db.prepare("SELECT id,username FROM subadmins WHERE id=?").bind(subadminId).first();
    if (!sub) return json({ error: "Subadmin not found" }, 404);

    const plan = await db.prepare("SELECT id,name FROM pricing_plans WHERE id=?").bind(planId).first();
    if (!plan) return json({ error: "Pricing plan not found" }, 404);

    if (remove) {
      await db.prepare(
        "DELETE FROM subadmin_pricing_overrides WHERE subadmin_id=? AND plan_id=?"
      ).bind(subadminId, planId).run();
      return json({ ok: true, removed: true });
    }

    const price = Number(b.price);
    const active = b.active !== false;
    if (!Number.isSafeInteger(price) || price < 0 || price > 10000000) {
      return json({ error: "Custom price must be 0–10000000" }, 400);
    }

    const now = nowISO();
    await db.prepare(`
      INSERT INTO subadmin_pricing_overrides(subadmin_id,plan_id,price,active,updated_at)
      VALUES(?,?,?,?,?)
      ON CONFLICT(subadmin_id,plan_id) DO UPDATE SET
        price=excluded.price,
        active=excluded.active,
        updated_at=excluded.updated_at
    `).bind(subadminId, planId, price, active ? 1 : 0, now).run();

    return json({
      ok: true,
      override: {
        subadminId,
        subadminUsername: sub.username,
        planId,
        planName: plan.name,
        price,
        active,
        updatedAt: now
      }
    });
  }

  if (path === "/api/admin/subadmins" && method === "GET") {
    const r = await db.prepare(`SELECT s.id,s.username,s.first_name,s.last_name,
      s.mobile_number,s.mobile_country_code,s.whatsapp_number,s.whatsapp_country_code,
      s.mobile_verification_status,s.whatsapp_verification_status,
      s.country,s.location,s.approval_status,s.account_status,
      s.balance,s.active,s.created_at,s.updated_at,
      (SELECT COUNT(*) FROM activation_keys k WHERE k.owner_id=s.id AND COALESCE(k.deleted,0)=0) AS total_keys,
      (SELECT COUNT(*) FROM activation_keys k WHERE k.owner_id=s.id AND COALESCE(k.deleted,0)=0 AND k.revoked=0 AND COALESCE(k.disabled,0)=0 AND k.expires_at>?) AS active_keys
      FROM subadmins s ORDER BY s.created_at DESC`)
      .bind(nowISO()).all();

    return json({ subadmins: r.results || [] });
  }

  if (path === "/api/admin/subadmins" && method === "POST") {
    const username = str(b.username, 40);
    const password = String(b.password || "");

    if (!/^[A-Za-z0-9_.-]{3,40}$/.test(username) ||
        password.length < 8 || password.length > 200) {
      return json({
        error: "Username must be 3–40 characters; password at least 8 characters"
      }, 400);
    }

    const id = crypto.randomUUID();
    const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await passwordHash(password, salt);
    const t = nowISO();

    try {
      await db.prepare(
        "INSERT INTO subadmins(id,username,password_hash,salt,balance,active,approval_status,account_status,approved_at,created_at,updated_at) VALUES(?,?,?,?,?,1,'APPROVED','ACTIVE',?,?,?)"
      ).bind(id, username, hash, salt, 0, t, t, t).run();
    } catch (error) {
      const detail = String(error?.message || error);

      if (/unique|constraint/i.test(detail)) {
        return json({ error: "Username already exists" }, 409);
      }

      return json({
        error: "Subadmin creation failed",
        detail
      }, 500);
    }

    return json({ ok: true, id, username, balance: 0, approvalStatus: "APPROVED", accountStatus: "ACTIVE" });
  }

  if (path === "/api/admin/subadmins/balance" && method === "POST") {
    const id = str(b.subadminId, 80);
    const amount = Number(b.amount);
    const type = str(b.type, 10);
    const note = str(b.note, 300);
    const requestId = str(b.requestId, 100) || crypto.randomUUID();

    if (!id || !Number.isSafeInteger(amount) || amount < 1 ||
        amount > 100000000 || !["add", "deduct", "reset"].includes(type)) {
      return json({ error: "Invalid balance operation" }, 400);
    }

    const lock = await acquireIdempotency(db, requestId, "MAIN", "MAIN", `WALLET_${type.toUpperCase()}`);
    if (!lock.acquired) return json(lock.payload, lock.statusCode);

    const a = await db.prepare(
      "SELECT id,username,balance FROM subadmins WHERE id=?"
    ).bind(id).first();

    if (!a) {
      await releasePendingIdempotency(db, requestId);
      return json({ error: "Subadmin not found" }, 404);
    }

    const balanceBefore = Number(a.balance);
    const delta = type === "add"
      ? amount
      : type === "deduct"
        ? -amount
        : -balanceBefore;

    if (balanceBefore + delta < 0) {
      await releasePendingIdempotency(db, requestId);
      return json({ error: "Insufficient subadmin balance" }, 400);
    }

    const balanceAfter = balanceBefore + delta;
    const t = nowISO();
    const outPayload = { ok: true, balance: balanceAfter, delta };

    const results = await db.batch([
      db.prepare(`
        UPDATE subadmins
        SET balance=balance+?,updated_at=?
        WHERE id=? AND balance+?>=0
      `).bind(delta, t, id, delta),

      db.prepare(`
        INSERT INTO wallet_transactions(
          id,subadmin_id,amount,type,note,actor_id,request_id,username_snapshot,
          key_hash,key_hint,balance_before,balance_after,created_at
        )
        SELECT ?,?,?,?,?,?,?,?,'','',?,?,?
        WHERE changes()>0
      `).bind(
        crypto.randomUUID(),
        id,
        delta,
        type,
        note,
        "MAIN",
        requestId,
        a.username || "",
        balanceBefore,
        balanceAfter,
        t
      ),

      db.prepare(`
        UPDATE billing_requests
        SET status='COMPLETED', response_json=?
        WHERE request_id=? AND changes()>0
      `).bind(JSON.stringify(outPayload), requestId)
    ]);

    if (!(results[0]?.meta?.changes > 0)) {
      await releasePendingIdempotency(db, requestId);
      return json({
        error: "Balance update failed; retry"
      }, 409);
    }

    const after = await db.prepare(
      "SELECT balance FROM subadmins WHERE id=?"
    ).bind(id).first();

    return json({
      ok: true,
      balance: after.balance,
      delta
    });
  }

  if (path === "/api/admin/subadmins/status" && method === "POST") {
    const id = str(b.subadminId, 80);

    if (!id || typeof b.active !== "boolean") {
      return json({ error: "Subadmin and active status required" }, 400);
    }

    const r = await db.prepare(
      "UPDATE subadmins SET active=?,approval_status=CASE WHEN ?=1 THEN 'APPROVED' ELSE approval_status END,account_status=?,updated_at=? WHERE id=?"
    ).bind(b.active ? 1 : 0, b.active ? 1 : 0, b.active ? "ACTIVE" : "SUSPENDED", nowISO(), id).run();

    return (r.meta?.changes || 0)
      ? json({ ok: true, active: b.active, accountStatus: b.active ? "ACTIVE" : "SUSPENDED" })
      : json({ error: "Subadmin not found" }, 404);
  }

  if (path === "/api/admin/subadmins/password" && method === "POST") {
    const id = str(b.subadminId, 80);
    const password = String(b.password || "");

    if (!id || password.length < 8 || password.length > 200) {
      return json({
        error: "New password must be at least 8 characters"
      }, 400);
    }

    const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await passwordHash(password, salt);

    const r = await db.prepare(
      "UPDATE subadmins SET password_hash=?,salt=?,updated_at=? WHERE id=?"
    ).bind(hash, salt, nowISO(), id).run();

    return (r.meta?.changes || 0)
      ? json({ ok: true })
      : json({ error: "Subadmin not found" }, 404);
  }

  if (path === "/api/admin/subadmins/delete" && method === "POST") {
    const id = str(b.subadminId, 80);

    if (!id) return json({ error: "Subadmin ID required" }, 400);

    const a = await db.prepare(
      "SELECT id,username FROM subadmins WHERE id=?"
    ).bind(id).first();

    if (!a) return json({ error: "Subadmin not found" }, 404);

    await db.batch([
      db.prepare(`
        UPDATE activation_keys
        SET revoked=1, status='REVOKED'
        WHERE owner_id=?
      `).bind(id),

      db.prepare(`
        DELETE FROM devices
        WHERE key_hash IN (
          SELECT key_hash
          FROM activation_keys
          WHERE owner_id=?
        )
      `).bind(id),

      db.prepare(
        "DELETE FROM subadmin_pricing_overrides WHERE subadmin_id=?"
      ).bind(id)
    ]);

    await db.prepare(
      "UPDATE wallet_transactions SET username_snapshot=? WHERE subadmin_id=? AND username_snapshot=''"
    ).bind(str(a.username, 40), id).run();

    await db.prepare(
      "DELETE FROM subadmins WHERE id=?"
    ).bind(id).run();

    return json({
      ok: true,
      deleted: true,
      keysRevoked: true,
      historyPreserved: true
    });
  }

  if (path === "/api/admin/wallet/transactions" && method === "GET") {
    const id = str(
      new URL(req.url).searchParams.get("subadminId"),
      80
    );

    const r = id
      ? await db.prepare(
          "SELECT * FROM wallet_transactions WHERE subadmin_id=? ORDER BY created_at DESC LIMIT 500"
        ).bind(id).all()
      : await db.prepare(
          "SELECT w.*,COALESCE(s.username,w.username_snapshot,w.subadmin_id) AS username FROM wallet_transactions w LEFT JOIN subadmins s ON s.id=w.subadmin_id ORDER BY w.created_at DESC LIMIT 1000"
        ).all();

    return json({ transactions: r.results || [] });
  }

  if (path === "/api/admin/key-transactions" && method === "GET") {
    const urlObj = new URL(req.url);
    const ownerId = str(urlObj.searchParams.get("subadminId"), 80);
    const keyHint = str(urlObj.searchParams.get("key"), 200);
    const qLower = str(urlObj.searchParams.get("q"), 120).toLowerCase();
    const fromIso = str(urlObj.searchParams.get("fromDate"), 40);
    const toIso = str(urlObj.searchParams.get("toDate"), 40);

    let r;
    if (keyHint) {
      const kh = await sha256(keyHint);
      r = await db.prepare(`
        SELECT kt.*, COALESCE(s.username, kt.owner_id) AS owner_name
        FROM key_transactions kt
        LEFT JOIN subadmins s ON s.id = kt.owner_id
        WHERE kt.key_hash=?
        ORDER BY kt.created_at DESC LIMIT 500
      `).bind(kh).all();
    } else if (ownerId) {
      r = await db.prepare(`
        SELECT kt.*, COALESCE(s.username, kt.owner_id) AS owner_name
        FROM key_transactions kt
        LEFT JOIN subadmins s ON s.id = kt.owner_id
        WHERE kt.owner_id=?
        ORDER BY kt.created_at DESC LIMIT 500
      `).bind(ownerId).all();
    } else {
      r = await db.prepare(`
        SELECT kt.*, COALESCE(s.username, kt.owner_id) AS owner_name
        FROM key_transactions kt
        LEFT JOIN subadmins s ON s.id = kt.owner_id
        ORDER BY kt.created_at DESC LIMIT 1000
      `).all();
    }

    let transactions = r.results || [];
    if (fromIso) {
      const f = fromIso.length === 10 ? `${fromIso}T00:00:00.000Z` : fromIso;
      transactions = transactions.filter(t => t.created_at >= f);
    }
    if (toIso) {
      const tEnd = toIso.length === 10 ? `${toIso}T23:59:59.999Z` : toIso;
      transactions = transactions.filter(t => t.created_at <= tEnd);
    }
    if (qLower) {
      transactions = transactions.filter(t =>
        `${t.action_type} ${t.key_hint} ${t.plan_name} ${t.owner_name} ${t.note}`.toLowerCase().includes(qLower)
      );
    }

    if (urlObj.searchParams.has("page") || urlObj.searchParams.has("pageSize")) {
      const { page, pageSize } = parsePaging(urlObj, 12, 100);
      const paged = paginateSlice(transactions, page, pageSize);
      return json({ transactions: paged.rows, pagination: paged.pagination });
    }

    return json({ transactions, pagination: paginateMeta(transactions.length, 1, Math.max(1, transactions.length || 12)) });
  }

  if (path === "/api/admin/settings/key-price" && method === "GET") {
    return json({ keyPrice: await getPrice(db) });
  }

  if (path === "/api/admin/settings/key-price" && method === "POST") {
    const p = Number(b.keyPrice);

    if (!Number.isSafeInteger(p) || p < 0 || p > 10000000) {
      return json({ error: "Key price must be 0–10000000" }, 400);
    }

    await db.prepare(
      "INSERT INTO ul_settings(setting_key,setting_value) VALUES('key_price',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value"
    ).bind(String(p)).run();

    return json({ ok: true, keyPrice: p });
  }

  if (path === "/api/admin/update" && method === "GET") {
    const u = await db.prepare(
      "SELECT * FROM app_updates WHERE id=1"
    ).first();

    return json({
      versionCode: u?.version_code || 1,
      versionName: u?.version_name || "1.0",
      downloadUrl: u?.download_url || "",
      message: u?.message || "",
      forceUpdate: !!u?.force_update,
      updatedAt: u?.updated_at || null
    });
  }

  if (path === "/api/admin/update" && method === "POST") {
    const vc = Number(b.versionCode);
    const vn = str(b.versionName, 50);
    const download = str(b.downloadUrl, 1000);
    const message = str(b.message, 2000);
    const force = b.forceUpdate === true;

    let u;

    try {
      u = new URL(download);
    } catch {
      return json({ error: "Invalid APK URL" }, 400);
    }

    if (!Number.isInteger(vc) || vc < 1 || !vn ||
        u.protocol !== "https:" ||
        u.hostname !== "github.com" ||
        !u.pathname.includes("/releases/download/") ||
        !u.pathname.toLowerCase().endsWith(".apk")) {
      return json({
        error: "Use a valid version and direct HTTPS GitHub Releases APK URL"
      }, 400);
    }

    const t = nowISO();

    await db.prepare(`INSERT INTO app_updates(
      id,version_code,version_name,download_url,message,force_update,updated_at
    ) VALUES(1,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      version_code=excluded.version_code,
      version_name=excluded.version_name,
      download_url=excluded.download_url,
      message=excluded.message,
      force_update=excluded.force_update,
      updated_at=excluded.updated_at`)
      .bind(vc, vn, download, message, force ? 1 : 0, t).run();

    return json({
      ok: true,
      message: "App update settings saved",
      versionCode: vc,
      versionName: vn,
      forceUpdate: force
    });
  }

  if (path === "/api/admin/flash" && method === "GET") {
    const f = await db.prepare(
      "SELECT * FROM flash_messages WHERE id=1"
    ).first();

    return json({
      active: !!f?.active,
      title: f?.title || "",
      message: f?.message || "",
      fileUrl: f?.file_url || "",
      fileName: f?.file_name || "",
      updatedAt: f?.updated_at || null,
      githubUploadConfigured: !!(env.GITHUB_TOKEN && env.GITHUB_REPO)
    });
  }

  if (path === "/api/admin/flash" && method === "POST") {
    const active = b.active === true;
    const title = str(b.title, 200);
    const message = str(b.message, 4000);
    const fileUrl = str(b.fileUrl, 1000);
    let fileName = str(b.fileName, 200);

    if (active && !title && !message) {
      return json({
        error: "Enter a Flash Pop-up title or message before enabling"
      }, 400);
    }

    if (fileUrl) {
      let parsed;
      try {
        parsed = new URL(fileUrl);
      } catch {
        return json({ error: "Invalid file URL" }, 400);
      }

      if (
        parsed.protocol !== "https:" ||
        parsed.hostname !== "github.com" ||
        !parsed.pathname.includes("/releases/download/") ||
        !/\.(apk|zip)$/i.test(parsed.pathname)
      ) {
        return json({
          error: "Use a direct HTTPS GitHub Releases .apk or .zip URL"
        }, 400);
      }

      if (!fileName) {
        fileName = str(
          decodeURIComponent(parsed.pathname.split("/").pop() || ""),
          200
        );
      }
    } else {
      fileName = "";
    }

    const t = nowISO();

    await db.prepare(`INSERT INTO flash_messages(
      id,title,message,active,file_url,file_name,updated_at
    ) VALUES(1,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      title=excluded.title,
      message=excluded.message,
      active=excluded.active,
      file_url=excluded.file_url,
      file_name=excluded.file_name,
      updated_at=excluded.updated_at`)
      .bind(title, message, active ? 1 : 0, fileUrl, fileName, t).run();

    return json({
      ok: true,
      active,
      title,
      message,
      fileUrl,
      fileName,
      updatedAt: t
    });
  }

  // ==========================================
  // APPLICATION MANAGEMENT (ULTRA LOADER & VPN APP)
  // ==========================================
  if (path === "/api/admin/apps" && method === "GET") {
    const u = new URL(req.url);
    const rawSlot = str(u.searchParams.get("slot"), 40);
    const rawStatus = str(u.searchParams.get("status"), 40).toUpperCase();
    const publishedOnly = u.searchParams.get("publishedOnly") === "1";
    const qLower = str(u.searchParams.get("q"), 120).toLowerCase();
    const fromIso = str(u.searchParams.get("fromDate"), 40);
    const toIso = str(u.searchParams.get("toDate"), 40);

    const slotObj = resolveAppSlot(rawSlot || (["ULTRA_LOADER", "VPN_APP"].includes(rawStatus) ? rawStatus : ""));
    const where = ["COALESCE(deleted,0)=0"];
    const params = [];

    if (slotObj) {
      where.push("app_slot=?");
      params.push(slotObj.appSlot);
    }
    if (publishedOnly || rawStatus === "PUBLISHED") {
      where.push("is_published=1");
    } else if (rawStatus === "UNPUBLISHED") {
      where.push("is_published=0");
    }

    const sql = `SELECT * FROM app_releases WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT 2000`;
    const r = params.length ? await db.prepare(sql).bind(...params).all() : await db.prepare(sql).all();
    let list = (r.results || []).map(formatAppRelease);

    if (fromIso) {
      const f = fromIso.length === 10 ? `${fromIso}T00:00:00.000Z` : fromIso;
      list = list.filter(x => (x.releasedAt || x.createdAt) >= f);
    }
    if (toIso) {
      const tEnd = toIso.length === 10 ? `${toIso}T23:59:59.999Z` : toIso;
      list = list.filter(x => (x.releasedAt || x.createdAt) <= tEnd);
    }
    if (qLower) {
      list = list.filter(x =>
        `${x.appName} ${x.displayName} ${x.fileName} ${x.fileType} ${x.versionNumber} ${x.releaseNotes}`.toLowerCase().includes(qLower)
      );
    }

    if (u.searchParams.has("page") || u.searchParams.has("pageSize")) {
      const { page, pageSize } = parsePaging(u, 12, 100);
      const paged = paginateSlice(list, page, pageSize);
      return json({ ok: true, releases: paged.rows, pagination: paged.pagination });
    }
    return json({ ok: true, releases: list, pagination: paginateMeta(list.length, 1, Math.max(1, list.length || 12)) });
  }

  if (path === "/api/admin/apps/update" && method === "POST") {
    const id = str(b.id, 80);
    if (!id) return json({ error: "id is required" }, 400);

    const existing = await db.prepare(
      "SELECT * FROM app_releases WHERE id=? AND COALESCE(deleted,0)=0"
    ).bind(id).first();
    if (!existing) return json({ error: "Application file not found" }, 404);

    const displayName = str(b.displayName ?? existing.display_name ?? existing.file_name, 120) || existing.file_name;
    const releaseNotes = str(b.releaseNotes ?? b.description ?? existing.release_notes ?? "", 4000);
    const versionNumber = str(b.versionNumber ?? existing.version_number ?? "", 60);
    const now = nowISO();

    await db.batch([
      db.prepare(`
        UPDATE app_releases
        SET display_name=?, release_notes=?, version_number=?, updated_at=?
        WHERE id=?
      `).bind(displayName, releaseNotes, versionNumber, now, id),
      recordAdminActivityStmt(db, {
        module: "APPS",
        action: "UPDATE_FILE_META",
        targetType: existing.app_slot,
        targetId: id,
        summary: `Updated metadata for '${displayName}' in ${existing.app_name}`,
        createdAt: now
      })
    ]);

    const updated = await db.prepare("SELECT * FROM app_releases WHERE id=?").bind(id).first();
    return json({ ok: true, release: formatAppRelease(updated) });
  }

  if (path === "/api/admin/apps/action" && method === "POST") {
    const id = str(b.id, 80);
    const action = str(b.action, 30).toUpperCase();
    if (!id || !["PUBLISH", "UNPUBLISH", "TOGGLE_DL"].includes(action)) {
      return json({ error: "Valid id and action (PUBLISH, UNPUBLISH, TOGGLE_DL) required" }, 400);
    }

    const existing = await db.prepare(
      "SELECT * FROM app_releases WHERE id=? AND COALESCE(deleted,0)=0"
    ).bind(id).first();
    if (!existing) return json({ error: "Application file not found" }, 404);

    const now = nowISO();
    if (action === "PUBLISH") {
      await db.batch([
        db.prepare("UPDATE app_releases SET is_published=1, released_at=?, updated_at=? WHERE id=?").bind(now, now, id),
        recordAdminActivityStmt(db, {
          module: "APPS",
          action: "PUBLISH_FILE",
          targetType: existing.app_slot,
          targetId: id,
          summary: `Published '${existing.display_name || existing.file_name}' in ${existing.app_name}`,
          createdAt: now
        })
      ]);
    } else if (action === "UNPUBLISH") {
      await db.batch([
        db.prepare("UPDATE app_releases SET is_published=0, updated_at=? WHERE id=?").bind(now, id),
        recordAdminActivityStmt(db, {
          module: "APPS",
          action: "UNPUBLISH_FILE",
          targetType: existing.app_slot,
          targetId: id,
          summary: `Unpublished '${existing.display_name || existing.file_name}' in ${existing.app_name}`,
          createdAt: now
        })
      ]);
    } else {
      const enabled = b.downloadEnabled === undefined ? !(Number(existing.download_enabled) === 1) : Boolean(b.downloadEnabled);
      await db.batch([
        db.prepare("UPDATE app_releases SET download_enabled=?, updated_at=? WHERE id=?").bind(enabled ? 1 : 0, now, id),
        recordAdminActivityStmt(db, {
          module: "APPS",
          action: enabled ? "ENABLE_DOWNLOAD" : "DISABLE_DOWNLOAD",
          targetType: existing.app_slot,
          targetId: id,
          summary: `${enabled ? "Enabled" : "Disabled"} download for '${existing.display_name || existing.file_name}'`,
          createdAt: now
        })
      ]);
    }

    const updated = await db.prepare("SELECT * FROM app_releases WHERE id=?").bind(id).first();
    return json({ ok: true, release: formatAppRelease(updated) });
  }

  // ==========================================
  // CUSTOMERS, ACTIVITY LOGS, TRASH & SETTINGS
  // ==========================================
  if (path === "/api/admin/customers" && method === "GET") {
    const u = new URL(req.url);
    const qLower = str(u.searchParams.get("q"), 120).toLowerCase();

    const [ordersRes, devicesRes, keysRes] = await Promise.all([
      db.prepare(`
        SELECT device_id, customer_ref, amount, payment_status, created_at, updated_at, generated_key_hash
        FROM payment_orders WHERE COALESCE(deleted,0)=0
      `).all(),
      db.prepare(`
        SELECT d.device_id, d.device_name, d.last_seen, k.customer_name
        FROM devices d
        LEFT JOIN activation_keys k ON k.key_hash = d.key_hash
        WHERE COALESCE(k.deleted,0)=0
      `).all(),
      db.prepare(`
        SELECT key_hash, customer_name, purchase_id, created_at
        FROM activation_keys WHERE COALESCE(deleted,0)=0
      `).all()
    ]);

    const map = new Map();
    const ensureCust = (devId, fallbackName = "") => {
      const k = devId || "UNKNOWN";
      if (!map.has(k)) {
        map.set(k, {
          deviceId: k,
          customerName: fallbackName || "",
          orderCount: 0,
          keyCount: 0,
          totalSpent: 0,
          lastSeen: ""
        });
      }
      return map.get(k);
    };

    for (const o of (ordersRes.results || [])) {
      const c = ensureCust(o.device_id, o.customer_ref);
      if (!c.customerName && o.customer_ref) c.customerName = o.customer_ref;
      c.orderCount++;
      if (o.generated_key_hash) c.keyCount++;
      if (o.payment_status === "Successful" || o.payment_status === "Provisional") {
        c.totalSpent += Number(o.amount || 0);
      }
      const ts = o.updated_at || o.created_at || "";
      if (ts > c.lastSeen) c.lastSeen = ts;
    }

    for (const d of (devicesRes.results || [])) {
      const c = ensureCust(d.device_id, d.customer_name || d.device_name);
      if (!c.customerName && (d.customer_name || d.device_name)) {
        c.customerName = d.customer_name || d.device_name;
      }
      if ((d.last_seen || "") > c.lastSeen) c.lastSeen = d.last_seen;
    }

    for (const k of (keysRes.results || [])) {
      if (k.customer_name && !k.purchase_id) {
        const c = ensureCust(`DIRECT:${k.customer_name}`, k.customer_name);
        c.keyCount++;
        if ((k.created_at || "") > c.lastSeen) c.lastSeen = k.created_at;
      }
    }

    let customers = [...map.values()].sort((a, b) => (b.lastSeen || "").localeCompare(a.lastSeen || ""));
    if (qLower) {
      customers = customers.filter(c => `${c.customerName} ${c.deviceId}`.toLowerCase().includes(qLower));
    }

    const { page, pageSize } = parsePaging(u, 12, 100);
    const paged = paginateSlice(customers, page, pageSize);
    return json({ ok: true, customers: paged.rows, pagination: paged.pagination });
  }

  if (path === "/api/admin/activity-logs" && method === "GET") {
    const u = new URL(req.url);
    const qLower = str(u.searchParams.get("q"), 120).toLowerCase();
    const fromIso = str(u.searchParams.get("fromDate"), 40);
    const toIso = str(u.searchParams.get("toDate"), 40);

    const r = await db.prepare(
      "SELECT * FROM admin_activity_logs ORDER BY created_at DESC LIMIT 1000"
    ).all();

    let logs = r.results || [];
    if (fromIso) {
      const f = fromIso.length === 10 ? `${fromIso}T00:00:00.000Z` : fromIso;
      logs = logs.filter(l => l.created_at >= f);
    }
    if (toIso) {
      const tEnd = toIso.length === 10 ? `${toIso}T23:59:59.999Z` : toIso;
      logs = logs.filter(l => l.created_at <= tEnd);
    }
    if (qLower) {
      logs = logs.filter(l => `${l.module} ${l.action} ${l.actor} ${l.summary} ${l.target_id}`.toLowerCase().includes(qLower));
    }

    const { page, pageSize } = parsePaging(u, 12, 100);
    const paged = paginateSlice(logs, page, pageSize);
    return json({ ok: true, logs: paged.rows, pagination: paged.pagination });
  }

  if (path === "/api/admin/deleted-records" && method === "GET") {
    const u = new URL(req.url);
    const typeFilter = str(u.searchParams.get("status"), 30).toUpperCase();
    const qLower = str(u.searchParams.get("q"), 120).toLowerCase();
    const fromIso = str(u.searchParams.get("fromDate"), 40);
    const toIso = str(u.searchParams.get("toDate"), 40);

    const [delKeys, delOrders, delPlans, delApps, delReqs] = await Promise.all([
      db.prepare("SELECT key_hash, key_hint, plan_name, customer_name, deleted_at FROM activation_keys WHERE COALESCE(deleted,0)=1").all(),
      db.prepare("SELECT id, package_name_snapshot, amount, currency, payment_status, device_id, deleted_at FROM payment_orders WHERE COALESCE(deleted,0)=1").all(),
      db.prepare("SELECT id, name, duration_days, price, currency, deleted_at FROM pricing_plans WHERE COALESCE(deleted,0)=1").all(),
      db.prepare("SELECT id, app_name, display_name, file_name, file_size, deleted_at FROM app_releases WHERE COALESCE(deleted,0)=1").all(),
      db.prepare("SELECT id, plan_name, customer_ref, device_id, deleted_at FROM activation_key_requests WHERE COALESCE(deleted,0)=1").all()
    ]);

    let records = [
      ...(delKeys.results || []).map(x => ({
        entityType: "KEYS",
        id: x.key_hint,
        label: x.key_hint,
        detail: `${x.plan_name || "Key"}${x.customer_name ? " (" + x.customer_name + ")" : ""}`,
        deletedAt: x.deleted_at || ""
      })),
      ...(delOrders.results || []).map(x => ({
        entityType: "PAYMENTS",
        id: x.id,
        label: x.id,
        detail: `${x.package_name_snapshot} • ${x.currency} ${x.amount} • ${x.payment_status} (${x.device_id})`,
        deletedAt: x.deleted_at || ""
      })),
      ...(delPlans.results || []).map(x => ({
        entityType: "PACKAGES",
        id: x.id,
        label: x.name,
        detail: `${x.duration_days}d • ${x.currency} ${x.price}`,
        deletedAt: x.deleted_at || ""
      })),
      ...(delApps.results || []).map(x => ({
        entityType: "APPS",
        id: x.id,
        label: x.display_name || x.file_name,
        detail: `${x.app_name} • ${x.file_name} (${x.file_size} bytes)`,
        deletedAt: x.deleted_at || ""
      })),
      ...(delReqs.results || []).map(x => ({
        entityType: "KEY_REQUESTS",
        id: x.id,
        label: x.id,
        detail: `${x.plan_name} (${x.customer_ref || x.device_id})`,
        deletedAt: x.deleted_at || ""
      }))
    ].sort((a, b) => (b.deletedAt || "").localeCompare(a.deletedAt || ""));

    if (typeFilter) {
      records = records.filter(r => r.entityType === typeFilter);
    }
    if (fromIso) {
      const f = fromIso.length === 10 ? `${fromIso}T00:00:00.000Z` : fromIso;
      records = records.filter(r => r.deletedAt >= f);
    }
    if (toIso) {
      const tEnd = toIso.length === 10 ? `${toIso}T23:59:59.999Z` : toIso;
      records = records.filter(r => r.deletedAt <= tEnd);
    }
    if (qLower) {
      records = records.filter(r => `${r.entityType} ${r.id} ${r.label} ${r.detail}`.toLowerCase().includes(qLower));
    }

    const { page, pageSize } = parsePaging(u, 12, 100);
    const paged = paginateSlice(records, page, pageSize);
    return json({ ok: true, records: paged.rows, pagination: paged.pagination });
  }

  if (path === "/api/admin/settings/system" && method === "GET") {
    const sysCfg = await getSystemSettings(db, env);
    return json({
      ok: true,
      settings: sysCfg,
      aiVision: getAiVisionStatus(env, sysCfg.workers_ai_vision_model)
    });
  }

  if (path === "/api/admin/settings/ai-check" && method === "POST") {
    const sysCfg = await getSystemSettings(db, env);
    const requestedModel = str(b.workersAiModel || b.model || sysCfg.workers_ai_vision_model, 120);
    const checkRes = await checkWorkersAiModelAvailability(env, requestedModel);
    if (!checkRes.ok) {
      await db.batch([
        recordAdminActivityStmt(db, {
          module: "SYSTEM",
          action: checkRes.code || "WORKERS_AI_CATALOG_CHECK_FAILED",
          targetType: "AI_VISION",
          targetId: checkRes.model || requestedModel,
          summary: checkRes.message || `Workers AI model check failed for ${requestedModel}`,
          details: checkRes,
          createdAt: nowISO()
        })
      ]);
    }
    return json(checkRes, checkRes.ok ? 200 : 422);
  }

  if (path === "/api/admin/settings/system" && method === "POST") {
    const existingCfg = await getSystemSettings(db, env);
    const hasConf = b.aiConfidenceThreshold !== undefined || b.ai_confidence_threshold !== undefined;
    const hasTol = b.paymentTimeToleranceSec !== undefined || b.payment_time_tolerance_sec !== undefined;
    const hasKp = b.keyPrice !== undefined || b.key_price !== undefined;
    const hasRet = b.screenshotRetentionDays !== undefined || b.screenshot_retention_days !== undefined;

    const conf = hasConf
      ? Number(b.aiConfidenceThreshold ?? b.ai_confidence_threshold)
      : existingCfg.ai_confidence_threshold;
    const tol = hasTol
      ? Number(b.paymentTimeToleranceSec ?? b.payment_time_tolerance_sec)
      : existingCfg.payment_time_tolerance_sec;
    const kp = hasKp
      ? Number(b.keyPrice ?? b.key_price)
      : existingCfg.key_price;
    const retDays = hasRet
      ? Number(b.screenshotRetentionDays ?? b.screenshot_retention_days)
      : existingCfg.screenshot_retention_days;
    const requestedWorkersModel = str(b.workersAiModel ?? b.workers_ai_vision_model ?? "", 120);

    if (!Number.isFinite(conf) || conf < 40 || conf > 99) {
      return json({ error: "AI confidence threshold must be between 40 and 99" }, 400);
    }
    if (!Number.isFinite(tol) || tol < 30 || tol > 900) {
      return json({ error: "Payment time tolerance must be between 30 and 900 seconds" }, 400);
    }
    if (!Number.isFinite(kp) || kp < 0 || kp > 10000000) {
      return json({ error: "Key price must be 0–10000000" }, 400);
    }
    if (!Number.isFinite(retDays) || retDays < 1 || retDays > 3650) {
      return json({ error: "Screenshot retention days must be between 1 and 3650" }, 400);
    }

    let finalWorkersModel = "";
    if (requestedWorkersModel) {
      const resolved = resolveWorkersAiVisionModel(env, requestedWorkersModel);
      if (resolved.isDeprecated || !resolved.isSupported) {
        return json({
          error: resolved.isDeprecated
            ? `${resolved.reason} Use ${DEFAULT_WORKERS_AI_VISION_MODEL} instead.`
            : `${resolved.reason} Refusing to switch to a text-only or unsupported model.`
        }, 400);
      }
      finalWorkersModel = resolved.model;
    } else {
      finalWorkersModel = existingCfg.workers_ai_vision_model;
    }

    const now = nowISO();
    await db.batch([
      db.prepare("INSERT INTO ul_settings(setting_key,setting_value) VALUES('ai_confidence_threshold',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value").bind(String(Math.round(conf))),
      db.prepare("INSERT INTO ul_settings(setting_key,setting_value) VALUES('payment_time_tolerance_sec',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value").bind(String(Math.round(tol))),
      db.prepare("INSERT INTO ul_settings(setting_key,setting_value) VALUES('key_price',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value").bind(String(Math.round(kp))),
      db.prepare("INSERT INTO ul_settings(setting_key,setting_value) VALUES('workers_ai_vision_model',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value").bind(finalWorkersModel),
      db.prepare("INSERT INTO ul_settings(setting_key,setting_value) VALUES('screenshot_retention_days',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value").bind(String(Math.round(retDays))),
      recordAdminActivityStmt(db, {
        module: "SYSTEM",
        action: "UPDATE_SETTINGS",
        targetType: "SETTINGS",
        targetId: "system",
        summary: `Updated system settings (AI confidence ${Math.round(conf)}%, tolerance ${Math.round(tol)}s, retention ${Math.round(retDays)}d, price ${Math.round(kp)}, Workers AI model ${finalWorkersModel})`,
        createdAt: now
      })
    ]);

    const updatedCfg = await getSystemSettings(db, env);
    return json({
      ok: true,
      settings: updatedCfg,
      aiVision: getAiVisionStatus(env, updatedCfg.workers_ai_vision_model)
    });
  }

  if (path === "/api/admin/payments/upi/verify" && method === "POST") {
    const candidateUpi = str(b.upiId ?? b.ownerUpiId ?? "", 120);
    if (!isValidUpiId(candidateUpi)) {
      return json({
        ok: false,
        verified: false,
        verificationStatus: "INVALID_FORMAT",
        error: "Enter a valid UPI ID format (example: merchant@okaxis)."
      }, 400);
    }
    const verifyRes = await verifyUpiVpaWithProvider(candidateUpi, env);
    let verificationToken = "";
    if (verifyRes.verified && verifyRes.receiverName) {
      const secret = env.TOKEN_SECRET || env.ADMIN_PASSWORD || "ultra-loader-upi-verify-secret";
      verificationToken = await tokenFor({
        purpose: "upi_verify",
        upiId: candidateUpi.toLowerCase(),
        receiverName: verifyRes.receiverName,
        provider: verifyRes.provider || "PSP"
      }, secret);
    }
    const msgText = verifyRes.message || "UPI NAME VERIFICATION UNAVAILABLE";
    return json({
      ok: true,
      upiId: candidateUpi,
      receiverName: verifyRes.receiverName || "",
      verified: verifyRes.verified === true,
      verificationStatus: verifyRes.verificationStatus,
      provider: verifyRes.provider || "",
      configured: verifyRes.configured === true,
      verificationToken,
      statusMessage: msgText,
      message: msgText
    });
  }

  if (path === "/api/admin/payments/settings" && method === "GET") {
    const upiCfg = await getActiveUpiConfig(db);
    const sysCfg = await getSystemSettings(db, env);
    const lastUpiLog = await db.prepare(
      "SELECT actor, summary, created_at FROM admin_activity_logs WHERE target_id='owner_upi_id' ORDER BY created_at DESC LIMIT 1"
    ).first();
    return json({
      ok: true,
      ownerUpiId: upiCfg.upiId,
      upiId: upiCfg.upiId,
      receiverName: upiCfg.receiverName,
      payeeName: upiCfg.receiverName,
      verificationStatus: upiCfg.verificationStatus,
      upiVerificationStatus: upiCfg.verificationStatus,
      verificationProvider: upiCfg.verificationProvider,
      upiConfigured: upiCfg.configured,
      configured: upiCfg.configured,
      aiVision: getAiVisionStatus(env, sysCfg.workers_ai_vision_model),
      aiConfidenceThreshold: sysCfg.ai_confidence_threshold,
      paymentTimeToleranceSec: sysCfg.payment_time_tolerance_sec,
      screenshotRetentionDays: sysCfg.screenshot_retention_days,
      lastUpdatedAt: upiCfg.updatedAt || lastUpiLog?.created_at || "",
      lastUpdatedBy: upiCfg.updatedBy || lastUpiLog?.actor || ""
    });
  }

  if (path === "/api/admin/payments/settings" && method === "POST") {
    const nextUpi = str(b.ownerUpiId ?? b.upiId ?? "", 120);
    const note = str(b.note || "", 200);
    const confirmUnverified = b.confirmUnverified === true;
    const verificationToken = str(b.verificationToken || "", 1000);
    if (!nextUpi || !isValidUpiId(nextUpi)) {
      return json({ error: "Enter a valid UPI ID (example: merchant@okaxis)." }, 400);
    }

    let verifyRes = null;
    if (verificationToken) {
      const secret = env.TOKEN_SECRET || env.ADMIN_PASSWORD || "ultra-loader-upi-verify-secret";
      const parsedTok = await verifyToken(verificationToken, secret);
      if (
        parsedTok &&
        parsedTok.purpose === "upi_verify" &&
        String(parsedTok.upiId || "").toLowerCase() === nextUpi.toLowerCase() &&
        str(parsedTok.receiverName || "", 160)
      ) {
        verifyRes = {
          ok: true,
          configured: true,
          verified: true,
          upiId: nextUpi,
          receiverName: str(parsedTok.receiverName, 160),
          verificationStatus: "VERIFIED",
          provider: str(parsedTok.provider || "PSP", 60),
          message: "UPI ID verified via PSP token."
        };
      }
    }
    if (!verifyRes) {
      verifyRes = await verifyUpiVpaWithProvider(nextUpi, env);
    }
    if (!verifyRes.verified && !confirmUnverified) {
      return json({
        ok: false,
        error: `${verifyRes.message || "UPI NAME VERIFICATION UNAVAILABLE"}. Confirm unverified save to proceed.`,
        upiId: nextUpi,
        receiverName: "",
        verificationStatus: verifyRes.verificationStatus || "UNAVAILABLE",
        requiresConfirmation: true
      }, 409);
    }

    const savedReceiverName = verifyRes.verified ? str(verifyRes.receiverName, 160) : "";
    const savedVerificationStatus = verifyRes.verified ? "VERIFIED" : "UNVERIFIED";
    const savedProvider = verifyRes.verified ? str(verifyRes.provider || "PSP", 60) : "MANUAL";

    const previousUpiId = await getOwnerUpiId(db);
    const now = nowISO();
    await db.batch([
      db.prepare(`
        INSERT INTO upi_configuration(
          id, active_upi_id, receiver_name, verification_status, verification_provider, updated_at, updated_by
        ) VALUES(1, ?, ?, ?, ?, ?, 'MAIN')
        ON CONFLICT(id) DO UPDATE SET
          active_upi_id=excluded.active_upi_id,
          receiver_name=excluded.receiver_name,
          verification_status=excluded.verification_status,
          verification_provider=excluded.verification_provider,
          updated_at=excluded.updated_at,
          updated_by=excluded.updated_by
      `).bind(nextUpi, savedReceiverName, savedVerificationStatus, savedProvider, now),
      db.prepare(
        "INSERT INTO ul_settings(setting_key, setting_value) VALUES('owner_upi_id', ?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value"
      ).bind(nextUpi),
      recordAdminActivityStmt(db, {
        module: "PAYMENTS",
        action: "UPDATE_OWNER_UPI",
        targetType: "SETTING",
        targetId: "owner_upi_id",
        summary: `Updated active UPI ID from ${previousUpiId || "(none)"} to ${nextUpi} (${savedVerificationStatus}${savedReceiverName ? ": " + savedReceiverName : ""})${note ? " (" + note + ")" : ""}`,
        details: {
          previousUpiId,
          ownerUpiId: nextUpi,
          receiverName: savedReceiverName,
          verificationStatus: savedVerificationStatus,
          verificationProvider: savedProvider,
          note
        },
        createdAt: now
      })
    ]);

    return json({
      ok: true,
      ownerUpiId: nextUpi,
      upiId: nextUpi,
      previousUpiId,
      receiverName: savedReceiverName,
      payeeName: savedReceiverName,
      upiVerificationStatus: savedVerificationStatus,
      verificationStatus: savedVerificationStatus,
      verificationProvider: savedProvider,
      upiConfigured: true,
      configured: true,
      updatedAt: now,
      updatedBy: "MAIN"
    });
  }

  if (path === "/api/admin/bulk" && method === "POST") {
    const entityType = str(b.entityType, 30).toUpperCase();
    const action = str(b.action, 30).toUpperCase();
    const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(x => str(x, 200)).filter(Boolean))] : [];
    const reason = str(b.reason || "", 300);

    if (!["KEYS", "KEY_REQUESTS", "PACKAGES", "PAYMENTS", "APPS"].includes(entityType)) {
      return json({ error: "Invalid entityType" }, 400);
    }
    if (!["APPROVE", "REJECT", "CANCEL", "DELETE", "RESTORE", "PERMANENT_DELETE"].includes(action)) {
      return json({ error: "Invalid bulk action" }, 400);
    }
    if (!ids.length || ids.length > 200) {
      return json({ error: "Provide 1 to 200 record IDs" }, 400);
    }

    const now = nowISO();
    let affected = 0;

    if (entityType === "PAYMENTS" || entityType === "KEY_REQUESTS") {
      if (action === "APPROVE") {
        for (const id of ids) {
          const res = await executeAdminConfirmOrder({ orderId: id, upiTxnRef: "", adminNote: reason });
          if (res.status === 200) affected++;
        }
      } else if (action === "REJECT") {
        for (const id of ids) {
          const ord = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(id).first();
          if (!ord || ord.payment_status === "Successful") continue;
          const stmts = [
            db.prepare("UPDATE payment_orders SET payment_status='Rejected', verification_status='REJECTED', verification_result='ADMIN_REJECTED', admin_note=?, updated_at=? WHERE id=?")
              .bind(reason || "Bulk rejected by Main Admin", now, id),
            syncTrackingOnOrderUpdateStmt(db, {
              orderId: id,
              verificationStatus: "REJECTED",
              verificationReason: reason || "Bulk rejected by Main Admin",
              manualReviewNote: reason,
              now
            }),
            recordPurchaseAuditStmt(db, {
              orderId: id,
              keyHash: ord.generated_key_hash || "",
              keyHint: ord.generated_key_hint || "",
              actor: "MAIN",
              action: "ADMIN_BULK_REJECT",
              reason: reason || "Bulk rejected by Main Admin",
              createdAt: now
            })
          ];
          if (ord.generated_key_hash) {
            stmts.push(
              db.prepare("UPDATE activation_keys SET revoked=1, status='REVOKED' WHERE key_hash=?").bind(ord.generated_key_hash),
              db.prepare("DELETE FROM devices WHERE key_hash=?").bind(ord.generated_key_hash)
            );
          }
          await db.batch(stmts);
          affected++;
        }
      } else if (action === "CANCEL") {
        for (const id of ids) {
          const ord = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(id).first();
          if (!ord) continue;
          if (ord.payment_status === "Successful") {
            return json({ error: `Cannot cancel settled Successful order ${id}` }, 409);
          }
          const stmts = [
            db.prepare("UPDATE payment_orders SET payment_status='Cancelled', verification_status='CANCELLED', cancelled_at=?, admin_note=?, updated_at=? WHERE id=?")
              .bind(now, reason || "Cancelled by Main Admin", now, id),
            syncTrackingOnOrderUpdateStmt(db, {
              orderId: id,
              verificationStatus: "REJECTED",
              verificationReason: reason || "Cancelled by Main Admin",
              manualReviewNote: reason,
              now
            }),
            recordPurchaseAuditStmt(db, {
              orderId: id,
              keyHash: ord.generated_key_hash || "",
              keyHint: ord.generated_key_hint || "",
              actor: "MAIN",
              action: "ADMIN_BULK_CANCEL",
              reason: reason || "Cancelled by Main Admin",
              createdAt: now
            })
          ];
          if (ord.generated_key_hash) {
            stmts.push(
              db.prepare("UPDATE activation_keys SET revoked=1, status='REVOKED' WHERE key_hash=?").bind(ord.generated_key_hash),
              db.prepare("DELETE FROM devices WHERE key_hash=?").bind(ord.generated_key_hash)
            );
          }
          await db.batch(stmts);
          affected++;
        }
      } else if (action === "DELETE") {
        for (const id of ids) {
          const res = await db.prepare(
            "UPDATE payment_orders SET deleted=1, deleted_at=?, deleted_by='MAIN', updated_at=? WHERE id=? AND COALESCE(deleted,0)=0"
          ).bind(now, now, id).run();
          if (Number(res.meta?.changes || 0) > 0) affected++;
        }
      } else if (action === "RESTORE") {
        for (const id of ids) {
          const res = await db.prepare(
            "UPDATE payment_orders SET deleted=0, deleted_at='', deleted_by='', updated_at=? WHERE id=? AND COALESCE(deleted,0)=1"
          ).bind(now, id).run();
          if (Number(res.meta?.changes || 0) > 0) affected++;
        }
      } else if (action === "PERMANENT_DELETE") {
        for (const id of ids) {
          const ord = await db.prepare("SELECT id, payment_status FROM payment_orders WHERE id=?").bind(id).first();
          if (!ord) continue;
          if (ord.payment_status === "Successful") {
            return json({
              error: `Permanent deletion blocked for financial retention: order ${id} is settled as Successful.`
            }, 409);
          }
        }
        for (const id of ids) {
          const res = await db.batch([
            db.prepare("DELETE FROM payment_screenshots WHERE order_id=?").bind(id),
            db.prepare("DELETE FROM purchase_audit_logs WHERE order_id=?").bind(id),
            db.prepare("DELETE FROM payment_tracking_records WHERE order_id=?").bind(id),
            db.prepare("DELETE FROM payment_orders WHERE id=?").bind(id)
          ]);
          if (Number(res[3]?.meta?.changes || 0) > 0) affected++;
        }
      }
    } else if (entityType === "KEYS") {
      for (const rawKey of ids) {
        const hash = await sha256(rawKey);
        if (action === "DELETE") {
          const res = await db.batch([
            db.prepare("DELETE FROM devices WHERE key_hash=?").bind(hash),
            db.prepare("UPDATE activation_keys SET deleted=1, deleted_at=?, deleted_by='MAIN', revoked=1, status='REVOKED' WHERE key_hash=? AND COALESCE(deleted,0)=0")
              .bind(now, hash)
          ]);
          if (Number(res[1]?.meta?.changes || 0) > 0) affected++;
        } else if (action === "RESTORE") {
          const res = await db.prepare(
            "UPDATE activation_keys SET deleted=0, deleted_at='', deleted_by='' WHERE key_hash=? AND COALESCE(deleted,0)=1"
          ).bind(hash).run();
          if (Number(res.meta?.changes || 0) > 0) affected++;
        } else if (action === "PERMANENT_DELETE") {
          const res = await db.batch([
            db.prepare("DELETE FROM devices WHERE key_hash=?").bind(hash),
            db.prepare("DELETE FROM activation_keys WHERE key_hash=?").bind(hash)
          ]);
          if (Number(res[1]?.meta?.changes || 0) > 0) affected++;
        } else if (action === "ENABLE") {
          if (await setKeyDisabled(db, rawKey, false, { note: reason })) affected++;
        } else if (action === "DISABLE") {
          if (await setKeyDisabled(db, rawKey, true, { note: reason })) affected++;
        } else if (action === "REJECT" || action === "REVOKE") {
          if (await setRevoked(db, rawKey, true)) affected++;
        }
      }
    } else if (entityType === "PACKAGES") {
      if (action === "PERMANENT_DELETE") {
        for (const id of ids) {
          const used = await db.prepare(
            "SELECT COUNT(*) AS n FROM payment_orders WHERE package_id=? AND COALESCE(deleted,0)=0"
          ).bind(id).first();
          if (Number(used?.n || 0) > 0) {
            return json({ error: `Cannot permanently delete package ${id}: active payment orders reference it.` }, 409);
          }
        }
        for (const id of ids) {
          const res = await db.batch([
            db.prepare("DELETE FROM subadmin_pricing_overrides WHERE plan_id=?").bind(id),
            db.prepare("DELETE FROM pricing_plans WHERE id=?").bind(id)
          ]);
          if (Number(res[1]?.meta?.changes || 0) > 0) affected++;
        }
      } else if (action === "DELETE") {
        for (const id of ids) {
          const res = await db.batch([
            db.prepare("UPDATE pricing_plans SET deleted=1, deleted_at=?, deleted_by='MAIN', active=0, updated_at=? WHERE id=? AND COALESCE(deleted,0)=0")
              .bind(now, now, id),
            db.prepare("DELETE FROM subadmin_pricing_overrides WHERE plan_id=?").bind(id)
          ]);
          if (Number(res[0]?.meta?.changes || 0) > 0) affected++;
        }
      } else if (action === "RESTORE") {
        for (const id of ids) {
          const res = await db.prepare(
            "UPDATE pricing_plans SET deleted=0, deleted_at='', deleted_by='', updated_at=? WHERE id=? AND COALESCE(deleted,0)=1"
          ).bind(now, id).run();
          if (Number(res.meta?.changes || 0) > 0) affected++;
        }
      }
      if (affected > 0) await bumpPackagesVersion(db);
    } else if (entityType === "APPS") {
      for (const id of ids) {
        if (action === "DELETE") {
          const res = await db.prepare(
            "UPDATE app_releases SET deleted=1, deleted_at=?, deleted_by='MAIN', is_published=0, updated_at=? WHERE id=? AND COALESCE(deleted,0)=0"
          ).bind(now, now, id).run();
          if (Number(res.meta?.changes || 0) > 0) affected++;
        } else if (action === "RESTORE") {
          const res = await db.prepare(
            "UPDATE app_releases SET deleted=0, deleted_at='', deleted_by='', updated_at=? WHERE id=? AND COALESCE(deleted,0)=1"
          ).bind(now, id).run();
          if (Number(res.meta?.changes || 0) > 0) affected++;
        } else if (action === "PERMANENT_DELETE") {
          const res = await db.batch([
            db.prepare("DELETE FROM app_release_chunks WHERE release_id=?").bind(id),
            db.prepare("DELETE FROM app_releases WHERE id=?").bind(id)
          ]);
          if (Number(res[1]?.meta?.changes || 0) > 0) affected++;
        }
      }
    }

    await db.prepare(`
      INSERT INTO admin_activity_logs(id, actor, module, action, target_type, target_id, summary, details_json, created_at)
      VALUES(?,?,?,?,?,?,?,?,?)
    `).bind(
      crypto.randomUUID(),
      "MAIN",
      entityType,
      `BULK_${action}`,
      entityType,
      ids.slice(0, 5).join(","),
      `Bulk ${action} on ${affected} ${entityType} record(s)`,
      JSON.stringify({ ids, reason, affected }),
      now
    ).run();

    return json({ ok: true, entityType, action, affected, message: `${action} completed on ${affected} record(s)` });
  }

  return json({ error: "Not found" }, 404);
}

async function subRoutes(req, env, db, path) {
  if (path === "/api/subadmin/login" && req.method === "POST") {
    const b = await readBody(req);
    const username = str(b.username, 50);
    const password = String(b.password || "");
    const ip = str((req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For") || "").split(",")[0], 80);
    const ua = str(req.headers.get("User-Agent") || "", 240);
    const now = nowISO();

    const a = await db.prepare(
      "SELECT * FROM subadmins WHERE LOWER(username)=LOWER(?)"
    ).bind(username).first();

    const passOk = a && await passwordHash(password, a.salt).then(h => h === a.password_hash);
    if (!a || !passOk) {
      if (a) {
        await db.prepare(
          "INSERT INTO subadmin_login_history(id,subadmin_id,username,ip_address,user_agent,status,created_at) VALUES(?,?,?,?,?,'FAILED',?)"
        ).bind(crypto.randomUUID(), a.id, a.username, ip, ua, now).run();
      }
      return json({ error: "Invalid username or password" }, 401);
    }

    if (a.approval_status === "PENDING") {
      await db.prepare(
        "INSERT INTO subadmin_login_history(id,subadmin_id,username,ip_address,user_agent,status,created_at) VALUES(?,?,?,?,?,'BLOCKED_PENDING',?)"
      ).bind(crypto.randomUUID(), a.id, a.username, ip, ua, now).run();
      return json({ error: "Your Sub Admin application is PENDING Main Admin approval." }, 403);
    }

    if (a.approval_status === "REJECTED" || a.account_status === "REJECTED") {
      await db.prepare(
        "INSERT INTO subadmin_login_history(id,subadmin_id,username,ip_address,user_agent,status,created_at) VALUES(?,?,?,?,?,'BLOCKED_REJECTED',?)"
      ).bind(crypto.randomUUID(), a.id, a.username, ip, ua, now).run();
      return json({ error: `Your Sub Admin application was rejected.${a.rejection_reason ? " Reason: " + a.rejection_reason : ""}` }, 403);
    }

    if (!a.active || a.account_status === "SUSPENDED") {
      await db.prepare(
        "INSERT INTO subadmin_login_history(id,subadmin_id,username,ip_address,user_agent,status,created_at) VALUES(?,?,?,?,?,'BLOCKED_SUSPENDED',?)"
      ).bind(crypto.randomUUID(), a.id, a.username, ip, ua, now).run();
      return json({ error: "Your Sub Admin account is currently suspended or disabled." }, 403);
    }

    await db.prepare(
      "INSERT INTO subadmin_login_history(id,subadmin_id,username,ip_address,user_agent,status,created_at) VALUES(?,?,?,?,?,'SUCCESS',?)"
    ).bind(crypto.randomUUID(), a.id, a.username, ip, ua, now).run();

    return json({
      ok: true,
      token: await tokenFor({
        role: "subadmin",
        subadminId: a.id,
        username: a.username
      }, env.SESSION_SECRET)
    });
  }

  const s = await subOnly(req, env, db);

  if (!s) return json({ error: "Unauthorized" }, 401);

  if (path === "/api/subadmin/me" && req.method === "GET") {
    const plans = await listEffectivePlans(db, s.subadminId, false);
    return json({
      username: s.account.username,
      balance: s.account.balance,
      keyPrice: await getPrice(db),
      plans
    });
  }

  if (path === "/api/subadmin/pricing/preview" && req.method === "GET") {
    const u = new URL(req.url);
    const key = str(u.searchParams.get("key"), 200);
    const planId = str(u.searchParams.get("planId"), 60);
    const durationMinutes = u.searchParams.get("durationMinutes");
    const action = str(u.searchParams.get("action") || "UPGRADE", 20).toUpperCase();

    if (!key) return json({ error: "Key is required" }, 400);
    const hash = await sha256(key);
    const existing = await db.prepare(
      "SELECT key_hint,paid_amount,duration_minutes,expires_at,revoked FROM activation_keys WHERE key_hash=? AND owner_id=?"
    ).bind(hash, s.subadminId).first();
    if (!existing) return json({ error: "Your key was not found" }, 404);

    let plan;
    try {
      plan = await resolveServerPlan(db, {
        planId: planId || undefined,
        durationMinutes: durationMinutes ? Number(durationMinutes) : undefined
      }, s.subadminId);
    } catch (e) {
      return json({ error: e.message || "Invalid plan" }, 400);
    }

    const previouslyPaid = Math.max(0, Number(existing.paid_amount || 0));
    const additionalCharge = Math.max(0, plan.price - previouslyPaid);
    const availableBalance = Number(s.account.balance);

    return json({
      ok: true,
      action,
      key: existing.key_hint,
      planId: plan.planId,
      planName: plan.planName,
      planPrice: plan.price,
      previouslyPaid,
      additionalCharge,
      availableBalance,
      sufficientBalance: availableBalance >= additionalCharge
    });
  }

  if (path === "/api/subadmin/keys" && req.method === "GET") {
    return json({ keys: await listKeys(db, s.subadminId) });
  }

  if (path === "/api/subadmin/wallet/transactions" && req.method === "GET") {
    const r = await db.prepare(
      "SELECT amount,type,note,key_hint,balance_before,balance_after,created_at FROM wallet_transactions WHERE subadmin_id=? ORDER BY created_at DESC LIMIT 500"
    ).bind(s.subadminId).all();

    return json({ transactions: r.results || [] });
  }

  if (path === "/api/subadmin/key-transactions" && req.method === "GET") {
    const r = await db.prepare(
      "SELECT * FROM key_transactions WHERE owner_id=? ORDER BY created_at DESC LIMIT 500"
    ).bind(s.subadminId).all();

    return json({ transactions: r.results || [] });
  }

  if (path === "/api/subadmin/keys/generate" && req.method === "POST") {
    const b = await readBody(req);
    const requestId = str(b.requestId, 100);

    if (!requestId) {
      return json({
        error: "requestId is required for safe purchase"
      }, 400);
    }

    const lock = await acquireIdempotency(db, requestId, "SUBADMIN", s.subadminId, "KEY_PURCHASE");
    if (!lock.acquired) {
      return json(lock.payload, lock.statusCode);
    }

    const priorReq = await db.prepare(
      "SELECT key_hash FROM key_requests WHERE request_id=? AND subadmin_id=?"
    ).bind(requestId, s.subadminId).first();
    if (priorReq) {
      await releasePendingIdempotency(db, requestId);
      return json({
        error: "This request was already processed. Refresh your key list."
      }, 409);
    }

    let plan;
    let key;
    let keyHash;
    try {
      plan = await resolveServerPlan(db, b, s.subadminId);
      key = makeKey(b.customSuffix);
      keyHash = await sha256(key);
    } catch (e) {
      await releasePendingIdempotency(db, requestId);
      return json({ error: e.message || "Invalid key details" }, 400);
    }

    const duplicate = await db.prepare(
      "SELECT key_hash FROM activation_keys WHERE key_hash=?"
    ).bind(keyHash).first();
    if (duplicate) {
      await releasePendingIdempotency(db, requestId);
      return json({ error: "This custom activation key already exists" }, 409);
    }

    const price = plan.price;
    const balanceBefore = Number(s.account.balance);
    if (balanceBefore < price) {
      await releasePendingIdempotency(db, requestId);
      return json({
        error: `Insufficient balance. Required: $${price}, Available: $${balanceBefore}`,
        requiredAmount: price,
        availableBalance: balanceBefore
      }, 402);
    }

    const balanceAfter = balanceBefore - price;
    const now = nowISO();
    const expiresAt = plan.customExpiresAt || new Date(Date.now() + plan.durationMinutes * 60000).toISOString();

    const responsePayload = {
      ok: true,
      created: 1,
      key,
      expiresAt,
      planId: plan.planId,
      planName: plan.planName,
      durationMinutes: plan.durationMinutes,
      durationDays: plan.durationDays,
      charged: price,
      paidAmount: price,
      balanceAfter
    };

    try {
      const batchResults = await db.batch([
        db.prepare(
          "UPDATE subadmins SET balance=balance-?,updated_at=? WHERE id=? AND active=1 AND balance>=?"
        ).bind(price, now, s.subadminId, price),

        db.prepare(`
          INSERT INTO activation_keys(
            key_hash,key_hint,expires_at,revoked,created_at,max_devices,owner_id,purchase_id,
            paid_amount,duration_minutes,duration_days,plan_id,status,activated_at,last_reset_at
          )
          SELECT ?,?,?,0,?,1,?,?,?,?,?,?,'ACTIVE','',''
          WHERE changes()>0
        `).bind(
          keyHash, key, expiresAt, now, s.subadminId, requestId,
          price, plan.durationMinutes, plan.durationDays, plan.planId
        ),

        db.prepare(`
          INSERT INTO key_transactions(
            id,request_id,key_hash,key_hint,owner_id,actor_type,actor_id,action_type,
            plan_id,plan_name,previous_duration_minutes,new_duration_minutes,
            previous_paid_amount,plan_price,charged_amount,new_total_paid,
            previous_expires_at,new_expires_at,balance_before,balance_after,note,created_at
          )
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
          WHERE changes()>0
        `).bind(
          crypto.randomUUID(),
          requestId,
          keyHash,
          key,
          s.subadminId,
          "SUBADMIN",
          s.subadminId,
          "PURCHASE",
          plan.planId,
          plan.planName,
          0,
          plan.durationMinutes,
          0,
          price,
          price,
          price,
          "",
          expiresAt,
          balanceBefore,
          balanceAfter,
          `New key purchase (${plan.planName}) — charged full plan price $${price}`,
          now
        ),

        db.prepare(`
          INSERT INTO wallet_transactions(
            id,subadmin_id,amount,type,note,actor_id,request_id,username_snapshot,
            key_hash,key_hint,balance_before,balance_after,created_at
          )
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?
          WHERE changes()>0
        `).bind(
          crypto.randomUUID(),
          s.subadminId,
          -price,
          "key_purchase",
          `New key purchase (${plan.planName})`,
          "SUBADMIN",
          requestId,
          s.account.username || "",
          keyHash,
          key,
          balanceBefore,
          balanceAfter,
          now
        ),

        db.prepare(`
          INSERT INTO key_requests(request_id,subadmin_id,key_hash,created_at)
          SELECT ?,?,?,?
          WHERE changes()>0
        `).bind(requestId, s.subadminId, keyHash, now),

        db.prepare(`
          UPDATE billing_requests
          SET status='COMPLETED', key_hash=?, response_json=?
          WHERE request_id=? AND changes()>0
        `).bind(keyHash, JSON.stringify(responsePayload), requestId)
      ]);

      if (!(batchResults[0]?.meta?.changes > 0)) {
        await releasePendingIdempotency(db, requestId);
        return json({ error: "Insufficient balance" }, 402);
      }

      return json(responsePayload);
    } catch (e) {
      await releasePendingIdempotency(db, requestId);
      throw e;
    }
  }

  if (path === "/api/subadmin/keys/upgrade" && req.method === "POST") {
    const b = await readBody(req);
    const requestId = str(b.requestId, 100);
    if (!requestId) {
      return json({ error: "requestId is required for safe upgrade" }, 400);
    }

    const lock = await acquireIdempotency(db, requestId, "SUBADMIN", s.subadminId, "KEY_UPGRADE");
    if (!lock.acquired) return json(lock.payload, lock.statusCode);

    try {
      const outcome = await processKeyUpgradeOrReset(db, {
        action: "UPGRADE",
        key: b.key,
        body: b,
        ownerFilterId: s.subadminId,
        actorType: "SUBADMIN",
        actorId: s.subadminId,
        requestId,
        chargeWallet: true
      });
      if (outcome.statusCode !== 200) {
        await releasePendingIdempotency(db, requestId);
      }
      return json(outcome.payload, outcome.statusCode);
    } catch (e) {
      await releasePendingIdempotency(db, requestId);
      return json({ error: e.message || "Invalid upgrade request" }, 400);
    }
  }

  if (path === "/api/subadmin/keys/reset" && req.method === "POST") {
    const b = await readBody(req);
    const requestId = str(b.requestId, 100);
    if (!requestId) {
      return json({ error: "requestId is required for safe reset" }, 400);
    }

    const lock = await acquireIdempotency(db, requestId, "SUBADMIN", s.subadminId, "KEY_RESET");
    if (!lock.acquired) return json(lock.payload, lock.statusCode);

    try {
      const outcome = await processKeyUpgradeOrReset(db, {
        action: "RESET",
        key: b.key,
        body: b,
        ownerFilterId: s.subadminId,
        actorType: "SUBADMIN",
        actorId: s.subadminId,
        requestId,
        chargeWallet: true
      });
      if (outcome.statusCode !== 200) {
        await releasePendingIdempotency(db, requestId);
      }
      return json(outcome.payload, outcome.statusCode);
    } catch (e) {
      await releasePendingIdempotency(db, requestId);
      return json({ error: e.message || "Invalid reset request" }, 400);
    }
  }

  if (path === "/api/subadmin/keys/status" && req.method === "POST") {
    const b = await readBody(req);

    if (!b.key || typeof b.revoked !== "boolean") {
      return json({ error: "Key and revoked boolean required" }, 400);
    }

    if (!await setRevoked(db, str(b.key, 200), b.revoked, s.subadminId)) {
      return json({ error: "Your key was not found" }, 404);
    }

    return json({ ok: true, revoked: b.revoked });
  }

  if (path === "/api/subadmin/keys/delete" && req.method === "POST") {
    const b = await readBody(req);
    const hash = await sha256(str(b.key, 200));

    const found = await db.prepare(
      "SELECT key_hash FROM activation_keys WHERE key_hash=? AND owner_id=? AND COALESCE(deleted,0)=0"
    ).bind(hash, s.subadminId).first();

    if (!found) return json({ error: "Your key was not found" }, 404);

    const now = nowISO();
    await db.batch([
      db.prepare("DELETE FROM devices WHERE key_hash=?").bind(hash),
      db.prepare(
        "UPDATE activation_keys SET deleted=1, deleted_at=?, deleted_by=?, revoked=1, status='REVOKED' WHERE key_hash=? AND owner_id=?"
      ).bind(now, s.account.username || s.subadminId, hash, s.subadminId)
    ]);

    return json({ ok: true, deleted: true, softDeleted: true, historyPreserved: true });
  }

  return json({ error: "Not found" }, 404);
}

export default {
  async scheduled(controller, env, ctx) {
    if (!env.ULTRA_LOADER) {
      throw new Error("D1 database binding ULTRA_LOADER is missing");
    }

    const db = env.ULTRA_LOADER;
    await init(db);

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const deletedDevices = await cleanupExpiredDeviceRegistries(db, now);
    const expiredOrdersRes = await db.prepare(`
      UPDATE payment_orders
      SET payment_status='Expired',
          verification_status=CASE WHEN verification_status IN ('PENDING','') THEN 'EXPIRED' ELSE verification_status END,
          updated_at=?
      WHERE payment_status='Pending' AND screenshot_id='' AND generated_key_hash='' AND expires_at<>'' AND expires_at<=?
    `).bind(now, now).run();
    const purgedScreenshots = await cleanupExpiredScreenshots(db, env, nowMs);
    console.log("Scheduled cleanup completed:", {
      deletedDevices,
      expiredOrders: Number(expiredOrdersRes.meta?.changes || 0),
      purgedScreenshots
    });
  },

  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/" && request.method === "GET") {
      return new Response(ADMIN_PAGE, {
        headers: {
          ...CORS,
          "Content-Type": "text/html;charset=UTF-8"
        }
      });
    }

    if (path === "/api/health" && request.method === "GET") {
      let overrideWorkersModel = "";
      try {
        if (env?.ULTRA_LOADER) {
          const r = await env.ULTRA_LOADER.prepare(
            "SELECT setting_value FROM ul_settings WHERE setting_key='workers_ai_vision_model'"
          ).first();
          overrideWorkersModel = r?.setting_value || "";
        }
      } catch {}
      return json({
        ok: true,
        service: "ULTRA LOADER API",
        aiVision: getAiVisionStatus(env, overrideWorkersModel)
      });
    }

    if (
      path === "/signup" ||
      path.startsWith("/signup/") ||
      path === "/register" ||
      path.startsWith("/register/") ||
      path === "/subadmin/signup" ||
      path.startsWith("/subadmin/signup/") ||
      path === "/subadmin/register" ||
      path.startsWith("/subadmin/register/") ||
      path === "/subadmin/application" ||
      path.startsWith("/subadmin/application/")
    ) {
      return json({
        ok: false,
        error: "Sub Admin self-registration is permanently disabled. Only the Main Admin can create Sub Admin accounts."
      }, 403);
    }

    if (!path.startsWith("/api/")) {
      return json({ error: "Not found" }, 404);
    }

    try {
      if (path === "/api/admin/login" && request.method === "POST") {
        return await adminLogin(request, env);
      }

      if (!env.SESSION_SECRET) {
        return json({ error: "SESSION_SECRET is not configured" }, 503);
      }

      if (!env.ULTRA_LOADER) {
        return json({ error: "D1 database binding ULTRA_LOADER is missing" }, 503);
      }

      const db = env.ULTRA_LOADER;
      await init(db);

      if (
        path === "/api/subadmin/signup" ||
        path.startsWith("/api/subadmin/signup/") ||
        path === "/api/subadmin/register" ||
        path.startsWith("/api/subadmin/register/") ||
        path === "/api/register" ||
        path.startsWith("/api/register/") ||
        path.startsWith("/api/subadmin/username/") ||
        path === "/api/subadmin/application" ||
        path.startsWith("/api/subadmin/application/")
      ) {
        return json({
          ok: false,
          error: "Sub Admin self-registration is permanently disabled. Only the Main Admin can create Sub Admin accounts."
        }, 403);
      }

      if (path.startsWith("/api/public/")) {
        const res = await handlePublicConfigApi(request, env, db, path, json);
        if (res) return res;
      }

      if (path.startsWith("/api/admin/subadmins/") || path === "/api/admin/settings/whatsapp-group" || path === "/api/admin/settings/server-domain") {
        const authPayload = await auth(request, env);
        if (!authPayload || authPayload.role !== "admin") {
          return json({ error: "Unauthorized admin access" }, 401);
        }
        const res = await handleAdminSubadminExtensions(request, env, db, path, json);
        if (res) return res;
      }

      if (path.startsWith("/api/subadmin/")) {
        const authPayload = await auth(request, env);
        if (authPayload && authPayload.role === "subadmin") {
          const res = await handleSubadminDashboardApi(request, env, db, path, json, authPayload);
          if (res) return res;
        }
      }

      if (path === "/api/subadmin/login" && request.method === "POST") {
        return await subRoutes(request, env, db, path);
      }

      if (path === "/api/update" && request.method === "GET") {
        const current = Number(url.searchParams.get("versionCode") || 0);

        if (!Number.isInteger(current) || current < 0) {
          return json({ error: "Invalid versionCode" }, 400);
        }

        const u = await db.prepare("SELECT * FROM app_updates WHERE id=1").first();

        if (!u) {
          return json({ ok: true, updateAvailable: false, message: "No update published" });
        }

        const available = u.version_code > current && !!u.download_url;

        return json({
          ok: true,
          updateAvailable: available,
          versionCode: u.version_code,
          versionName: u.version_name,
          downloadUrl: u.download_url,
          message: u.message,
          forceUpdate: available && !!u.force_update,
          updatedAt: u.updated_at
        });
      }

      if (path === "/api/flash" && request.method === "GET") {
        const f = await db.prepare("SELECT * FROM flash_messages WHERE id=1").first();
        const active = !!f?.active;
        const fileUrl = str(f?.file_url, 1000);
        const hasFile = active && fileUrl.startsWith("https://");

        return json({
          ok: true,
          active,
          title: f?.title || "",
          message: f?.message || "",
          hasFile,
          fileUrl: hasFile ? fileUrl : "",
          fileName: hasFile ? (f?.file_name || "") : "",
          updatedAt: f?.updated_at || null
        });
      }

      if (path === "/api/pricing" && request.method === "GET") {
        return json({ ok: true, plans: await listEffectivePlans(db, null, false) });
      }

      if (path === "/api/packages" && request.method === "GET") {
        const rl = await checkPublicRateLimit(db, request, "public_packages", 120, 60_000);
        if (!rl.allowed) {
          return json({ error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
        }
        const meta = await getPackagesVersionMeta(db);
        const packages = await listEffectivePlans(db, null, false);
        const upiCfg = await getActiveUpiConfig(db);
        return json(
          {
            ok: true,
            version: meta.version,
            updatedAt: meta.updatedAt,
            upiId: upiCfg.upiId,
            receiverName: upiCfg.receiverName,
            upiVerificationStatus: upiCfg.verificationStatus,
            upiConfigured: upiCfg.configured,
            packages
          },
          200,
          { "Cache-Control": "no-store, no-cache, must-revalidate" }
        );
      }

      if (path === "/api/keys/status" && request.method === "GET") {
        const key = str(url.searchParams.get("key"), 300);
        if (!key) {
          return json({ ok: false, error: "Activation key is required" }, 400);
        }
        if (env.MASTER_KEY && key === env.MASTER_KEY) {
          return json({
            ok: true,
            recordType: "ACTIVATION_KEY",
            keyHint: key,
            status: "ACTIVE",
            displayStatus: "ACTIVE",
            planName: "MASTER",
            packageName: "MASTER",
            durationDays: 0,
            expiresAt: "NEVER",
            expiryDate: "NEVER",
            activatedAt: "",
            activationDate: "",
            remainingValidity: "Lifetime",
            activated: true,
            existingActivationStatus: "MASTER"
          });
        }
        const hash = await sha256(key);
        const k = await db.prepare(`
          SELECT k.key_hint, k.expires_at, k.revoked, COALESCE(k.disabled,0) AS disabled, k.status,
                 k.plan_name, k.duration_days, k.duration_minutes, k.activated_at, k.max_devices,
                 (SELECT COUNT(*) FROM devices d WHERE d.key_hash=k.key_hash) AS device_count,
                 (SELECT MIN(d.created_at) FROM devices d WHERE d.key_hash=k.key_hash) AS first_device_at
          FROM activation_keys k
          WHERE k.key_hash=? AND COALESCE(k.deleted,0)=0
        `).bind(hash).first();
        if (!k) {
          return json({ ok: false, status: "INVALID", error: "Activation key not found" }, 404);
        }
        const liveStatus = Number(k.revoked) === 1
          ? "REVOKED"
          : Number(k.disabled) === 1
            ? "DISABLED"
            : Date.parse(k.expires_at) <= Date.now()
              ? "EXPIRED"
              : (k.status === "PROVISIONAL" ? "PROVISIONAL" : "ACTIVE");
        const activatedAt = k.activated_at || k.first_device_at || "";
        const deviceCount = Number(k.device_count || 0);
        const isActivated = Boolean(activatedAt) || deviceCount > 0;
        const rem = formatRemainingValidity(k.expires_at);
        return json({
          ok: true,
          recordType: "ACTIVATION_KEY",
          keyHint: k.key_hint,
          status: liveStatus,
          displayStatus: liveStatus,
          planName: k.plan_name || "",
          packageName: k.plan_name || "",
          durationDays: Number(k.duration_days || 0),
          durationMinutes: Number(k.duration_minutes || 0),
          expiresAt: k.expires_at,
          expiryDate: k.expires_at,
          activatedAt,
          activationDate: activatedAt,
          remainingMs: rem.remainingMs,
          remainingValidity: (liveStatus === "ACTIVE" || liveStatus === "PROVISIONAL") ? rem.remainingValidity : liveStatus,
          activated: isActivated,
          existingActivationStatus: isActivated ? "ACTIVATED" : "NOT_ACTIVATED",
          deviceCount,
          maxDevices: Number(k.max_devices || 1)
        }, 200, { "Cache-Control": "no-store" });
      }

      if (path === "/api/status/check" && (request.method === "GET" || request.method === "POST")) {
        const rl = await checkPublicRateLimit(db, request, "public_status_check", 120, 60_000);
        if (!rl.allowed) {
          return json({ ok: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
        }

        let body = {};
        if (request.method === "POST") {
          try { body = await readBody(request); } catch { return json({ ok: false, error: "Invalid JSON request" }, 400); }
        }

        const rawQuery = str(
          url.searchParams.get("id") ||
          url.searchParams.get("query") ||
          url.searchParams.get("code") ||
          url.searchParams.get("trackingId") ||
          url.searchParams.get("key") ||
          body.id || body.query || body.code || body.trackingId || body.key || "",
          300
        ).trim();
        if (!rawQuery) {
          return json({ ok: false, error: "Please enter an Activation Key or Payment Tracking ID." }, 400);
        }

        const callerDeviceId = str(
          url.searchParams.get("deviceId") ||
          url.searchParams.get("userId") ||
          request.headers.get("X-Device-Id") ||
          body.deviceId || body.userId || "",
          160
        );
        const callerAuth = await auth(request, env);
        const isAdminCaller = callerAuth?.role === "admin";

        // 1. Check MASTER KEY
        if (env.MASTER_KEY && rawQuery === env.MASTER_KEY) {
          return json({
            ok: true,
            lookupType: "ACTIVATION_KEY",
            recordType: "ACTIVATION_KEY",
            keyHint: rawQuery,
            status: "ACTIVE",
            displayStatus: "ACTIVE",
            packageName: "MASTER",
            planName: "MASTER",
            durationDays: 0,
            activationDate: "",
            expiryDate: "NEVER",
            expiresAt: "NEVER",
            remainingValidity: "Lifetime",
            activated: true,
            existingActivationStatus: "MASTER"
          }, 200, { "Cache-Control": "no-store" });
        }

        // 2. Check Payment Tracking ID (ULTX-...)
        const normalizedTrack = rawQuery.toUpperCase();
        if (/^ULTX-[A-Z0-9]{4,24}$/i.test(rawQuery)) {
          const rec = await db.prepare(`
            SELECT ptr.*,
                   po.id AS po_id, po.device_id AS po_device_id, po.package_name_snapshot,
                   po.amount AS po_amount, po.expected_amount AS po_expected_amount, po.currency AS po_currency,
                   po.payment_status, po.verification_status AS po_verification_status,
                   po.verification_result, po.verification_reasons, po.confirmed_by, po.verification_mode,
                   po.admin_note, po.upi_txn_ref, po.transaction_id AS po_transaction_id, po.utr AS po_utr,
                   po.unique_remark AS po_unique_remark, po.generated_key_hash, po.generated_key_hint,
                   po.key_generated_at, po.verified_at, po.paid_at, po.expires_at AS po_expires_at,
                   po.created_at AS po_created_at, po.updated_at AS po_updated_at,
                   k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
                   ps.purged_at AS screenshot_purged_at
            FROM payment_tracking_records ptr
            LEFT JOIN payment_orders po ON po.id = ptr.order_id
            LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
            LEFT JOIN payment_screenshots ps ON ps.order_id = ptr.order_id
            WHERE ptr.payment_tracking_id = ?
          `).bind(normalizedTrack).first();

          if (!rec) {
            return json({ ok: false, recordType: "PAYMENT_TRACKING", status: "NOT_FOUND", error: "Record Not Found" }, 404, { "Cache-Control": "no-store" });
          }

          const ownerUserId = rec.user_id || rec.po_device_id || "";
          if (!isAdminCaller && (!callerDeviceId || callerDeviceId !== ownerUserId)) {
            return json({ ok: false, error: "Record not found or unauthorized access." }, 403, { "Cache-Control": "no-store" });
          }

          const orderLike = {
            payment_status: rec.payment_status || "Pending Review",
            confirmed_by: rec.confirmed_by || "",
            verification_mode: rec.verification_mode || "",
            verification_status: rec.po_verification_status || rec.verification_status || "SUBMITTED",
            verification_result: rec.verification_result || "",
            generated_key_hash: rec.generated_key_hash || "",
            expires_at: rec.po_expires_at || "",
            screenshot_id: rec.screenshot_object_key || "1"
          };
          const trackingStatus = deriveTrackingStatus(orderLike, rec);
          const meta = TRACKING_STATUS_META[trackingStatus] || TRACKING_STATUS_META.SUBMITTED;
          const isConfirmedPaid = rec.payment_status === "Successful" && (
            rec.confirmed_by === "MAIN" ||
            rec.verification_mode === "GATEWAY_WEBHOOK" ||
            rec.po_verification_status === "VERIFIED"
          );
          const keyStatus = rec.generated_key_hash ? computeLiveKeyStatus(rec) : "NONE";
          const canExposeKey = isConfirmedPaid && !!rec.generated_key_hint && keyStatus !== "REVOKED";

          let verificationReasons = [];
          if (rec.verification_reasons) {
            try {
              const p = JSON.parse(rec.verification_reasons);
              verificationReasons = Array.isArray(p) ? p.filter(Boolean).map(String) : [String(p)];
            } catch {
              verificationReasons = [String(rec.verification_reasons)];
            }
          }
          if (!verificationReasons.length && rec.verification_reason) {
            verificationReasons = [rec.verification_reason];
          }

          const manualReviewRequired = ["MANUAL_REVIEW", "PENDING_PROVIDER_CONFIRMATION", "SCREENSHOT_MATCHED", "SUBMITTED", "PROCESSING"].includes(trackingStatus);
          const expectedAmountVal = Number(rec.expected_amount || rec.po_expected_amount || rec.po_amount || 0);
          const submittedTs = rec.screenshot_submitted_at || rec.created_at || rec.po_created_at || "";
          const txnIdVal = rec.extracted_transaction_id || rec.po_transaction_id || rec.upi_txn_ref || "";
          const keyRem = canExposeKey && rec.key_expires_at ? formatRemainingValidity(rec.key_expires_at).remainingValidity : "";
          return json({
            ok: true,
            lookupType: "PAYMENT_TRACKING",
            recordType: "PAYMENT_TRACKING",
            paymentTrackingId: rec.payment_tracking_id,
            orderId: rec.order_id,
            packageId: rec.package_id || "",
            packageName: rec.package_name || rec.package_name_snapshot || "",
            expectedAmount: expectedAmountVal,
            amount: expectedAmountVal,
            currency: normalizeCurrency(rec.currency || rec.po_currency || "INR"),
            uniqueRemark: rec.unique_remark || rec.po_unique_remark || "",
            submittedAt: submittedTs,
            submissionTimestamp: submittedTs,
            createdAt: rec.po_created_at || rec.created_at || "",
            updatedAt: rec.updated_at || rec.po_updated_at || "",
            paymentStatus: isConfirmedPaid ? "Successful" : (rec.payment_status || "Pending"),
            trackingStatus,
            verificationStatus: trackingStatus,
            trackingStatusCustomerLabel: meta.customerLabel,
            trackingStatusTitle: meta.title,
            trackingStatusMessage: meta.message,
            displayStatus: meta.customerLabel,
            statusTitle: meta.title,
            statusMessage: meta.message,
            verificationResult: rec.verification_result || trackingStatus,
            verificationReasons,
            verificationReason: verificationReasons[0] || rec.verification_reason || "",
            manualReviewRequired,
            manualReviewNote: rec.manual_review_note || rec.admin_note || "",
            transactionId: txnIdVal,
            extractedTransactionId: txnIdVal,
            extractedUtr: rec.extracted_utr || rec.po_utr || rec.upi_txn_ref || "",
            extractedRemark: rec.extracted_remark || "",
            providerReference: rec.provider_reference || "",
            screenshotPurged: Boolean(rec.screenshot_purged_at),
            screenshotPurgedAt: rec.screenshot_purged_at || "",
            activationKeyId: canExposeKey ? (rec.activation_key_id || rec.generated_key_hash || "") : "",
            activationKeyGeneratedAt: canExposeKey ? (rec.activation_key_generated_at || rec.key_generated_at || "") : "",
            activationKey: canExposeKey ? rec.generated_key_hint : null,
            keyStatus: canExposeKey ? keyStatus : "NONE",
            keyExpiresAt: canExposeKey ? (rec.key_expires_at || "") : "",
            remainingValidity: keyRem,
            copyAction: canExposeKey ? "Copy Activation Key" : ""
          }, 200, { "Cache-Control": "no-store" });
        }

        // 3. Check Activation Key
        const hash = await sha256(rawQuery);
        const k = await db.prepare(`
          SELECT k.key_hint, k.expires_at, k.revoked, COALESCE(k.disabled,0) AS disabled, k.status,
                 k.plan_name, k.duration_days, k.duration_minutes, k.activated_at, k.created_at, k.max_devices,
                 (SELECT COUNT(*) FROM devices d WHERE d.key_hash=k.key_hash) AS device_count,
                 (SELECT MIN(d.created_at) FROM devices d WHERE d.key_hash=k.key_hash) AS first_device_at
          FROM activation_keys k
          WHERE k.key_hash=? AND COALESCE(k.deleted,0)=0
        `).bind(hash).first();

        if (!k) {
          return json({ ok: false, status: "NOT_FOUND", error: "Record Not Found" }, 404, { "Cache-Control": "no-store" });
        }

        const liveStatus = Number(k.revoked) === 1
          ? "REVOKED"
          : Number(k.disabled) === 1
            ? "DISABLED"
            : Date.parse(k.expires_at) <= Date.now()
              ? "EXPIRED"
              : (k.status === "PROVISIONAL" ? "PROVISIONAL" : "ACTIVE");
        const activatedAt = k.activated_at || k.first_device_at || "";
        const deviceCount = Number(k.device_count || 0);
        const maxDevices = Number(k.max_devices || 1);
        const isActivated = Boolean(activatedAt) || deviceCount > 0;
        const rem = formatRemainingValidity(k.expires_at);

        return json({
          ok: true,
          lookupType: "ACTIVATION_KEY",
          recordType: "ACTIVATION_KEY",
          keyHint: k.key_hint,
          status: liveStatus,
          displayStatus: liveStatus,
          planName: k.plan_name || "",
          packageName: k.plan_name || "",
          durationDays: Number(k.duration_days || 0),
          durationMinutes: Number(k.duration_minutes || 0),
          activationDate: activatedAt,
          activatedAt,
          createdAt: k.created_at || "",
          expiryDate: k.expires_at,
          expiresAt: k.expires_at,
          remainingMs: rem.remainingMs,
          remainingValidity: (liveStatus === "ACTIVE" || liveStatus === "PROVISIONAL") ? rem.remainingValidity : liveStatus,
          activated: isActivated,
          existingActivationStatus: isActivated ? `ACTIVATED (${deviceCount}/${maxDevices} devices)` : "NOT_ACTIVATED",
          devicesUsed: deviceCount,
          deviceCount,
          maxDevices
        }, 200, { "Cache-Control": "no-store" });
      }

      if (path === "/api/apps" && request.method === "GET") {
        const r = await db.prepare(`
          SELECT * FROM app_releases
          WHERE COALESCE(deleted,0)=0 AND is_published=1 AND download_enabled=1
          ORDER BY created_at DESC LIMIT 500
        `).all();
        const items = (r.results || []).map(formatAppRelease);
        const apps = {
          ULTRA_LOADER: items.filter(x => x.appSlot === "ULTRA_LOADER"),
          VPN_APP: items.filter(x => x.appSlot === "VPN_APP")
        };
        return json(
          { ok: true, apps, items },
          200,
          { "Cache-Control": "no-store, no-cache, must-revalidate" }
        );
      }

      if (path === "/api/apps/download" && request.method === "GET") {
        const releaseId = str(url.searchParams.get("releaseId"), 80);
        const rawSlot = str(url.searchParams.get("slot"), 40);
        const inline = url.searchParams.get("inline") === "1";

        const hAuth = request.headers.get("Authorization") || "";
        const bearerTok = hAuth.replace(/^Bearer\s+/i, "").trim();
        const queryTok = str(url.searchParams.get("token"), 1000);
        const tokPayload = (bearerTok || queryTok) ? await verifyToken(bearerTok || queryTok, env.SESSION_SECRET) : null;
        const isAdminReq = tokPayload?.role === "admin";

        let rec = null;
        if (releaseId) {
          rec = await db.prepare(
            "SELECT * FROM app_releases WHERE id=? AND COALESCE(deleted,0)=0"
          ).bind(releaseId).first();
        } else if (rawSlot) {
          const slotObj = resolveAppSlot(rawSlot);
          if (!slotObj) return json({ error: "Invalid app slot" }, 400);
          rec = await db.prepare(`
            SELECT * FROM app_releases
            WHERE app_slot=? AND COALESCE(deleted,0)=0 ${isAdminReq ? "" : "AND is_published=1 AND download_enabled=1"}
            ORDER BY released_at DESC, created_at DESC LIMIT 1
          `).bind(slotObj.appSlot).first();
        } else {
          return json({ error: "releaseId or slot is required" }, 400);
        }

        if (!rec) {
          return json({ error: "Requested file was not found" }, 404);
        }
        if (!isAdminReq && (Number(rec.is_published) !== 1 || Number(rec.download_enabled) !== 1)) {
          return json({ error: "File is not published or download is disabled" }, 403);
        }

        const chunkRows = await db.prepare(
          "SELECT chunk_data FROM app_release_chunks WHERE release_id=? ORDER BY chunk_index ASC"
        ).bind(rec.id).all();
        const parts = [];
        let totalLen = 0;
        for (const ch of (chunkRows.results || [])) {
          const bPart = base64ToBytes(ch.chunk_data);
          parts.push(bPart);
          totalLen += bPart.length;
        }
        const out = new Uint8Array(totalLen);
        let offset = 0;
        for (const p of parts) {
          out.set(p, offset);
          offset += p.length;
        }

        const safeFileName = String(rec.file_name || "download.bin").replace(/[^A-Za-z0-9._-]/g, "_");
        return new Response(out, {
          status: 200,
          headers: {
            ...CORS,
            "Content-Type": rec.mime_type || "application/octet-stream",
            "Content-Length": String(out.length),
            "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeFileName}"`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store"
          }
        });
      }

      if (path === "/api/payments/create" && request.method === "POST") {
        const rl = await checkPublicRateLimit(db, request, "public_order_create", 30, 60_000);
        if (!rl.allowed) {
          return json({ error: `Too many order requests. Retry in ${rl.retryAfterSec}s.` }, 429);
        }

        let b;
        try {
          b = await readBody(request);
        } catch {
          return json({ error: "Invalid JSON request" }, 400);
        }

        const packageId = str(b.packageId || b.planId, 80);
        const deviceId = str(b.deviceId, 160);
        const customerRef = str(b.customerRef || "", 120);
        const payerNameReference = str(b.payerNameReference || b.payerName || "", 120);
        const paymentMethod = str(b.paymentMethod, 20).toUpperCase();
        const requestId = str(b.requestId, 100) || crypto.randomUUID();

        if (!packageId || !deviceId) {
          return json({ error: "packageId and deviceId are required" }, 400);
        }
        if (!PAYMENT_METHODS.has(paymentMethod)) {
          return json({ error: "Select a valid UPI payment method (PHONEPE, GPAY, PAYTM, BHIM, UPI_OTHER, QR_OTHER_PHONE)" }, 400);
        }

        // Idempotent replay check on requestId preserves historical order snapshot
        const existingOrder = await db.prepare(
          "SELECT * FROM payment_orders WHERE request_id=?"
        ).bind(requestId).first();
        if (existingOrder) {
          if (existingOrder.device_id !== deviceId) {
            return json({ error: "requestId conflict" }, 409);
          }
          const formatted = formatPaymentOrder(existingOrder, true);
          const replayUpiId = existingOrder.recipient_upi || "";
          const replayUri = replayUpiId
            ? buildUpiIntentUri({
                upiId: replayUpiId,
                payeeName: existingOrder.recipient_name || "",
                orderId: existingOrder.id,
                uniqueRemark: existingOrder.unique_remark || "",
                packageName: existingOrder.package_name_snapshot,
                amount: existingOrder.expected_amount || existingOrder.amount,
                currency: existingOrder.currency
              })
            : "";
          return json({
            ok: true,
            idempotentReplay: true,
            ...formatted,
            recipientUpi: replayUpiId,
            upiUri: replayUri,
            qrPayload: replayUri
          });
        }

        const upiCfg = await getActiveUpiConfig(db);
        if (!upiCfg.configured || !upiCfg.upiId) {
          return json({
            error: "UPI payment configuration is not set by Main Admin yet. Payments are temporarily unavailable.",
            code: "UPI_NOT_CONFIGURED"
          }, 503);
        }

        // Strictly validate active non-deleted package from D1; ignore any client price/upiId/duration/remark
        let plan;
        try {
          plan = await resolveServerPlan(db, { planId: packageId }, null);
        } catch (e) {
          return json({ error: e.message || "Package unavailable or disabled" }, 400);
        }

        const orderId = "ORD-" + crypto.randomUUID().replace(/-/g, "").slice(0, 14).toUpperCase();
        const nowMs = Date.now();
        const now = new Date(nowMs).toISOString();
        const expiresAt = new Date(nowMs + ORDER_WINDOW_MS).toISOString();
        const currency = normalizeCurrency(plan.currency);

        let uniqueRemark = "";
        let inserted = false;
        let upiUri = "";
        for (let attempt = 0; attempt < 5; attempt++) {
          uniqueRemark = generateUniquePaymentRemark();
          upiUri = buildUpiIntentUri({
            upiId: upiCfg.upiId,
            payeeName: upiCfg.receiverName,
            orderId,
            uniqueRemark,
            packageName: plan.planName,
            amount: plan.price,
            currency
          });
          try {
            await db.batch([
              db.prepare(`
                INSERT INTO payment_orders(
                  id,request_id,device_id,customer_ref,package_id,package_name_snapshot,
                  duration_days_snapshot,duration_minutes_snapshot,amount,expected_amount,currency,
                  payment_method,recipient_upi,recipient_name,recipient_name_verification_status,
                  unique_remark,payer_name_reference,
                  verification_mode,verification_status,payment_status,activation_status,
                  verification_result,verification_reasons,client_signal,client_signal_source,
                  client_signal_detail,upi_txn_ref,payment_date,payment_time,payment_timestamp,
                  screenshot_id,screenshot_uploaded_at,confirmed_by,admin_note,generated_key_hash,
                  generated_key_hint,paid_at,key_generated_at,activated_at,expires_at,created_at,updated_at
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
              `).bind(
                orderId,
                requestId,
                deviceId,
                customerRef,
                plan.planId,
                plan.planName,
                plan.durationDays,
                plan.durationMinutes,
                plan.price,
                plan.price,
                currency,
                paymentMethod,
                upiCfg.upiId,
                upiCfg.receiverName || "",
                upiCfg.verificationStatus || "UNVERIFIED",
                uniqueRemark,
                payerNameReference,
                "UPI_ADMIN_CONFIRM",
                "PENDING",
                "Pending",
                "Pending",
                "NONE",
                "[]",
                "NONE",
                "",
                "",
                null,
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                expiresAt,
                now,
                now
              ),
              recordPurchaseAuditStmt(db, {
                orderId,
                actor: "PUBLIC",
                action: "ORDER_CREATED",
                reason: `Order created (${paymentMethod}, ${plan.planName}, ${currency} ${plan.price}, Remark: ${uniqueRemark})`,
                details: {
                  packageId: plan.planId,
                  amount: plan.price,
                  currency,
                  uniqueRemark,
                  recipientUpi: upiCfg.upiId,
                  recipientNameVerificationStatus: upiCfg.verificationStatus,
                  expiresAt
                },
                createdAt: now
              })
            ]);
            inserted = true;
            break;
          } catch (err) {
            if (!String(err?.message || "").toLowerCase().includes("unique")) {
              throw err;
            }
          }
        }
        if (!inserted) {
          return json({ error: "Could not allocate unique payment remark; please retry." }, 500);
        }

        const created = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
        return json({
          ok: true,
          ...formatPaymentOrder(created, false),
          upiUri,
          qrPayload: upiUri
        });
      }

      if (path === "/api/payments/upload" && request.method === "POST") {
        const rl = await checkPublicRateLimit(db, request, "public_screenshot_upload", 25, 60_000);
        if (!rl.allowed) {
          return json({ error: `Too many upload attempts. Retry in ${rl.retryAfterSec}s.` }, 429);
        }

        const contentType = String(request.headers.get("Content-Type") || "").toLowerCase();
        let orderId = "";
        let deviceId = "";
        let imageBytes = null;
        let clientOcrText = "";

        if (contentType.includes("multipart/form-data")) {
          let form;
          try {
            form = await request.formData();
          } catch {
            return json({ error: "Invalid multipart form data" }, 400);
          }
          if (form.get("imageUrl") || form.get("url") || form.get("screenshotUrl")) {
            return json({ error: "Image URLs are not accepted. Upload an actual JPG, PNG, or WebP screenshot file." }, 400);
          }
          orderId = str(form.get("orderId"), 100);
          deviceId = str(form.get("deviceId"), 160);
          clientOcrText = str(form.get("ocrText") || "", 4000);
          const file = form.get("screenshot") || form.get("file");
          if (!file || typeof file.arrayBuffer !== "function") {
            return json({ error: "Please attach a screenshot file (JPG, JPEG, PNG, or WebP)" }, 400);
          }
          if (file.size > MAX_SCREENSHOT_BYTES) {
            return json({ error: `Screenshot exceeds ${Math.round(MAX_SCREENSHOT_BYTES / 1024)} KB size limit` }, 400);
          }
          imageBytes = new Uint8Array(await file.arrayBuffer());
        } else {
          let b;
          try {
            b = await readBody(request);
          } catch {
            return json({ error: "Upload multipart/form-data with a screenshot file or JSON imageBase64" }, 400);
          }
          if (b.imageUrl || b.url || b.screenshotUrl) {
            return json({ error: "Image URLs are not accepted. Upload an actual JPG, PNG, or WebP screenshot file." }, 400);
          }
          orderId = str(b.orderId, 100);
          deviceId = str(b.deviceId, 160);
          clientOcrText = str(b.ocrText || "", 4000);
          if (!b.imageBase64) {
            return json({ error: "Screenshot file is required" }, 400);
          }
          try {
            imageBytes = base64ToBytes(b.imageBase64);
          } catch (e) {
            return json({ error: e.message || "Invalid screenshot payload" }, 400);
          }
        }

        if (!orderId || !deviceId) {
          return json({ error: "orderId and deviceId are required" }, 400);
        }

        const order = await db.prepare(`
          SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
          FROM payment_orders po
          LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
          WHERE po.id=? AND po.device_id=? AND COALESCE(po.deleted,0)=0
        `).bind(orderId, deviceId).first();
        if (!order) {
          return json({ error: "Order not found" }, 404);
        }

        if (order.generated_key_hash && order.generated_key_hint && order.payment_status === "Successful") {
          const replay = formatPaymentOrder(order, true);
          return json({
            ok: true,
            idempotentReplay: true,
            alreadyProcessed: true,
            ...replay,
            verificationBanner: "PAYMENT CONFIRMED",
            copyInstruction: "COPY KEY",
            bankVerified: replay.bankVerified
          });
        }

        if (order.screenshot_id) {
          return json({
            error: "A screenshot has already been uploaded for this order. Start a new order if needed.",
            ...formatPaymentOrder(order, false)
          }, 409);
        }

        if (order.payment_status === "Cancelled") {
          return json({
            error: "This order was cancelled. Please start a new order.",
            ...formatPaymentOrder(order, false)
          }, 409);
        }

        // Strictly enforce server-side 5-minute payment window
        const nowMs = Date.now();
        const now = new Date(nowMs).toISOString();
        const expiresMs = Date.parse(order.expires_at || "") || (Date.parse(order.created_at) + ORDER_WINDOW_MS);
        if (nowMs > expiresMs) {
          await db.batch([
            db.prepare(`
              UPDATE payment_orders
              SET payment_status='Expired',
                  verification_status='EXPIRED',
                  verification_result='EXPIRED',
                  verification_reasons=?,
                  updated_at=?
              WHERE id=? AND generated_key_hash=''
            `).bind(JSON.stringify(["Order payment window expired (5-minute limit)."]), now, orderId),
            recordPurchaseAuditStmt(db, {
              orderId,
              actor: "PUBLIC",
              action: "ORDER_EXPIRED_UPLOAD_REJECTED",
              reason: "Attempted screenshot upload after 5-minute payment window expired",
              createdAt: now
            })
          ]);
          const expiredRow = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
          return json({
            ok: false,
            error: "This order's 5-minute payment window has expired. Please start a new order.",
            ...formatPaymentOrder(expiredRow, false)
          }, 410);
        }

        // Validate real magic bytes, pixel dimensions & file size
        let imageInfo;
        try {
          imageInfo = inspectImageBytes(imageBytes);
        } catch (e) {
          return json({ error: e.message || "Invalid screenshot image" }, 400);
        }

        const fileSha256 = await sha256Bytes(imageBytes);
        const dupShotsRes = await db.prepare(
          "SELECT id, order_id FROM payment_screenshots WHERE sha256_hash=? AND order_id<>? ORDER BY uploaded_at DESC LIMIT 20"
        ).bind(fileSha256, orderId).all();
        const matchedScreenshotOrderIds = (dupShotsRes.results || []).map(r => r.order_id).filter(Boolean);
        const hasDupShotWarning = matchedScreenshotOrderIds.length > 0;

        const sysCfg = await getSystemSettings(db);
        const { analyzerSource, analyzerDiagnostic, analyzerError, modelUsed, parsed, forensics } = await analyzeScreenshotEvidence({
          env,
          order,
          bytes: imageBytes,
          imageInfo,
          clientOcrText: env?.ALLOW_CLIENT_OCR === "true" ? clientOcrText : "",
          workersAiModel: sysCfg.workers_ai_vision_model
        });

        const normUtr = normalizeUtr(parsed.utr || parsed.txnRef);
        const normTxnId = normalizeUtr(parsed.transactionId || parsed.txnRef || normUtr);
        const normTxnRef = normUtr || normTxnId;
        parsed.txnRef = normTxnRef;
        parsed.utr = normUtr;
        parsed.transactionId = normTxnId;

        const shotId = "SHOT-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
        const trackingId = order.payment_tracking_id || generatePaymentTrackingId();

        // Duplicate Transaction ID / UTR check (normalized across case, spaces & formatting)
        const dupCandidates = [...new Set([normUtr, normTxnId].filter(Boolean))];
        if (dupCandidates.length > 0) {
          let matchedRefId = "";
          for (const candidate of dupCandidates) {
            const dupUtr = await db.prepare(
              `SELECT id FROM payment_orders WHERE (${utrNormSql("upi_txn_ref")}=? OR ${utrNormSql("transaction_id")}=? OR ${utrNormSql("utr")}=?) AND id<>?`
            ).bind(candidate, candidate, candidate, orderId).first();
            const dupBalUtr = await db.prepare(
              `SELECT id FROM subadmin_balance_requests WHERE ${utrNormSql("utr_ref")}=? AND COALESCE(utr_ref,'')<>''`
            ).bind(candidate).first();
            if (dupUtr || dupBalUtr) {
              matchedRefId = dupUtr?.id || dupBalUtr?.id;
              break;
            }
          }
          if (matchedRefId) {
            const stored = await storeScreenshotBinary(env, { shotId, orderId, imageBytes, mimeType: imageInfo.mimeType });
            const objKey = stored.objectKey || `d1://payment_screenshots/${orderId}/${shotId}`;
            const reasonMsg = `Duplicate Transaction ID / UTR (${normTxnRef}) already used in ${matchedRefId}.`;
            await db.batch([
              db.prepare(`
                INSERT INTO payment_screenshots(
                  id,order_id,mime_type,byte_size,width,height,sha256_hash,storage_backend,object_key,image_data,ocr_text,extracted_json,uploaded_at
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
              `).bind(
                shotId, orderId, imageInfo.mimeType, imageInfo.byteSize, imageInfo.width, imageInfo.height,
                fileSha256, stored.storageBackend, stored.objectKey, stored.imageData,
                parsed.rawText, JSON.stringify({ analyzerSource, analyzerDiagnostic, parsed, forensics, duplicateScreenshotWarning: hasDupShotWarning, duplicateScreenshotOrders: matchedScreenshotOrderIds }), now
              ),
              db.prepare(`
                UPDATE payment_orders
                SET payment_status='Rejected',
                    verification_status='REJECTED',
                    verification_result='REJECTED',
                    verification_reasons=?,
                    duplicate_screenshot_warning=?,
                    duplicate_screenshot_refs=?,
                    screenshot_id=?,
                    screenshot_uploaded_at=?,
                    payment_tracking_id=?,
                    updated_at=?
                WHERE id=? AND generated_key_hash=''
              `).bind(
                JSON.stringify([reasonMsg]),
                hasDupShotWarning ? 1 : 0,
                JSON.stringify(matchedScreenshotOrderIds),
                shotId, now, trackingId, now, orderId
              ),
              upsertTrackingRecordStmt(db, {
                trackingId,
                orderId,
                userId: order.device_id,
                packageId: order.package_id,
                packageName: order.package_name_snapshot,
                expectedAmount: order.expected_amount || order.amount,
                currency: order.currency,
                recipientUpi: order.recipient_upi,
                uniqueRemark: order.unique_remark || "",
                screenshotObjectKey: objKey,
                screenshotSubmittedAt: now,
                verificationStatus: "REJECTED",
                verificationReason: reasonMsg,
                extractedTransactionId: normTxnId || "",
                extractedUtr: normUtr || "",
                extractedAmount: Number.isFinite(parsed.detectedAmount) ? parsed.detectedAmount : 0,
                extractedRemark: parsed.paymentRemark || "",
                now
              }),
              recordPurchaseAuditStmt(db, {
                orderId,
                actor: "SYSTEM",
                action: "DUPLICATE_UTR_REJECTED",
                reason: reasonMsg,
                details: { trackingId, txnRef: normTxnRef, transactionId: normTxnId, utr: normUtr, matchedOrderId: matchedRefId, duplicateScreenshotOrders: matchedScreenshotOrderIds },
                createdAt: now
              })
            ]);
            const updatedDup = await db.prepare(`
              SELECT po.*, ptr.verification_status AS tracking_verification_status, ptr.manual_review_note AS tracking_manual_review_note, ptr.screenshot_object_key AS tracking_screenshot_object_key
              FROM payment_orders po LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id WHERE po.id=?
            `).bind(orderId).first();
            return json({
              ok: false,
              error: reasonMsg,
              ...formatPaymentOrder(updatedDup, false)
            }, 409);
          }
        }

        const evalRes = evaluateVerificationChecks({
          order,
          parsed,
          forensics,
          nowMs,
          analyzerSource,
          analyzerDiagnostic,
          modelUsed,
          confidenceThreshold: sysCfg.ai_confidence_threshold,
          pastToleranceSec: sysCfg.payment_time_tolerance_sec
        });
        const dupWarningMsg = hasDupShotWarning
          ? `Duplicate screenshot warning: identical image file was also submitted on ${matchedScreenshotOrderIds.join(", ")}. Sent to manual review — confirm the actual transaction before approving.`
          : "";
        const effectiveApproved = evalRes.approved && !hasDupShotWarning;
        const effectiveHardRejection = evalRes.hardRejection;
        const effectiveResultCode = hasDupShotWarning && !effectiveHardRejection ? "REVIEW REQUIRED" : evalRes.resultCode;
        const effectiveReasons = hasDupShotWarning
          ? [dupWarningMsg, ...(evalRes.approved ? [] : evalRes.reasons)]
          : evalRes.reasons;
        const nextAiAnalysis = {
          ...(evalRes.aiAnalysis || {}),
          duplicateScreenshotWarning: hasDupShotWarning,
          duplicateScreenshotOrders: matchedScreenshotOrderIds
        };

        const stored = await storeScreenshotBinary(env, { shotId, orderId, imageBytes, mimeType: imageInfo.mimeType });
        const objKey = stored.objectKey || `d1://payment_screenshots/${orderId}/${shotId}`;
        const extractedSummary = {
          analyzerSource,
          analyzerDiagnostic,
          analyzerError,
          modelUsed,
          status: parsed.status,
          detectedAmount: parsed.detectedAmount,
          receiverUpi: parsed.receiverUpi,
          receiverName: parsed.receiverName || "",
          payerInfo: parsed.payerInfo,
          paymentRemark: parsed.paymentRemark || "",
          paymentApp: parsed.paymentApp || "",
          transactionId: normTxnId,
          utr: normUtr,
          txnRef: normTxnRef,
          parsedTime: parsed.parsedTime,
          forensics,
          duplicateScreenshotWarning: hasDupShotWarning,
          duplicateScreenshotOrders: matchedScreenshotOrderIds,
          timestampComparison: evalRes.timestampComparison,
          verificationConfidence: evalRes.verificationConfidence,
          manipulationScore: evalRes.manipulationScore
        };

        if (!effectiveApproved) {
          const nextPayStatus = effectiveHardRejection ? "Rejected" : "Pending Review";
          const nextVerifStatus = effectiveHardRejection ? "REJECTED" : "MANUAL_REVIEW";
          const stmts = [
            db.prepare(`
              INSERT INTO payment_screenshots(
                id,order_id,mime_type,byte_size,width,height,sha256_hash,storage_backend,object_key,image_data,ocr_text,extracted_json,uploaded_at
              ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
            `).bind(
              shotId, orderId, imageInfo.mimeType, imageInfo.byteSize, imageInfo.width, imageInfo.height,
              fileSha256, stored.storageBackend, stored.objectKey, stored.imageData,
              parsed.rawText, JSON.stringify(extractedSummary), now
            ),
            db.prepare(`
              UPDATE payment_orders
              SET payment_status=?,
                  verification_status=?,
                  verification_mode='AI_SCREENSHOT_CHECK',
                  verification_result=?,
                  verification_reasons=?,
                  verification_confidence=?,
                  manipulation_score=?,
                  duplicate_screenshot_warning=?,
                  duplicate_screenshot_refs=?,
                  ai_analysis_json=?,
                  payer_info=?,
                  upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
                  transaction_id=CASE WHEN ?<>'' THEN ? ELSE transaction_id END,
                  utr=CASE WHEN ?<>'' THEN ? ELSE utr END,
                  payment_date=?,
                  payment_time=?,
                  payment_timestamp=?,
                  screenshot_id=?,
                  screenshot_uploaded_at=?,
                  payment_tracking_id=?,
                  updated_at=?
              WHERE id=? AND generated_key_hash=''
            `).bind(
              nextPayStatus,
              nextVerifStatus,
              effectiveResultCode,
              JSON.stringify(effectiveReasons),
              evalRes.verificationConfidence,
              evalRes.manipulationScore,
              hasDupShotWarning ? 1 : 0,
              JSON.stringify(matchedScreenshotOrderIds),
              JSON.stringify(nextAiAnalysis),
              parsed.payerInfo || "",
              normTxnRef || "", normTxnRef || "",
              normTxnId || "", normTxnId || "",
              normUtr || "", normUtr || "",
              parsed.parsedTime?.dateLabel || "",
              parsed.parsedTime?.timeLabel || "",
              parsed.parsedTime?.iso || "",
              shotId,
              now,
              trackingId,
              now,
              orderId
            ),
            upsertTrackingRecordStmt(db, {
              trackingId,
              orderId,
              userId: order.device_id,
              packageId: order.package_id,
              packageName: order.package_name_snapshot,
              expectedAmount: order.expected_amount || order.amount,
              currency: order.currency,
              recipientUpi: order.recipient_upi,
              uniqueRemark: order.unique_remark || "",
              screenshotObjectKey: objKey,
              screenshotSubmittedAt: now,
              verificationStatus: nextVerifStatus,
              verificationReason: effectiveReasons.join(" "),
              extractedTransactionId: normTxnId || normTxnRef || "",
              extractedUtr: normUtr || normTxnRef || "",
              extractedAmount: Number.isFinite(parsed.detectedAmount) ? parsed.detectedAmount : 0,
              extractedRemark: parsed.paymentRemark || "",
              now
            }),
            recordPurchaseAuditStmt(db, {
              orderId,
              actor: "SYSTEM",
              action: effectiveResultCode === "REJECTED"
                ? "SCREENSHOT_REJECTED"
                : hasDupShotWarning
                  ? "DUPLICATE_SCREENSHOT_WARNING"
                  : analyzerSource.endsWith("_ERROR")
                    ? "AI_VISION_ERROR_QUEUED_MANUAL_REVIEW"
                    : "SCREENSHOT_PENDING_REVIEW",
              reason: effectiveReasons.join(" "),
              details: { ...extractedSummary, trackingId },
              createdAt: now
            })
          ];
          if (hasDupShotWarning) {
            stmts.push(
              recordAdminActivityStmt(db, {
                module: "PAYMENTS",
                action: "DUPLICATE_SCREENSHOT_WARNING",
                targetType: "ORDER",
                targetId: orderId,
                summary: `Duplicate image warning on order ${orderId} (matches ${matchedScreenshotOrderIds.join(", ")}); queued for manual review`,
                details: { matchedScreenshotOrderIds, txnRef: normTxnRef, trackingId },
                createdAt: now
              })
            );
          }
          if (analyzerSource.endsWith("_ERROR") || analyzerError) {
            stmts.push(
              recordAdminActivityStmt(db, {
                module: "PAYMENTS",
                action: analyzerError?.code || "AI_VISION_SERVICE_ERROR",
                targetType: "ORDER",
                targetId: orderId,
                summary: `AI screenshot verification error on order ${orderId}: ${analyzerDiagnostic || analyzerSource}`,
                details: { modelUsed, analyzerSource, analyzerError, trackingId },
                createdAt: now
              })
            );
          }
          await db.batch(stmts);

          const updatedFail = await db.prepare(`
            SELECT po.*, ptr.verification_status AS tracking_verification_status, ptr.manual_review_note AS tracking_manual_review_note, ptr.screenshot_object_key AS tracking_screenshot_object_key
            FROM payment_orders po LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id WHERE po.id=?
          `).bind(orderId).first();
          return json({
            ok: false,
            error: effectiveReasons[0] || "Screenshot verification requires manual review",
            ...formatPaymentOrder(updatedFail, false)
          }, 422);
        }

        // CRITICAL: Screenshot verification matching never settles 'Successful' or generates an activation key.
        // Only a cryptographically signed provider webhook or Main Admin final approval can confirm payment and issue 1 key.
        const matchedReasons = [
          ...evalRes.reasons,
          "Screenshot evidence matched order details; awaiting verified payment provider confirmation or Main Admin approval."
        ];
        await db.batch([
          db.prepare(`
            INSERT INTO payment_screenshots(
              id,order_id,mime_type,byte_size,width,height,sha256_hash,storage_backend,object_key,image_data,ocr_text,extracted_json,uploaded_at
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
          `).bind(
            shotId, orderId, imageInfo.mimeType, imageInfo.byteSize, imageInfo.width, imageInfo.height,
            fileSha256, stored.storageBackend, stored.objectKey, stored.imageData,
            parsed.rawText, JSON.stringify(extractedSummary), now
          ),
          db.prepare(`
            UPDATE payment_orders
            SET payment_status='Pending',
                verification_status='PENDING_PROVIDER_CONFIRMATION',
                verification_mode='AI_SCREENSHOT_MATCHED',
                verification_result='SCREENSHOT_MATCHED',
                verification_reasons=?,
                verification_confidence=?,
                manipulation_score=?,
                ai_analysis_json=?,
                payer_info=?,
                upi_txn_ref=?,
                transaction_id=?,
                utr=?,
                payment_date=?,
                payment_time=?,
                payment_timestamp=?,
                screenshot_id=?,
                screenshot_uploaded_at=?,
                payment_tracking_id=?,
                updated_at=?
            WHERE id=? AND generated_key_hash='' AND screenshot_id=''
          `).bind(
            JSON.stringify(matchedReasons),
            evalRes.verificationConfidence,
            evalRes.manipulationScore,
            JSON.stringify(evalRes.aiAnalysis || extractedSummary),
            parsed.payerInfo || "",
            normTxnRef,
            normTxnId || normTxnRef,
            normUtr || normTxnRef,
            parsed.parsedTime?.dateLabel || now.slice(0, 10),
            parsed.parsedTime?.timeLabel || now.slice(11, 16),
            parsed.parsedTime?.iso || now,
            shotId,
            now,
            trackingId,
            now,
            orderId
          ),
          upsertTrackingRecordStmt(db, {
            trackingId,
            orderId,
            userId: order.device_id,
            packageId: order.package_id,
            packageName: order.package_name_snapshot,
            expectedAmount: order.expected_amount || order.amount,
            currency: order.currency,
            recipientUpi: order.recipient_upi,
            uniqueRemark: order.unique_remark || "",
            screenshotObjectKey: objKey,
            screenshotSubmittedAt: now,
            verificationStatus: "PENDING_PROVIDER_CONFIRMATION",
            verificationReason: matchedReasons[0],
            extractedTransactionId: normTxnId || normTxnRef || "",
            extractedUtr: normUtr || normTxnRef || "",
            extractedAmount: Number.isFinite(parsed.detectedAmount) ? parsed.detectedAmount : 0,
            extractedRemark: parsed.paymentRemark || "",
            now
          }),
          recordPurchaseAuditStmt(db, {
            orderId,
            actor: "SYSTEM",
            action: "AI_SCREENSHOT_MATCHED",
            reason: matchedReasons[0],
            details: { ...extractedSummary, trackingId },
            createdAt: now
          }),
          recordAdminActivityStmt(db, {
            module: "PAYMENTS",
            action: "AI_SCREENSHOT_MATCHED",
            targetType: "ORDER",
            targetId: orderId,
            summary: `Screenshot matched order ${orderId} (${evalRes.verificationConfidence}% confidence; Tracking: ${trackingId}); queued for provider/admin confirmation (no key generated)`,
            createdAt: now
          })
        ]);

        const updatedMatched = await db.prepare(`
          SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
                 ptr.verification_status AS tracking_verification_status, ptr.manual_review_note AS tracking_manual_review_note, ptr.screenshot_object_key AS tracking_screenshot_object_key
          FROM payment_orders po
          LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
          LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
          WHERE po.id=?
        `).bind(orderId).first();
        return json({
          ok: true,
          awaitingProviderConfirmation: true,
          awaitingAdminConfirmation: true,
          ...formatPaymentOrder(updatedMatched, false),
          activationKey: null,
          verificationBanner: "SCREENSHOT MATCHED — AWAITING PROVIDER / ADMIN CONFIRMATION",
          copyInstruction: "",
          bankVerified: false
        });
      }

      if (path === "/api/payments/signal" && request.method === "POST") {
        let b;
        try {
          b = await readBody(request);
        } catch {
          return json({ error: "Invalid JSON request" }, 400);
        }

        const orderId = str(b.orderId, 100);
        const deviceId = str(b.deviceId, 160);
        const signal = str(b.signal, 40).toUpperCase();
        const source = str(b.source || "UPI_INTENT", 60);
        const detail = str(b.detail || "", 400);
        const upiTxnRef = normalizeUtr(b.upiTxnRef || "");

        if (!orderId || !deviceId || !PAYMENT_SIGNALS.has(signal)) {
          return json({ error: "Valid orderId, deviceId, and signal are required" }, 400);
        }

        const order = await db.prepare(
          "SELECT * FROM payment_orders WHERE id=? AND device_id=?"
        ).bind(orderId, deviceId).first();
        if (!order) {
          return json({ error: "Order not found" }, 404);
        }

        // If already confirmed by Main Admin, return authoritative confirmed state unchanged.
        if (order.payment_status === "Successful") {
          return json({
            ok: true,
            ...formatPaymentOrder(order, true),
            awaitingAdminConfirmation: false
          });
        }

        if (upiTxnRef) {
          const dupUtr = await db.prepare(
            `SELECT id FROM payment_orders WHERE ${utrNormSql("upi_txn_ref")}=? AND COALESCE(upi_txn_ref,'')<>'' AND id<>?`
          ).bind(upiTxnRef, orderId).first();
          if (dupUtr) {
            return json({ error: "Duplicate UPI transaction reference" }, 409);
          }
        }

        // CRITICAL: DETECTED_SUCCESS from phone UI / notification / intent MUST remain Pending
        // and MUST NEVER generate an activation key without Main Admin confirmation (or future gateway webhook).
        const nextStatus = (signal === "CANCELLED")
          ? "Cancelled"
          : (signal === "FAILED")
            ? "Failed"
            : "Pending";

        const now = nowISO();
        await db.prepare(`
          UPDATE payment_orders
          SET client_signal=?,
              client_signal_source=?,
              client_signal_detail=?,
              upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
              payment_status=?,
              updated_at=?
          WHERE id=? AND device_id=? AND payment_status<>'Successful'
        `).bind(
          signal,
          source,
          detail,
          upiTxnRef, upiTxnRef,
          nextStatus,
          now,
          orderId,
          deviceId
        ).run();

        const updated = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
        return json({
          ok: true,
          ...formatPaymentOrder(updated, false),
          awaitingAdminConfirmation: updated?.payment_status === "Pending"
        });
      }

      if (path === "/api/payments/status" && request.method === "GET") {
        const rl = await checkPublicRateLimit(db, request, "public_order_status", 120, 60_000);
        if (!rl.allowed) {
          return json({ error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
        }

        const orderId = str(url.searchParams.get("orderId"), 100);
        const deviceId = str(url.searchParams.get("deviceId"), 160);
        if (!orderId || !deviceId) {
          return json({ error: "orderId and deviceId are required" }, 400);
        }

        const order = await db.prepare(`
          SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
                 ptr.verification_status AS tracking_verification_status, ptr.manual_review_note AS tracking_manual_review_note, ptr.screenshot_object_key AS tracking_screenshot_object_key
          FROM payment_orders po
          LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
          LEFT JOIN payment_tracking_records ptr ON ptr.order_id = po.id
          WHERE po.id=? AND po.device_id=?
        `).bind(orderId, deviceId).first();
        if (!order) {
          return json({ error: "Order not found" }, 404);
        }

        const formatted = formatPaymentOrder(order, true);
        return json(
          {
            ok: true,
            ...formatted,
            awaitingAdminConfirmation: formatted.paymentStatus === "Pending" || formatted.paymentStatus === "Pending Review",
            copyInstruction: formatted.activationKey ? "COPY KEY" : ""
          },
          200,
          { "Cache-Control": "no-store" }
        );
      }

      if (path === "/api/payments/webhook" && request.method === "POST") {
        const webhookSecret = str(env?.PAYMENT_WEBHOOK_SECRET || "", 512);
        if (!webhookSecret) {
          return json({
            error: "PAYMENT_WEBHOOK_SECRET is not configured. Signed webhook verification is unavailable."
          }, 501);
        }

        const rawBody = await request.text();
        if (!rawBody) {
          return json({ error: "Empty webhook payload" }, 400);
        }

        const sigRaw = str(
          request.headers.get("x-webhook-signature") ||
          request.headers.get("x-razorpay-signature") ||
          request.headers.get("x-cf-signature") ||
          request.headers.get("x-signature") ||
          "",
          300
        );
        const sigHex = sigRaw.replace(/^sha256=/i, "").trim().toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(sigHex)) {
          return json({ error: "Missing or malformed webhook signature" }, 401);
        }

        const expectedSigBytes = await hmac(rawBody, webhookSecret);
        const expectedHex = [...expectedSigBytes].map(x => x.toString(16).padStart(2, "0")).join("");
        let sigDiff = sigHex.length ^ expectedHex.length;
        for (let i = 0; i < expectedHex.length; i++) {
          sigDiff |= sigHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
        }
        if (sigDiff !== 0) {
          return json({ error: "Invalid webhook signature" }, 401);
        }

        let payload;
        try {
          payload = JSON.parse(rawBody);
        } catch {
          return json({ error: "Invalid JSON webhook payload" }, 400);
        }

        const entity = payload?.payload?.payment?.entity || payload?.data?.payment || payload?.data || {};
        const payloadHash = await sha256(rawBody);
        const eventId = str(payload.eventId || payload.event_id || payload.id || entity.id || "", 120) || `evt_${payloadHash.slice(0, 24)}`;
        const eventType = str(payload.eventType || payload.event || payload.type || "PAYMENT_CAPTURED", 80).toUpperCase();
        let rawStatus = str(payload.status || entity.status || payload.payment_status || "", 40).toUpperCase();
        if (!rawStatus) {
          if (/CAPTURED|PAYMENT\.CAPTURED/.test(eventType)) rawStatus = "CAPTURED";
          else if (/SUCCEEDED|SUCCESS/.test(eventType)) rawStatus = "SUCCEEDED";
          else if (/PAID/.test(eventType)) rawStatus = "PAID";
          else if (/SETTLED/.test(eventType)) rawStatus = "SETTLED";
          else if (/COMPLETED/.test(eventType)) rawStatus = "COMPLETED";
        }
        const orderIdInput = str(payload.orderId || payload.order_id || entity.notes?.orderId || entity.order_id || "", 100);
        const remarkInput = normalizeRemark(payload.uniqueRemark || payload.remark || payload.tn || entity.notes?.uniqueRemark || entity.description || "");
        const txnIdInput = normalizeUtr(payload.transactionId || payload.transaction_id || entity.id || payload.cf_payment_id || "");
        const utrInput = normalizeUtr(payload.utr || entity.acquirer_data?.rrn || entity.bank_reference || payload.bank_reference || txnIdInput);
        const effectiveTxnId = txnIdInput || utrInput;
        const effectiveUtr = utrInput || txnIdInput;
        const providerRef = str(payload.providerReference || payload.provider_reference || entity.id || payload.payment_id || "", 120) || effectiveTxnId;
        const webhookCurrency = normalizeCurrency(payload.currency || entity.currency || "INR");
        const webhookAmount = payload.amount !== undefined
          ? Number(payload.amount)
          : (payload.amountPaise !== undefined ? Number(payload.amountPaise) / 100 : Number(entity.amount));

        const existingEvt = await db.prepare(
          "SELECT event_id, order_id, status FROM payment_webhook_events WHERE event_id=?"
        ).bind(eventId).first();
        if (existingEvt && existingEvt.status === "PROCESSED") {
          const settledOrder = existingEvt.order_id
            ? await db.prepare(`
                SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
                FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=?
              `).bind(existingEvt.order_id).first()
            : null;
          const settledFormatted = settledOrder ? formatPaymentOrder(settledOrder, true) : null;
          return json({
            ok: true,
            ...(settledFormatted || {}),
            idempotentReplay: true,
            eventId,
            orderId: existingEvt.order_id || "",
            activationKey: settledOrder?.generated_key_hint || null,
            purchase: settledFormatted
          });
        }

        const nowMs = Date.now();
        const now = new Date(nowMs).toISOString();
        const providerName = str(env.PAYMENT_GATEWAY_PROVIDER || payload.provider || "WEBHOOK", 40).toUpperCase();

        if (!["CAPTURED", "PAID", "SUCCESS", "SUCCEEDED", "SETTLED", "COMPLETED"].includes(rawStatus)) {
          await db.prepare(`
            INSERT OR IGNORE INTO payment_webhook_events(
              event_id, provider, order_id, transaction_id, utr, amount, payload_hash, status, created_at
            ) VALUES(?,?,?,?,?,?,?,?,?)
          `).bind(eventId, providerName, orderIdInput, effectiveTxnId, effectiveUtr, Number.isFinite(webhookAmount) ? Math.round(webhookAmount) : 0, payloadHash, `IGNORED_${rawStatus || "UNKNOWN"}`, now).run();
          return json({ ok: true, ignored: true, eventId, status: rawStatus });
        }

        let order = null;
        if (orderIdInput) {
          order = await db.prepare(`
            SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
            FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=? AND COALESCE(po.deleted,0)=0
          `).bind(orderIdInput).first();
        } else if (remarkInput) {
          order = await db.prepare(`
            SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
            FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.unique_remark=? AND COALESCE(po.deleted,0)=0
          `).bind(remarkInput).first();
        }
        if (!order) {
          return json({ error: "Matching payment order not found" }, 404);
        }

        if (order.unique_remark && remarkInput && normalizeRemark(order.unique_remark) !== remarkInput) {
          return json({ error: "Webhook payment remark does not match order unique_remark" }, 422);
        }

        if (order.generated_key_hash && order.generated_key_hint) {
          await db.prepare(`
            INSERT OR IGNORE INTO payment_webhook_events(
              event_id, provider, order_id, transaction_id, utr, amount, payload_hash, status, created_at
            ) VALUES(?,?,?,?,?,?,?,?,?)
          `).bind(eventId, providerName, order.id, effectiveTxnId, effectiveUtr, Number(order.expected_amount || order.amount || 0), payloadHash, "PROCESSED", now).run();
          return json({
            ok: true,
            idempotentReplay: true,
            eventId,
            activationKey: order.generated_key_hint,
            purchase: formatPaymentOrder(order, true)
          });
        }

        const expiresMs = Date.parse(order.expires_at || "") || (Date.parse(order.created_at) + ORDER_WINDOW_MS);
        if (nowMs > expiresMs) {
          await db.batch([
            db.prepare(`
              UPDATE payment_orders
              SET payment_status='Expired',
                  verification_status='EXPIRED',
                  verification_result='EXPIRED',
                  verification_reasons=?,
                  updated_at=?
              WHERE id=? AND generated_key_hash=''
            `).bind(JSON.stringify(["Webhook arrived after the 5-minute payment window expired."]), now, order.id),
            syncTrackingOnOrderUpdateStmt(db, {
              orderId: order.id,
              verificationStatus: "EXPIRED",
              verificationReason: "Webhook arrived after the 5-minute payment window expired.",
              now
            }),
            db.prepare(`
              INSERT OR IGNORE INTO payment_webhook_events(
                event_id, provider, order_id, transaction_id, utr, amount, payload_hash, status, created_at
              ) VALUES(?,?,?,?,?,?,?,?,?)
            `).bind(eventId, providerName, order.id, effectiveTxnId, effectiveUtr, Number.isFinite(webhookAmount) ? Math.round(webhookAmount) : 0, payloadHash, "REJECTED_EXPIRED", now),
            recordPurchaseAuditStmt(db, {
              orderId: order.id,
              actor: "WEBHOOK",
              action: "WEBHOOK_EXPIRED_REJECTED",
              reason: "Webhook received after order expiry window",
              details: { eventId, eventType, effectiveTxnId, effectiveUtr },
              createdAt: now
            })
          ]);
          return json({ error: "Order payment window expired", expired: true }, 410);
        }

        const expectedAmount = Number(order.expected_amount || order.amount || 0);
        if (!Number.isFinite(webhookAmount) || Math.abs(webhookAmount - expectedAmount) > 0.01) {
          await db.batch([
            db.prepare(`
              INSERT OR IGNORE INTO payment_webhook_events(
                event_id, provider, order_id, transaction_id, utr, amount, payload_hash, status, created_at
              ) VALUES(?,?,?,?,?,?,?,?,?)
            `).bind(eventId, providerName, order.id, effectiveTxnId, effectiveUtr, Number.isFinite(webhookAmount) ? Math.round(webhookAmount) : 0, payloadHash, "REJECTED_AMOUNT_MISMATCH", now),
            recordPurchaseAuditStmt(db, {
              orderId: order.id,
              actor: "WEBHOOK",
              action: "WEBHOOK_AMOUNT_MISMATCH",
              reason: `Webhook amount ${webhookAmount} did not match expected ${expectedAmount}`,
              details: { eventId, webhookAmount, expectedAmount },
              createdAt: now
            })
          ]);
          return json({ error: `Amount mismatch: expected ${expectedAmount}, got ${webhookAmount}` }, 422);
        }

        if (normalizeCurrency(order.currency) !== webhookCurrency) {
          return json({ error: `Currency mismatch: expected ${order.currency}, got ${webhookCurrency}` }, 422);
        }

        const dupChecks = [...new Set([effectiveTxnId, effectiveUtr].filter(Boolean))];
        for (const candidate of dupChecks) {
          const dupUtr = await db.prepare(
            `SELECT id FROM payment_orders WHERE (${utrNormSql("upi_txn_ref")}=? OR ${utrNormSql("transaction_id")}=? OR ${utrNormSql("utr")}=?) AND id<>?`
          ).bind(candidate, candidate, candidate, order.id).first();
          const dupBalUtr = await db.prepare(
            `SELECT id FROM subadmin_balance_requests WHERE ${utrNormSql("utr_ref")}=? AND COALESCE(utr_ref,'')<>''`
          ).bind(candidate).first();
          if (dupUtr || dupBalUtr) {
            return json({ error: `Duplicate transaction reference (${candidate}) already used on another order.` }, 409);
          }
        }

        const keyData = await prepareOrderActivationKey(order, nowMs, 1);
        const txRequestId = `order_webhook_${order.id}`;
        const orderForKey = { ...order, upi_txn_ref: effectiveUtr || effectiveTxnId };

        const batchResults = await db.batch([
          db.prepare(`
            UPDATE payment_orders
            SET payment_status='Successful',
                verification_status='VERIFIED',
                verification_mode='GATEWAY_WEBHOOK',
                verification_result='VERIFIED',
                verification_reasons=?,
                upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
                transaction_id=CASE WHEN ?<>'' THEN ? ELSE transaction_id END,
                utr=CASE WHEN ?<>'' THEN ? ELSE utr END,
                provider_reference=?,
                confirmed_by='GATEWAY_WEBHOOK',
                activation_key_id=?,
                generated_key_hash=?,
                generated_key_hint=?,
                verified_at=?,
                paid_at=?,
                key_generated_at=?,
                updated_at=?
            WHERE id=? AND generated_key_hash=''
          `).bind(
            JSON.stringify([`Payment confirmed via signed ${providerName} webhook (${eventId}).`]),
            effectiveUtr || effectiveTxnId, effectiveUtr || effectiveTxnId,
            effectiveTxnId, effectiveTxnId,
            effectiveUtr, effectiveUtr,
            providerRef,
            keyData.keyHash,
            keyData.keyHash,
            keyData.key,
            now,
            now,
            now,
            now,
            order.id
          ),
          ...buildOrderKeyIssueStmts(db, {
            order: orderForKey,
            keyData,
            now,
            actorType: "SYSTEM",
            actorId: "PAYMENT_WEBHOOK",
            actionType: "CUSTOMER_GATEWAY_WEBHOOK_PURCHASE",
            txRequestId,
            note: `Signed Webhook Verified UPI Purchase (${providerName}, Order ${order.id}, UTR: ${effectiveUtr || effectiveTxnId})`
          }),
          db.prepare(`
            INSERT OR IGNORE INTO payment_webhook_events(
              event_id, provider, order_id, transaction_id, utr, amount, payload_hash, status, created_at
            ) VALUES(?,?,?,?,?,?,?,?,?)
          `).bind(eventId, providerName, order.id, effectiveTxnId, effectiveUtr, expectedAmount, payloadHash, "PROCESSED", now),
          recordPurchaseAuditStmt(db, {
            orderId: order.id,
            keyHash: keyData.keyHash,
            keyHint: keyData.key,
            actor: "GATEWAY_WEBHOOK",
            action: "WEBHOOK_VERIFIED_AND_KEY_ISSUED",
            reason: `Signed ${providerName} webhook confirmed exact payment ${webhookCurrency} ${expectedAmount}`,
            details: { eventId, eventType, effectiveTxnId, effectiveUtr, providerRef },
            createdAt: now
          }),
          recordAdminActivityStmt(db, {
            module: "PAYMENTS",
            action: "WEBHOOK_PAYMENT_VERIFIED",
            targetType: "ORDER",
            targetId: order.id,
            summary: `Webhook verified order ${order.id} (${webhookCurrency} ${expectedAmount}) and generated ACTIVE key ${keyData.key}`,
            details: { eventId, providerName, effectiveTxnId, effectiveUtr },
            createdAt: now
          }),
          syncTrackingOnOrderUpdateStmt(db, {
            orderId: order.id,
            verificationStatus: "ACTIVATION_KEY_GENERATED",
            verificationReason: `Payment confirmed via signed ${providerName} webhook (${eventId}).`,
            extractedTransactionId: effectiveTxnId,
            extractedUtr: effectiveUtr,
            providerReference: providerRef,
            activationKeyId: keyData.keyHash,
            activationKeyGeneratedAt: now,
            now
          })
        ]);

        if (!(batchResults[0]?.meta?.changes > 0)) {
          const latest = await db.prepare(`
            SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
                   ptr.verification_status AS tracking_verification_status, ptr.manual_review_note AS tracking_manual_review_note
            FROM payment_orders po
            LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
            LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
            WHERE po.id=?
          `).bind(order.id).first();
          const formattedLatest = formatPaymentOrder(latest, true);
          return json({
            ok: true,
            ...(formattedLatest || {}),
            idempotentReplay: true,
            eventId,
            activationKey: latest?.generated_key_hint || null,
            purchase: formattedLatest
          });
        }

        const updatedOk = await db.prepare(`
          SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at,
                 ptr.verification_status AS tracking_verification_status, ptr.manual_review_note AS tracking_manual_review_note
          FROM payment_orders po
          LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
          LEFT JOIN payment_tracking_records ptr ON ptr.order_id=po.id
          WHERE po.id=?
        `).bind(order.id).first();
        const formattedOk = formatPaymentOrder(updatedOk, true);
        return json({
          ok: true,
          ...(formattedOk || {}),
          eventId,
          bankVerified: true,
          activationKey: keyData.key,
          purchase: formattedOk
        });
      }

      // ==========================================
      // LICENSE ACTIVATION AND ONLINE VERIFICATION
      // ==========================================

      if (path === "/api/activate" && request.method === "POST") {
        let b;
        try {
          b = await readBody(request);
        } catch {
          return json({ ok: false, status: "ERROR", error: "Invalid JSON request" }, 400);
        }

        const key = str(b.key, 300);
        const device = str(b.deviceId, 160);

        if (!key || !device) {
          return json({ ok: false, status: "ERROR", error: "Activation key and deviceId are required" }, 400);
        }

        const master = !!env.MASTER_KEY && key === env.MASTER_KEY;
        const hash = master ? "MASTER" : await sha256(key);
        const now = nowISO();

        // Automatically transition expired keys to EXPIRED and delete ONLY expired/revoked device rows.
        await cleanupExpiredDeviceRegistries(db, now);

        let expiresAt = null;
        let limit = 99999;
        let durationDays = 0;
        let durationMinutes = 0;
        let paidAmount = 0;
        let activatedAt = now;
        let keyStatus = "ACTIVE";

        if (!master) {
          const k = await db.prepare(
            "SELECT expires_at,revoked,COALESCE(disabled,0) AS disabled,max_devices,duration_days,duration_minutes,paid_amount,activated_at,status FROM activation_keys WHERE key_hash=? AND COALESCE(deleted,0)=0"
          ).bind(hash).first();

          if (!k) {
            return json({ ok: false, status: "INVALID", error: "Invalid activation key" }, 403);
          }

          if (Number(k.revoked) === 1) {
            return json({ ok: false, status: "REVOKED", error: "Activation key has been revoked" }, 403);
          }

          if (Number(k.disabled) === 1 || k.status === "DISABLED") {
            return json({ ok: false, status: "DISABLED", error: "Activation key is disabled" }, 403);
          }

          const expiryTime = Date.parse(k.expires_at);
          if (!Number.isFinite(expiryTime)) {
            return json({ ok: false, status: "ERROR", error: "Invalid license expiry data" }, 500);
          }

          if (expiryTime <= Date.now()) {
            await db.batch([
              db.prepare("UPDATE activation_keys SET status='EXPIRED' WHERE key_hash=? AND revoked=0").bind(hash),
              db.prepare("DELETE FROM devices WHERE key_hash=?").bind(hash)
            ]);
            return json({ ok: false, status: "EXPIRED", error: "Activation key expired" }, 403);
          }

          expiresAt = k.expires_at;
          limit = Math.max(1, Number(k.max_devices) || 1);
          durationDays = Number(k.duration_days || 0);
          durationMinutes = Number(k.duration_minutes || 0);
          paidAmount = Number(k.paid_amount || 0);
          activatedAt = k.activated_at || now;
          keyStatus = k.status === "PROVISIONAL" ? "PROVISIONAL" : "ACTIVE";
        }

        // Multiple keys are allowed on the same device: check binding ONLY for (device, hash).
        const existing = await db.prepare(
          "SELECT key_hash, created_at FROM devices WHERE device_id=? AND key_hash=?"
        ).bind(device, hash).first();

        if (!existing && !master) {
          const count = await db.prepare(
            "SELECT COUNT(*) AS n FROM devices WHERE key_hash=?"
          ).bind(hash).first();

          if (Number(count?.n || 0) >= limit) {
            return json({ ok: false, status: "DEVICE_LIMIT", error: "Device limit reached" }, 403);
          }
        }

        const deviceName = str(b.deviceName || b.device_name, 120);
        const deviceModel = str(b.deviceModel || b.device_model || b.model, 120);
        const osVersion = str(b.osVersion || b.os_version || b.os, 120);
        const appVersion = str(b.appVersion || b.app_version, 80);

        const stmts = [
          db.prepare(`
            INSERT INTO devices(device_id,key_hash,last_seen,created_at,device_name,device_model,os_version,app_version)
            VALUES(?,?,?,?,?,?,?,?)
            ON CONFLICT(device_id,key_hash) DO UPDATE SET
              last_seen=excluded.last_seen,
              device_name=CASE WHEN excluded.device_name<>'' THEN excluded.device_name ELSE devices.device_name END,
              device_model=CASE WHEN excluded.device_model<>'' THEN excluded.device_model ELSE devices.device_model END,
              os_version=CASE WHEN excluded.os_version<>'' THEN excluded.os_version ELSE devices.os_version END,
              app_version=CASE WHEN excluded.app_version<>'' THEN excluded.app_version ELSE devices.app_version END
          `).bind(device, hash, now, now, deviceName, deviceModel, osVersion, appVersion)
        ];

        if (!master) {
          stmts.push(
            db.prepare(`
              UPDATE activation_keys
              SET status=CASE WHEN status='PROVISIONAL' THEN 'PROVISIONAL' ELSE 'ACTIVE' END,
                  activated_at=CASE WHEN activated_at='' THEN ? ELSE activated_at END
              WHERE key_hash=?
            `).bind(now, hash),
            db.prepare(`
              UPDATE payment_orders
              SET activation_status='Activated',
                  activated_at=CASE WHEN activated_at='' THEN ? ELSE activated_at END,
                  updated_at=?
              WHERE generated_key_hash=? AND payment_status IN ('Successful','Provisional')
            `).bind(now, now, hash)
          );
        }

        await db.batch(stmts);

        const check = await db.prepare(
          "SELECT key_hash FROM devices WHERE device_id=? AND key_hash=?"
        ).bind(device, hash).first();

        if (!check) {
          return json({ ok: false, status: "ERROR", error: "Device registration failed; retry" }, 409);
        }

        return json({
          ok: true,
          status: "VALID",
          keyStatus,
          active: true,
          expiresAt,
          activatedAt,
          durationDays,
          durationMinutes,
          paidAmount,
          licenseType: master ? "MASTER" : "STANDARD",
          deviceLimit: limit
        });
      }

      if (path.startsWith("/api/admin/")) {
        return await adminRoutes(request, env, db, path);
      }

      if (path.startsWith("/api/subadmin/")) {
        return await subRoutes(request, env, db, path);
      }

      return json({ error: "Not found" }, 404);

    } catch (error) {
      return json({
        ok: false,
        status: "ERROR",
        error: "Server error",
        detail: String(error?.message || error)
      }, 500);
    }
  }
};