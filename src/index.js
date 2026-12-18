const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

const enc = new TextEncoder();

const OWNER_UPI_ID = "9339310095@ybl";
const OWNER_UPI_NAME = "Ultra Loader";
const PAYMENT_METHODS = new Set(["PHONEPE", "GPAY", "PAYTM", "BHIM", "UPI_OTHER", "QR_OTHER_PHONE"]);
const VALID_CURRENCIES = new Set(["INR", "USD"]);
const PAYMENT_SIGNALS = new Set(["DETECTED_SUCCESS", "PENDING", "CANCELLED", "FAILED"]);
const ORDER_WINDOW_MS = 5 * 60 * 1000;
const MAX_SCREENSHOT_BYTES = 750 * 1024;
const MIN_SCREENSHOT_BYTES = 32;
const MIN_SCREENSHOT_DIM = 150;
const MAX_SCREENSHOT_DIM = 6000;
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

async function cleanupExpiredDeviceRegistries(db, now = nowISO()) {
  const results = await db.batch([
    db.prepare(`
      UPDATE activation_keys
      SET status = 'EXPIRED'
      WHERE revoked = 0 AND expires_at <= ? AND status <> 'EXPIRED'
    `).bind(now),

    db.prepare(`
      UPDATE activation_keys
      SET status = 'REVOKED'
      WHERE revoked = 1 AND status <> 'REVOKED'
    `),

    db.prepare(`
      DELETE FROM devices
      WHERE key_hash IN (
        SELECT key_hash
        FROM activation_keys
        WHERE expires_at <= ? OR revoked = 1
      )
    `).bind(now)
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
  await ensureColumn(db, "activation_keys", "status", "TEXT NOT NULL DEFAULT 'ACTIVE'");
  await ensureColumn(db, "activation_keys", "activated_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "activation_keys", "last_reset_at", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`CREATE TABLE IF NOT EXISTS pricing_plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    duration_days INTEGER NOT NULL,
    duration_minutes INTEGER NOT NULL,
    price INTEGER NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'INR',
    deleted INTEGER NOT NULL DEFAULT 0,
    is_default INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "pricing_plans", "description", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "pricing_plans", "currency", "TEXT NOT NULL DEFAULT 'INR'");
  await ensureColumn(db, "pricing_plans", "deleted", "INTEGER NOT NULL DEFAULT 0");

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
    recipient_upi TEXT NOT NULL DEFAULT '9339310095@ybl',
    verification_mode TEXT NOT NULL DEFAULT 'UPI_ADMIN_CONFIRM',
    payment_status TEXT NOT NULL DEFAULT 'Pending',
    activation_status TEXT NOT NULL DEFAULT 'Pending',
    verification_result TEXT NOT NULL DEFAULT 'NONE',
    verification_reasons TEXT NOT NULL DEFAULT '',
    client_signal TEXT NOT NULL DEFAULT 'NONE',
    client_signal_source TEXT NOT NULL DEFAULT '',
    client_signal_detail TEXT NOT NULL DEFAULT '',
    upi_txn_ref TEXT,
    payment_date TEXT NOT NULL DEFAULT '',
    payment_time TEXT NOT NULL DEFAULT '',
    payment_timestamp TEXT NOT NULL DEFAULT '',
    screenshot_id TEXT NOT NULL DEFAULT '',
    screenshot_uploaded_at TEXT NOT NULL DEFAULT '',
    confirmed_by TEXT NOT NULL DEFAULT '',
    admin_note TEXT NOT NULL DEFAULT '',
    generated_key_hash TEXT NOT NULL DEFAULT '',
    generated_key_hint TEXT NOT NULL DEFAULT '',
    paid_at TEXT NOT NULL DEFAULT '',
    key_generated_at TEXT NOT NULL DEFAULT '',
    activated_at TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await ensureColumn(db, "payment_orders", "verification_result", "TEXT NOT NULL DEFAULT 'NONE'");
  await ensureColumn(db, "payment_orders", "verification_reasons", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "payment_date", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "payment_time", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "payment_timestamp", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "screenshot_id", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "screenshot_uploaded_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "payment_orders", "expires_at", "TEXT NOT NULL DEFAULT ''");

  await db.prepare(`CREATE TABLE IF NOT EXISTS payment_screenshots (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    sha256_hash TEXT NOT NULL UNIQUE,
    image_data TEXT NOT NULL,
    ocr_text TEXT NOT NULL DEFAULT '',
    extracted_json TEXT NOT NULL DEFAULT '{}',
    uploaded_at TEXT NOT NULL
  )`).run();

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
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_key ON devices(key_hash)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_device ON devices(device_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_devices_last_seen ON devices(last_seen)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_wallet_sub ON wallet_transactions(subadmin_id,created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_key_tx_key ON key_transactions(key_hash,created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_key_tx_owner ON key_transactions(owner_id,created_at)").run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_tx ON payment_orders(upi_txn_ref) WHERE upi_txn_ref IS NOT NULL AND upi_txn_ref <> ''").run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_key ON payment_orders(generated_key_hash) WHERE generated_key_hash IS NOT NULL AND generated_key_hash <> ''").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_orders_device ON payment_orders(device_id, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_orders_status ON payment_orders(payment_status, activation_status, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_payment_screenshots_order ON payment_screenshots(order_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_purchase_audit_order ON purchase_audit_logs(order_id, created_at)").run();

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

async function sha256Bytes(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)]
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");
}

function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const clean = String(b64 || "").replace(/^data:image\/[a-z0-9+.-]+;base64,/i, "").replace(/\s+/g, "");
  if (!clean || !/^[A-Za-z0-9+/=]+$/.test(clean)) {
    throw new Error("Invalid base64 image payload");
  }
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function inspectImageBytes(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new Error("Invalid image buffer");
  }
  if (bytes.length < MIN_SCREENSHOT_BYTES) {
    throw new Error("Uploaded screenshot is empty or corrupted");
  }
  if (bytes.length > MAX_SCREENSHOT_BYTES) {
    throw new Error(`Screenshot exceeds ${Math.round(MAX_SCREENSHOT_BYTES / 1024)} KB limit`);
  }

  let mimeType = "";
  let width = 0;
  let height = 0;

  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A + IHDR
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
    bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A &&
    bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52
  ) {
    mimeType = "image/png";
    width = (bytes[16] << 24 | bytes[17] << 16 | bytes[18] << 8 | bytes[19]) >>> 0;
    height = (bytes[20] << 24 | bytes[21] << 16 | bytes[22] << 8 | bytes[23]) >>> 0;
  } else if (bytes.length >= 16 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
    // JPEG SOF marker scan
    mimeType = "image/jpeg";
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xFF) {
        offset++;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xFF) offset++;
      if (offset >= bytes.length) break;
      const marker = bytes[offset++];
      if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
        continue;
      }
      if (offset + 1 >= bytes.length) break;
      const segLen = (bytes[offset] << 8) | bytes[offset + 1];
      if (segLen < 2 || offset + segLen > bytes.length) break;
      if (
        (marker >= 0xC0 && marker <= 0xCF) &&
        marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC &&
        segLen >= 7
      ) {
        height = (bytes[offset + 3] << 8) | bytes[offset + 4];
        width = (bytes[offset + 5] << 8) | bytes[offset + 6];
        break;
      }
      offset += segLen;
    }
  } else if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    // WebP RIFF....WEBP
    mimeType = "image/webp";
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8X" && bytes.length >= 30) {
      width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    } else if (chunk === "VP8 " && bytes.length >= 30 && bytes[23] === 0x9D && bytes[24] === 0x01 && bytes[25] === 0x2A) {
      width = (bytes[26] | (bytes[27] << 8)) & 0x3FFF;
      height = (bytes[28] | (bytes[29] << 8)) & 0x3FFF;
    } else if (chunk === "VP8L" && bytes.length >= 25 && bytes[20] === 0x2F) {
      const b0 = bytes[21], b1 = bytes[22], b2 = bytes[23], b3 = bytes[24];
      width = 1 + (b0 | ((b1 & 0x3F) << 8));
      height = 1 + (((b1 & 0xC0) >> 6) | (b2 << 2) | ((b3 & 0x0F) << 10));
    }
  }

  if (!mimeType) {
    throw new Error("Unsupported file format. Only valid JPG, JPEG, PNG, or WebP screenshots are accepted.");
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < MIN_SCREENSHOT_DIM || height < MIN_SCREENSHOT_DIM ||
      width > MAX_SCREENSHOT_DIM || height > MAX_SCREENSHOT_DIM) {
    throw new Error(`Invalid screenshot dimensions (${width}x${height}). Must be between ${MIN_SCREENSHOT_DIM}x${MIN_SCREENSHOT_DIM} and ${MAX_SCREENSHOT_DIM}x${MAX_SCREENSHOT_DIM} px.`);
  }

  return { mimeType, byteSize: bytes.length, width, height };
}

function extractPngTextChunks(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 33 ||
      bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4E || bytes[3] !== 0x47) {
    return "";
  }
  const dec = new TextDecoder("utf-8", { fatal: false });
  const parts = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const len = ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > bytes.length) break;
    if (type === "tEXt" || type === "iTXt") {
      const slice = bytes.subarray(dataStart, dataEnd);
      parts.push(dec.decode(slice).replace(/\u0000+/g, ": ").trim());
    }
    if (type === "IEND") break;
    offset = dataEnd + 4;
  }
  return parts.join("\n").trim();
}

function parsePaymentTimestampFromStrings(text, explicitDate = "", explicitTime = "", explicitIso = "") {
  const combined = [explicitIso, explicitDate && explicitTime ? `${explicitDate} ${explicitTime}` : "", explicitDate, text].filter(Boolean).join("\n");

  if (explicitIso) {
    const ms = Date.parse(explicitIso);
    if (Number.isFinite(ms)) {
      return { ms, iso: new Date(ms).toISOString(), dateLabel: explicitDate || new Date(ms).toISOString().slice(0, 10), timeLabel: explicitTime || new Date(ms).toISOString().slice(11, 16) };
    }
  }

  // Match ISO datetime in text: 2026-12-17T16:48:00Z or 2026-12-17 16:48:00
  const isoMatch = combined.match(/\b(20\d{2}-\d{2}-\d{2})[T\s](\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/i);
  if (isoMatch) {
    const candidate = isoMatch[0].includes("T") ? isoMatch[0] : `${isoMatch[1]}T${isoMatch[2]}${/(?:Z|[+-]\d)/i.test(isoMatch[2]) ? "" : "Z"}`;
    const ms = Date.parse(candidate);
    if (Number.isFinite(ms)) {
      return { ms, iso: new Date(ms).toISOString(), dateLabel: isoMatch[1], timeLabel: isoMatch[2] };
    }
  }

  // Match common Indian UPI formats: "17 Dec 2026, 04:48 PM" or "17 Dec 2026 at 16:48" or "17/12/2026 04:48 PM"
  const monthMap = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const namedMonth = combined.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(20\d{2})(?:[\s,]+at|\s*,|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?\b/i);
  if (namedMonth) {
    const day = Number(namedMonth[1]);
    const month = monthMap[namedMonth[2].slice(0, 3).toLowerCase()];
    const year = Number(namedMonth[3]);
    let hour = Number(namedMonth[4]);
    const min = Number(namedMonth[5]);
    const sec = Number(namedMonth[6] || 0);
    const ampm = (namedMonth[7] || "").toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
    // Interpret naive IST (+05:30) or UTC cleanly when comparing against order window if tz unspecified
    const utcMs = Date.UTC(year, month, day, hour, min, sec);
    const istMs = utcMs - 330 * 60000;
    return {
      ms: utcMs,
      altIstMs: istMs,
      iso: new Date(utcMs).toISOString(),
      dateLabel: `${day} ${namedMonth[2]} ${year}`,
      timeLabel: `${String(namedMonth[4]).padStart(2, "0")}:${namedMonth[5]}${ampm ? " " + ampm : ""}`
    };
  }

  const slashDate = combined.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?\b/i);
  if (slashDate) {
    const day = Number(slashDate[1]);
    const month = Number(slashDate[2]) - 1;
    const year = Number(slashDate[3]);
    let hour = Number(slashDate[4]);
    const min = Number(slashDate[5]);
    const sec = Number(slashDate[6] || 0);
    const ampm = (slashDate[7] || "").toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
    const utcMs = Date.UTC(year, month, day, hour, min, sec);
    const istMs = utcMs - 330 * 60000;
    return {
      ms: utcMs,
      altIstMs: istMs,
      iso: new Date(utcMs).toISOString(),
      dateLabel: `${slashDate[1]}/${slashDate[2]}/${slashDate[3]}`,
      timeLabel: `${String(slashDate[4]).padStart(2, "0")}:${slashDate[5]}${ampm ? " " + ampm : ""}`
    };
  }

  return null;
}

function parseUpiReceiptText(rawText, structured = {}, orderId = "") {
  const text = String(rawText || "");
  const lower = text.toLowerCase();

  let status = str(structured.status || "", 40).toUpperCase();
  if (!status) {
    if (/\b(failed|declined|rejected|cancelled|canceled|unsuccessful|error|pending|processing|in\s+progress)\b/i.test(text)) {
      const m = text.match(/\b(failed|declined|rejected|cancelled|canceled|unsuccessful|pending|processing)\b/i);
      status = (m ? m[1] : "FAILED").toUpperCase();
    } else if (/\b(payment\s+successful|transaction\s+successful|paid\s+successfully|completed|success|successful|money\s+sent)\b/i.test(text)) {
      status = "SUCCESS";
    }
  } else if (["COMPLETED", "SUCCESSFUL", "PAID"].includes(status)) {
    status = "SUCCESS";
  }

  let detectedAmount = structured.amount !== undefined && structured.amount !== null && structured.amount !== ""
    ? Number(structured.amount)
    : NaN;
  const amountCandidates = [];
  if (Number.isFinite(detectedAmount)) amountCandidates.push(detectedAmount);
  const amtRegex = /(?:₹|rs\.?|inr|\$|usd|amount\s*[:\-]?\s*(?:₹|rs\.?|inr|\$)?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
  let m;
  while ((m = amtRegex.exec(text)) !== null) {
    const val = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(val)) amountCandidates.push(val);
  }
  if (!Number.isFinite(detectedAmount) && amountCandidates.length > 0) {
    detectedAmount = amountCandidates[0];
  }

  const upiMatches = text.match(/[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}/g) || [];
  const normalizedUpis = [...new Set(upiMatches.map(u => u.toLowerCase()))];
  const receiverUpi = str(structured.receiverUpi || "", 120).toLowerCase()
    || (normalizedUpis.includes(OWNER_UPI_ID.toLowerCase()) ? OWNER_UPI_ID.toLowerCase() : (normalizedUpis[0] || ""));

  let txnRef = str(structured.txnRef || structured.upiTxnRef || structured.utr || "", 80);
  if (!txnRef) {
    const utrMatch = text.match(/(?:utr|upi\s*(?:transaction\s*)?(?:ref(?:erence)?|id)|transaction\s*id|txn\s*(?:id|ref)|ref(?:erence)?\s*(?:no|id|#))\s*[:\-]?\s*([A-Za-z0-9]{8,35})/i)
      || text.match(/\b([T][0-9]{12,28})\b/)
      || text.match(/\b([0-9]{12})\b/);
    if (utrMatch && utrMatch[1] && utrMatch[1] !== orderId) {
      txnRef = utrMatch[1];
    }
  }

  const parsedTime = parsePaymentTimestampFromStrings(
    text,
    str(structured.paymentDate || "", 60),
    str(structured.paymentTime || "", 40),
    str(structured.paymentTimestamp || "", 80)
  );

  return {
    status,
    detectedAmount,
    amountCandidates,
    receiverUpi,
    normalizedUpis,
    txnRef,
    parsedTime,
    rawText: str(text, 4000)
  };
}

async function analyzeScreenshotEvidence({ env, order, bytes, imageInfo, clientOcrText }) {
  let analyzerSource = "NONE";
  let rawText = "";
  let structured = {};

  // 1. Optional test/custom analyzer binding
  if (typeof env?.SCREENSHOT_ANALYZER === "function") {
    analyzerSource = "CUSTOM_ANALYZER";
    const res = await env.SCREENSHOT_ANALYZER({ bytes, imageInfo, order });
    if (typeof res === "string") {
      rawText = res;
    } else if (res && typeof res === "object") {
      rawText = String(res.rawText || res.text || "");
      structured = res;
    }
  } else if (env?.AI && typeof env.AI.run === "function") {
    // 2. Optional Cloudflare Workers AI vision model (no paid external APIs)
    try {
      analyzerSource = "WORKERS_AI";
      const aiRes = await env.AI.run("@cf/meta/llama-3.2-11b-vision-instruct", {
        prompt: "Extract exact payment status, amount, receiver UPI ID, UTR/Transaction ID, and payment date/time from this UPI screenshot as JSON: {status, amount, receiverUpi, txnRef, paymentDate, paymentTime, rawText}.",
        image: [...bytes]
      });
      const responseText = String(aiRes?.response || aiRes?.description || "");
      rawText = responseText;
      try {
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) structured = JSON.parse(jsonMatch[0]);
      } catch {}
    } catch {
      analyzerSource = "WORKERS_AI_FALLBACK";
    }
  }

  // 3. Optional embedded PNG text chunk fallback (only when explicitly enabled; never trusted by default)
  if (!rawText && env?.ALLOW_PNG_TEXT_CHUNKS === "true" && imageInfo.mimeType === "image/png") {
    const chunkText = extractPngTextChunks(bytes);
    if (chunkText) {
      analyzerSource = "PNG_TEXT_CHUNK";
      rawText = chunkText;
    }
  }

  // 4. Optional browser OCR text (disabled by default; never trusted unless explicitly enabled)
  if (!rawText && clientOcrText) {
    analyzerSource = "CLIENT_OCR";
    rawText = String(clientOcrText);
  }

  const parsed = parseUpiReceiptText(rawText, structured, order.id);
  return { analyzerSource, parsed };
}

function evaluateVerificationChecks({ order, parsed, nowMs }) {
  const reasons = [];
  let hardRejection = false;

  if (!parsed.rawText && !parsed.status && !parsed.txnRef && !Number.isFinite(parsed.detectedAmount)) {
    return {
      approved: false,
      hardRejection: false,
      resultCode: "PENDING_REVIEW",
      reasons: ["Automatic reader could not read receipt fields from this screenshot. Order queued for Main Admin manual verification."]
    };
  }

  // 1. Payment status must clearly show Success / Completed
  if (!parsed.status || !["SUCCESS", "SUCCESSFUL", "COMPLETED", "PAID"].includes(parsed.status)) {
    if (["FAILED", "DECLINED", "REJECTED", "CANCELLED", "CANCELED", "UNSUCCESSFUL"].includes(parsed.status)) {
      hardRejection = true;
      reasons.push(`Payment status shows ${parsed.status} instead of Success/Completed.`);
    } else {
      reasons.push(`Payment status could not be confirmed as Success/Completed (detected: ${parsed.status || "MISSING"}).`);
    }
  }

  // 2. Payment amount must match selected server package price
  const expectedAmount = Number(order.amount);
  const exactMatch = parsed.amountCandidates.some(v => Math.abs(v - expectedAmount) <= 0.01);
  if (!Number.isFinite(parsed.detectedAmount) || !exactMatch) {
    if (Number.isFinite(parsed.detectedAmount)) hardRejection = true;
    reasons.push(`Amount mismatch: expected ${order.currency} ${expectedAmount}, detected ${Number.isFinite(parsed.detectedAmount) ? parsed.detectedAmount : "NONE"}.`);
  }

  // 3. Receiver UPI ID must match 9339310095@ybl
  const ownerLower = OWNER_UPI_ID.toLowerCase();
  const hasOwnerUpi = parsed.receiverUpi === ownerLower || parsed.normalizedUpis.includes(ownerLower);
  const conflictingUpi = parsed.receiverUpi && parsed.receiverUpi !== ownerLower;
  if (!hasOwnerUpi || conflictingUpi) {
    if (conflictingUpi) hardRejection = true;
    reasons.push(`Receiver UPI mismatch: expected ${OWNER_UPI_ID}, detected ${parsed.receiverUpi || "NONE"}.`);
  }

  // 4. Transaction ID / UTR must be present & non-empty
  if (!parsed.txnRef || parsed.txnRef.length < 8 || parsed.txnRef === order.id) {
    reasons.push("Missing or invalid UPI Transaction ID / UTR (must be at least 8 alphanumeric characters).");
  }

  // 5. Payment date/time must be plausible and within allowed order window (checked against server clock)
  const createdMs = Date.parse(order.created_at);
  const expiresMs = Date.parse(order.expires_at || "") || (createdMs + ORDER_WINDOW_MS);
  if (!parsed.parsedTime) {
    reasons.push("Missing or unreadable payment date/time on receipt.");
  } else {
    const windowMin = createdMs - 120 * 1000;
    const windowMax = Math.min(expiresMs + 60 * 1000, nowMs + 120 * 1000);
    const fitsPrimary = parsed.parsedTime.ms >= windowMin && parsed.parsedTime.ms <= windowMax;
    const fitsIst = Number.isFinite(parsed.parsedTime.altIstMs) &&
      parsed.parsedTime.altIstMs >= windowMin &&
      parsed.parsedTime.altIstMs <= windowMax;
    if (!fitsPrimary && !fitsIst) {
      hardRejection = true;
      reasons.push(`Payment timestamp (${parsed.parsedTime.iso}) falls outside this order's permitted 5-minute window.`);
    }
  }

  if (reasons.length === 0) {
    return {
      approved: true,
      hardRejection: false,
      resultCode: "PROVISIONAL_APPROVED",
      reasons: ["All automated screenshot checks passed (Status, Amount, Payee UPI, Unique UTR, Window). Key issued provisionally pending Main Admin audit."]
    };
  }

  return {
    approved: false,
    hardRejection,
    resultCode: hardRejection ? "REJECTED" : "PENDING_REVIEW",
    reasons
  };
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
  upiId = OWNER_UPI_ID,
  payeeName = OWNER_UPI_NAME,
  orderId,
  packageName,
  amount,
  currency = "INR"
}) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    tr: orderId,
    tn: `Ultra Loader ${packageName}`.slice(0, 80),
    am: String(Number(amount).toFixed(2)),
    cu: normalizeCurrency(currency)
  });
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

