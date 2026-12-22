import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

function loadDotEnv(cwd) {
  const envPath = path.join(cwd, ".env");
  const loaded = { ...process.env };
  if (!fs.existsSync(envPath)) return loaded;

  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in loaded)) {
      loaded[key] = val;
    }
  }
  return loaded;
}

function createD1Adapter(sqlite) {
  function makePrepared(sql, boundParams = []) {
    return {
      sql,
      boundParams,
      bind(...args) {
        return makePrepared(sql, args);
      },
      async first(colName) {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...boundParams);
        if (row === undefined) return null;
        if (colName !== undefined) {
          return colName in row ? row[colName] : null;
        }
        return row;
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
      },
      async raw() {
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...boundParams);
        return rows.map((r) => Object.values(r));
      }
    };
  }

  return {
    prepare(sql) {
      return makePrepared(sql);
    },
    async exec(sql) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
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

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const cwd = process.cwd();
const localEnv = loadDotEnv(cwd);
const port = Number(localEnv.PORT || 3000);
const host = localEnv.HOST || "0.0.0.0";

const wranglerDir = path.join(cwd, ".wrangler");
fs.mkdirSync(wranglerDir, { recursive: true });
const dbPath = path.join(wranglerDir, "local-d1.sqlite");
const sqlite = new DatabaseSync(dbPath);
sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");

const workerEnv = {
  ULTRA_LOADER: createD1Adapter(sqlite),
  SESSION_SECRET: localEnv.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
  ADMIN_PASSWORD: localEnv.ADMIN_PASSWORD || "",
  MASTER_KEY: localEnv.MASTER_KEY || "",
  GITHUB_TOKEN: localEnv.GITHUB_TOKEN || "",
  GITHUB_REPO: localEnv.GITHUB_REPO || "",
  GITHUB_RELEASE_TAG: localEnv.GITHUB_RELEASE_TAG || "",
  PAYMENT_GATEWAY_PROVIDER: localEnv.PAYMENT_GATEWAY_PROVIDER || "",
  ALLOW_PNG_TEXT_CHUNKS: localEnv.ALLOW_PNG_TEXT_CHUNKS,
  ALLOW_CLIENT_OCR: localEnv.ALLOW_CLIENT_OCR,
  GEMINI_API_KEY: localEnv.GEMINI_API_KEY || "",
  GEMINI_VISION_MODEL: localEnv.GEMINI_VISION_MODEL || "",
  SCREENSHOT_RETENTION_DAYS: localEnv.SCREENSHOT_RETENTION_DAYS || "60",
  WORKERS_AI_VISION_MODEL: localEnv.WORKERS_AI_VISION_MODEL || "@cf/moondream/moondream3.1-9B-A2B",
  WORKERS_AI_TIMEOUT_MS: localEnv.WORKERS_AI_TIMEOUT_MS || "",
  CLOUDFLARE_ACCOUNT_ID: localEnv.CLOUDFLARE_ACCOUNT_ID || "",
  CLOUDFLARE_API_TOKEN: localEnv.CLOUDFLARE_API_TOKEN || "",
  WHATSAPP_ACCESS_TOKEN: localEnv.WHATSAPP_ACCESS_TOKEN || "",
  WHATSAPP_PHONE_NUMBER_ID: localEnv.WHATSAPP_PHONE_NUMBER_ID || "",
  WHATSAPP_OTP_TEMPLATE_NAME: localEnv.WHATSAPP_OTP_TEMPLATE_NAME || "",
  WHATSAPP_TEMPLATE_LANG: localEnv.WHATSAPP_TEMPLATE_LANG || ""
};

const ctx = {
  waitUntil(promise) {
    Promise.resolve(promise).catch((err) => {
      console.error("[dev-server waitUntil error]", err);
    });
  },
  passThroughOnException() {}
};

const server = http.createServer(async (req, res) => {
  try {
    const method = (req.method || "GET").toUpperCase();
    const reqHost = req.headers.host || `127.0.0.1:${port}`;
    const targetUrl = `http://${reqHost}${req.url || "/"}`;

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, item);
      } else {
        headers.set(k, v);
      }
    }

    let body;
    if (method !== "GET" && method !== "HEAD") {
      body = await readRequestBody(req);
    }

    const webRequest = new Request(targetUrl, {
      method,
      headers,
      body
    });

    const webResponse = await worker.fetch(webRequest, workerEnv, ctx);
    res.statusCode = webResponse.status;

    for (const [k, v] of webResponse.headers.entries()) {
      if (k.toLowerCase() === "set-cookie") continue;
      res.setHeader(k, v);
    }
    if (typeof webResponse.headers.getSetCookie === "function") {
      const cookies = webResponse.headers.getSetCookie();
      if (cookies.length > 0) {
        res.setHeader("set-cookie", cookies);
      }
    }

    const buf = Buffer.from(await webResponse.arrayBuffer());
    res.end(buf);
  } catch (err) {
    console.error("[dev-server request error]", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
});

server.listen(port, host, () => {
  console.log(`Ultra Loader Worker dev server listening on http://${host}:${port}`);
});

function shutdown() {
  server.close(() => {
    try {
      sqlite.close();
    } catch {}
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