function formatPaymentOrder(row, includeKey = false) {
  if (!row) return null;
  const nowMs = Date.now();
  const isConfirmedPaid = row.payment_status === "Successful";
  const isProvisionalApproved = row.verification_result === "PROVISIONAL_APPROVED" || row.payment_status === "Provisional";
  const keyStatus = row.key_status !== undefined ? computeLiveKeyStatus(row) : (row.generated_key_hash ? (isConfirmedPaid ? "ACTIVE" : "PROVISIONAL") : "NONE");
  const expiresAt = row.expires_at || (row.created_at ? new Date(Date.parse(row.created_at) + ORDER_WINDOW_MS).toISOString() : "");
  const isExpired = !isConfirmedPaid && !isProvisionalApproved && !!expiresAt && Date.parse(expiresAt) <= nowMs;
  let reasons = [];
  if (row.verification_reasons) {
    try {
      const parsed = JSON.parse(row.verification_reasons);
      reasons = Array.isArray(parsed) ? parsed : [String(parsed)];
    } catch {
      reasons = [String(row.verification_reasons)];
    }
  }
  const canExposeKey = includeKey && !!row.generated_key_hint && keyStatus !== "REVOKED" && (isConfirmedPaid || isProvisionalApproved);
  return {
    orderId: row.id,
    requestId: row.request_id,
    deviceId: row.device_id,
    customerRef: row.customer_ref || "",
    packageId: row.package_id,
    packageName: row.package_name_snapshot,
    durationDays: Number(row.duration_days_snapshot || 0),
    durationMinutes: Number(row.duration_minutes_snapshot || 0),
    amount: Number(row.amount || 0),
    currency: normalizeCurrency(row.currency),
    paymentMethod: row.payment_method,
    recipientUpi: row.recipient_upi || OWNER_UPI_ID,
    verificationMode: row.verification_mode || "UPI_ADMIN_CONFIRM",
    paymentStatus: (isExpired && row.payment_status === "Pending") ? "Expired" : (row.payment_status || "Pending"),
    activationStatus: row.activation_status || "Pending",
    verificationResult: row.verification_result || "NONE",
    verificationReasons: reasons,
    clientSignal: row.client_signal || "NONE",
    clientSignalSource: row.client_signal_source || "",
    clientSignalDetail: row.client_signal_detail || "",
    upiTxnRef: row.upi_txn_ref || "",
    paymentDate: row.payment_date || "",
    paymentTime: row.payment_time || "",
    paymentTimestamp: row.payment_timestamp || "",
    screenshotId: row.screenshot_id || "",
    hasScreenshot: !!row.screenshot_id,
    screenshotUploadedAt: row.screenshot_uploaded_at || "",
    confirmedBy: row.confirmed_by || "",
    adminNote: row.admin_note || "",
    generatedKeyHint: row.generated_key_hint || "",
    keyStatus,
    activationKey: canExposeKey ? row.generated_key_hint : null,
    bankVerified: isConfirmedPaid,
    provisionalApproved: isProvisionalApproved && !isConfirmedPaid && keyStatus !== "REVOKED",
    adminConfirmed: isConfirmedPaid,
    expiresAt,
    expired: isExpired,
    serverNow: new Date(nowMs).toISOString(),
    paidAt: row.paid_at || "",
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
    "SELECT id,username,balance,active FROM subadmins WHERE id=?"
  ).bind(p.subadminId).first();

  return a?.active ? { ...p, account: a } : null;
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

async function listKeys(db, ownerId = null) {
  await cleanupExpiredDeviceRegistries(db, nowISO());

  const sql = `SELECT k.key_hint,k.expires_at,k.revoked,k.created_at,k.max_devices,k.owner_id,
    k.paid_amount,k.duration_minutes,k.duration_days,k.plan_id,k.status,k.activated_at,k.last_reset_at,
    s.username AS creator_username,
    (SELECT COUNT(*) FROM devices d WHERE d.key_hash=k.key_hash) AS device_count,
    COALESCE(NULLIF(k.activated_at,''), (SELECT MIN(d.created_at) FROM devices d WHERE d.key_hash=k.key_hash), '') AS first_activated_at
    FROM activation_keys k LEFT JOIN subadmins s ON s.id=k.owner_id
    ${ownerId ? "WHERE k.owner_id=?" : ""}
    ORDER BY k.created_at DESC LIMIT 1000`;

  const r = ownerId
    ? await db.prepare(sql).bind(ownerId).all()
    : await db.prepare(sql).all();

  return (r.results || []).map(k => ({
    key_hint: k.key_hint,
    expires_at: k.expires_at,
    revoked: k.revoked,
    created_at: k.created_at,
    activated_at: k.first_activated_at || "",
    last_reset_at: k.last_reset_at || "",
    max_devices: k.max_devices,
    device_count: k.device_count,
    owner_id: k.owner_id,
    paid_amount: Number(k.paid_amount || 0),
    duration_minutes: Number(k.duration_minutes || 0),
    duration_days: Number(k.duration_days || 0),
    plan_id: k.plan_id || "",
    creator_type: k.owner_id === "MAIN" ? "MAIN ADMIN" : "SUBADMIN",
    creator_username: k.creator_username || "",
    status: k.revoked
      ? "REVOKED"
      : Date.parse(k.expires_at) > Date.now()
        ? (k.status === "PROVISIONAL" ? "PROVISIONAL" : "ACTIVE")
        : "EXPIRED"
  }));
}

async function setRevoked(db, key, revoked, ownerId = null) {
  const hash = await sha256(key);
  const existing = ownerId
    ? await db.prepare("SELECT expires_at,purchase_id FROM activation_keys WHERE key_hash=? AND owner_id=?").bind(hash, ownerId).first()
    : await db.prepare("SELECT expires_at,purchase_id FROM activation_keys WHERE key_hash=?").bind(hash).first();

  if (!existing) return false;

  let restoredStatus = "ACTIVE";
  if (!revoked && existing.purchase_id) {
    const linked = await db.prepare(
      "SELECT payment_status, verification_result FROM payment_orders WHERE id=?"
    ).bind(existing.purchase_id).first();
    if (linked && linked.verification_result === "PROVISIONAL_APPROVED" && linked.payment_status !== "Successful") {
      restoredStatus = "PROVISIONAL";
    }
  }

  const nextStatus = revoked
    ? "REVOKED"
    : Date.parse(existing.expires_at) > Date.now()
      ? restoredStatus
      : "EXPIRED";

  const sql = ownerId
    ? "UPDATE activation_keys SET revoked=?,status=? WHERE key_hash=? AND owner_id=?"
    : "UPDATE activation_keys SET revoked=?,status=? WHERE key_hash=?";

  const update = ownerId
    ? db.prepare(sql).bind(revoked ? 1 : 0, nextStatus, hash, ownerId)
    : db.prepare(sql).bind(revoked ? 1 : 0, nextStatus, hash);

  if (revoked) {
    const deleteDevices = ownerId
      ? db.prepare(
          "DELETE FROM devices WHERE key_hash IN (SELECT key_hash FROM activation_keys WHERE key_hash=? AND owner_id=?)"
        ).bind(hash, ownerId)
      : db.prepare(
          "DELETE FROM devices WHERE key_hash=?"
        ).bind(hash);

    const results = await db.batch([
      update,
      deleteDevices
    ]);

    return Number(results[0]?.meta?.changes || 0) > 0;
  }

  const result = await update.run();
  return Number(result.meta?.changes || 0) > 0;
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
        SET expires_at=?, revoked=0, status='ACTIVE', duration_minutes=?, duration_days=?, plan_id=?, paid_amount=?,
            last_reset_at=CASE WHEN ?='RESET' THEN ? ELSE last_reset_at END
        WHERE key_hash=? AND changes()>0
      `).bind(newExpiresAt, newDurationMinutes, newDurationDays, target.planId, newTotalPaid, action, now, hash)
    );
  } else {
    stmts.push(
      db.prepare(`
        UPDATE activation_keys
        SET expires_at=?, revoked=0, status='ACTIVE', duration_minutes=?, duration_days=?, plan_id=?, paid_amount=?,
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
          ocrText: shot.ocr_text || "",
          extractedJson: shot.extracted_json || "{}",
          uploadedAt: shot.uploaded_at,
          dataUrl: `data:${shot.mime_type};base64,${shot.image_data}`
        }
      }, 200, { "Cache-Control": "no-store" });
    }

    const bytes = base64ToBytes(shot.image_data);
    return new Response(bytes, {
      status: 200,
      headers: {
        ...CORS,
        "Content-Type": shot.mime_type || "image/png",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }

  const b = method === "POST" ? await readBody(req) : {};

  if (path === "/api/admin/keys" && method === "GET") {
    return json({ keys: await listKeys(db) });
  }

  if (path === "/api/admin/devices" && method === "GET") {
    await cleanupExpiredDeviceRegistries(db, nowISO());
    const r = await db.prepare(`SELECT d.device_id,d.device_name,d.device_model,d.os_version,d.app_version,
      d.created_at,d.last_seen,k.key_hint,k.owner_id,k.expires_at,s.username AS creator_username
      FROM devices d LEFT JOIN activation_keys k ON k.key_hash=d.key_hash
      LEFT JOIN subadmins s ON s.id=k.owner_id
      ORDER BY d.last_seen DESC LIMIT 1000`).all();
    return json({ devices: (r.results || []).map(d => ({
      ...d,
      creator_type: d.owner_id === "MAIN" ? "MAIN ADMIN" : d.owner_id ? "SUBADMIN" : "MASTER KEY"
    })) });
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

      await db.batch([
        db.prepare(`INSERT INTO activation_keys(
          key_hash,key_hint,expires_at,revoked,created_at,max_devices,owner_id,purchase_id,
          paid_amount,duration_minutes,duration_days,plan_id,status,activated_at,last_reset_at
        ) VALUES(?,?,?,0,?,?,?,?,?,?,?,?, 'ACTIVE', '', '')`)
          .bind(hash, key, expiresAt, now, max, "MAIN", requestId, plan.price, plan.durationMinutes, plan.durationDays, plan.planId),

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
        `).bind(hash, JSON.stringify(payload), requestId)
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

  if (path === "/api/admin/keys/status" && method === "POST") {
    if (!b.key || typeof b.revoked !== "boolean") {
      return json({ error: "Key and revoked boolean are required" }, 400);
    }

    if (!await setRevoked(db, str(b.key, 200), b.revoked)) {
      return json({ error: "Activation key not found" }, 404);
    }

    return json({ ok: true, revoked: b.revoked });
  }

  if (path === "/api/admin/keys/delete" && method === "POST") {
    const key = str(b.key, 200);

    if (!key) return json({ error: "Key is required" }, 400);

    const hash = await sha256(key);

    const found = await db.prepare(
      "SELECT key_hash FROM activation_keys WHERE key_hash=?"
    ).bind(hash).first();

    if (!found) return json({ error: "Activation key not found" }, 404);

    // Preserve key_transactions & wallet_transactions history; remove only active key and device bindings.
    await db.batch([
      db.prepare("DELETE FROM devices WHERE key_hash=?").bind(hash),
      db.prepare("DELETE FROM activation_keys WHERE key_hash=?").bind(hash)
    ]);

    return json({ ok: true, deleted: true, historyPreserved: true });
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

    await db.prepare(`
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
    `).bind(id, name, resolvedDays, durationMinutes, price, description, currency, active ? 1 : 0, sortOrder, now, now).run();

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
    const r = await db.prepare(
      "UPDATE pricing_plans SET active=?, updated_at=? WHERE id=? AND COALESCE(deleted,0)=0"
    ).bind(b.active ? 1 : 0, nowISO(), id).run();
    if (!(r.meta?.changes > 0)) return json({ error: "Plan not found" }, 404);
    const versionMeta = await bumpPackagesVersion(db);
    return json({ ok: true, id, active: b.active, version: versionMeta.version });
  }

  if (path === "/api/admin/packages" && method === "GET") {
    const meta = await getPackagesVersionMeta(db);
    const packages = await listEffectivePlans(db, null, true);
    return json({
      ok: true,
      version: meta.version,
      updatedAt: meta.updatedAt,
      upiId: OWNER_UPI_ID,
      packages
    });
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
    const r = await db.prepare(
      "UPDATE pricing_plans SET active=?, updated_at=? WHERE id=? AND COALESCE(deleted,0)=0"
    ).bind(b.active ? 1 : 0, nowISO(), id).run();
    if (!(r.meta?.changes > 0)) return json({ error: "Package not found" }, 404);
    const versionMeta = await bumpPackagesVersion(db);
    return json({ ok: true, id, active: b.active, version: versionMeta.version });
  }

  if (path === "/api/admin/packages/delete" && method === "POST") {
    const id = str(b.id, 60);
    if (!id) return json({ error: "Package id is required" }, 400);

    const existing = await db.prepare(
      "SELECT id FROM pricing_plans WHERE id=? AND COALESCE(deleted,0)=0"
    ).bind(id).first();
    if (!existing) return json({ error: "Package not found" }, 404);

    const orderRef = await db.prepare(
      "SELECT COUNT(*) AS n FROM payment_orders WHERE package_id=?"
    ).bind(id).first();
    const keyRef = await db.prepare(
      "SELECT COUNT(*) AS n FROM activation_keys WHERE plan_id=?"
    ).bind(id).first();
    const hasHistory = Number(orderRef?.n || 0) > 0 || Number(keyRef?.n || 0) > 0;

    const now = nowISO();
    if (hasHistory) {
      await db.batch([
        db.prepare("UPDATE pricing_plans SET deleted=1, active=0, updated_at=? WHERE id=?").bind(now, id),
        db.prepare("DELETE FROM subadmin_pricing_overrides WHERE plan_id=?").bind(id)
      ]);
    } else {
      await db.batch([
        db.prepare("DELETE FROM subadmin_pricing_overrides WHERE plan_id=?").bind(id),
        db.prepare("DELETE FROM pricing_plans WHERE id=?").bind(id)
      ]);
    }

    const versionMeta = await bumpPackagesVersion(db);
    return json({
      ok: true,
      id,
      deleted: true,
      softDeleted: hasHistory,
      version: versionMeta.version
    });
  }

  if (path === "/api/admin/purchases" && method === "GET") {
    await cleanupExpiredDeviceRegistries(db, nowISO());
    const u = new URL(req.url);
    const q = str(u.searchParams.get("q"), 120);
    const packageId = str(u.searchParams.get("packageId"), 80);
    const paymentMethod = str(u.searchParams.get("paymentMethod"), 30).toUpperCase();
    const paymentStatus = str(u.searchParams.get("paymentStatus"), 30);
    const verificationResult = str(u.searchParams.get("verificationResult"), 40).toUpperCase();
    const keyStatus = str(u.searchParams.get("keyStatus"), 20).toUpperCase();
    const activationStatus = str(u.searchParams.get("activationStatus"), 20);
    const fromDate = str(u.searchParams.get("fromDate"), 40);
    const toDate = str(u.searchParams.get("toDate"), 40);

    const where = [];
    const params = [];

    if (q) {
      const like = `%${q}%`;
      where.push("(po.id LIKE ? OR po.device_id LIKE ? OR po.customer_ref LIKE ? OR COALESCE(po.upi_txn_ref,'') LIKE ? OR po.generated_key_hint LIKE ? OR po.package_name_snapshot LIKE ?)");
      params.push(like, like, like, like, like, like);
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
             k.expires_at AS key_expires_at
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
      ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY po.created_at DESC LIMIT 500
    `;
    const rows = params.length
      ? await db.prepare(sql).bind(...params).all()
      : await db.prepare(sql).all();

    const purchases = (rows.results || []).map(r => formatPaymentOrder(r, true));
    const statsRow = await db.prepare(`
      SELECT
        COUNT(*) AS total_orders,
        SUM(CASE WHEN payment_status='Pending' THEN 1 ELSE 0 END) AS pending_orders,
        SUM(CASE WHEN verification_result='PENDING_REVIEW' OR payment_status='Pending Review' THEN 1 ELSE 0 END) AS pending_review_orders,
        SUM(CASE WHEN verification_result='PROVISIONAL_APPROVED' OR payment_status='Provisional' THEN 1 ELSE 0 END) AS provisional_orders,
        SUM(CASE WHEN payment_status='Pending' AND client_signal='DETECTED_SUCCESS' THEN 1 ELSE 0 END) AS pending_detected_signals,
        SUM(CASE WHEN payment_status='Successful' THEN 1 ELSE 0 END) AS successful_orders,
        SUM(CASE WHEN payment_status='Successful' THEN amount ELSE 0 END) AS confirmed_revenue
      FROM payment_orders
    `).first();

    return json({
      ok: true,
      recipientUpi: OWNER_UPI_ID,
      purchases,
      summary: {
        totalOrders: Number(statsRow?.total_orders || 0),
        pendingOrders: Number(statsRow?.pending_orders || 0),
        pendingReviewOrders: Number(statsRow?.pending_review_orders || 0),
        provisionalOrders: Number(statsRow?.provisional_orders || 0),
        pendingDetectedSignals: Number(statsRow?.pending_detected_signals || 0),
        successfulOrders: Number(statsRow?.successful_orders || 0),
        confirmedRevenue: Number(statsRow?.confirmed_revenue || 0)
      }
    });
  }

  if (path === "/api/admin/purchases/detail" && method === "GET") {
    await cleanupExpiredDeviceRegistries(db, nowISO());
    const orderId = str(new URL(req.url).searchParams.get("orderId"), 100);
    if (!orderId) return json({ error: "orderId is required" }, 400);

    const row = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
      WHERE po.id=?
    `).bind(orderId).first();
    if (!row) return json({ error: "Order not found" }, 404);

    let keyInfo = null;
    let boundDevices = [];
    if (row.generated_key_hash) {
      keyInfo = await db.prepare(
        "SELECT key_hint,expires_at,revoked,created_at,max_devices,owner_id,paid_amount,duration_minutes,duration_days,plan_id,status,activated_at FROM activation_keys WHERE key_hash=?"
      ).bind(row.generated_key_hash).first();
      const devRows = await db.prepare(
        "SELECT device_id,device_name,device_model,os_version,app_version,created_at,last_seen FROM devices WHERE key_hash=? ORDER BY last_seen DESC"
      ).bind(row.generated_key_hash).all();
      boundDevices = devRows.results || [];
    }

    const screenshotMeta = await db.prepare(
      "SELECT id,order_id,mime_type,byte_size,width,height,sha256_hash,ocr_text,extracted_json,uploaded_at FROM payment_screenshots WHERE order_id=?"
    ).bind(orderId).first();

    const auditRows = await db.prepare(
      "SELECT * FROM purchase_audit_logs WHERE order_id=? ORDER BY created_at DESC LIMIT 100"
    ).bind(orderId).all();

    return json({
      ok: true,
      purchase: formatPaymentOrder(row, true),
      keyInfo,
      devices: boundDevices,
      screenshotMeta: screenshotMeta || null,
      auditLogs: auditRows.results || []
    });
  }

  async function executeAdminConfirmOrder({ orderId, upiTxnRef, adminNote, maxDevices = 1 }) {
    const order = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
      FROM payment_orders po
      LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
      WHERE po.id=?
    `).bind(orderId).first();
    if (!order) return { status: 404, payload: { error: "Purchase order not found" } };

    // If order already has a provisional key, promote it to ACTIVE/Successful without creating a second key.
    if (order.generated_key_hash && order.generated_key_hint) {
      if (order.payment_status === "Successful" && order.key_status === "ACTIVE") {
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

      if (upiTxnRef) {
        const dupUtr = await db.prepare(
          "SELECT id FROM payment_orders WHERE upi_txn_ref=? AND id<>?"
        ).bind(upiTxnRef, orderId).first();
        if (dupUtr) {
          return { status: 409, payload: { error: "This UPI Transaction Ref / UTR is already linked to another order" } };
        }
      }

      const now = nowISO();
      const targetKeyStatus = (order.key_expires_at && Date.parse(order.key_expires_at) <= Date.now()) ? "EXPIRED" : "ACTIVE";
      await db.batch([
        db.prepare(`
          UPDATE payment_orders
          SET payment_status='Successful',
              verification_mode='UPI_ADMIN_CONFIRM',
              verification_result='ADMIN_CONFIRMED',
              upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
              confirmed_by='MAIN',
              admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
              paid_at=CASE WHEN paid_at='' THEN ? ELSE paid_at END,
              updated_at=?
          WHERE id=?
        `).bind(upiTxnRef, upiTxnRef, adminNote, adminNote, now, now, orderId),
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
          action: "ADMIN_PROMOTE_PROVISIONAL_TO_ACTIVE",
          reason: adminNote || "Main Admin confirmed payment and promoted provisional key to ACTIVE",
          details: { upiTxnRef: upiTxnRef || order.upi_txn_ref || "", targetKeyStatus },
          createdAt: now
        })
      ]);

      const updated = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
        FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=?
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

    if (upiTxnRef) {
      const dupUtr = await db.prepare(
        "SELECT id FROM payment_orders WHERE upi_txn_ref=? AND id<>?"
      ).bind(upiTxnRef, orderId).first();
      if (dupUtr) {
        return { status: 409, payload: { error: "This UPI Transaction Ref / UTR is already linked to another order" } };
      }
    }

    const key = makeKey();
    const keyHash = await sha256(key);
    const now = nowISO();
    const durationMinutes = Math.max(1, Number(order.duration_minutes_snapshot || 1440));
    const durationDays = Math.max(1, Number(order.duration_days_snapshot || 1));
    const expiresAt = new Date(Date.now() + durationMinutes * 60000).toISOString();
    const txRequestId = `order_confirm_${orderId}`;

    const batchResults = await db.batch([
      db.prepare(`
        UPDATE payment_orders
        SET payment_status='Successful',
            verification_mode='UPI_ADMIN_CONFIRM',
            verification_result='ADMIN_CONFIRMED',
            upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
            confirmed_by='MAIN',
            admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
            generated_key_hash=?,
            generated_key_hint=?,
            paid_at=CASE WHEN paid_at='' THEN ? ELSE paid_at END,
            key_generated_at=?,
            updated_at=?
        WHERE id=?
          AND generated_key_hash=''
          AND payment_status IN ('Pending','Pending Review','Cancelled','Failed','Rejected','Expired')
      `).bind(
        upiTxnRef, upiTxnRef,
        adminNote, adminNote,
        keyHash, key,
        now, now, now,
        orderId
      ),
      db.prepare(`
        INSERT INTO activation_keys(
          key_hash,key_hint,expires_at,revoked,created_at,max_devices,owner_id,purchase_id,
          paid_amount,duration_minutes,duration_days,plan_id,status,activated_at,last_reset_at
        )
        SELECT ?,?,?,0,?,?, 'MAIN', ?, ?, ?, ?, ?, 'ACTIVE', '', ''
        WHERE changes()>0
      `).bind(
        keyHash, key, expiresAt, now, maxDevices,
        orderId, Number(order.amount || 0), durationMinutes, durationDays, order.package_id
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
        txRequestId,
        keyHash,
        key,
        "MAIN",
        "MAIN",
        "MAIN",
        "CUSTOMER_PURCHASE",
        order.package_id,
        order.package_name_snapshot,
        0,
        durationMinutes,
        0,
        Number(order.amount || 0),
        Number(order.amount || 0),
        Number(order.amount || 0),
        "",
        expiresAt,
        0,
        0,
        `Customer UPI Purchase (${order.payment_method}, Order ${orderId}${upiTxnRef ? ", UTR: " + upiTxnRef : ""})`,
        now
      ),
      recordPurchaseAuditStmt(db, {
        orderId,
        keyHash,
        keyHint: key,
        actor: "MAIN",
        action: "ADMIN_CONFIRM_AND_GENERATE_KEY",
        reason: adminNote || "Main Admin confirmed payment and generated ACTIVE key",
        details: { upiTxnRef, maxDevices },
        createdAt: now
      })
    ]);

    if (!(batchResults[0]?.meta?.changes > 0)) {
      const latest = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
        FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=?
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
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
      FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=?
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
    const reason = str(b.reason || b.adminNote || "", 400);
    const upiTxnRef = str(b.upiTxnRef || "", 120);

    if (!orderId || !["APPROVE", "CONFIRM", "REVOKE", "ENABLE", "REJECT"].includes(action)) {
      return json({ error: "Valid orderId and action (APPROVE, REVOKE, ENABLE, REJECT) required" }, 400);
    }

    if (action === "APPROVE" || action === "CONFIRM") {
      const res = await executeAdminConfirmOrder({
        orderId,
        upiTxnRef,
        adminNote: reason,
        maxDevices: b.maxDevices !== undefined ? Number(b.maxDevices) : 1
      });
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
          SET verification_result='REVOKED',
              confirmed_by='MAIN',
              admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
              updated_at=?
          WHERE id=?
        `).bind(reason, reason, now, orderId),
        recordPurchaseAuditStmt(db, {
          orderId,
          keyHash: order.generated_key_hash,
          keyHint: order.generated_key_hint,
          actor: "MAIN",
          action: "ADMIN_REVOKE_KEY",
          reason: reason || "Main Admin revoked generated key",
          createdAt: now
        })
      ]);
      const updated = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
        FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=?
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
          SET verification_result=CASE WHEN payment_status='Successful' THEN 'ADMIN_CONFIRMED' ELSE 'PROVISIONAL_APPROVED' END,
              admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
              updated_at=?
          WHERE id=?
        `).bind(reason, reason, now, orderId),
        recordPurchaseAuditStmt(db, {
          orderId,
          keyHash: order.generated_key_hash,
          keyHint: order.generated_key_hint,
          actor: "MAIN",
          action: "ADMIN_ENABLE_KEY",
          reason: reason || "Main Admin re-enabled key",
          createdAt: now
        })
      ]);
      const updated = await db.prepare(`
        SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
        FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=?
      `).bind(orderId).first();
      return json({ ok: true, purchase: formatPaymentOrder(updated, true) });
    }

    // REJECT: revokes any provisional key if present, blocks devices, marks order Rejected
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
            verification_result='REJECTED',
            confirmed_by='MAIN',
            admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
            updated_at=?
        WHERE id=?
      `).bind(reason, reason, now, orderId),
      recordPurchaseAuditStmt(db, {
        orderId,
        keyHash: order.generated_key_hash,
        keyHint: order.generated_key_hint,
        actor: "MAIN",
        action: "ADMIN_REJECT_ORDER",
        reason: reason || "Main Admin rejected purchase order",
        createdAt: now
      })
    );
    await db.batch(stmts);
    const updated = await db.prepare(`
      SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
      FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash WHERE po.id=?
    `).bind(orderId).first();
    return json({ ok: true, purchase: formatPaymentOrder(updated, true) });
  }

  if (path === "/api/admin/purchases/reject" && method === "POST") {
    const orderId = str(b.orderId, 100);
    const nextStatus = str(b.status, 30);
    const adminNote = str(b.adminNote || "", 400);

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
    await db.batch([
      db.prepare(`
        UPDATE payment_orders
        SET payment_status=?,
            verification_result=?,
            admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
            updated_at=?
        WHERE id=? AND generated_key_hash=''
      `).bind(nextStatus, nextVr, adminNote, adminNote, now, orderId),
      recordPurchaseAuditStmt(db, {
        orderId,
        actor: "MAIN",
        action: `ADMIN_MARK_${nextStatus.toUpperCase()}`,
        reason: adminNote || `Main Admin marked order ${nextStatus}`,
        createdAt: now
      })
    ]);

    const updated = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
    return json({ ok: true, purchase: formatPaymentOrder(updated, false) });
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
    const r = await db.prepare(`SELECT s.id,s.username,s.balance,s.active,s.created_at,
      (SELECT COUNT(*) FROM activation_keys k WHERE k.owner_id=s.id) AS total_keys,
      (SELECT COUNT(*) FROM activation_keys k WHERE k.owner_id=s.id AND k.revoked=0 AND k.expires_at>?) AS active_keys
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
        "INSERT INTO subadmins(id,username,password_hash,salt,balance,active,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)"
      ).bind(id, username, hash, salt, 0, t, t).run();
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

    return json({ ok: true, id, username, balance: 0 });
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
      "UPDATE subadmins SET active=?,updated_at=? WHERE id=?"
    ).bind(b.active ? 1 : 0, nowISO(), id).run();

    return (r.meta?.changes || 0)
      ? json({ ok: true, active: b.active })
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

    return json({ transactions: r.results || [] });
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

  return json({ error: "Not found" }, 404);
}

async function subRoutes(req, env, db, path) {
  if (path === "/api/subadmin/login" && req.method === "POST") {
    const b = await readBody(req);
    const username = str(b.username, 40);
    const password = String(b.password || "");

    const a = await db.prepare(
      "SELECT * FROM subadmins WHERE username=?"
    ).bind(username).first();

    if (!a || !a.active ||
        !await passwordHash(password, a.salt).then(h => h === a.password_hash)) {
      return json({ error: "Invalid username or password" }, 401);
    }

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
      "SELECT key_hash FROM activation_keys WHERE key_hash=? AND owner_id=?"
    ).bind(hash, s.subadminId).first();

    if (!found) return json({ error: "Your key was not found" }, 404);

    await db.batch([
      db.prepare("DELETE FROM devices WHERE key_hash=?").bind(hash),
      db.prepare(
        "DELETE FROM activation_keys WHERE key_hash=? AND owner_id=?"
      ).bind(hash, s.subadminId)
    ]);

    return json({ ok: true, deleted: true, historyPreserved: true });
  }

  return json({ error: "Not found" }, 404);
}

const ADMIN_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ULTRA LOADER</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#080e19;color:#edf4ff;font:15px Arial}
main{max-width:1080px;margin:20px auto;padding:14px}
h1{color:#58d9ff}
.panel{background:#121e31;border:1px solid #293d5b;border-radius:14px;padding:16px;margin:14px 0}
input,select,textarea{width:100%;padding:11px;margin:6px 0;background:#081321;color:white;border:1px solid #405574;border-radius:8px}
input[type=checkbox]{width:auto}
label{display:block;margin-top:9px;color:#bcd0e8}
button{padding:9px 13px;margin:4px 4px 4px 0;background:#0788b5;color:white;border:0;border-radius:7px;font-weight:bold;cursor:pointer}
.danger{background:#bd3548}
.secondary{background:#30415b}
.green{background:#16885d}
.warn{background:#b86b11}
.hidden{display:none}
.item{padding:12px;margin:9px 0;background:#0b1728;border:1px solid #30415b;border-radius:9px;overflow-wrap:anywhere}
.muted{color:#a9bad0}
.msg{white-space:pre-wrap;color:#58d9ff}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
.row-inline{display:grid;grid-template-columns:1.2fr 0.8fr 0.8fr auto auto;gap:8px;align-items:center}
.pkg-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:10px 0}
.pkg-card{background:#0b1728;border:2px solid #2b4263;border-radius:10px;padding:12px;cursor:pointer;transition:border-color .15s}
.pkg-card.selected{border-color:#21d49a;background:#0d2334}
.method-row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
.method-btn{background:#192b45;border:1px solid #355075;color:#e7f2ff;padding:9px 14px;border-radius:8px;cursor:pointer}
.method-btn.selected{background:#0b5d85;border-color:#58d9ff;color:#ffffff}
.qr-box{background:#ffffff;color:#080e19;padding:14px;border-radius:12px;display:inline-block;text-align:center;margin:10px 0}
.key-box{background:#092622;border:2px solid #21d49a;border-radius:10px;padding:14px;margin:12px 0}
.badge{display:inline-block;padding:2px 8px;border-radius:6px;font-size:12px;font-weight:bold;background:#1f3350;color:#bce3ff}
.badge-warn{background:#4d340d;color:#ffd073}
.badge-ok{background:#104736;color:#62f3bd}
.badge-err{background:#4f1822;color:#ff9aa9}
.shot-preview{max-width:100%;max-height:440px;border-radius:8px;border:1px solid #355075;background:#060c16}
@media(max-width:720px){.row-inline{grid-template-columns:1fr}}
</style>
</head>
<body>
<main>
<h1>ULTRA LOADER</h1>
<p>Online License, Dynamic Pricing &amp; Update Control Center</p>

<section id="login" class="panel">
<h2>Admin Login</h2>
<input id="apass" type="password" placeholder="Admin password">
<button id="adminLoginBtn" type="button" onclick="adminLogin()">Sign in</button>
<p id="loginmsg" class="msg"></p>
<hr>
<h3>Subadmin Login</h3>
<input id="suser" placeholder="Username">
<input id="spass" type="password" placeholder="Password">
<button onclick="subLogin()">Subadmin Sign in</button>
<hr>
<h3>Buy Activation Key</h3>
<p class="muted">Purchase an activation key directly with UPI or QR payment and screenshot verification. No login required.</p>
<button id="openPublicBuyBtn" type="button" class="green" onclick="openPublicBuy()">BUY ACTIVATION KEY</button>
</section>

<section id="publicBuy" class="hidden">
<div class="panel">
<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
<div>
<h2 style="margin:0">ULTRA LOADER &mdash; Buy Activation Key</h2>
<p class="muted" style="margin:4px 0 0">Pay directly via UPI to <b>9339310095@ybl</b> or scan QR from another phone.</p>
</div>
<button type="button" class="secondary" onclick="closePublicBuy()">Back to Login</button>
</div>

<hr>
<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
<h3 style="margin:0">1. Select Package</h3>
<button type="button" class="secondary" onclick="loadPublicPackages()">Refresh Live Packages</button>
</div>
<div id="pubPkgList" class="pkg-grid">Loading live packages...</div>

<label>Customer / Device Reference (Optional)</label>
<input id="pubCustomerRef" maxlength="120" placeholder="Optional name, Telegram handle, or device note">

<h3>2. Choose Payment Method</h3>
<div class="method-row" id="pubMethodList">
<button type="button" class="method-btn selected" data-method="PHONEPE" onclick="selectPubMethod('PHONEPE',this)">PhonePe</button>
<button type="button" class="method-btn" data-method="GPAY" onclick="selectPubMethod('GPAY',this)">Google Pay</button>
<button type="button" class="method-btn" data-method="PAYTM" onclick="selectPubMethod('PAYTM',this)">Paytm</button>
<button type="button" class="method-btn" data-method="BHIM" onclick="selectPubMethod('BHIM',this)">BHIM UPI</button>
<button type="button" class="method-btn" data-method="UPI_OTHER" onclick="selectPubMethod('UPI_OTHER',this)">Other UPI Apps</button>
<button type="button" class="method-btn" data-method="QR_OTHER_PHONE" onclick="selectPubMethod('QR_OTHER_PHONE',this)">PAY USING ANOTHER PHONE</button>
</div>

<button id="pubCreateOrderBtn" type="button" class="green" onclick="createPublicOrder()">Create Order &amp; Proceed to Pay</button>
<button id="pubQrToggleBtn" type="button" class="secondary" onclick="toggleAnotherPhoneQr()">PAY USING ANOTHER PHONE (Show QR)</button>
<p id="pubOrderMsg" class="msg"></p>
</div>

<div id="pubOrderBox" class="panel hidden">
<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
<h3 style="margin:0">3. Complete Payment &amp; Upload Screenshot</h3>
<span id="pubCountdown" class="badge badge-warn">Expires in 05:00</span>
</div>
<div id="pubOrderSummary" class="item"></div>

<div id="pubPayActions" style="margin:10px 0">
<a id="pubUpiLaunchLink" href="#" style="display:inline-block;padding:10px 15px;background:#16885d;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;margin-right:8px">Open Selected UPI App</a>
<button type="button" class="secondary" onclick="toggleAnotherPhoneQr(true)">PAY USING ANOTHER PHONE (Show QR Code)</button>
</div>

<div id="pubQrBox" class="hidden">
<div class="qr-box">
<div id="pubQrSvg"></div>
<div style="font-size:12px;margin-top:6px;font-weight:bold">Scan with PhonePe / GPay / Paytm / BHIM</div>
<div id="pubQrCaption" style="font-size:11px;color:#30415b"></div>
</div>
</div>

<div id="pubUploadArea" class="item">
<h4 style="margin:0 0 6px">UPLOAD PAYMENT SCREENSHOT</h4>
<p class="muted" style="margin:0 0 8px">Upload your UPI payment success screenshot (JPG, JPEG, PNG, or WebP only). Complete upload before the 5-minute timer expires.</p>
<input id="pubShotFile" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp">
<button id="pubUploadBtn" type="button" onclick="uploadPublicScreenshot()">UPLOAD PAYMENT SCREENSHOT</button>
</div>

<div id="pubResultBox" class="hidden"></div>
<button type="button" class="secondary" onclick="startNewPublicOrder()">Start New Order</button>
</div>
</section>

<section id="admin" class="hidden">
<div class="panel">
<h2>Activation Key Management</h2>
<div class="grid">
<div>
<label>Validity Mode</label>
<select id="mode" onchange="toggleMode('')">
<option value="plan">Dynamic Plan</option>
<option value="duration">Custom Duration</option>
<option value="expiry">Exact expiry</option>
</select>
<select id="planSelect"></select>
<div id="customDurBox" class="hidden">
<input id="days" type="number" min="0" value="30" placeholder="Days">
<input id="hours" type="number" min="0" max="23" value="0" placeholder="Hours">
<input id="minutes" type="number" min="0" max="59" value="0" placeholder="Minutes">
</div>
<input id="expiry" class="hidden" type="datetime-local">
</div>
<div>
<label>Device Limit (1–99999)</label>
<input id="limit" type="number" min="1" max="99999" value="1">
<label>Custom Key Suffix (optional; UL- is added automatically)</label>
<input id="customSuffix" maxlength="80" placeholder="e.g. PREMIUM2026">
<button onclick="makeAdminKey()">Generate Key</button>
<pre id="newkey"></pre>
<p id="keymsg" class="msg"></p>
</div>
</div>
<button class="secondary" onclick="loadKeys()">Refresh Keys</button>
<div id="keys"></div>
</div>

<div class="panel">
<h2>Connected Device Information</h2>
<p class="muted">Multiple keys supported per device. Expired keys have only their own binding automatically removed without affecting other active keys on the same device.</p>
<button class="secondary" onclick="loadDevices()">Refresh Devices</button>
<div id="devices">Loading...</div>
</div>

<div class="panel">
<h2>Subadmin Management</h2>
<div class="grid">
<input id="newuser" placeholder="New username">
<input id="newpass" type="password" placeholder="Password (8+ chars)">
</div>
<button onclick="createSub()">Create Subadmin</button>
<p id="submsg" class="msg"></p>
<div id="subs"></div>
</div>

<div class="panel">
<h2>Package &amp; Price Management Dashboard</h2>
<p class="muted">Create, edit, enable/disable, or remove customer &amp; reseller packages. Customer UPI App (<span id="pkgUpiBadge">9339310095@ybl</span>) syncs live via Package Version <b>v<span id="pkgVersionBadge">1</span></b>.</p>
<h3>Active &amp; Disabled Packages</h3>
<div id="planList">Loading packages...</div>

<h3>Create New Package</h3>
<div class="grid">
<input id="newPlanName" placeholder="Package Name (e.g. 60 Days VIP)">
<input id="newPlanDays" type="number" min="1" placeholder="Duration (Days)">
<input id="newPlanPrice" type="number" min="0" placeholder="Price">
<select id="newPlanCurrency">
<option value="INR">INR (₹)</option>
<option value="USD">USD ($)</option>
</select>
<input id="newPlanDesc" placeholder="Description (optional)">
</div>
<button class="green" onclick="addCustomPlan()">Create Package</button>

<h3>Subadmin Custom Pricing Rates</h3>
<div class="grid">
<select id="rateSubadmin"></select>
<select id="ratePlan"></select>
<input id="ratePrice" type="number" min="0" placeholder="Custom Price">
</div>
<label><input id="rateActive" type="checkbox" checked> Plan Enabled for Selected Subadmin</label>
<button onclick="saveSubadminRate()">Save Subadmin Rate</button>
<div id="subRatesList"></div>
<p id="pricemsg" class="msg"></p>

<hr>
<h3>Key Pricing &amp; Wallet Ledger History</h3>
<button class="secondary" onclick="loadTransactions()">Wallet Transactions</button>
<button class="secondary" onclick="loadKeyTransactions()">Key Purchase &amp; Upgrade History</button>
<div id="tx"></div>
</div>

<div class="panel">
<h2>PUBLIC PURCHASES / PAYMENT REVIEW</h2>
<p class="muted">Main Admin Only. Customer UPI Payee: <b>9339310095@ybl</b>. Orders approved automatically via screenshot checks issue <b>PROVISIONAL</b> keys (not bank verified) until confirmed or revoked here.</p>
<div id="purchaseSummary" class="msg">Loading purchase stats...</div>
<div class="grid">
<input id="pSearch" placeholder="Search Order ID, UTR/Txn ID, Key, Device, Package...">
<select id="pPackageFilter">
<option value="">All Packages</option>
</select>
<select id="pMethodFilter">
<option value="">All Payment Methods</option>
<option value="PHONEPE">PhonePe</option>
<option value="GPAY">Google Pay</option>
<option value="PAYTM">Paytm</option>
<option value="BHIM">BHIM UPI</option>
<option value="UPI_OTHER">Other UPI</option>
<option value="QR_OTHER_PHONE">QR (Another Phone)</option>
</select>
<select id="pStatusFilter">
<option value="">All Payment Statuses</option>
<option value="Pending">Pending</option>
<option value="Provisional">Provisional</option>
<option value="Pending Review">Pending Review</option>
<option value="Successful">Successful (Confirmed)</option>
<option value="Rejected">Rejected</option>
<option value="Cancelled">Cancelled</option>
<option value="Failed">Failed</option>
<option value="Expired">Expired</option>
</select>
<select id="pKeyStatusFilter">
<option value="">All Key Statuses</option>
<option value="PROVISIONAL">PROVISIONAL</option>
<option value="ACTIVE">ACTIVE</option>
<option value="REVOKED">REVOKED</option>
<option value="EXPIRED">EXPIRED</option>
<option value="NONE">No Key Issued</option>
</select>
<select id="pActFilter">
<option value="">All Activation Statuses</option>
<option value="Pending">Key Pending Activation</option>
<option value="Activated">Key Activated</option>
</select>
<input id="pFromDate" type="date" title="From date">
<input id="pToDate" type="date" title="To date">
</div>
<button onclick="loadPurchases()">Apply Filters &amp; Refresh Orders</button>
<button class="secondary" onclick="resetPurchaseFilters()">Clear Filters</button>
<p id="purchasemsg" class="msg"></p>
<div id="adminShotModal" class="item hidden"></div>
<div id="adminDetailModal" class="item hidden"></div>
<div id="purchaseList">Loading customer orders...</div>
</div>

<div class="panel">
<h2>App Update Management</h2>
<input id="vc" type="number" placeholder="Version Code">
<input id="vn" placeholder="Version Name">
<input id="url" placeholder="GitHub Release APK URL">
<textarea id="umsg" placeholder="Update message"></textarea>
<label><input id="force" type="checkbox"> Force Update</label>
<button onclick="saveUpdate()">Save Update</button>
<p id="upmsg" class="msg"></p>
</div>

<div class="panel">
<h2>Flash Pop-up Management</h2>
<label><input id="flashActive" type="checkbox"> Enable Flash Pop-up</label>
<input id="flashTitle" placeholder="Flash Pop-up Title">
<textarea id="flashMessage" placeholder="Flash Pop-up Message"></textarea>
<label>Optional File Upload (VPN Update APK or ZIP &rarr; GitHub Releases)</label>
<input id="flashFileInput" type="file" accept=".apk,.zip">
<button class="secondary" type="button" onclick="uploadFlashFile()">Upload APK/ZIP to GitHub Releases</button>
<input id="flashFileUrl" placeholder="Optional GitHub Releases APK/ZIP URL (leave blank for no download)">
<input id="flashFileName" placeholder="Optional File Name (auto-filled)">
<button type="button" onclick="saveFlash()">Save Flash Pop-up</button>
<button class="danger" type="button" onclick="clearFlashFile()">Remove File</button>
<p id="flashmsg" class="msg"></p>
</div>

<button class="secondary" onclick="logout()">Logout</button>
</section>

<section id="subdash" class="hidden">
<div class="panel">
<h2>Subadmin Dashboard</h2>
<p id="wallet" class="msg"></p>
<div id="subPlansBanner" class="muted"></div>
<button class="secondary" onclick="loadSubKeys()">Refresh My Keys</button>
<div id="subkeys"></div>
</div>

<div class="panel">
<h3>Generate New Activation Key</h3>
<label>Validity Mode</label>
<select id="smode" onchange="toggleMode('s')">
<option value="plan">Select Plan</option>
<option value="duration">Custom Duration</option>
<option value="expiry">Exact expiry</option>
</select>
<select id="splanSelect"></select>
<div id="scustomDurBox" class="hidden">
<input id="sdays" type="number" min="0" value="30" placeholder="Days">
<input id="shours" type="number" min="0" max="23" value="0" placeholder="Hours">
<input id="sminutes" type="number" min="0" max="59" value="0" placeholder="Minutes">
</div>
<input id="sexpiry" class="hidden" type="datetime-local">
<label>Custom Key Suffix (optional; UL- is added automatically)</label>
<input id="scustomSuffix" maxlength="80" placeholder="e.g. PREMIUM2026">
<button onclick="makeSubKey()">Purchase &amp; Generate Key</button>
<pre id="snewkey"></pre>
<p id="smsg" class="msg"></p>
</div>

<div class="panel">
<h3>My Financial &amp; Key Transactions</h3>
<button class="secondary" onclick="loadMyTx()">Wallet History</button>
<button class="secondary" onclick="loadMyKeyTx()">Key Purchase / Upgrade History</button>
<div id="mytx"></div>
</div>

<button class="secondary" onclick="logout()">Logout</button>
</section>
</main>

<script>
let token=sessionStorage.getItem("ul_token")||"";
let role=sessionStorage.getItem("ul_role")||"";
let cachedPlans=[];
let cachedSubs=[];

const $=id=>document.getElementById(id);

const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({
  "&":"&amp;",
  "<":"&lt;",
  ">":"&gt;",
  '"':"&quot;",
  "'":"&#39;"
}[c]));

async function request(path,method="GET",body){
  const r=await fetch("/api"+path,{
    method,
    headers:{
      "Content-Type":"application/json",
      "Authorization":"Bearer "+token
    },
    body:body?JSON.stringify(body):undefined
  });

  let d;
  try{ d=await r.json(); }catch{ throw Error("Invalid server response"); }
  if(!r.ok){
    throw Error(d.detail ? d.error + ": " + d.detail : (d.error || "Request failed"));
  }
  return d;
}

function show(){
  $("login").classList.add("hidden");
  $("publicBuy")?.classList.add("hidden");
  $(role==="admin"?"admin":"subdash").classList.remove("hidden");
}

function toggleMode(prefix){
  const m=$(prefix+"mode").value;
  $(prefix+"planSelect").classList.toggle("hidden", m!=="plan");
  $(prefix+"customDurBox").classList.toggle("hidden", m!=="duration");
  $(prefix+"expiry").classList.toggle("hidden", m!=="expiry");
}

async function adminLogin(){
  const button = $("adminLoginBtn");
  const message = $("loginmsg");
  const password = $("apass").value;

  if(!password.trim()){
    message.textContent = "Enter admin password";
    $("apass").focus();
    return;
  }

  if(button) button.disabled = true;
  message.textContent = "Signing in...";

  try{
    const r = await fetch("/api/admin/login",{
      method:"POST",
      headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({password})
    });
    const raw = await r.text();
    let d;
    try{ d = JSON.parse(raw); }catch{ throw Error("Server returned an invalid response (HTTP " + r.status + ")"); }
    if(!r.ok || d.ok !== true || !d.token){
      throw Error(d.error || d.detail || ("Login failed (HTTP " + r.status + ")"));
    }
    saveSession(d.token,"admin");
    await start();
    message.textContent = "";
  }catch(e){
    message.textContent = e?.message || "Admin login failed";
  }finally{
    if(button) button.disabled = false;
  }
}

async function subLogin(){
  const username = $("suser").value.trim();
  const password = $("spass").value;
  const button = document.querySelector('button[onclick="subLogin()"]');
  if(!username){ alert("Enter subadmin username"); $("suser").focus(); return; }
  if(!password){ alert("Enter subadmin password"); $("spass").focus(); return; }
  if(button) button.disabled = true;
  try{
    const d = await request("/subadmin/login","POST",{ username, password });
    if(!d.ok || !d.token) throw Error(d.error || "Subadmin login failed");
    saveSession(d.token,"subadmin");
    await start();
  }catch(e){
    alert(e.message || "Subadmin login failed");
  }finally{
    if(button) button.disabled = false;
  }
}

function saveSession(t,r){
  token=t; role=r;
  sessionStorage.setItem("ul_token",t);
  sessionStorage.setItem("ul_role",r);
}

async function start(){
  show();
  if(role==="admin"){
    await Promise.all([
      loadPricing(),
      loadPurchases(),
      loadKeys(),
      loadDevices(),
      loadSubs(),
      loadUpdate(),
      loadFlash()
    ]);
  }else{
    await Promise.all([
      loadWallet(),
      loadSubKeys(),
      loadMyTx()
    ]);
  }
}

function logout(){
  sessionStorage.clear();
  location.reload();
}

function validity(prefix){
  const m=$(prefix+"mode").value;
  if(m==="plan"){
    const planId=$(prefix+"planSelect").value;
    if(!planId) throw Error("Select a pricing plan");
    return {planId};
  }
  if(m==="expiry"){
    let x=new Date($(prefix+"expiry").value);
    if(!$(prefix+"expiry").value||x<=new Date()) throw Error("Choose future expiry");
    return {expiresAt:x.toISOString()};
  }
  let d=Number($(prefix+"days").value);
  let h=Number($(prefix+"hours").value);
  let min=Number($(prefix+"minutes").value);
  let n=d*1440+h*60+min;
  if(!Number.isSafeInteger(n)||n<1||n>3650*1440) throw Error("Validity must be 1 minute–3650 days");
  return {durationMinutes:n};
}

async function copyKey(key){
  try{
    await navigator.clipboard.writeText(String(key));
    alert("Key copied");
  }catch(e){
    const area=document.createElement("textarea");
    area.value=String(key);
    document.body.appendChild(area);
    area.select();
    const ok=document.execCommand("copy");
    area.remove();
    alert(ok?"Key copied":"Copy failed; please copy manually");
  }
}

async function upgradeOrResetKey(key, action, isSubadmin=false){
  const activePlans=(cachedPlans||[]).filter(p=>p.active);
  const hint=activePlans.map(p=>p.durationDays+"d ($"+p.price+")").join(", ");
  const raw=prompt((action==="UPGRADE"?"Upgrade Duration":"Paid Reset")+" — enter days (Plans: "+hint+")","30");
  if(raw===null) return;
  const days=Number(raw);
  if(!Number.isSafeInteger(days)||days<1||days>3650){
    alert("Enter a whole number from 1 to 3650 days");
    return;
  }
  const matchedPlan=activePlans.find(p=>p.durationDays===days);
  const durationMinutes=days*1440;
  if(isSubadmin){
    try{
      const q=await request("/subadmin/pricing/preview?key="+encodeURIComponent(key)+"&action="+action+(matchedPlan?"&planId="+encodeURIComponent(matchedPlan.id):"&durationMinutes="+durationMinutes));
      if(!q.sufficientBalance){
        alert("Insufficient balance! Required diff: $"+q.additionalCharge+" (New plan $"+q.planPrice+" - Previously paid $"+q.previouslyPaid+"). Available: $"+q.availableBalance);
        return;
      }
      if(!confirm((action==="UPGRADE"?"Upgrade key":"Reset key")+" to "+q.planName+"?\\nPreviously paid: $"+q.previouslyPaid+"\\nNew plan price: $"+q.planPrice+"\\nAdditional charge: $"+q.additionalCharge+"\\nBalance after: $"+(q.availableBalance-q.additionalCharge))) return;
    }catch(e){
      alert(e.message);
      return;
    }
  }else{
    if(!confirm((action==="UPGRADE"?"Upgrade this key to ":"Reset this key (clears device bindings) to ")+days+" days?")) return;
  }

  try{
    const route=(isSubadmin?"/subadmin":"/admin")+(action==="UPGRADE"?"/keys/upgrade":"/keys/reset");
    const body={key, requestId:crypto.randomUUID()};
    if(matchedPlan) body.planId=matchedPlan.id; else body.durationMinutes=durationMinutes;
    const res=await request(route,"POST",body);
    alert((action==="UPGRADE"?"Key upgraded":"Key reset")+"! Charged: $"+res.charged+" | New Expiry: "+res.expiresAt);
    if(isSubadmin){
      await Promise.all([loadWallet(), loadSubKeys(), loadMyKeyTx()]);
    }else{
      await loadKeys();
    }
  }catch(e){
    alert(e.message);
  }
}

async function makeAdminKey(){
  try{
    const d=await request(
      "/admin/keys/generate",
      "POST",
      {...validity(""),maxDevices:Number($("limit").value),customSuffix:$("customSuffix").value.trim(),requestId:crypto.randomUUID()}
    );
    $("newkey").textContent=d.key+"\\nExpires: "+d.expiresAt+"\\nPlan: "+d.planName+" ($"+d.planPrice+")";
    $("keymsg").textContent="Created";
    await loadKeys();
  }catch(e){
    $("keymsg").textContent=e.message;
  }
}

async function loadKeys(){
  try{
    const d=await request("/admin/keys");
    $("keys").innerHTML=d.keys.map(k=>\`
      <div class="item">
        <b>\${esc(k.key_hint)}</b><br>
        Status: <b>\${esc(k.status)}</b> | Devices: \${k.device_count}/\${k.max_devices} | Paid: <b>$\${k.paid_amount||0}</b> (\${k.duration_days||0}d)<br>
        Created by: <b>\${esc(k.creator_type)}\${k.creator_username ? " — "+esc(k.creator_username)+" (ID: "+esc(k.owner_id)+")" : k.owner_id === "MAIN" ? "" : " — ID: "+esc(k.owner_id)}</b><br>
        Activated: \${esc(k.activated_at||"Not yet")} | Expiry: \${esc(k.expires_at)}<br>
        <button class="secondary" onclick="copyKey('\${esc(k.key_hint)}')">COPY KEY</button>
        <button onclick="upgradeOrResetKey('\${esc(k.key_hint)}','UPGRADE',false)">UPGRADE KEY</button>
        <button class="warn" onclick="upgradeOrResetKey('\${esc(k.key_hint)}','RESET',false)">RESET KEY</button>
        <button class="danger" onclick="keyStatus('\${esc(k.key_hint)}',true)">Disable</button>
        <button class="green" onclick="keyStatus('\${esc(k.key_hint)}',false)">Enable</button>
        <button class="danger" onclick="deleteKey('\${esc(k.key_hint)}')">Permanently Delete</button>
      </div>
    \`).join("")||"No keys";
  }catch(e){
    $("keymsg").textContent=e.message;
  }
}

async function loadDevices(){
  const target=$("devices");
  if(!target) return;
  try{
    const d=await request("/admin/devices");
    target.innerHTML=(d.devices||[]).map(x=>\`
      <div class="item">
        <b>Device ID:</b> \${esc(x.device_id)}<br>
        <b>Device:</b> \${esc(x.device_name||"Not supplied")} \${esc(x.device_model||"")}<br>
        <b>OS / App:</b> \${esc(x.os_version||"Not supplied")} / \${esc(x.app_version||"Not supplied")}<br>
        <b>Activation Key:</b> \${esc(x.key_hint||"Unknown / Master key")}<br>
        <b>Created by:</b> \${esc(x.creator_type)}\${x.creator_username ? " — "+esc(x.creator_username)+" (ID: "+esc(x.owner_id)+")" : x.owner_id && x.owner_id!=="MAIN" ? " — ID: "+esc(x.owner_id) : ""}<br>
        <b>First connected:</b> \${esc(x.created_at||"")} | <b>Last seen:</b> \${esc(x.last_seen||"")}
      </div>\`).join("")||"No connected devices yet";
  }catch(e){target.textContent=e.message||"Could not load devices";}
}

async function keyStatus(key,revoked){
  try{ await request("/admin/keys/status","POST",{key,revoked}); await loadKeys(); }catch(e){ alert(e.message); }
}

async function deleteKey(key){
  if(!confirm("Permanently delete this key and its linked device records? Financial history is preserved."))return;
  try{ await request("/admin/keys/delete","POST",{key}); await loadKeys(); }catch(e){ alert(e.message); }
}

async function createSub(){
  try{
    await request("/admin/subadmins","POST",{ username:$("newuser").value, password:$("newpass").value });
    $("submsg").textContent="Subadmin created";
    $("newpass").value="";
    await loadSubs();
  }catch(e){
    $("submsg").textContent=e.message;
  }
}

async function loadSubs(){
  try{
    const d=await request("/admin/subadmins");
    cachedSubs=d.subadmins||[];
    const rateSub=$("rateSubadmin");
    if(rateSub){
      rateSub.innerHTML=cachedSubs.map(s=>\`<option value="\${esc(s.id)}">\${esc(s.username)} ($\${s.balance})</option>\`).join("")||"<option value=''>No subadmins</option>";
    }
    $("subs").innerHTML=cachedSubs.map(s=>\`
      <div class="item">
        <b>\${esc(s.username)}</b> | Balance $\${s.balance} | Keys \${s.total_keys} | \${s.active?"Active":"Disabled"}<br>
        <button onclick="walletOp('\${s.id}','add')">Add balance</button>
        <button onclick="walletOp('\${s.id}','deduct')">Deduct</button>
        <button onclick="walletOp('\${s.id}','reset')">Reset balance</button>
        <button onclick="resetPass('\${s.id}')">Reset password</button>
        <button onclick="subStatus('\${s.id}',\${!s.active})">\${s.active?"Disable":"Enable"}</button>
        <button class="danger" onclick="deleteSub('\${s.id}')">Permanently Delete</button>
        <button class="secondary" onclick="subTx('\${s.id}')">Wallet Tx</button>
      </div>
    \`).join("")||"No subadmins";
  }catch(e){
    $("submsg").textContent=e.message;
  }
}

async function walletOp(id,type){
  let amount=type==="reset"?1:Number(prompt("Amount in USD"));
  if(!Number.isInteger(amount)||amount<1)return;
  let note=prompt("Note (optional)")||"";
  try{
    await request("/admin/subadmins/balance","POST",{ subadminId:id, type, amount, note, requestId:crypto.randomUUID() });
    await loadSubs();
  }catch(e){ alert(e.message); }
}

async function resetPass(id){
  let p=prompt("New password (at least 8 characters)");
  if(!p)return;
  try{ await request("/admin/subadmins/password","POST",{ subadminId:id, password:p }); alert("Password reset"); }catch(e){ alert(e.message); }
}

async function subStatus(id,active){
  try{ await request("/admin/subadmins/status","POST",{ subadminId:id, active }); await loadSubs(); }catch(e){ alert(e.message); }
}

async function deleteSub(id){
  if(!confirm("Delete this Subadmin? Their keys will be revoked; financial and key history retained."))return;
  try{ await request("/admin/subadmins/delete","POST",{subadminId:id}); await loadSubs(); }catch(e){ alert(e.message); }
}

function fmtCurr(curr){
  return curr==="USD" ? "$" : "₹";
}

async function loadPricing(){
  try{
    const d=await request("/admin/pricing");
    cachedPlans=d.plans||[];
    if($("pkgVersionBadge")) $("pkgVersionBadge").textContent=String(d.version||1);
    const opts=cachedPlans.filter(p=>p.active).map(p=>\`<option value="\${esc(p.id)}">\${esc(p.name)} — \${fmtCurr(p.currency)}\${p.price}</option>\`).join("");
    if($("planSelect")) $("planSelect").innerHTML=opts||"<option value=''>No active plans</option>";
    if($("ratePlan")) $("ratePlan").innerHTML=cachedPlans.map(p=>\`<option value="\${esc(p.id)}">\${esc(p.name)} (\${fmtCurr(p.currency)}\${p.price})</option>\`).join("");

    if($("pPackageFilter")){
      const curPkgFilter=$("pPackageFilter").value;
      $("pPackageFilter").innerHTML="<option value=''>All Packages</option>"+cachedPlans.map(p=>\`<option value="\${esc(p.id)}">\${esc(p.name)}</option>\`).join("");
      $("pPackageFilter").value=curPkgFilter;
    }

    $("planList").innerHTML=cachedPlans.map(p=>\`
      <div class="item">
        <div class="grid">
          <input id="pname_\${esc(p.id)}" value="\${esc(p.name)}" placeholder="Package Name">
          <input id="pdays_\${esc(p.id)}" type="number" min="1" value="\${p.durationDays}" placeholder="Days">
          <input id="pprice_\${esc(p.id)}" type="number" min="0" value="\${p.price}" placeholder="Price">
          <select id="pcurr_\${esc(p.id)}">
            <option value="INR"\${(p.currency||"INR")==="INR"?" selected":""}>INR (₹)</option>
            <option value="USD"\${p.currency==="USD"?" selected":""}>USD ($)</option>
          </select>
        </div>
        <input id="pdesc_\${esc(p.id)}" value="\${esc(p.description||"")}" placeholder="Description (optional)">
        <button onclick="savePlanRow('\${esc(p.id)}')">Save</button>
        <button class="\${p.active?"danger":"green"}" onclick="togglePlanStatus('\${esc(p.id)}',\${!p.active})">\${p.active?"Disable":"Enable"}</button>
        <button class="danger" onclick="deletePackage('\${esc(p.id)}')">Delete</button>
      </div>
    \`).join("")||"No packages";

    const rates=d.subadminRates||[];
    $("subRatesList").innerHTML=rates.map(r=>\`
      <div class="item">
        Subadmin: <b>\${esc(r.subadmin_username||r.subadmin_id)}</b> |
        Plan: <b>\${esc(r.plan_name||r.plan_id)}</b> |
        Custom Price: <b>$\${r.price}</b> |
        Status: \${r.active?"Enabled":"Disabled"}
        <button class="danger" onclick="removeSubadminRate('\${esc(r.subadmin_id)}','\${esc(r.plan_id)}')">Reset to Global</button>
      </div>
    \`).join("")||"<p class='muted'>No Subadmin custom overrides set (all Subadmins use global plan prices).</p>";
  }catch(e){
    $("pricemsg").textContent=e.message;
  }
}

async function savePlanRow(id){
  try{
    const name=$("pname_"+id).value.trim();
    const durationDays=Number($("pdays_"+id).value);
    const price=Number($("pprice_"+id).value);
    const currency=$("pcurr_"+id)?$("pcurr_"+id).value:"INR";
    const description=$("pdesc_"+id)?$("pdesc_"+id).value.trim():"";
    const existing=cachedPlans.find(p=>p.id===id);
    const res=await request("/admin/packages","POST",{
      id, name, durationDays, price, currency, description, active: existing ? existing.active : true
    });
    $("pricemsg").textContent="Saved package: "+name+" ("+fmtCurr(currency)+price+") • Package Version v"+(res.version||"");
    await loadPricing();
  }catch(e){
    $("pricemsg").textContent=e.message;
  }
}

async function togglePlanStatus(id, active){
  try{
    const res=await request("/admin/packages/status","POST",{ id, active });
    $("pricemsg").textContent="Package "+(active?"enabled":"disabled")+" • Package Version v"+(res.version||"");
    await loadPricing();
  }catch(e){
    $("pricemsg").textContent=e.message;
  }
}

async function deletePackage(id){
  if(!confirm("Delete this package? Past orders and generated keys remain untouched.")) return;
  try{
    const res=await request("/admin/packages/delete","POST",{ id });
    $("pricemsg").textContent=(res.softDeleted?"Archived historical package":"Deleted package")+" • Package Version v"+(res.version||"");
    await loadPricing();
  }catch(e){
    $("pricemsg").textContent=e.message;
  }
}

async function addCustomPlan(){
  try{
    const name=$("newPlanName").value.trim();
    const durationDays=Number($("newPlanDays").value);
    const price=Number($("newPlanPrice").value);
    const currency=$("newPlanCurrency")?$("newPlanCurrency").value:"INR";
    const description=$("newPlanDesc")?$("newPlanDesc").value.trim():"";
    const res=await request("/admin/packages","POST",{ name, durationDays, price, currency, description, active:true });
    $("newPlanName").value=""; $("newPlanDays").value=""; $("newPlanPrice").value="";
    if($("newPlanDesc")) $("newPlanDesc").value="";
    $("pricemsg").textContent="Package created: "+name+" • Package Version v"+(res.version||"");
    await loadPricing();
  }catch(e){
    $("pricemsg").textContent=e.message;
  }
}

function keyStatusBadge(ks){
  if(ks==="ACTIVE") return "<span class='badge badge-ok'>ACTIVE</span>";
  if(ks==="PROVISIONAL") return "<span class='badge badge-warn'>PROVISIONAL</span>";
  if(ks==="REVOKED"||ks==="EXPIRED") return "<span class='badge badge-err'>"+esc(ks)+"</span>";
  return "<span class='badge'>"+esc(ks||"NONE")+"</span>";
}

async function loadPurchases(){
  const target=$("purchaseList");
  if(!target) return;
  try{
    const params=new URLSearchParams();
    const q=$("pSearch")?.value.trim(); if(q) params.set("q",q);
    const pkg=$("pPackageFilter")?.value; if(pkg) params.set("packageId",pkg);
    const pm=$("pMethodFilter")?.value; if(pm) params.set("paymentMethod",pm);
    const ps=$("pStatusFilter")?.value; if(ps) params.set("paymentStatus",ps);
    const ks=$("pKeyStatusFilter")?.value; if(ks) params.set("keyStatus",ks);
    const as=$("pActFilter")?.value; if(as) params.set("activationStatus",as);
    const fd=$("pFromDate")?.value; if(fd) params.set("fromDate",fd);
    const td=$("pToDate")?.value; if(td) params.set("toDate",td);
    const d=await request("/admin/purchases"+(params.toString()?"?"+params.toString():""));
    const s=d.summary||{};
    if($("purchaseSummary")){
      $("purchaseSummary").textContent="Total Orders: "+(s.totalOrders||0)+" | Pending: "+(s.pendingOrders||0)+" | Pending Review: "+(s.pendingReviewOrders||0)+" | Provisional: "+(s.provisionalOrders||0)+" | Confirmed Paid: "+(s.successfulOrders||0)+" | Confirmed Revenue: "+s.confirmedRevenue;
    }
    target.innerHTML=(d.purchases||[]).map(p=>{
      const vrLabel=p.verificationResult==="PROVISIONAL_APPROVED"
        ? "<span class='badge badge-warn'>PROVISIONAL_APPROVED (Screenshot Check Passed — Not Bank Verified)</span>"
        : p.verificationResult==="ADMIN_CONFIRMED"
          ? "<span class='badge badge-ok'>ADMIN_CONFIRMED</span>"
          : p.verificationResult==="REVOKED"||p.verificationResult==="REJECTED"||p.verificationResult==="EXPIRED"
            ? "<span class='badge badge-err'>"+esc(p.verificationResult)+"</span>"
            : "<span class='badge'>"+esc(p.verificationResult||"NONE")+"</span>";
      const reasonsHtml=(p.verificationReasons&&p.verificationReasons.length)
        ? "<div class='muted'>Check Result: "+esc(p.verificationReasons.join(" | "))+"</div>"
        : "";
      return \`
      <div class="item">
        <b>Order ID: \${esc(p.orderId)}</b> | Package: <b>\${esc(p.packageName)}</b> (\${p.durationDays}d) | Amount: <b>\${fmtCurr(p.currency)}\${p.amount} \${esc(p.currency)}</b><br>
        Customer/Device Ref: <b>\${esc(p.customerRef||"-")}</b> (Device: \${esc(p.deviceId)})<br>
        Method: <b>\${esc(p.paymentMethod)}</b> | Receiver UPI: <b>\${esc(p.recipientUpi)}</b> | Txn ID / UTR: <b>\${esc(p.upiTxnRef||"-")}</b><br>
        Payment Date/Time: <b>\${esc((p.paymentDate||p.paymentTime)?((p.paymentDate+" "+p.paymentTime).trim()):"-")}</b> | Payment Status: <b>\${esc(p.paymentStatus)}</b> | Activation: <b>\${esc(p.activationStatus)}</b><br>
        Auto Verification: \${vrLabel} | Key Status: \${keyStatusBadge(p.keyStatus)}<br>
        \${reasonsHtml}
        \${p.generatedKeyHint?"Key Generated: <b>"+esc(p.generatedKeyHint)+"</b><br>":""}
        Created: \${esc(p.createdAt)}\${p.screenshotUploadedAt?" | Screenshot Uploaded: "+esc(p.screenshotUploadedAt):""}\${p.paidAt?" | Paid: "+esc(p.paidAt):""}\${p.activatedAt?" | Activated: "+esc(p.activatedAt):""}<br>
        \${p.adminNote?"<span class='muted'>Admin Note: "+esc(p.adminNote)+"</span><br>":""}
        \${p.hasScreenshot ? \`<button onclick="viewPurchaseScreenshot('\${esc(p.orderId)}')">View Screenshot</button>\` : ""}
        \${p.generatedKeyHint ? \`<button class="secondary" onclick="copyKey('\${esc(p.generatedKeyHint)}')">Copy Key</button>\` : ""}
        \${(!p.generatedKeyHint || p.keyStatus==="PROVISIONAL") ? \`<button class="green" onclick="adminPurchaseDecision('\${esc(p.orderId)}','APPROVE')">\${p.keyStatus==="PROVISIONAL"?"Confirm &amp; Promote ACTIVE":"Confirm Payment &amp; Issue Key"}</button>\` : ""}
        \${(p.generatedKeyHint && p.keyStatus!=="REVOKED") ? \`<button class="danger" onclick="adminPurchaseDecision('\${esc(p.orderId)}','REVOKE')">Disable / Revoke Key</button>\` : ""}
        \${(p.generatedKeyHint && p.keyStatus==="REVOKED") ? \`<button class="green" onclick="adminPurchaseDecision('\${esc(p.orderId)}','ENABLE')">Enable Key</button>\` : ""}
        \${(p.paymentStatus!=="Successful" && p.paymentStatus!=="Rejected") ? \`<button class="warn" onclick="adminPurchaseDecision('\${esc(p.orderId)}','REJECT')">Reject Order</button>\` : ""}
        <button class="secondary" onclick="viewPurchaseDetail('\${esc(p.orderId)}')">History &amp; Details</button>
      </div>\`;
    }).join("")||"No purchase orders match the selected filters.";
  }catch(e){
    target.textContent=e.message||"Could not load purchases";
  }
}

function resetPurchaseFilters(){
  if($("pSearch")) $("pSearch").value="";
  if($("pPackageFilter")) $("pPackageFilter").value="";
  if($("pMethodFilter")) $("pMethodFilter").value="";
  if($("pStatusFilter")) $("pStatusFilter").value="";
  if($("pKeyStatusFilter")) $("pKeyStatusFilter").value="";
  if($("pActFilter")) $("pActFilter").value="";
  if($("pFromDate")) $("pFromDate").value="";
  if($("pToDate")) $("pToDate").value="";
  loadPurchases();
}

async function adminPurchaseDecision(orderId, action){
  let upiTxnRef="";
  if(action==="APPROVE"){
    upiTxnRef=prompt("Enter or verify UPI Transaction Ref / UTR (leave blank to keep existing):")||"";
  }
  const label=action==="REVOKE"?"Revoke/Disable key":action==="REJECT"?"Reject order":action==="ENABLE"?"Re-enable key":"Confirm payment";
  const reason=prompt(label+" reason / admin note (saved to audit trail):")||"";
  try{
    const res=await request("/admin/purchases/decision","POST",{ orderId, action, reason:reason.trim(), upiTxnRef:upiTxnRef.trim() });
    $("purchasemsg").textContent="Action "+action+" saved for Order "+orderId+(res.key?" (Key: "+res.key+")":"");
    await Promise.all([loadPurchases(), loadKeys()]);
  }catch(e){
    alert(e.message);
  }
}

async function viewPurchaseScreenshot(orderId){
  const box=$("adminShotModal");
  if(!box) return;
  box.classList.remove("hidden");
  box.innerHTML="Loading private screenshot securely...";
  try{
    const d=await request("/admin/purchases/screenshot?orderId="+encodeURIComponent(orderId)+"&format=json");
    const s=d.screenshot;
    box.innerHTML=\`
      <div style="display:flex;justify-content:space-between;align-items:center">
        <b>Screenshot Preview — Order \${esc(s.orderId)}</b>
        <button class="secondary" onclick="\$('adminShotModal').classList.add('hidden')">Close Preview</button>
      </div>
      <p class="muted">MIME: \${esc(s.mimeType)} | Size: \${Math.round((s.byteSize||0)/1024)} KB | Dimensions: \${s.width}x\${s.height} | Uploaded: \${esc(s.uploadedAt)}<br>SHA-256: \${esc(s.sha256Hash)}</p>
      <img class="shot-preview" src="\${esc(s.dataUrl)}" alt="Payment Screenshot">
      \${s.ocrText ? \`<pre class="msg" style="max-height:180px;overflow:auto">\${esc(s.ocrText)}</pre>\` : ""}
    \`;
  }catch(e){
    box.innerHTML="<span class='msg'>"+esc(e.message)+"</span> <button class='secondary' onclick=\\"\$('adminShotModal').classList.add('hidden')\\">Close</button>";
  }
}

async function viewPurchaseDetail(orderId){
  const box=$("adminDetailModal");
  try{
    const d=await request("/admin/purchases/detail?orderId="+encodeURIComponent(orderId));
    const p=d.purchase;
    const k=d.keyInfo;
    const logs=(d.auditLogs||[]).map(a=>\`<div style="border-top:1px solid #293d5b;padding:4px 0">[\${esc(a.created_at)}] <b>\${esc(a.actor)}</b> &rarr; <b>\${esc(a.action)}</b>\${a.reason?" — "+esc(a.reason):""}</div>\`).join("")||"<div class='muted'>No audit entries</div>";
    if(box){
      box.classList.remove("hidden");
      box.innerHTML=\`
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b>Full Order &amp; Audit History — \${esc(p.orderId)}</b>
          <button class="secondary" onclick="\$('adminDetailModal').classList.add('hidden')">Close Details</button>
        </div>
        <p>Package: <b>\${esc(p.packageName)}</b> (\${p.durationDays}d, \${fmtCurr(p.currency)}\${p.amount}) | Payee: \${esc(p.recipientUpi)}<br>
        Customer/Device Ref: \${esc(p.customerRef||"-")} | Device ID: \${esc(p.deviceId)}<br>
        Payment Status: <b>\${esc(p.paymentStatus)}</b> | Verification: <b>\${esc(p.verificationResult)}</b> | UTR: <b>\${esc(p.upiTxnRef||"-")}</b><br>
        Key: <b>\${esc(p.generatedKeyHint||"None")}</b> | Key Status: <b>\${esc(p.keyStatus)}</b>\${k?" | Expires: "+esc(k.expires_at):""} | Bound Devices: \${(d.devices||[]).length}</p>
        <b>Audit Trail:</b>
        \${logs}
      \`;
    }
  }catch(e){
    alert(e.message);
  }
}

async function saveSubadminRate(){
  try{
    await request("/admin/pricing/subadmin","POST",{
      subadminId:$("rateSubadmin").value,
      planId:$("ratePlan").value,
      price:Number($("ratePrice").value),
      active:$("rateActive").checked
    });
    $("pricemsg").textContent="Subadmin custom rate saved";
    await loadPricing();
  }catch(e){
    $("pricemsg").textContent=e.message;
  }
}

async function removeSubadminRate(subadminId, planId){
  try{
    await request("/admin/pricing/subadmin","POST",{ subadminId, planId, remove:true });
    $("pricemsg").textContent="Subadmin rate reset to global plan price";
    await loadPricing();
  }catch(e){
    $("pricemsg").textContent=e.message;
  }
}

async function loadTransactions(){
  try{
    const d=await request("/admin/wallet/transactions");
    $("tx").innerHTML=d.transactions.map(t=>\`
      <div class="item">
        <b>\${esc(t.username||t.subadmin_id)}</b> | \${esc(t.type)} | $\${t.amount} |
        Bal: $\${t.balance_before||0} &rarr; $\${t.balance_after||0} | \${esc(t.created_at)}<br>
        \${t.key_hint?"Key: "+esc(t.key_hint)+" | ":""}\${esc(t.note)}
      </div>
    \`).join("")||"No transactions";
  }catch(e){ $("tx").textContent=e.message; }
}

async function loadKeyTransactions(){
  try{
    const d=await request("/admin/key-transactions");
    $("tx").innerHTML=d.transactions.map(t=>\`
      <div class="item">
        <b>\${esc(t.action_type)}</b> | Key: <b>\${esc(t.key_hint)}</b> | Owner: \${esc(t.owner_name||t.owner_id)}<br>
        Plan: \${esc(t.plan_name)} ($\${t.plan_price}) | Prev Paid: $\${t.previous_paid_amount} | <b>Charged: $\${t.charged_amount}</b> | Total Paid: $\${t.new_total_paid}<br>
        Expiry: \${esc(t.previous_expires_at||"-")} &rarr; \${esc(t.new_expires_at)} | \${esc(t.created_at)}<br>
        \${esc(t.note)}
      </div>
    \`).join("")||"No key transactions";
  }catch(e){ $("tx").textContent=e.message; }
}

async function subTx(id){
  try{
    const d=await request("/admin/wallet/transactions?subadminId="+encodeURIComponent(id));
    $("tx").innerHTML=d.transactions.map(t=>\`
      <div class="item">
        \${esc(t.type)} | $\${t.amount} | Bal: $\${t.balance_before||0} &rarr; $\${t.balance_after||0} | \${esc(t.created_at)}<br>
        \${t.key_hint?"Key: "+esc(t.key_hint)+" | ":""}\${esc(t.note)}
      </div>
    \`).join("")||"No transactions";
  }catch(e){ alert(e.message); }
}

async function saveUpdate(){
  try{
    await request("/admin/update","POST",{
      versionCode:Number($("vc").value),
      versionName:$("vn").value,
      downloadUrl:$("url").value,
      message:$("umsg").value,
      forceUpdate:$("force").checked
    });
    $("upmsg").textContent="Update settings saved";
  }catch(e){ $("upmsg").textContent=e.message; }
}

async function loadUpdate(){
  try{
    const d=await request("/admin/update");
    $("vc").value=d.versionCode; $("vn").value=d.versionName;
    $("url").value=d.downloadUrl; $("umsg").value=d.message;
    $("force").checked=d.forceUpdate;
  }catch(e){ $("upmsg").textContent=e.message; }
}

async function loadFlash(){
  try{
    const d=await request("/admin/flash");
    $("flashActive").checked=!!d.active; $("flashTitle").value=d.title||"";
    $("flashMessage").value=d.message||""; $("flashFileUrl").value=d.fileUrl||"";
    $("flashFileName").value=d.fileName||"";
  }catch(e){ $("flashmsg").textContent=e.message; }
}

async function saveFlash(){
  try{
    const d=await request("/admin/flash","POST",{
      active:$("flashActive").checked, title:$("flashTitle").value,
      message:$("flashMessage").value, fileUrl:$("flashFileUrl").value,
      fileName:$("flashFileName").value
    });
    $("flashFileUrl").value=d.fileUrl||""; $("flashFileName").value=d.fileName||"";
    $("flashmsg").textContent=d.active ? (d.fileUrl ? "Flash Pop-up enabled with file download" : "Flash Pop-up enabled (message only)") : "Flash Pop-up saved (disabled)";
  }catch(e){ $("flashmsg").textContent=e.message; }
}

function clearFlashFile(){
  $("flashFileInput").value=""; $("flashFileUrl").value=""; $("flashFileName").value="";
  $("flashmsg").textContent="File cleared. Click Save Flash Pop-up to apply.";
}

async function uploadFlashFile(){
  const input=$("flashFileInput");
  const file=input?.files?.[0];
  if(!file){ $("flashmsg").textContent="Please select an .apk or .zip file first"; return; }
  $("flashmsg").textContent="Uploading to GitHub Releases...";
  try{
    const form=new FormData(); form.append("file",file);
    const r=await fetch("/api/admin/flash/upload",{ method:"POST", headers:{ "Authorization":"Bearer "+token }, body:form });
    const d=await r.json();
    if(!r.ok) throw Error(d.detail ? d.error+": "+d.detail : (d.error || "Upload failed"));
    $("flashFileUrl").value=d.fileUrl||""; $("flashFileName").value=d.fileName||"";
    $("flashmsg").textContent="Uploaded to GitHub Releases. Click Save Flash Pop-up to publish.";
  }catch(e){ $("flashmsg").textContent=e.message; }
}

async function loadWallet(){
  const d = await request("/subadmin/me");
  cachedPlans = d.plans || [];
  $("wallet").textContent = "User: " + d.username + " | Available Balance: $" + d.balance;
  $("subPlansBanner").textContent = "Server Pricing: " + (cachedPlans.map(p=>p.name+" $"+p.price).join(" • ") || "None");
  if($("splanSelect")){
    $("splanSelect").innerHTML = cachedPlans.map(p=>\`<option value="\${esc(p.id)}">\${esc(p.name)} — $\${p.price}</option>\`).join("") || "<option value=''>No plans</option>";
  }
}

async function loadSubKeys(){
  try{
    const d=await request("/subadmin/keys");
    $("subkeys").innerHTML=d.keys.map(k=>\`
      <div class="item">
        <b>\${esc(k.key_hint)}</b><br>
        Status: <b>\${esc(k.status)}</b> | Devices: \${k.device_count}/\${k.max_devices} | Paid: <b>$\${k.paid_amount||0}</b> (\${k.duration_days||0}d)<br>
        Activated: \${esc(k.activated_at||"Not yet")} | Expiry: \${esc(k.expires_at)}<br>
        <button class="secondary" onclick="copyKey('\${esc(k.key_hint)}')">COPY KEY</button>
        <button onclick="upgradeOrResetKey('\${esc(k.key_hint)}','UPGRADE',true)">UPGRADE PLAN</button>
        <button class="warn" onclick="upgradeOrResetKey('\${esc(k.key_hint)}','RESET',true)">PAID RESET</button>
        <button onclick="subKeyStatus('\${esc(k.key_hint)}',true)">Disable</button>
        <button onclick="subKeyStatus('\${esc(k.key_hint)}',false)">Enable</button>
        <button class="danger" onclick="subDeleteKey('\${esc(k.key_hint)}')">Delete</button>
      </div>
    \`).join("")||"No keys";
  }catch(e){ $("smsg").textContent=e.message; }
}

async function makeSubKey(){
  try{
    const reqId=crypto.randomUUID();
    const d=await request(
      "/subadmin/keys/generate",
      "POST",
      {...validity("s"),requestId:reqId,customSuffix:$("scustomSuffix").value.trim()}
    );
    $("snewkey").textContent=d.key+"\\nPlan: "+d.planName+"\\nExpires: "+d.expiresAt+"\\nCharged: $"+d.charged+"\\nBalance Left: $"+d.balanceAfter;
    $("smsg").textContent="Key created";
    await Promise.all([loadWallet(), loadSubKeys(), loadMyTx()]);
  }catch(e){ $("smsg").textContent=e.message; }
}

async function subKeyStatus(key,revoked){
  try{ await request("/subadmin/keys/status","POST",{key,revoked}); await loadSubKeys(); }catch(e){ alert(e.message); }
}

async function subDeleteKey(key){
  if(!confirm("Delete this key and its device records? Financial history is preserved."))return;
  try{ await request("/subadmin/keys/delete","POST",{key}); await loadSubKeys(); }catch(e){ alert(e.message); }
}

async function loadMyTx(){
  try{
    const d=await request("/subadmin/wallet/transactions");
    $("mytx").innerHTML=d.transactions.map(t=>\`
      <div class="item">
        <b>\${esc(t.type)}</b> | $\${t.amount} | Bal: $\${t.balance_before||0} &rarr; $\${t.balance_after||0} | \${esc(t.created_at)}<br>
        \${t.key_hint?"Key: "+esc(t.key_hint)+" | ":""}\${esc(t.note)}
      </div>
    \`).join("")||"No transactions";
  }catch(e){ $("mytx").textContent=e.message; }
}

async function loadMyKeyTx(){
  try{
    const d=await request("/subadmin/key-transactions");
    $("mytx").innerHTML=d.transactions.map(t=>\`
      <div class="item">
        <b>\${esc(t.action_type)}</b> | Key: <b>\${esc(t.key_hint)}</b><br>
        Plan: \${esc(t.plan_name)} ($\${t.plan_price}) | Prev Paid: $\${t.previous_paid_amount} | <b>Charged: $\${t.charged_amount}</b> | Total Paid: $\${t.new_total_paid}<br>
        \${esc(t.created_at)} — \${esc(t.note)}
      </div>
    \`).join("")||"No key transactions";
  }catch(e){ $("mytx").textContent=e.message; }
}

// ==========================================
// PUBLIC BUY ACTIVATION KEY + QR + SCREENSHOT
// ==========================================
let pubPackages = [];
let pubSelectedPkgId = "";
let pubSelectedMethod = "PHONEPE";
let pubCurrentOrder = null;
let pubCountdownTimer = null;
let pubPollTimer = null;
let pubClockOffsetMs = 0;

function getPubDeviceId(){
  let id = "";
  try{ id = localStorage.getItem("ul_pub_device_id") || ""; }catch{}
  if(!id){
    const raw = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID().replace(/-/g,"").slice(0,16).toUpperCase()
      : Math.random().toString(36).slice(2,18).toUpperCase();
    id = "WEB-" + raw;
    try{ localStorage.setItem("ul_pub_device_id", id); }catch{}
  }
  return id;
}

function stopPubTimers(){
  if(pubCountdownTimer){ clearInterval(pubCountdownTimer); pubCountdownTimer = null; }
  if(pubPollTimer){ clearInterval(pubPollTimer); pubPollTimer = null; }
}

function openPublicBuy(){
  $("login").classList.add("hidden");
  $("publicBuy").classList.remove("hidden");
  loadPublicPackages();
}

function closePublicBuy(){
  stopPubTimers();
  $("publicBuy").classList.add("hidden");
  $("login").classList.remove("hidden");
}

function pubMethodLabel(code){
  const map = {
    PHONEPE: "PhonePe",
    GPAY: "Google Pay",
    PAYTM: "Paytm",
    BHIM: "BHIM UPI",
    UPI_OTHER: "Other UPI App",
    QR_OTHER_PHONE: "UPI App"
  };
  return map[code] || "UPI App";
}

function renderPubPackages(){
  const list = $("pubPkgList");
  if(!list) return;
  if(!pubPackages.length){
    list.innerHTML = "<div class='muted'>No active packages available right now.</div>";
    return;
  }
  if(!pubSelectedPkgId || !pubPackages.some(function(p){ return p.id === pubSelectedPkgId; })){
    pubSelectedPkgId = pubPackages[0].id;
  }
  list.innerHTML = pubPackages.map(function(p){
    const sel = p.id === pubSelectedPkgId ? " selected" : "";
    return "<div class='pkg-card" + sel + "' data-pkg='" + esc(p.id) + "' onclick=\\"selectPubPackage('" + esc(p.id) + "')\\">"
      + "<div style='font-size:17px;font-weight:bold;color:#58d9ff'>" + esc(p.name) + "</div>"
      + "<div style='font-size:20px;font-weight:bold;margin:6px 0;color:#62f3bd'>" + fmtCurr(p.currency) + esc(p.price) + " <span style='font-size:12px;color:#a9bad0'>" + esc(p.currency || "INR") + "</span></div>"
      + "<div class='muted'>Validity: <b>" + esc(p.durationDays) + " Day(s)</b></div>"
      + (p.description ? "<div class='muted' style='margin-top:4px;font-size:13px'>" + esc(p.description) + "</div>" : "")
      + "</div>";
  }).join("");
}

function selectPubPackage(id){
  pubSelectedPkgId = id;
  renderPubPackages();
}

async function loadPublicPackages(){
  const list = $("pubPkgList");
  const msg = $("pubOrderMsg");
  if(list) list.innerHTML = "Loading live packages...";
  try{
    const r = await fetch("/api/packages", { cache: "no-store" });
    const d = await r.json();
    if(!r.ok || !d.ok) throw Error(d.error || "Could not load packages");
    pubPackages = (d.packages || []).filter(function(p){ return p.active !== false; });
    renderPubPackages();
  }catch(e){
    if(list) list.innerHTML = "<div class='msg'>" + esc(e.message || "Failed to load packages") + "</div>";
    if(msg) msg.textContent = e.message || "";
  }
}

function selectPubMethod(method, btn){
  pubSelectedMethod = method;
  const buttons = document.querySelectorAll("#pubMethodList .method-btn");
  buttons.forEach(function(b){
    b.classList.toggle("selected", b === btn || b.getAttribute("data-method") === method);
  });
  if(pubCurrentOrder && method === "QR_OTHER_PHONE"){
    toggleAnotherPhoneQr(true);
  }
}

async function createPublicOrder(){
  const msg = $("pubOrderMsg");
  const btn = $("pubCreateOrderBtn");
  if(!pubSelectedPkgId){
    if(msg) msg.textContent = "Please select a package first.";
    return;
  }
  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Creating 5-minute payment order...";
  stopPubTimers();
  try{
    const r = await fetch("/api/payments/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        packageId: pubSelectedPkgId,
        deviceId: getPubDeviceId(),
        customerRef: ($("pubCustomerRef")?.value || "").trim(),
        paymentMethod: pubSelectedMethod,
        requestId: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("req-" + Date.now() + "-" + Math.random())
      })
    });
    const d = await r.json();
    if(!r.ok || !d.ok) throw Error(d.error || "Order creation failed");

    pubCurrentOrder = d;
    pubClockOffsetMs = Date.parse(d.createdAt) ? (Date.parse(d.createdAt) - Date.now()) : 0;
    if(msg) msg.textContent = "";

    $("pubOrderBox").classList.remove("hidden");
    $("pubResultBox").classList.add("hidden");
    $("pubResultBox").innerHTML = "";
    $("pubUploadArea").classList.remove("hidden");
    if($("pubShotFile")) $("pubShotFile").value = "";
    if($("pubUploadBtn")) $("pubUploadBtn").disabled = false;

    $("pubOrderSummary").innerHTML = ""
      + "<b>Order ID:</b> " + esc(d.orderId) + " | <b>Method:</b> " + esc(pubMethodLabel(d.paymentMethod)) + "<br>"
      + "<b>Package:</b> " + esc(d.packageName) + " (" + esc(d.durationDays) + "d) | <b>Amount:</b> " + fmtCurr(d.currency) + esc(d.amount) + " " + esc(d.currency) + "<br>"
      + "<b>Receiver UPI ID:</b> <b>" + esc(d.recipientUpi) + "</b>"
      + (d.customerRef ? "<br><b>Reference:</b> " + esc(d.customerRef) : "");

    const upiLink = $("pubUpiLaunchLink");
    if(upiLink){
      upiLink.href = d.upiUri || "#";
      upiLink.textContent = "Open " + pubMethodLabel(d.paymentMethod) + " (" + fmtCurr(d.currency) + d.amount + ")";
    }

    const qrTarget = $("pubQrSvg");
    if(qrTarget){
      qrTarget.innerHTML = renderUpiQrSvg(d.qrPayload || d.upiUri || "");
    }
    if($("pubQrCaption")){
      $("pubQrCaption").textContent = d.recipientUpi + " • " + fmtCurr(d.currency) + d.amount + " • Order " + d.orderId;
    }
    $("pubQrBox").classList.toggle("hidden", pubSelectedMethod !== "QR_OTHER_PHONE");

    startPubCountdown(d.expiresAt);
  }catch(e){
    if(msg) msg.textContent = e.message || "Could not create order";
  }finally{
    if(btn) btn.disabled = false;
  }
}

function toggleAnotherPhoneQr(forceShow){
  if(!pubCurrentOrder){
    const qrBtn = document.querySelector('#pubMethodList .method-btn[data-method="QR_OTHER_PHONE"]');
    selectPubMethod("QR_OTHER_PHONE", qrBtn);
    createPublicOrder();
    return;
  }
  const box = $("pubQrBox");
  if(!box) return;
  if(forceShow === true){
    box.classList.remove("hidden");
  }else{
    box.classList.toggle("hidden");
  }
  if(!box.classList.contains("hidden") && $("pubQrSvg") && !$("pubQrSvg").innerHTML){
    $("pubQrSvg").innerHTML = renderUpiQrSvg(pubCurrentOrder.qrPayload || pubCurrentOrder.upiUri || "");
  }
}

function startPubCountdown(expiresAtIso){
  if(pubCountdownTimer){ clearInterval(pubCountdownTimer); pubCountdownTimer = null; }
  const badge = $("pubCountdown");
  if(!badge) return;
  const endMs = Date.parse(expiresAtIso || "");
  if(!Number.isFinite(endMs)){
    badge.className = "badge badge-warn";
    badge.textContent = "Expires in 05:00";
    return;
  }
  function tick(){
    const leftMs = Math.max(0, endMs - (Date.now() + pubClockOffsetMs));
    const secTotal = Math.ceil(leftMs / 1000);
    const mm = String(Math.floor(secTotal / 60)).padStart(2, "0");
    const ss = String(secTotal % 60).padStart(2, "0");
    if(pubCurrentOrder && pubCurrentOrder.activationKey){
      badge.className = "badge badge-ok";
      badge.textContent = pubCurrentOrder.paymentStatus === "Successful" ? "Confirmed" : "Provisional Key Issued";
      clearInterval(pubCountdownTimer);
      pubCountdownTimer = null;
      return;
    }
    if(leftMs <= 0){
      badge.className = "badge badge-err";
      badge.textContent = "Expired (00:00)";
      if($("pubUploadBtn")) $("pubUploadBtn").disabled = true;
      clearInterval(pubCountdownTimer);
      pubCountdownTimer = null;
      return;
    }
    badge.className = "badge badge-warn";
    badge.textContent = "Expires in " + mm + ":" + ss;
  }
  tick();
  pubCountdownTimer = setInterval(tick, 1000);
}

async function prepareScreenshotFile(file){
  const name = String(file.name || "").toLowerCase();
  const type = String(file.type || "").toLowerCase();
  const validExt = /\.(jpe?g|png|webp)$/.test(name);
  const validMime = type === "image/jpeg" || type === "image/png" || type === "image/webp" || type === "";
  if(!validExt && type && !validMime){
    throw Error("Only JPG, JPEG, PNG, or WebP screenshot images are accepted.");
  }
  if(file.size <= 700 * 1024){
    return file;
  }
  const imgUrl = URL.createObjectURL(file);
  try{
    const img = await new Promise(function(resolve, reject){
      const el = new Image();
      el.onload = function(){ resolve(el); };
      el.onerror = function(){ reject(Error("Could not decode selected screenshot image.")); };
      el.src = imgUrl;
    });
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(150, Math.round((img.width || 800) * scale));
    const h = Math.max(150, Math.round((img.height || 800) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    let blob = await new Promise(function(res){ canvas.toBlob(res, "image/jpeg", 0.84); });
    if(blob && blob.size > 720 * 1024){
      blob = await new Promise(function(res){ canvas.toBlob(res, "image/jpeg", 0.68); });
    }
    if(!blob || blob.size > 750 * 1024){
      throw Error("Compressed image still exceeds 750 KB limit. Please crop the screenshot.");
    }
    return new File([blob], "payment_screenshot.jpg", { type: "image/jpeg" });
  }finally{
    URL.revokeObjectURL(imgUrl);
  }
}

async function uploadPublicScreenshot(){
  if(!pubCurrentOrder || !pubCurrentOrder.orderId){
    alert("Create an order first.");
    return;
  }
  const input = $("pubShotFile");
  const file = input && input.files && input.files[0];
  if(!file){
    alert("Please choose a payment screenshot file (JPG, JPEG, PNG, or WebP).");
    return;
  }
  const btn = $("pubUploadBtn");
  const resultBox = $("pubResultBox");
  if(btn) btn.disabled = true;
  resultBox.classList.remove("hidden");
  resultBox.innerHTML = "<div class='item'>Validating screenshot and running payment checks...</div>";

  try{
    const prepared = await prepareScreenshotFile(file);
    const form = new FormData();
    form.append("orderId", pubCurrentOrder.orderId);
    form.append("deviceId", getPubDeviceId());
    form.append("screenshot", prepared, prepared.name || "screenshot.jpg");

    const r = await fetch("/api/payments/upload", { method: "POST", body: form });
    const d = await r.json();
    if(d && d.orderId){
      pubCurrentOrder = Object.assign({}, pubCurrentOrder, d);
    }
    renderPublicOrderResult(d, r.ok);
    if(d && (d.paymentStatus === "Pending Review" || d.paymentStatus === "Provisional")){
      startPubStatusPoll();
    }
  }catch(e){
    resultBox.innerHTML = "<div class='item'><span class='badge badge-err'>UPLOAD ERROR</span><p class='msg'>" + esc(e.message || "Upload failed") + "</p></div>";
    if(btn) btn.disabled = false;
  }
}

function startPubStatusPoll(){
  if(pubPollTimer){ clearInterval(pubPollTimer); pubPollTimer = null; }
  pubPollTimer = setInterval(refreshPublicOrderStatus, 6000);
}

async function refreshPublicOrderStatus(){
  if(!pubCurrentOrder || !pubCurrentOrder.orderId) return;
  try{
    const r = await fetch("/api/payments/status?orderId=" + encodeURIComponent(pubCurrentOrder.orderId) + "&deviceId=" + encodeURIComponent(getPubDeviceId()), { cache: "no-store" });
    const d = await r.json();
    if(!r.ok || !d.ok) return;
    pubCurrentOrder = Object.assign({}, pubCurrentOrder, d);
    if(d.activationKey || d.paymentStatus !== "Pending"){
      renderPublicOrderResult(d, true);
    }
    if(d.paymentStatus === "Successful" || d.paymentStatus === "Rejected" || d.paymentStatus === "Expired" || d.keyStatus === "REVOKED"){
      clearInterval(pubPollTimer);
      pubPollTimer = null;
    }
  }catch{}
}

function renderPublicOrderResult(d, isOk){
  const box = $("pubResultBox");
  const uploadArea = $("pubUploadArea");
  const badge = $("pubCountdown");
  if(!box) return;
  box.classList.remove("hidden");

  if(d && d.activationKey){
    if(uploadArea) uploadArea.classList.add("hidden");
    if(badge){
      badge.className = "badge badge-ok";
      badge.textContent = d.paymentStatus === "Successful" ? "Confirmed" : "Provisional Key Issued";
    }
    const statusNote = d.bankVerified
      ? "Confirmed by Main Admin. Key Status: ACTIVE."
      : "Provisional Key issued via automated screenshot verification (Not Bank Verified). Main Admin may confirm or revoke upon settlement check.";
    const reasons = (d.verificationReasons || []).length
      ? "<div class='muted' style='margin-top:6px'>" + esc(d.verificationReasons.join(" | ")) + "</div>"
      : "";
    const kEsc = esc(d.activationKey);
    box.innerHTML = ""
      + "<div class='key-box'>"
      + "<div style='font-size:16px;font-weight:bold;color:#62f3bd;margin-bottom:6px'>" + esc(d.copyInstruction || "Please First Copy Your Key") + "</div>"
      + "<div style='font-family:monospace;font-size:20px;font-weight:bold;background:#07151a;padding:10px 12px;border-radius:8px;border:1px solid #21d49a;margin:8px 0;word-break:break-all'>" + kEsc + "</div>"
      + "<button type='button' class='green' onclick=\\"copyKey('" + kEsc + "')\\">Copy Key</button>"
      + "<div style='margin-top:8px'><b>Key Status:</b> " + keyStatusBadge(d.keyStatus || "PROVISIONAL") + " | <b>Package:</b> " + esc(d.packageName) + " (" + esc(d.durationDays) + "d)</div>"
      + "<div class='muted' style='margin-top:6px'>" + esc(statusNote) + "</div>"
      + reasons
      + "</div>";
    return;
  }

  const vr = (d && d.verificationResult) || (isOk ? "PENDING" : "REJECTED");
  const ps = (d && d.paymentStatus) || "Rejected";
  const badgeCls = ps === "Pending Review" ? "badge-warn" : "badge-err";
  const reasons = (d && d.verificationReasons && d.verificationReasons.length)
    ? d.verificationReasons
    : [(d && d.error) || "Payment verification did not pass."];
  box.innerHTML = ""
    + "<div class='item'>"
    + "<div><span class='badge " + badgeCls + "'>" + esc(ps) + " (" + esc(vr) + ")</span></div>"
    + "<p class='msg' style='margin:8px 0'>" + esc(reasons.join("\\n")) + "</p>"
    + "<div class='muted'>No activation key was generated.</div>"
    + (ps === "Pending Review"
        ? "<div style='margin-top:8px'><button type='button' class='secondary' onclick='refreshPublicOrderStatus()'>Refresh Status</button></div>"
        : "")
    + "</div>";
}

function startNewPublicOrder(){
  stopPubTimers();
  pubCurrentOrder = null;
  $("pubOrderBox").classList.add("hidden");
  $("pubResultBox").classList.add("hidden");
  $("pubResultBox").innerHTML = "";
  $("pubUploadArea").classList.remove("hidden");
  if($("pubShotFile")) $("pubShotFile").value = "";
  if($("pubUploadBtn")) $("pubUploadBtn").disabled = false;
  if($("pubOrderMsg")) $("pubOrderMsg").textContent = "";
}

// ==========================================
// PURE-JS QR CODE SVG ENCODER (Byte Mode, ECC L, V1-V11)
// ==========================================
const QR_GF_EXP = new Uint8Array(512);
const QR_GF_LOG = new Uint8Array(256);
(function(){
  let x = 1;
  for(let i = 0; i < 255; i++){
    QR_GF_EXP[i] = x;
    QR_GF_LOG[x] = i;
    x <<= 1;
    if(x & 256) x ^= 0x11d;
  }
  for(let i = 255; i < 512; i++) QR_GF_EXP[i] = QR_GF_EXP[i - 255];
})();

function qrGfMul(a, b){
  if(a === 0 || b === 0) return 0;
  return QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]];
}

function qrRsGenPoly(ecLen){
  let p = [1];
  for(let i = 0; i < ecLen; i++){
    const next = new Array(p.length + 1).fill(0);
    const root = QR_GF_EXP[i];
    for(let j = 0; j < p.length; j++){
      next[j] ^= p[j];
      next[j + 1] ^= qrGfMul(p[j], root);
    }
    p = next;
  }
  return p;
}

function qrRsEncode(data, ecLen){
  const gen = qrRsGenPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data);
  for(let i = 0; i < data.length; i++){
    const coef = res[i];
    if(coef !== 0){
      for(let j = 0; j < gen.length; j++){
        res[i + j] ^= qrGfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// [ver, totalDataCW, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, alignCenters]
const QR_SPEC_L = [
  null,
  [1, 19, 7, 1, 19, 0, 0, []],
  [2, 34, 10, 1, 34, 0, 0, [6,18]],
  [3, 55, 15, 1, 55, 0, 0, [6,22]],
  [4, 80, 20, 1, 80, 0, 0, [6,26]],
  [5, 108, 26, 1, 108, 0, 0, [6,30]],
  [6, 136, 18, 2, 68, 0, 0, [6,34]],
  [7, 156, 20, 2, 78, 0, 0, [6,22,38]],
  [8, 194, 24, 2, 97, 0, 0, [6,24,42]],
  [9, 232, 30, 2, 116, 0, 0, [6,26,46]],
  [10, 274, 18, 2, 68, 2, 69, [6,28,50]],
  [11, 324, 20, 4, 81, 0, 0, [6,30,54]]
];

function encodeQrCodeMatrix(text){
  const bytes = new TextEncoder().encode(String(text || ""));
  let spec = null;
  for(let v = 1; v < QR_SPEC_L.length; v++){
    const s = QR_SPEC_L[v];
    const headerBits = 4 + (v >= 10 ? 16 : 8);
    if(headerBits + bytes.length * 8 <= s[1] * 8){
      spec = s;
      break;
    }
  }
  if(!spec) spec = QR_SPEC_L[11];

  const ver = spec[0];
  const totalData = spec[1];
  const ecPerBlock = spec[2];
  const bits = [];
  function pushBits(val, len){
    for(let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  }
  pushBits(4, 4); // Byte mode
  pushBits(Math.min(bytes.length, totalData - 3), ver >= 10 ? 16 : 8);
  const maxBytes = Math.min(bytes.length, totalData - (ver >= 10 ? 3 : 2));
  for(let i = 0; i < maxBytes; i++) pushBits(bytes[i], 8);
  for(let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
  while(bits.length % 8 !== 0) bits.push(0);
  const dataCW = [];
  for(let i = 0; i < bits.length; i += 8){
    let b = 0;
    for(let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    dataCW.push(b);
  }
  let padIdx = 0;
  while(dataCW.length < totalData){
    dataCW.push((padIdx++ % 2 === 0) ? 0xec : 0x11);
  }

  // Split blocks & interleave
  const blocks = [];
  const ecBlocks = [];
  let offset = 0;
  for(let i = 0; i < spec[3]; i++){
    const blk = Uint8Array.from(dataCW.slice(offset, offset + spec[4]));
    offset += spec[4];
    blocks.push(blk);
    ecBlocks.push(qrRsEncode(blk, ecPerBlock));
  }
  for(let i = 0; i < spec[5]; i++){
    const blk = Uint8Array.from(dataCW.slice(offset, offset + spec[6]));
    offset += spec[6];
    blocks.push(blk);
    ecBlocks.push(qrRsEncode(blk, ecPerBlock));
  }

  const finalCW = [];
  const maxDataLen = Math.max(spec[4], spec[6] || 0);
  for(let i = 0; i < maxDataLen; i++){
    for(let b = 0; b < blocks.length; b++){
      if(i < blocks[b].length) finalCW.push(blocks[b][i]);
    }
  }
  for(let i = 0; i < ecPerBlock; i++){
    for(let b = 0; b < ecBlocks.length; b++){
      finalCW.push(ecBlocks[b][i]);
    }
  }

  const size = ver * 4 + 17;
  const grid = Array.from({ length: size }, function(){ return new Int8Array(size); });
  const isFn = Array.from({ length: size }, function(){ return new Uint8Array(size); });

  function setFn(r, c, val){
    if(r >= 0 && r < size && c >= 0 && c < size){
      grid[r][c] = val ? 1 : 0;
      isFn[r][c] = 1;
    }
  }

  function drawFinder(r0, c0){
    for(let dr = -1; dr <= 7; dr++){
      for(let dc = -1; dc <= 7; dc++){
        const r = r0 + dr, c = c0 + dc;
        if(r < 0 || r >= size || c < 0 || c >= size) continue;
        const on = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(r, c, on);
      }
    }
  }

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for(let i = 8; i < size - 8; i++){
    if(!isFn[6][i]) setFn(6, i, i % 2 === 0);
    if(!isFn[i][6]) setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const align = spec[7];
  for(let i = 0; i < align.length; i++){
    for(let j = 0; j < align.length; j++){
      const cr = align[i], cc = align[j];
      if(isFn[cr][cc]) continue;
      for(let dr = -2; dr <= 2; dr++){
        for(let dc = -2; dc <= 2; dc++){
          setFn(cr + dr, cc + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info + dark module
  for(let i = 0; i < 9; i++){
    if(i !== 6){
      if(!isFn[8][i]) setFn(8, i, 0);
      if(!isFn[i][8]) setFn(i, 8, 0);
    }
  }
  for(let i = 0; i < 8; i++){
    setFn(8, size - 1 - i, 0);
    if(i < 7) setFn(size - 1 - i, 8, 0);
  }
  setFn(size - 8, 8, 1);

  // Version info (ver >= 7)
  if(ver >= 7){
    let vrem = ver;
    for(let i = 0; i < 12; i++) vrem = (vrem << 1) ^ (((vrem >> 11) & 1) * 0x1f25);
    const vbits = (ver << 12) | vrem;
    for(let i = 0; i < 18; i++){
      const bit = (vbits >> i) & 1;
      const r = Math.floor(i / 3), c = size - 11 + (i % 3);
      setFn(r, c, bit);
      setFn(c, r, bit);
    }
  }

  // Place codewords zig-zag
  const streamBits = [];
  for(let i = 0; i < finalCW.length; i++){
    for(let b = 7; b >= 0; b--) streamBits.push((finalCW[i] >> b) & 1);
  }
  let bitIdx = 0;
  let dirUp = true;
  for(let col = size - 1; col > 0; col -= 2){
    if(col === 6) col--;
    for(let i = 0; i < size; i++){
      const r = dirUp ? (size - 1 - i) : i;
      for(let c = col; c >= col - 1; c--){
        if(!isFn[r][c]){
          grid[r][c] = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
        }
      }
    }
    dirUp = !dirUp;
  }

  // Evaluate 8 masks (ECC Level L = 01)
  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestGrid = grid;

  for(let m = 0; m < 8; m++){
    const cand = grid.map(function(row, r){
      const nr = Int8Array.from(row);
      for(let c = 0; c < size; c++){
        if(isFn[r][c]) continue;
        let inv = false;
        if(m === 0) inv = (r + c) % 2 === 0;
        else if(m === 1) inv = r % 2 === 0;
        else if(m === 2) inv = c % 3 === 0;
        else if(m === 3) inv = (r + c) % 3 === 0;
        else if(m === 4) inv = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        else if(m === 5) inv = ((r * c) % 2 + (r * c) % 3) === 0;
        else if(m === 6) inv = (((r * c) % 2 + (r * c) % 3) % 2) === 0;
        else inv = (((r + c) % 2 + (r * c) % 3) % 2) === 0;
        if(inv) nr[c] ^= 1;
      }
      return nr;
    });

    // Write format info for ECC L (01) + mask m
    const fmtData = (1 << 3) | m;
    let frem = fmtData << 10;
    for(let i = 14; i >= 10; i--){
      if((frem >> i) & 1) frem ^= (0x537 << (i - 10));
    }
    const fmt = ((fmtData << 10) | frem) ^ 0x5412;
    for(let i = 0; i <= 5; i++){ cand[8][i] = (fmt >> i) & 1; cand[size - 1 - i][8] = (fmt >> i) & 1; }
    cand[8][7] = (fmt >> 6) & 1; cand[size - 7][8] = (fmt >> 6) & 1;
    cand[8][8] = (fmt >> 7) & 1; cand[8][size - 8] = (fmt >> 7) & 1;
    cand[7][8] = (fmt >> 8) & 1; cand[8][size - 7] = (fmt >> 8) & 1;
    for(let i = 9; i < 15; i++){ cand[14 - i][8] = (fmt >> i) & 1; cand[8][size - 15 + i] = (fmt >> i) & 1; }

    let pen = 0;
    let dark = 0;
    for(let r = 0; r < size; r++){
      let runH = 1, runV = 1;
      for(let c = 0; c < size; c++){
        if(cand[r][c]) dark++;
        if(c > 0){
          if(cand[r][c] === cand[r][c - 1]){ runH++; } else { if(runH >= 5) pen += runH - 2; runH = 1; }
          if(cand[c][r] === cand[c - 1][r]){ runV++; } else { if(runV >= 5) pen += runV - 2; runV = 1; }
        }
        if(r < size - 1 && c < size - 1){
          const v = cand[r][c];
          if(v === cand[r + 1][c] && v === cand[r][c + 1] && v === cand[r + 1][c + 1]) pen += 3;
        }
      }
      if(runH >= 5) pen += runH - 2;
      if(runV >= 5) pen += runV - 2;
    }
    pen += Math.floor(Math.abs(dark * 100 / (size * size) - 50) / 5) * 10;
    if(pen < bestPenalty){ bestPenalty = pen; bestGrid = cand; }
  }
  return bestGrid;
}

function renderUpiQrSvg(text){
  const mat = encodeQrCodeMatrix(text);
  const n = mat.length;
  const q = 3;
  const dim = n + q * 2;
  let path = "";
  for(let r = 0; r < n; r++){
    for(let c = 0; c < n; c++){
      if(mat[r][c]) path += "M" + (c + q) + "," + (r + q) + "h1v1h-1z";
    }
  }
  return "<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 " + dim + " " + dim + "' shape-rendering='crispEdges'><rect width='100%' height='100%' fill='#ffffff'/><path d='" + path + "' fill='#000000'/></svg>";
}

if(token&&role){
  start().catch(e=>{ alert(e.message); logout(); });
}else if(location.hash==="#buy"||new URLSearchParams(location.search).get("buy")==="1"){
  openPublicBuy();
}
</script>
</body>
</html>`;

export default {
  async scheduled(controller, env, ctx) {
    if (!env.ULTRA_LOADER) {
      throw new Error("D1 database binding ULTRA_LOADER is missing");
    }

    const db = env.ULTRA_LOADER;
    await init(db);

    const deletedDevices = await cleanupExpiredDeviceRegistries(db, nowISO());
    console.log("Expired device registry cleanup completed:", deletedDevices);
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
      return json({
        ok: true,
        service: "ULTRA LOADER API"
      });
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
        return json(
          {
            ok: true,
            version: meta.version,
            updatedAt: meta.updatedAt,
            upiId: OWNER_UPI_ID,
            packages
          },
          200,
          { "Cache-Control": "no-store, no-cache, must-revalidate" }
        );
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
        const paymentMethod = str(b.paymentMethod, 20).toUpperCase();
        const requestId = str(b.requestId, 100) || crypto.randomUUID();

        if (!packageId || !deviceId) {
          return json({ error: "packageId and deviceId are required" }, 400);
        }
        if (!PAYMENT_METHODS.has(paymentMethod)) {
          return json({ error: "Select a valid UPI payment method (PHONEPE, GPAY, PAYTM, BHIM, UPI_OTHER, QR_OTHER_PHONE)" }, 400);
        }

        // Idempotent replay check on requestId
        const existingOrder = await db.prepare(
          "SELECT * FROM payment_orders WHERE request_id=?"
        ).bind(requestId).first();
        if (existingOrder) {
          if (existingOrder.device_id !== deviceId) {
            return json({ error: "requestId conflict" }, 409);
          }
          const formatted = formatPaymentOrder(existingOrder, true);
          return json({
            ok: true,
            idempotentReplay: true,
            ...formatted,
            upiUri: buildUpiIntentUri({
              upiId: existingOrder.recipient_upi || OWNER_UPI_ID,
              orderId: existingOrder.id,
              packageName: existingOrder.package_name_snapshot,
              amount: existingOrder.amount,
              currency: existingOrder.currency
            })
          });
        }

        // Strictly validate active non-deleted package from D1; ignore any client price/upiId/duration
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
        const upiUri = buildUpiIntentUri({
          upiId: OWNER_UPI_ID,
          orderId,
          packageName: plan.planName,
          amount: plan.price,
          currency
        });

        await db.batch([
          db.prepare(`
            INSERT INTO payment_orders(
              id,request_id,device_id,customer_ref,package_id,package_name_snapshot,
              duration_days_snapshot,duration_minutes_snapshot,amount,currency,
              payment_method,recipient_upi,verification_mode,payment_status,activation_status,
              verification_result,verification_reasons,client_signal,client_signal_source,
              client_signal_detail,upi_txn_ref,payment_date,payment_time,payment_timestamp,
              screenshot_id,screenshot_uploaded_at,confirmed_by,admin_note,generated_key_hash,
              generated_key_hint,paid_at,key_generated_at,activated_at,expires_at,created_at,updated_at
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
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
            currency,
            paymentMethod,
            OWNER_UPI_ID,
            "UPI_ADMIN_CONFIRM",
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
            reason: `Order created (${paymentMethod}, ${plan.planName}, ${currency} ${plan.price})`,
            details: { packageId: plan.planId, amount: plan.price, currency, expiresAt },
            createdAt: now
          })
        ]);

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
          WHERE po.id=? AND po.device_id=?
        `).bind(orderId, deviceId).first();
        if (!order) {
          return json({ error: "Order not found" }, 404);
        }

        // Idempotent guard: never issue a duplicate key for an order that already generated a key
        if (order.generated_key_hash && order.generated_key_hint) {
          return json({
            ok: true,
            idempotentReplay: true,
            alreadyProcessed: true,
            ...formatPaymentOrder(order, true),
            copyInstruction: "Please First Copy Your Key"
          });
        }

        if (order.screenshot_id) {
          return json({
            error: "A screenshot has already been uploaded for this order. Start a new order if needed.",
            ...formatPaymentOrder(order, false)
          }, 409);
        }

        // Strictly enforce server-side 5-minute window
        const nowMs = Date.now();
        const now = new Date(nowMs).toISOString();
        const expiresMs = Date.parse(order.expires_at || "") || (Date.parse(order.created_at) + ORDER_WINDOW_MS);
        if (nowMs > expiresMs) {
          await db.batch([
            db.prepare(`
              UPDATE payment_orders
              SET payment_status='Expired',
                  verification_result='EXPIRED',
                  verification_reasons=?,
                  updated_at=?
              WHERE id=? AND generated_key_hash=''
            `).bind(JSON.stringify(["5-minute order payment window expired."]), now, orderId),
            recordPurchaseAuditStmt(db, {
              orderId,
              actor: "PUBLIC",
              action: "ORDER_EXPIRED_UPLOAD_REJECTED",
              reason: "Attempted screenshot upload after 5-minute window expired",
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
        const dupShot = await db.prepare(
          "SELECT id, order_id FROM payment_screenshots WHERE sha256_hash=?"
        ).bind(fileSha256).first();
        if (dupShot) {
          await db.batch([
            db.prepare(`
              UPDATE payment_orders
              SET payment_status='Rejected',
                  verification_result='REJECTED',
                  verification_reasons=?,
                  updated_at=?
              WHERE id=? AND generated_key_hash=''
            `).bind(JSON.stringify(["Duplicate screenshot detected: this exact image was already submitted on another order."]), now, orderId),
            recordPurchaseAuditStmt(db, {
              orderId,
              actor: "SYSTEM",
              action: "DUPLICATE_SCREENSHOT_REJECTED",
              reason: `Image SHA-256 matches order ${dupShot.order_id}`,
              details: { sha256: fileSha256, matchedOrderId: dupShot.order_id },
              createdAt: now
            })
          ]);
          return json({
            ok: false,
            verificationResult: "REJECTED",
            paymentStatus: "Rejected",
            activationKey: null,
            error: "Duplicate screenshot detected. Reusing screenshots from another order is not permitted."
          }, 409);
        }

        const { analyzerSource, parsed } = await analyzeScreenshotEvidence({
          env,
          order,
          bytes: imageBytes,
          imageInfo,
          clientOcrText: env?.ALLOW_CLIENT_OCR === "true" ? clientOcrText : ""
        });

        // Duplicate Transaction ID / UTR check against all previous orders
        if (parsed.txnRef) {
          const dupUtr = await db.prepare(
            "SELECT id FROM payment_orders WHERE upi_txn_ref=? AND id<>?"
          ).bind(parsed.txnRef, orderId).first();
          if (dupUtr) {
            const shotId = "SHOT-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
            const imageB64 = bytesToBase64(imageBytes);
            const reasonMsg = `Duplicate Transaction ID / UTR (${parsed.txnRef}) already used in order ${dupUtr.id}.`;
            await db.batch([
              db.prepare(`
                INSERT INTO payment_screenshots(
                  id,order_id,mime_type,byte_size,width,height,sha256_hash,image_data,ocr_text,extracted_json,uploaded_at
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
              `).bind(
                shotId, orderId, imageInfo.mimeType, imageInfo.byteSize, imageInfo.width, imageInfo.height,
                fileSha256, imageB64, parsed.rawText, JSON.stringify({ analyzerSource, parsed }), now
              ),
              db.prepare(`
                UPDATE payment_orders
                SET payment_status='Rejected',
                    verification_result='REJECTED',
                    verification_reasons=?,
                    screenshot_id=?,
                    screenshot_uploaded_at=?,
                    updated_at=?
                WHERE id=? AND generated_key_hash=''
              `).bind(JSON.stringify([reasonMsg]), shotId, now, now, orderId),
              recordPurchaseAuditStmt(db, {
                orderId,
                actor: "SYSTEM",
                action: "DUPLICATE_UTR_REJECTED",
                reason: reasonMsg,
                details: { txnRef: parsed.txnRef, matchedOrderId: dupUtr.id },
                createdAt: now
              })
            ]);
            const updatedDup = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
            return json({
              ok: false,
              error: reasonMsg,
              ...formatPaymentOrder(updatedDup, false)
            }, 409);
          }
        }

        const evalRes = evaluateVerificationChecks({ order, parsed, nowMs });
        const shotId = "SHOT-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
        const imageB64 = bytesToBase64(imageBytes);
        const extractedSummary = {
          analyzerSource,
          status: parsed.status,
          detectedAmount: parsed.detectedAmount,
          receiverUpi: parsed.receiverUpi,
          txnRef: parsed.txnRef,
          parsedTime: parsed.parsedTime
        };

        if (!evalRes.approved) {
          const nextPayStatus = evalRes.hardRejection ? "Rejected" : "Pending Review";
          await db.batch([
            db.prepare(`
              INSERT INTO payment_screenshots(
                id,order_id,mime_type,byte_size,width,height,sha256_hash,image_data,ocr_text,extracted_json,uploaded_at
              ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
            `).bind(
              shotId, orderId, imageInfo.mimeType, imageInfo.byteSize, imageInfo.width, imageInfo.height,
              fileSha256, imageB64, parsed.rawText, JSON.stringify(extractedSummary), now
            ),
            db.prepare(`
              UPDATE payment_orders
              SET payment_status=?,
                  verification_mode='SCREENSHOT_AUTO_CHECK',
                  verification_result=?,
                  verification_reasons=?,
                  upi_txn_ref=CASE WHEN ?<>'' THEN ? ELSE upi_txn_ref END,
                  payment_date=?,
                  payment_time=?,
                  payment_timestamp=?,
                  screenshot_id=?,
                  screenshot_uploaded_at=?,
                  updated_at=?
              WHERE id=? AND generated_key_hash=''
            `).bind(
              nextPayStatus,
              evalRes.resultCode,
              JSON.stringify(evalRes.reasons),
              parsed.txnRef || "", parsed.txnRef || "",
              parsed.parsedTime?.dateLabel || "",
              parsed.parsedTime?.timeLabel || "",
              parsed.parsedTime?.iso || "",
              shotId,
              now,
              now,
              orderId
            ),
            recordPurchaseAuditStmt(db, {
              orderId,
              actor: "SYSTEM",
              action: evalRes.resultCode === "REJECTED" ? "SCREENSHOT_REJECTED" : "SCREENSHOT_PENDING_REVIEW",
              reason: evalRes.reasons.join(" "),
              details: extractedSummary,
              createdAt: now
            })
          ]);

          const updatedFail = await db.prepare("SELECT * FROM payment_orders WHERE id=?").bind(orderId).first();
          return json({
            ok: false,
            error: evalRes.reasons[0] || "Screenshot verification requires manual review",
            ...formatPaymentOrder(updatedFail, false)
          }, 422);
        }

        // All automated screenshot verification checks passed -> issue strictly 1 PROVISIONAL key atomically
        const key = makeKey();
        const keyHash = await sha256(key);
        const durationMinutes = Math.max(1, Number(order.duration_minutes_snapshot || 1440));
        const durationDays = Math.max(1, Number(order.duration_days_snapshot || 1));
        const keyExpiresAt = new Date(nowMs + durationMinutes * 60000).toISOString();
        const txRequestId = `order_provisional_${orderId}`;

        const batchResults = await db.batch([
          db.prepare(`
            INSERT INTO payment_screenshots(
              id,order_id,mime_type,byte_size,width,height,sha256_hash,image_data,ocr_text,extracted_json,uploaded_at
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
          `).bind(
            shotId, orderId, imageInfo.mimeType, imageInfo.byteSize, imageInfo.width, imageInfo.height,
            fileSha256, imageB64, parsed.rawText, JSON.stringify(extractedSummary), now
          ),
          db.prepare(`
            UPDATE payment_orders
            SET payment_status='Provisional',
                verification_mode='SCREENSHOT_PROVISIONAL',
                verification_result='PROVISIONAL_APPROVED',
                verification_reasons=?,
                upi_txn_ref=?,
                payment_date=?,
                payment_time=?,
                payment_timestamp=?,
                screenshot_id=?,
                screenshot_uploaded_at=?,
                generated_key_hash=?,
                generated_key_hint=?,
                paid_at=?,
                key_generated_at=?,
                updated_at=?
            WHERE id=? AND generated_key_hash='' AND screenshot_id=''
          `).bind(
            JSON.stringify(evalRes.reasons),
            parsed.txnRef,
            parsed.parsedTime?.dateLabel || now.slice(0, 10),
            parsed.parsedTime?.timeLabel || now.slice(11, 16),
            parsed.parsedTime?.iso || now,
            shotId,
            now,
            keyHash,
            key,
            now,
            now,
            now,
            orderId
          ),
          db.prepare(`
            INSERT INTO activation_keys(
              key_hash,key_hint,expires_at,revoked,created_at,max_devices,owner_id,purchase_id,
              paid_amount,duration_minutes,duration_days,plan_id,status,activated_at,last_reset_at
            )
            SELECT ?,?,?,0,?,1,'MAIN',?,?,?,?,?,'PROVISIONAL','',''
            WHERE changes()>0
          `).bind(
            keyHash, key, keyExpiresAt, now,
            orderId, Number(order.amount || 0), durationMinutes, durationDays, order.package_id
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
            txRequestId,
            keyHash,
            key,
            "MAIN",
            "SYSTEM",
            "SCREENSHOT_VERIFIER",
            "CUSTOMER_PROVISIONAL_PURCHASE",
            order.package_id,
            order.package_name_snapshot,
            0,
            durationMinutes,
            0,
            Number(order.amount || 0),
            Number(order.amount || 0),
            Number(order.amount || 0),
            "",
            keyExpiresAt,
            0,
            0,
            `Provisional Public UPI Purchase (${order.payment_method}, Order ${orderId}, UTR: ${parsed.txnRef})`,
            now
          ),
          recordPurchaseAuditStmt(db, {
            orderId,
            keyHash,
            keyHint: key,
            actor: "SYSTEM",
            action: "SCREENSHOT_PROVISIONAL_APPROVED",
            reason: evalRes.reasons[0],
            details: extractedSummary,
            createdAt: now
          })
        ]);

        if (!(batchResults[1]?.meta?.changes > 0)) {
          const latest = await db.prepare(`
            SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
            FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
            WHERE po.id=?
          `).bind(orderId).first();
          return json({
            ok: true,
            idempotentReplay: true,
            ...formatPaymentOrder(latest, true),
            copyInstruction: "Please First Copy Your Key"
          });
        }

        const updatedOk = await db.prepare(`
          SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
          FROM payment_orders po LEFT JOIN activation_keys k ON k.key_hash=po.generated_key_hash
          WHERE po.id=?
        `).bind(orderId).first();
        return json({
          ok: true,
          ...formatPaymentOrder(updatedOk, true),
          copyInstruction: "Please First Copy Your Key"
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
        const upiTxnRef = str(b.upiTxnRef || "", 120);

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
            "SELECT id FROM payment_orders WHERE upi_txn_ref=? AND id<>?"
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
          SELECT po.*, k.status AS key_status, k.revoked AS key_revoked, k.expires_at AS key_expires_at
          FROM payment_orders po
          LEFT JOIN activation_keys k ON k.key_hash = po.generated_key_hash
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
            copyInstruction: formatted.activationKey ? "Please First Copy Your Key" : ""
          },
          200,
          { "Cache-Control": "no-store" }
        );
      }

      if (path === "/api/payments/webhook" && request.method === "POST") {
        const adapter = resolvePaymentVerificationAdapter(env);
        if (!adapter.isBankVerifiedWebhookReady) {
          return json({
            error: "Automated payment gateway webhook is not enabled in this version; Main Admin confirmation is active."
          }, 501);
        }
        return json({ error: "Gateway handler not configured" }, 501);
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
            "SELECT expires_at,revoked,max_devices,duration_days,duration_minutes,paid_amount,activated_at,status FROM activation_keys WHERE key_hash=?"
          ).bind(hash).first();

          if (!k) {
            return json({ ok: false, status: "INVALID", error: "Invalid activation key" }, 403);
          }

          if (Number(k.revoked) === 1) {
            return json({ ok: false, status: "REVOKED", error: "Activation key has been revoked" }, 403);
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