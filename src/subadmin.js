import {
  MAX_SCREENSHOT_BYTES,
  isValidUpiId,
  cleanStr,
  sha256,
  sha256Bytes,
  bytesToBase64,
  base64ToBytes,
  inspectImageBytes,
  normalizeUtr,
  utrNormSql
} from "./forensics.js";
import { COUNTRIES } from "./countries.js";
import { sendWhatsAppOtp } from "./whatsapp.js";
import { generateSubAdminApplicationPdf } from "./pdf.js";

const enc = new TextEncoder();
const DEFAULT_WA_GROUP_URL = "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2";
const DEFAULT_SERVER_DOMAIN = "https://ultra-loader.ultraloader.workers.dev";
const ALLOWED_SUBADMIN_FORM_TYPES = new Set([
  "KYC_VERIFICATION",
  "PROFILE_UPDATE",
  "CUSTOM_PRICING",
  "KEY_LIMIT_INCREASE",
  "PAYMENT_DISPUTE",
  "SUPPORT_REQUEST",
  "GENERAL_FORM"
]);
const ALLOWED_FORM_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "text/plain"
]);

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function sniffFormAttachment(bytes, rawMime = "", fileName = "") {
  if (!bytes || bytes.length < 4) throw new Error("Empty attachment file");
  if (bytes.length > MAX_SCREENSHOT_BYTES) {
    throw new Error(`Attachment exceeds ${Math.round(MAX_SCREENSHOT_BYTES / 1024)} KB limit.`);
  }
  const lowerMime = cleanStr(rawMime, 80).toLowerCase();
  const lowerName = cleanStr(fileName, 160).toLowerCase();
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (isPdf) {
    return { mimeType: "application/pdf", byteSize: bytes.length, isImage: false };
  }
  try {
    const imgInfo = inspectImageBytes(bytes);
    return { mimeType: imgInfo.mimeType, byteSize: imgInfo.byteSize, isImage: true, width: imgInfo.width, height: imgInfo.height };
  } catch {
    if (lowerMime === "text/plain" || lowerName.endsWith(".txt")) {
      return { mimeType: "text/plain", byteSize: bytes.length, isImage: false };
    }
    throw new Error("Supported attachment formats: JPG, PNG, WebP, PDF, or TXT (max 1.5 MB).");
  }
}

function b64u(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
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
  return [...new Uint8Array(bits)].map(x => x.toString(16).padStart(2, "0")).join("");
}

function writeAuditStmt(db, { actor = "MAIN", module = "SUBADMIN", action, targetType = "", targetId = "", summary = "", details = {}, createdAt }) {
  return db.prepare(`
    INSERT INTO admin_activity_logs(
      id, actor, module, action, target_type, target_id, summary, details_json, created_at
    ) VALUES(?,?,?,?,?,?,?,?,?)
  `).bind(
    crypto.randomUUID(),
    cleanStr(actor, 60) || "MAIN",
    cleanStr(module, 60),
    cleanStr(action, 80),
    cleanStr(targetType, 60),
    cleanStr(targetId, 120),
    cleanStr(summary, 400),
    JSON.stringify(details || {}),
    createdAt || new Date().toISOString()
  );
}

async function getSetting(db, key, fallback = "") {
  const row = await db.prepare("SELECT setting_value FROM ul_settings WHERE setting_key=?").bind(key).first();
  const val = cleanStr(row?.setting_value, 500);
  return val || fallback;
}

async function getActiveUpiConfig(db) {
  try {
    const row = await db.prepare(
      "SELECT active_upi_id, receiver_name, verification_status, verification_provider, updated_at, updated_by FROM upi_configuration WHERE id=1"
    ).first();
    const activeUpi = cleanStr(row?.active_upi_id || "", 120);
    if (activeUpi && isValidUpiId(activeUpi)) {
      return {
        upiId: activeUpi,
        receiverName: cleanStr(row?.receiver_name || "", 160),
        verificationStatus: cleanStr(row?.verification_status || "UNVERIFIED", 40) || "UNVERIFIED",
        verificationProvider: cleanStr(row?.verification_provider || "", 60),
        updatedAt: cleanStr(row?.updated_at || "", 60),
        updatedBy: cleanStr(row?.updated_by || "", 60),
        configured: true
      };
    }
  } catch {}
  try {
    const legacy = await getSetting(db, "owner_upi_id", "");
    if (legacy && isValidUpiId(legacy)) {
      return {
        upiId: legacy,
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

export async function handlePublicConfigApi(req, env, db, path, json) {
  const method = req.method.toUpperCase();

  if (path === "/api/public/config" && method === "GET") {
    const upiCfg = await getActiveUpiConfig(db);
    const whatsappGroupUrl = await getSetting(db, "subadmin_whatsapp_group_url", DEFAULT_WA_GROUP_URL);
    const serverDomain = await getSetting(db, "server_domain", DEFAULT_SERVER_DOMAIN);
    const buyPageUrl = await getSetting(db, "buy_page_url", serverDomain);
    const whatsappOtpConfigured = !!(cleanStr(env?.WHATSAPP_ACCESS_TOKEN, 500) && cleanStr(env?.WHATSAPP_PHONE_NUMBER_ID, 100));
    return json({
      ok: true,
      upiId: upiCfg.upiId,
      receiverName: upiCfg.receiverName,
      upiVerificationStatus: upiCfg.verificationStatus,
      upiConfigured: upiCfg.configured,
      whatsappGroupUrl,
      serverDomain,
      buyPageUrl,
      whatsappOtpConfigured,
      countries: COUNTRIES
    });
  }

  return null;
}

function normalizeDialCode(raw) {
  const s = cleanStr(raw, 10).replace(/\s+/g, "");
  if (/^\+[0-9]{1,4}$/.test(s)) return s;
  if (/^[0-9]{1,4}$/.test(s)) return `+${s}`;
  return "+91";
}

function normalizeLocalPhone(raw) {
  return String(raw || "").replace(/[^0-9]/g, "").slice(0, 15);
}

function generateSixDigitOtp() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

async function deliverSignupOtp({ env, toNumber, otpCode, sessionId }) {
  if (typeof env?.WHATSAPP_OTP_SENDER === "function") {
    return await env.WHATSAPP_OTP_SENDER({ env, toNumber, otpCode, sessionId });
  }
  return await sendWhatsAppOtp({ env, toNumber, otpCode });
}

export async function handleSubadminSignupApi(req, env, db, path, json, authPayload = null) {
  const method = req.method.toUpperCase();
  const isSignupRoute =
    path === "/api/subadmin/username/suggest" ||
    path === "/api/subadmin/signup" ||
    path.startsWith("/api/subadmin/signup/") ||
    path === "/api/subadmin/register" ||
    path.startsWith("/api/subadmin/register/") ||
    path === "/api/subadmin/application" ||
    path.startsWith("/api/subadmin/application/");

  if (!isSignupRoute) return null;

  if (authPayload && authPayload.role === "subadmin") {
    return json({
      ok: false,
      error: "Sub Admin registration is not available from the Sub Admin Dashboard."
    }, 403);
  }

  if (path === "/api/subadmin/username/suggest" && method === "GET") {
    const url = new URL(req.url);
    const firstName = cleanStr(url.searchParams.get("firstName"), 60);
    const dob = cleanStr(url.searchParams.get("dob"), 20);
    const cleanFirst = firstName.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 20) || "USER";
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
    const ddmm = m ? `${m[3]}${m[2]}` : "0101";
    const base = `${cleanFirst}${ddmm}`.slice(0, 32);

    const existingRows = await db.prepare(
      "SELECT username FROM subadmins WHERE LOWER(username) LIKE ?"
    ).bind(`${base.toLowerCase()}%`).all();
    const taken = new Set((existingRows.results || []).map((r) => String(r.username || "").toLowerCase()));

    let suggested = base;
    let n = 1;
    while (taken.has(suggested.toLowerCase()) && n < 500) {
      suggested = `${base}${n}`.slice(0, 38);
      n++;
    }

    return json({
      ok: true,
      suggestedUsername: suggested,
      baseSuggestion: base,
      available: !taken.has(suggested.toLowerCase())
    });
  }

  if (path === "/api/subadmin/signup/start" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const mobileDial = normalizeDialCode(b.mobileCountryCode || "+91");
    const mobileNum = normalizeLocalPhone(b.mobileNumber);
    const sameAsMobile = b.sameAsMobile === true;
    const waDial = sameAsMobile ? mobileDial : normalizeDialCode(b.whatsappCountryCode || mobileDial);
    const waNum = sameAsMobile ? mobileNum : normalizeLocalPhone(b.whatsappNumber);

    if (mobileNum.length < 6 || mobileNum.length > 15) {
      return json({ error: "Enter a valid mobile number (6–15 digits)." }, 400);
    }
    if (waNum.length < 6 || waNum.length > 15) {
      return json({ error: "Enter a valid WhatsApp number (6–15 digits)." }, 400);
    }

    const dupSub = await db.prepare(`
      SELECT id, approval_status
      FROM subadmins
      WHERE ((mobile_country_code=? AND mobile_number=?) OR (whatsapp_country_code=? AND whatsapp_number=?))
        AND approval_status IN ('APPROVED','PENDING')
      LIMIT 1
    `).bind(mobileDial, mobileNum, waDial, waNum).first();
    if (dupSub) {
      return json({
        error: "An existing Sub Admin account or pending registration already uses this mobile/WhatsApp number."
      }, 409);
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const sesExpires = new Date(nowMs + 30 * 60_000).toISOString();
    const otpExpires = new Date(nowMs + 10 * 60_000).toISOString();
    const sessionId = "SES-" + crypto.randomUUID().replace(/-/g, "").slice(0, 14).toUpperCase();
    const otpId = "OTP-" + crypto.randomUUID().replace(/-/g, "").slice(0, 14).toUpperCase();
    const otpCode = generateSixDigitOtp();
    const hashedOtp = await sha256(`${sessionId}:${otpCode}`);
    const fullWa = `${waDial}${waNum}`;
    const fullMob = `${mobileDial}${mobileNum}`;

    await db.batch([
      db.prepare(`
        INSERT INTO subadmin_signup_sessions(
          id, mobile_number, mobile_country_code, whatsapp_number, whatsapp_country_code,
          same_as_mobile, mobile_verified, whatsapp_verified, expires_at, consumed, created_at
        ) VALUES(?,?,?,?,?,?,0,0,?,0,?)
      `).bind(sessionId, mobileNum, mobileDial, waNum, waDial, sameAsMobile ? 1 : 0, sesExpires, now),
      db.prepare(`
        INSERT INTO whatsapp_otps(
          id, session_id, whatsapp_number, otp_hash, expires_at, attempt_count, max_attempts,
          status, delivery_status, delivery_error, meta_message_id, last_sent_at, created_at
        ) VALUES(?,?,?,?,?,0,5,'PENDING','PENDING','','',?,?)
      `).bind(otpId, sessionId, fullWa, hashedOtp, otpExpires, now, now)
    ]);

    const sendRes = await deliverSignupOtp({ env, toNumber: fullWa, otpCode, sessionId });
    if (!sendRes?.success) {
      const dStatus = sendRes?.configured === false ? "NOT_CONFIGURED" : "FAILED";
      const dErr = cleanStr(sendRes?.error || "WhatsApp OTP delivery failed", 300);
      await db.prepare(
        "UPDATE whatsapp_otps SET delivery_status=?, delivery_error=? WHERE id=?"
      ).bind(dStatus, dErr, otpId).run();
      return json({
        ok: false,
        sessionId,
        delivered: false,
        configured: sendRes?.configured !== false,
        deliveryStatus: dStatus,
        error: dErr
      }, sendRes?.configured === false ? 503 : 502);
    }

    await db.prepare(
      "UPDATE whatsapp_otps SET delivery_status='SENT', meta_message_id=?, last_sent_at=? WHERE id=?"
    ).bind(cleanStr(sendRes.messageId || "", 160), now, otpId).run();

    return json({
      ok: true,
      sessionId,
      mobileNumber: fullMob,
      whatsappNumber: fullWa,
      sameAsMobile,
      deliveryStatus: "SENT",
      expiresAt: otpExpires,
      expiresInSec: 600
    });
  }

  if (path === "/api/subadmin/signup/resend-otp" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const sessionId = cleanStr(b.sessionId, 80);
    if (!sessionId) return json({ error: "sessionId is required" }, 400);

    const ses = await db.prepare("SELECT * FROM subadmin_signup_sessions WHERE id=?").bind(sessionId).first();
    if (!ses || ses.consumed) return json({ error: "Signup session not found or already completed." }, 404);
    if (ses.expires_at <= new Date().toISOString()) {
      return json({ error: "Signup session expired. Start again." }, 410);
    }

    const lastOtp = await db.prepare(
      "SELECT * FROM whatsapp_otps WHERE session_id=? ORDER BY created_at DESC LIMIT 1"
    ).bind(sessionId).first();
    if (lastOtp && lastOtp.delivery_status === "SENT" && lastOtp.last_sent_at) {
      const elapsed = Date.now() - Date.parse(lastOtp.last_sent_at);
      if (Number.isFinite(elapsed) && elapsed < 30_000) {
        return json({ error: `Wait ${Math.ceil((30_000 - elapsed) / 1000)}s before requesting another OTP.` }, 429);
      }
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const otpExpires = new Date(nowMs + 10 * 60_000).toISOString();
    const otpId = "OTP-" + crypto.randomUUID().replace(/-/g, "").slice(0, 14).toUpperCase();
    const otpCode = generateSixDigitOtp();
    const hashedOtp = await sha256(`${sessionId}:${otpCode}`);
    const fullWa = `${ses.whatsapp_country_code}${ses.whatsapp_number}`;

    await db.batch([
      db.prepare("UPDATE whatsapp_otps SET status='SUPERSEDED' WHERE session_id=? AND status='PENDING'").bind(sessionId),
      db.prepare(`
        INSERT INTO whatsapp_otps(
          id, session_id, whatsapp_number, otp_hash, expires_at, attempt_count, max_attempts,
          status, delivery_status, delivery_error, meta_message_id, last_sent_at, created_at
        ) VALUES(?,?,?,?,?,0,5,'PENDING','PENDING','','',?,?)
      `).bind(otpId, sessionId, fullWa, hashedOtp, otpExpires, now, now)
    ]);

    const sendRes = await deliverSignupOtp({ env, toNumber: fullWa, otpCode, sessionId });
    if (!sendRes?.success) {
      const dStatus = sendRes?.configured === false ? "NOT_CONFIGURED" : "FAILED";
      const dErr = cleanStr(sendRes?.error || "WhatsApp OTP delivery failed", 300);
      await db.prepare(
        "UPDATE whatsapp_otps SET delivery_status=?, delivery_error=? WHERE id=?"
      ).bind(dStatus, dErr, otpId).run();
      return json({
        ok: false,
        sessionId,
        delivered: false,
        configured: sendRes?.configured !== false,
        deliveryStatus: dStatus,
        error: dErr
      }, sendRes?.configured === false ? 503 : 502);
    }

    await db.prepare(
      "UPDATE whatsapp_otps SET delivery_status='SENT', meta_message_id=?, last_sent_at=? WHERE id=?"
    ).bind(cleanStr(sendRes.messageId || "", 160), now, otpId).run();

    return json({
      ok: true,
      sessionId,
      deliveryStatus: "SENT",
      expiresAt: otpExpires,
      expiresInSec: 600
    });
  }

  if (path === "/api/subadmin/signup/verify-otp" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const sessionId = cleanStr(b.sessionId, 80);
    const otpCode = String(b.otpCode || "").trim();
    if (!sessionId || !/^[0-9]{4,8}$/.test(otpCode)) {
      return json({ error: "Enter the 6-digit WhatsApp OTP code." }, 400);
    }

    const ses = await db.prepare("SELECT * FROM subadmin_signup_sessions WHERE id=?").bind(sessionId).first();
    if (!ses || ses.consumed) return json({ error: "Signup session not found or already used." }, 404);
    const now = new Date().toISOString();
    if (ses.expires_at <= now) return json({ error: "Signup session expired. Start again." }, 410);

    const otpRow = await db.prepare(
      "SELECT * FROM whatsapp_otps WHERE session_id=? AND status='PENDING' ORDER BY created_at DESC LIMIT 1"
    ).bind(sessionId).first();
    if (!otpRow) return json({ error: "No active OTP found. Request a new OTP." }, 404);
    if (otpRow.expires_at <= now) {
      await db.prepare("UPDATE whatsapp_otps SET status='EXPIRED' WHERE id=?").bind(otpRow.id).run();
      return json({ error: "OTP expired. Request a new OTP." }, 410);
    }
    if (Number(otpRow.attempt_count || 0) >= Number(otpRow.max_attempts || 5)) {
      await db.prepare("UPDATE whatsapp_otps SET status='LOCKED' WHERE id=?").bind(otpRow.id).run();
      return json({ error: "Maximum OTP attempts exceeded. Request a new OTP." }, 429);
    }

    const candidateHash = await sha256(`${sessionId}:${otpCode}`);
    if (candidateHash !== otpRow.otp_hash) {
      const nextCount = Number(otpRow.attempt_count || 0) + 1;
      const maxAtt = Number(otpRow.max_attempts || 5);
      const nextStatus = nextCount >= maxAtt ? "LOCKED" : "PENDING";
      await db.prepare(
        "UPDATE whatsapp_otps SET attempt_count=?, status=? WHERE id=?"
      ).bind(nextCount, nextStatus, otpRow.id).run();
      return json({
        ok: false,
        error: nextStatus === "LOCKED" ? "Maximum OTP attempts exceeded. Request a new OTP." : "Invalid OTP code.",
        remainingAttempts: Math.max(0, maxAtt - nextCount)
      }, nextStatus === "LOCKED" ? 429 : 400);
    }

    await db.batch([
      db.prepare("UPDATE whatsapp_otps SET status='VERIFIED' WHERE id=?").bind(otpRow.id),
      db.prepare(
        "UPDATE subadmin_signup_sessions SET whatsapp_verified=1, mobile_verified=CASE WHEN same_as_mobile=1 THEN 1 ELSE mobile_verified END WHERE id=?"
      ).bind(sessionId)
    ]);

    return json({
      ok: true,
      sessionId,
      verified: true,
      whatsappVerificationStatus: "VERIFIED",
      mobileVerificationStatus: Number(ses.same_as_mobile) === 1 ? "VERIFIED" : "UNVERIFIED"
    });
  }

  if (path === "/api/subadmin/signup/complete" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const sessionId = cleanStr(b.sessionId, 80);
    const firstName = cleanStr(b.firstName, 60);
    const lastName = cleanStr(b.lastName, 60);
    const dob = cleanStr(b.dateOfBirth || b.dob, 20);
    const country = cleanStr(b.country, 80);
    const location = cleanStr(b.location, 120);
    const username = cleanStr(b.username, 40);
    const password = String(b.password || "");

    if (!sessionId) return json({ error: "Verification sessionId is required." }, 400);
    if (firstName.length < 2) return json({ error: "First name must be at least 2 characters." }, 400);
    if (lastName.length < 1) return json({ error: "Last name is required." }, 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return json({ error: "Valid date of birth (YYYY-MM-DD) is required." }, 400);
    if (country.length < 2) return json({ error: "Country is required." }, 400);
    if (!/^[A-Za-z0-9_.-]{3,40}$/.test(username)) {
      return json({ error: "Username must be 3–40 characters (letters, numbers, _, ., -)." }, 400);
    }
    if (password.length < 8 || password.length > 200) {
      return json({ error: "Password must be 8–200 characters." }, 400);
    }

    const ses = await db.prepare("SELECT * FROM subadmin_signup_sessions WHERE id=?").bind(sessionId).first();
    if (!ses || ses.consumed) return json({ error: "Signup session not found or already completed." }, 404);
    const now = new Date().toISOString();
    if (ses.expires_at <= now) return json({ error: "Signup session expired. Start again." }, 410);
    if (!ses.whatsapp_verified) {
      return json({ error: "Complete WhatsApp OTP verification before submitting registration." }, 403);
    }

    const existingUser = await db.prepare(
      "SELECT id FROM subadmins WHERE LOWER(username)=LOWER(?)"
    ).bind(username).first();
    if (existingUser) return json({ error: "Username already exists. Choose another username." }, 409);

    const subadminId = crypto.randomUUID();
    const appId = "SUBAPP-" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await passwordHash(password, salt);
    const pdfToken = b64u(crypto.getRandomValues(new Uint8Array(24)));
    const pdfTokenHashVal = await sha256(`${appId}:${pdfToken}`);
    const mobVer = Number(ses.mobile_verified) === 1 ? "VERIFIED" : "UNVERIFIED";
    const waVer = Number(ses.whatsapp_verified) === 1 ? "VERIFIED" : "UNVERIFIED";

    try {
      const batchRes = await db.batch([
        db.prepare(
          "UPDATE subadmin_signup_sessions SET consumed=1 WHERE id=? AND consumed=0 AND whatsapp_verified=1"
        ).bind(sessionId),
        db.prepare(`
          INSERT INTO subadmins(
            id, username, password_hash, salt, balance, active,
            first_name, last_name, mobile_number, mobile_country_code,
            whatsapp_number, whatsapp_country_code,
            mobile_verification_status, whatsapp_verification_status,
            date_of_birth, country, location,
            approval_status, account_status, applicant_submission_status,
            created_at, updated_at
          )
          SELECT ?,?,?,?,0,0,?,?,?,?,?,?,?,?,?,?,?,'PENDING','PENDING_APPROVAL','PENDING',?,?
          WHERE changes()>0
        `).bind(
          subadminId, username, hash, salt,
          firstName, lastName, ses.mobile_number, ses.mobile_country_code,
          ses.whatsapp_number, ses.whatsapp_country_code,
          mobVer, waVer,
          dob, country, location,
          now, now
        ),
        db.prepare(`
          INSERT INTO subadmin_applications(
            id, subadmin_id, application_status, pdf_token_hash, registration_date, created_at, updated_at
          )
          SELECT ?,?,'PENDING',?,?,?,?
          WHERE changes()>0
        `).bind(appId, subadminId, pdfTokenHashVal, now, now, now),
        writeAuditStmt(db, {
          actor: username,
          module: "SUBADMIN_SIGNUP",
          action: "SUBMIT_APPLICATION",
          targetType: "SUBADMIN_APPLICATION",
          targetId: appId,
          summary: `New Sub Admin registration application ${appId} submitted by @${username} (${firstName} ${lastName})`,
          details: { subadminId, appId, username, country, whatsappVerificationStatus: waVer },
          createdAt: now
        })
      ]);

      if (!(batchRes[0]?.meta?.changes > 0)) {
        return json({ error: "Signup session was already used." }, 409);
      }
    } catch (err) {
      const msg = String(err?.message || err);
      if (/unique|constraint/i.test(msg)) {
        return json({ error: "Username already exists." }, 409);
      }
      throw err;
    }

    const whatsappGroupUrl = await getSetting(db, "subadmin_whatsapp_group_url", DEFAULT_WA_GROUP_URL);
    return json({
      ok: true,
      appId,
      applicationId: appId,
      subadminId,
      username,
      applicationStatus: "PENDING",
      approvalStatus: "PENDING",
      pdfToken,
      pdfUrl: `/api/subadmin/application/pdf?applicationId=${encodeURIComponent(appId)}&token=${encodeURIComponent(pdfToken)}`,
      whatsappGroupUrl,
      createdAt: now
    });
  }

  if (path === "/api/subadmin/application/pdf" && method === "GET") {
    const url = new URL(req.url);
    const appId = cleanStr(url.searchParams.get("applicationId") || url.searchParams.get("appId"), 80);
    const token = cleanStr(url.searchParams.get("token"), 120);
    if (!appId || !token) return json({ error: "applicationId and token are required" }, 400);

    const row = await db.prepare(`
      SELECT a.*, s.first_name, s.last_name, s.username,
             s.mobile_number, s.mobile_country_code,
             s.whatsapp_number, s.whatsapp_country_code,
             s.mobile_verification_status, s.whatsapp_verification_status,
             s.date_of_birth, s.country, s.location
      FROM subadmin_applications a
      JOIN subadmins s ON s.id = a.subadmin_id
      WHERE a.id=?
    `).bind(appId).first();
    if (!row) return json({ error: "Application not found" }, 404);

    const expectedHash = await sha256(`${appId}:${token}`);
    if (!row.pdf_token_hash || expectedHash !== row.pdf_token_hash) {
      return json({ error: "Unauthorized PDF token" }, 403);
    }

    const whatsappGroupUrl = await getSetting(db, "subadmin_whatsapp_group_url", DEFAULT_WA_GROUP_URL);
    const pdfBytes = generateSubAdminApplicationPdf({
      appId: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      username: row.username,
      mobileNumber: `${row.mobile_country_code || ""} ${row.mobile_number || ""}`.trim(),
      whatsappNumber: `${row.whatsapp_country_code || ""} ${row.whatsapp_number || ""}`.trim(),
      dateOfBirth: row.date_of_birth,
      country: row.country,
      location: row.location,
      createdAt: row.registration_date || row.created_at,
      mobileVerificationStatus: row.mobile_verification_status,
      whatsappVerificationStatus: row.whatsapp_verification_status,
      applicationStatus: row.application_status,
      whatsappGroupUrl
    });

    return new Response(pdfBytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${appId}_application.pdf"`,
        "Cache-Control": "no-store"
      }
    });
  }

  if (path === "/api/subadmin/application/confirm" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const appId = cleanStr(b.appId || b.applicationId, 80);
    const token = cleanStr(b.token, 120);
    if (!appId || !token) return json({ error: "appId and token are required" }, 400);

    const row = await db.prepare("SELECT * FROM subadmin_applications WHERE id=?").bind(appId).first();
    if (!row) return json({ error: "Application not found" }, 404);

    const expectedHash = await sha256(`${appId}:${token}`);
    if (!row.pdf_token_hash || expectedHash !== row.pdf_token_hash) {
      return json({ error: "Unauthorized application token" }, 403);
    }

    const now = new Date().toISOString();
    await db.batch([
      db.prepare(
        "UPDATE subadmins SET applicant_submission_status='CONFIRMED', applicant_confirmed_at=?, updated_at=? WHERE id=?"
      ).bind(now, now, row.subadmin_id),
      db.prepare(
        "UPDATE subadmin_applications SET updated_at=? WHERE id=?"
      ).bind(now, appId)
    ]);

    return json({
      ok: true,
      appId,
      applicantSubmissionStatus: "CONFIRMED",
      confirmedAt: now
    });
  }

  return null;
}

export async function handleSubadminDashboardApi(req, env, db, path, json, subadminAuth) {
  const method = req.method.toUpperCase();
  const subId = subadminAuth.subadminId;

  // Enforce APPROVED & ACTIVE account status even for existing tokens
  const subCheck = await db.prepare(`
    SELECT id, username, first_name, last_name, mobile_number, mobile_country_code,
           whatsapp_number, whatsapp_country_code, mobile_verification_status,
           whatsapp_verification_status, date_of_birth, country, location,
           account_status, approval_status, balance, active
    FROM subadmins WHERE id=?
  `).bind(subId).first();

  if (!subCheck || !subCheck.active || subCheck.approval_status !== "APPROVED" || subCheck.account_status !== "ACTIVE") {
    return json({ error: "Sub Admin account is pending approval, rejected, or suspended." }, 403);
  }

  if (path === "/api/subadmin/dashboard" && method === "GET") {
    const nowIso = new Date().toISOString();
    const keysRes = await db.prepare(`
      SELECT
        COUNT(*) AS total_keys,
        SUM(CASE WHEN revoked=0 AND COALESCE(disabled,0)=0 AND expires_at > ? THEN 1 ELSE 0 END) AS active_keys,
        SUM(CASE WHEN activated_at <> '' THEN 1 ELSE 0 END) AS used_keys,
        SUM(CASE WHEN expires_at <= ? AND revoked=0 THEN 1 ELSE 0 END) AS expired_keys,
        SUM(CASE WHEN revoked=1 THEN 1 ELSE 0 END) AS revoked_keys
      FROM activation_keys WHERE owner_id=? AND COALESCE(deleted,0)=0
    `).bind(nowIso, nowIso, subId).first();

    const txRes = await db.prepare(
      "SELECT id, amount, type, note, key_hint, balance_before, balance_after, created_at FROM wallet_transactions WHERE subadmin_id=? ORDER BY created_at DESC LIMIT 50"
    ).bind(subId).all();

    const reqRes = await db.prepare(
      "SELECT id, amount, payment_method, recipient_upi, screenshot_id, utr_ref, status, admin_note, approved_at, created_at, updated_at FROM subadmin_balance_requests WHERE subadmin_id=? ORDER BY created_at DESC LIMIT 50"
    ).bind(subId).all();

    const totalAddedRes = await db.prepare(
      "SELECT COALESCE(SUM(amount), 0) AS total FROM wallet_transactions WHERE subadmin_id=? AND amount > 0"
    ).bind(subId).first();
    const totalUsedRes = await db.prepare(
      "SELECT COALESCE(SUM(ABS(amount)), 0) AS total FROM wallet_transactions WHERE subadmin_id=? AND amount < 0"
    ).bind(subId).first();

    const upiCfg = await getActiveUpiConfig(db);
    const whatsappGroupUrl = await getSetting(db, "subadmin_whatsapp_group_url", DEFAULT_WA_GROUP_URL);
    const formRows = await db.prepare(`
      SELECT id, subadmin_id, form_type, subject, details_json, details_text,
             attachment_name, attachment_mime, attachment_size,
             CASE WHEN attachment_data<>'' THEN 1 ELSE 0 END AS has_attachment,
             status, admin_note, status_history_json, reviewed_by, reviewed_at, created_at, updated_at
      FROM subadmin_forms
      WHERE subadmin_id=?
      ORDER BY created_at DESC LIMIT 30
    `).bind(subId).all();

    return json({
      ok: true,
      profile: {
        id: subCheck.id,
        firstName: subCheck.first_name || "",
        lastName: subCheck.last_name || "",
        username: subCheck.username,
        mobileNumber: `${subCheck.mobile_country_code || ""} ${subCheck.mobile_number || ""}`.trim(),
        whatsappNumber: `${subCheck.whatsapp_country_code || ""} ${subCheck.whatsapp_number || ""}`.trim(),
        mobileVerificationStatus: subCheck.mobile_verification_status || "UNVERIFIED",
        whatsappVerificationStatus: subCheck.whatsapp_verification_status || "UNVERIFIED",
        dateOfBirth: subCheck.date_of_birth || "",
        country: subCheck.country || "",
        location: subCheck.location || "",
        accountStatus: subCheck.account_status || "ACTIVE",
        approvalStatus: subCheck.approval_status || "APPROVED",
        balance: Number(subCheck.balance || 0),
        totalBalanceAdded: Number(totalAddedRes?.total || 0),
        totalBalanceUsed: Number(totalUsedRes?.total || 0)
      },
      paymentConfig: {
        upiId: upiCfg.upiId,
        payeeName: upiCfg.receiverName,
        receiverName: upiCfg.receiverName,
        upiVerificationStatus: upiCfg.verificationStatus,
        upiConfigured: upiCfg.configured,
        currency: "INR",
        whatsappGroupUrl
      },
      stats: {
        totalKeys: Number(keysRes?.total_keys || 0),
        activeKeys: Number(keysRes?.active_keys || 0),
        usedKeys: Number(keysRes?.used_keys || 0),
        expiredKeys: Number(keysRes?.expired_keys || 0),
        revokedKeys: Number(keysRes?.revoked_keys || 0)
      },
      recentTransactions: txRes.results || [],
      balanceRequests: reqRes.results || [],
      submittedForms: (formRows.results || []).map((f) => ({
        id: f.id,
        formType: f.form_type,
        subject: f.subject,
        details: parseJsonSafe(f.details_json, {}),
        detailsText: f.details_text || "",
        hasAttachment: Number(f.has_attachment) === 1,
        attachmentName: f.attachment_name || "",
        attachmentMime: f.attachment_mime || "",
        attachmentSize: Number(f.attachment_size || 0),
        status: f.status,
        adminNote: f.admin_note || "",
        statusHistory: parseJsonSafe(f.status_history_json, []),
        reviewedBy: f.reviewed_by || "",
        reviewedAt: f.reviewed_at || "",
        createdAt: f.created_at,
        updatedAt: f.updated_at
      }))
    });
  }

  if (path === "/api/subadmin/forms" && method === "GET") {
    const rows = await db.prepare(`
      SELECT id, subadmin_id, form_type, subject, details_json, details_text,
             attachment_name, attachment_mime, attachment_size,
             CASE WHEN attachment_data<>'' THEN 1 ELSE 0 END AS has_attachment,
             status, admin_note, status_history_json, reviewed_by, reviewed_at, created_at, updated_at
      FROM subadmin_forms
      WHERE subadmin_id=?
      ORDER BY created_at DESC LIMIT 100
    `).bind(subId).all();
    return json({
      ok: true,
      forms: (rows.results || []).map((f) => ({
        id: f.id,
        subadminId: f.subadmin_id,
        formType: f.form_type,
        subject: f.subject,
        details: parseJsonSafe(f.details_json, {}),
        detailsText: f.details_text || "",
        hasAttachment: Number(f.has_attachment) === 1,
        attachmentName: f.attachment_name || "",
        attachmentMime: f.attachment_mime || "",
        attachmentSize: Number(f.attachment_size || 0),
        status: f.status,
        adminNote: f.admin_note || "",
        statusHistory: parseJsonSafe(f.status_history_json, []),
        reviewedBy: f.reviewed_by || "",
        reviewedAt: f.reviewed_at || "",
        createdAt: f.created_at,
        updatedAt: f.updated_at
      }))
    });
  }

  if (path === "/api/subadmin/forms/attachment" && method === "GET") {
    const url = new URL(req.url);
    const formId = cleanStr(url.searchParams.get("formId") || url.searchParams.get("id"), 80);
    if (!formId) return json({ error: "formId is required" }, 400);
    const formRow = await db.prepare(
      "SELECT id, subadmin_id, attachment_name, attachment_mime, attachment_size, attachment_data FROM subadmin_forms WHERE id=? AND subadmin_id=?"
    ).bind(formId, subId).first();
    if (!formRow || !formRow.attachment_data) {
      return json({ error: "Attachment not found" }, 404);
    }
    const mime = formRow.attachment_mime || "application/octet-stream";
    return json({
      ok: true,
      attachment: {
        formId: formRow.id,
        fileName: formRow.attachment_name || `attachment_${formRow.id}`,
        mimeType: mime,
        byteSize: Number(formRow.attachment_size || 0),
        dataUrl: `data:${mime};base64,${formRow.attachment_data}`
      }
    });
  }

  if (path === "/api/subadmin/forms" && method === "POST") {
    const contentType = (req.headers.get("Content-Type") || "").toLowerCase();
    let formType = "GENERAL_FORM";
    let subject = "";
    let detailsText = "";
    let detailsObj = {};
    let attachmentName = "";
    let attachmentMime = "";
    let attachmentSize = 0;
    let attachmentData = "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      formType = cleanStr(form.get("formType") || "GENERAL_FORM", 40).toUpperCase();
      subject = cleanStr(form.get("subject") || "", 160);
      detailsText = cleanStr(form.get("details") || form.get("detailsText") || "", 4000);
      const rawDetailsJson = cleanStr(form.get("detailsJson") || "", 8000);
      if (rawDetailsJson) detailsObj = parseJsonSafe(rawDetailsJson, {});
      const file = form.get("attachment") || form.get("screenshot") || form.get("file");
      if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let attInfo;
        try {
          attInfo = sniffFormAttachment(bytes, file.type, file.name);
        } catch (e) {
          return json({ error: e.message || "Unsupported attachment file" }, 400);
        }
        attachmentName = cleanStr(file.name || "attachment", 160);
        attachmentMime = attInfo.mimeType;
        attachmentSize = attInfo.byteSize;
        attachmentData = bytesToBase64(bytes);
      }
    } else {
      const b = await req.json().catch(() => ({}));
      formType = cleanStr(b.formType || "GENERAL_FORM", 40).toUpperCase();
      subject = cleanStr(b.subject || "", 160);
      detailsText = cleanStr(b.details || b.detailsText || "", 4000);
      if (b.detailsJson && typeof b.detailsJson === "object") detailsObj = b.detailsJson;
      const b64 = String(b.attachmentBase64 || b.screenshotBase64 || "").trim();
      if (b64) {
        let bytes;
        try {
          bytes = base64ToBytes(b64);
        } catch {
          return json({ error: "Invalid attachment base64 encoding." }, 400);
        }
        let attInfo;
        try {
          attInfo = sniffFormAttachment(bytes, b.attachmentMime || "", b.attachmentName || "");
        } catch (e) {
          return json({ error: e.message || "Unsupported attachment file" }, 400);
        }
        attachmentName = cleanStr(b.attachmentName || "attachment", 160);
        attachmentMime = attInfo.mimeType;
        attachmentSize = attInfo.byteSize;
        attachmentData = bytesToBase64(bytes);
      }
    }

    if (formType === "REGISTRATION_FORM" || formType === "SUBADMIN_REGISTRATION") {
      return json({ error: "Sub Admin registration is not available inside the Sub Admin Dashboard." }, 403);
    }
    if (!ALLOWED_SUBADMIN_FORM_TYPES.has(formType)) {
      formType = "GENERAL_FORM";
    }
    if (!subject || subject.length < 3) {
      return json({ error: "Form subject/title must be at least 3 characters." }, 400);
    }
    if (!detailsText || detailsText.length < 3) {
      return json({ error: "Please provide form details (at least 3 characters)." }, 400);
    }

    const now = new Date().toISOString();
    const formId = "FORM-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const initialHistory = [{
      status: "PENDING",
      actor: subCheck.username,
      note: "Form submitted by sub-admin",
      at: now
    }];

    await db.batch([
      db.prepare(`
        INSERT INTO subadmin_forms(
          id, subadmin_id, form_type, subject, details_json, details_text,
          attachment_name, attachment_mime, attachment_size, attachment_data,
          status, admin_note, status_history_json, created_at, updated_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,'PENDING','',?,?,?)
      `).bind(
        formId,
        subId,
        formType,
        subject,
        JSON.stringify(detailsObj || {}),
        detailsText,
        attachmentName,
        attachmentMime,
        attachmentSize,
        attachmentData,
        JSON.stringify(initialHistory),
        now,
        now
      ),
      writeAuditStmt(db, {
        actor: subCheck.username,
        module: "SUBADMIN_FORM",
        action: "SUBMIT_FORM",
        targetType: "SUBADMIN_FORM",
        targetId: formId,
        summary: `Sub-admin @${subCheck.username} submitted ${formType} form (${formId}): ${subject}`,
        details: { subadminId: subId, formType, subject, hasAttachment: !!attachmentData },
        createdAt: now
      })
    ]);

    return json({
      ok: true,
      form: {
        id: formId,
        subadminId: subId,
        username: subCheck.username,
        formType,
        subject,
        details: detailsObj || {},
        detailsText,
        hasAttachment: !!attachmentData,
        attachmentName,
        attachmentMime,
        attachmentSize,
        status: "PENDING",
        adminNote: "",
        statusHistory: initialHistory,
        createdAt: now,
        updatedAt: now
      }
    });
  }

  if (path === "/api/subadmin/balance/requests" && method === "GET") {
    const reqRes = await db.prepare(
      "SELECT id, amount, payment_method, recipient_upi, screenshot_id, utr_ref, status, duplicate_screenshot_warning, duplicate_screenshot_refs, admin_note, approved_at, created_at, updated_at FROM subadmin_balance_requests WHERE subadmin_id=? ORDER BY created_at DESC LIMIT 100"
    ).bind(subId).all();
    return json({ ok: true, balanceRequests: reqRes.results || [] });
  }

  if (path === "/api/subadmin/balance/request" && method === "POST") {
    const contentType = (req.headers.get("Content-Type") || "").toLowerCase();
    let amount = 0;
    let utrRef = "";
    let paymentMethod = "UPI";
    let imageBytes = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      amount = Number(form.get("amount"));
      utrRef = normalizeUtr(form.get("utrRef") || form.get("transactionId"));
      paymentMethod = cleanStr(form.get("paymentMethod") || "UPI", 30).toUpperCase();
      const file = form.get("screenshot") || form.get("file");
      if (!file || typeof file.arrayBuffer !== "function") {
        return json({ error: "Payment screenshot image file is required." }, 400);
      }
      if (file.size > MAX_SCREENSHOT_BYTES) {
        return json({ error: `Screenshot exceeds ${Math.round(MAX_SCREENSHOT_BYTES / 1024)} KB limit.` }, 400);
      }
      imageBytes = new Uint8Array(await file.arrayBuffer());
    } else {
      const b = await req.json().catch(() => ({}));
      amount = Number(b.amount);
      utrRef = normalizeUtr(b.utrRef || b.transactionId);
      paymentMethod = cleanStr(b.paymentMethod || "UPI", 30).toUpperCase();
      const screenshotData = String(b.screenshotBase64 || b.screenshot || "").trim();
      if (!screenshotData) {
        return json({ error: "Payment screenshot is required for verification." }, 400);
      }
      try {
        imageBytes = base64ToBytes(screenshotData);
      } catch {
        return json({ error: "Invalid screenshot base64 encoding." }, 400);
      }
    }

    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 10000000) {
      return json({ error: "Enter a valid positive whole amount (e.g. 500, 1000, 2000, 5000)." }, 400);
    }

    if (!["UPI", "PHONEPE", "GPAY", "PAYTM", "BHIM", "UPI_OTHER", "BANK_TRANSFER"].includes(paymentMethod)) {
      paymentMethod = "UPI";
    }

    let imageInfo;
    try {
      imageInfo = inspectImageBytes(imageBytes);
    } catch (e) {
      return json({ error: e.message || "Invalid screenshot image. Upload JPG, PNG, or WebP." }, 400);
    }

    if (utrRef) {
      const dupUtrBal = await db.prepare(
        `SELECT id FROM subadmin_balance_requests WHERE ${utrNormSql("utr_ref")}=? AND utr_ref<>''`
      ).bind(utrRef).first();
      const dupUtrOrder = await db.prepare(
        `SELECT id FROM payment_orders WHERE ${utrNormSql("upi_txn_ref")}=? AND upi_txn_ref IS NOT NULL AND upi_txn_ref<>''`
      ).bind(utrRef).first();
      if (dupUtrBal || dupUtrOrder) {
        return json({ error: "Duplicate UTR / Transaction Reference detected. Each payment reference can only be used once." }, 409);
      }
    }

    const upiCfg = await getActiveUpiConfig(db);
    if (!upiCfg.configured || !upiCfg.upiId) {
      return json({
        error: "Active UPI ID is not configured yet. Ask Main Admin to configure a receiver UPI ID in Payment Management.",
        code: "UPI_NOT_CONFIGURED"
      }, 503);
    }

    const fileSha256 = await sha256Bytes(imageBytes);
    const dupShotsRes = await db.prepare(
      "SELECT id, order_id FROM payment_screenshots WHERE sha256_hash=? ORDER BY uploaded_at DESC LIMIT 20"
    ).bind(fileSha256).all();
    const matchedRefs = (dupShotsRes.results || []).map((r) => r.order_id).filter(Boolean);
    const hasDupShotWarning = matchedRefs.length > 0;
    const dupShotRefsStr = matchedRefs.join(",");

    const recipientUpi = upiCfg.upiId;
    const shotId = "SHOT-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const reqId = "BALREQ-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const now = new Date().toISOString();

    const stmts = [
      db.prepare(`
        INSERT INTO payment_screenshots(id, order_id, mime_type, byte_size, width, height, sha256_hash, image_data, uploaded_at)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        shotId, reqId, imageInfo.mimeType, imageBytes.length,
        imageInfo.width, imageInfo.height, fileSha256, bytesToBase64(imageBytes), now
      ),
      db.prepare(`
        INSERT INTO subadmin_balance_requests(
          id, subadmin_id, amount, payment_method, recipient_upi, screenshot_id, utr_ref, status,
          duplicate_screenshot_warning, duplicate_screenshot_refs, created_at, updated_at
        ) VALUES(?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)
      `).bind(
        reqId, subId, amount, paymentMethod, recipientUpi, shotId, utrRef,
        hasDupShotWarning ? 1 : 0, dupShotRefsStr, now, now
      )
    ];

    if (hasDupShotWarning) {
      stmts.push(writeAuditStmt(db, {
        actor: "SUBADMIN",
        module: "BALANCE_REQUEST",
        action: "DUPLICATE_SCREENSHOT_WARNING",
        targetType: "BALANCE_REQUEST",
        targetId: reqId,
        summary: `Repeated screenshot image hash detected on balance request ${reqId} (matched: ${matchedRefs.join(", ")})`,
        details: { subadminId: subId, amount, utrRef, sha256: fileSha256, matchedRefs },
        createdAt: now
      }));
    }

    try {
      await db.batch(stmts);
    } catch (err) {
      const msg = String(err?.message || err);
      if (/unique|constraint/i.test(msg)) {
        return json({ error: "Duplicate UTR or conflicting balance request detected." }, 409);
      }
      throw err;
    }

    return json({
      ok: true,
      balanceRequestId: reqId,
      amount,
      paymentMethod,
      recipientUpi,
      utrRef,
      screenshotId: shotId,
      status: "PENDING",
      duplicateScreenshotWarning: hasDupShotWarning,
      matchedScreenshotRefs: matchedRefs,
      warning: hasDupShotWarning
        ? `Repeated screenshot image hash detected (matched: ${matchedRefs.join(", ")}). Queued for admin review.`
        : "",
      createdAt: now
    });
  }

  return null;
}

export async function handleAdminSubadminExtensions(req, env, db, path, json) {
  const method = req.method.toUpperCase();

  function formatApplicationRow(r) {
    return {
      id: r.id,
      appId: r.id,
      subadminId: r.subadmin_id,
      username: r.username,
      firstName: r.first_name || "",
      lastName: r.last_name || "",
      mobileNumber: `${r.mobile_country_code || ""} ${r.mobile_number || ""}`.trim(),
      whatsappNumber: `${r.whatsapp_country_code || ""} ${r.whatsapp_number || ""}`.trim(),
      mobileVerificationStatus: r.mobile_verification_status || "UNVERIFIED",
      whatsappVerificationStatus: r.whatsapp_verification_status || "UNVERIFIED",
      dateOfBirth: r.date_of_birth || "",
      country: r.country || "",
      location: r.location || "",
      applicationStatus: r.application_status || "PENDING",
      approvalStatus: r.approval_status || r.application_status || "PENDING",
      accountStatus: r.account_status || "PENDING_APPROVAL",
      applicantSubmissionStatus: r.applicant_submission_status || "PENDING",
      applicantConfirmedAt: r.applicant_confirmed_at || "",
      registrationDate: r.registration_date || r.created_at,
      reviewDate: r.review_date || "",
      reviewedBy: r.reviewed_by || "",
      rejectionReason: r.rejection_reason || "",
      adminNote: r.admin_note || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at
    };
  }

  if (path === "/api/admin/subadmins/applications" && method === "GET") {
    const url = new URL(req.url);
    const statusFilter = cleanStr(url.searchParams.get("status") || "ALL", 30).toUpperCase();
    const qLower = cleanStr(url.searchParams.get("q"), 100).toLowerCase();

    const rowsRes = await db.prepare(`
      SELECT a.*, s.username, s.first_name, s.last_name,
             s.mobile_number, s.mobile_country_code,
             s.whatsapp_number, s.whatsapp_country_code,
             s.mobile_verification_status, s.whatsapp_verification_status,
             s.date_of_birth, s.country, s.location,
             s.approval_status, s.account_status,
             s.applicant_submission_status, s.applicant_confirmed_at
      FROM subadmin_applications a
      JOIN subadmins s ON s.id = a.subadmin_id
      ORDER BY a.created_at DESC LIMIT 500
    `).all();

    const allApps = (rowsRes.results || []).map(formatApplicationRow);
    const summary = {
      total: allApps.length,
      pending: allApps.filter((x) => ["PENDING", "APPLICANT_CONFIRMED", "UNDER_REVIEW"].includes(x.applicationStatus)).length,
      approved: allApps.filter((x) => x.applicationStatus === "APPROVED").length,
      rejected: allApps.filter((x) => x.applicationStatus === "REJECTED").length
    };

    const filtered = allApps.filter((item) => {
      if (statusFilter && statusFilter !== "ALL") {
        if (statusFilter === "PENDING") {
          if (!["PENDING", "APPLICANT_CONFIRMED", "UNDER_REVIEW"].includes(item.applicationStatus)) return false;
        } else if (item.applicationStatus !== statusFilter) {
          return false;
        }
      }
      if (qLower) {
        const hay = `${item.appId} ${item.subadminId} ${item.username} ${item.firstName} ${item.lastName} ${item.mobileNumber} ${item.whatsappNumber} ${item.country} ${item.location}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    return json({ ok: true, applications: filtered, summary });
  }

  if (path === "/api/admin/subadmins/applications/detail" && method === "GET") {
    const url = new URL(req.url);
    const id = cleanStr(url.searchParams.get("id") || url.searchParams.get("applicationId"), 80);
    if (!id) return json({ error: "Application ID is required" }, 400);

    const row = await db.prepare(`
      SELECT a.*, s.username, s.first_name, s.last_name,
             s.mobile_number, s.mobile_country_code,
             s.whatsapp_number, s.whatsapp_country_code,
             s.mobile_verification_status, s.whatsapp_verification_status,
             s.date_of_birth, s.country, s.location,
             s.approval_status, s.account_status,
             s.applicant_submission_status, s.applicant_confirmed_at
      FROM subadmin_applications a
      JOIN subadmins s ON s.id = a.subadmin_id
      WHERE a.id=?
    `).bind(id).first();
    if (!row) return json({ error: "Application not found" }, 404);

    return json({ ok: true, application: formatApplicationRow(row) });
  }

  if (path === "/api/admin/subadmins/applications/pdf" && method === "GET") {
    const url = new URL(req.url);
    const id = cleanStr(url.searchParams.get("applicationId") || url.searchParams.get("id"), 80);
    if (!id) return json({ error: "applicationId is required" }, 400);

    const row = await db.prepare(`
      SELECT a.*, s.username, s.first_name, s.last_name,
             s.mobile_number, s.mobile_country_code,
             s.whatsapp_number, s.whatsapp_country_code,
             s.mobile_verification_status, s.whatsapp_verification_status,
             s.date_of_birth, s.country, s.location
      FROM subadmin_applications a
      JOIN subadmins s ON s.id = a.subadmin_id
      WHERE a.id=?
    `).bind(id).first();
    if (!row) return json({ error: "Application not found" }, 404);

    const whatsappGroupUrl = await getSetting(db, "subadmin_whatsapp_group_url", DEFAULT_WA_GROUP_URL);
    const pdfBytes = generateSubAdminApplicationPdf({
      appId: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      username: row.username,
      mobileNumber: `${row.mobile_country_code || ""} ${row.mobile_number || ""}`.trim(),
      whatsappNumber: `${row.whatsapp_country_code || ""} ${row.whatsapp_number || ""}`.trim(),
      dateOfBirth: row.date_of_birth,
      country: row.country,
      location: row.location,
      createdAt: row.registration_date || row.created_at,
      mobileVerificationStatus: row.mobile_verification_status,
      whatsappVerificationStatus: row.whatsapp_verification_status,
      applicationStatus: row.application_status,
      whatsappGroupUrl
    });

    return new Response(pdfBytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${row.id}_application.pdf"`,
        "Cache-Control": "no-store"
      }
    });
  }

  async function reviewApplicationRecord({ applicationId, action, adminNote = "", rejectionReason = "" }) {
    const row = await db.prepare(`
      SELECT a.*, s.username FROM subadmin_applications a JOIN subadmins s ON s.id = a.subadmin_id WHERE a.id=?
    `).bind(applicationId).first();
    if (!row) return { status: 404, payload: { error: "Application not found" } };

    const now = new Date().toISOString();
    const noteToSave = cleanStr(adminNote, 400);
    const rejReason = cleanStr(rejectionReason || adminNote || "Application rejected by Main Admin", 300);

    if (action === "ADD_NOTE") {
      await db.batch([
        db.prepare("UPDATE subadmin_applications SET admin_note=?, updated_at=? WHERE id=?")
          .bind(noteToSave, now, applicationId),
        writeAuditStmt(db, {
          actor: "MAIN",
          module: "SUBADMIN",
          action: "ADD_APPLICATION_NOTE",
          targetType: "SUBADMIN_APPLICATION",
          targetId: applicationId,
          summary: `Added admin note to registration application ${applicationId} (@${row.username})`,
          details: { subadminId: row.subadmin_id, adminNote: noteToSave },
          createdAt: now
        })
      ]);
      return { status: 200, payload: { ok: true, applicationId, status: row.application_status, adminNote: noteToSave } };
    }

    if (!["PENDING", "APPLICANT_CONFIRMED", "UNDER_REVIEW"].includes(row.application_status)) {
      return { status: 409, payload: { error: `Application already reviewed (status: ${row.application_status})` } };
    }

    if (action === "UNDER_REVIEW") {
      const res = await db.batch([
        db.prepare(`
          UPDATE subadmin_applications
          SET application_status='UNDER_REVIEW', admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END, updated_at=?
          WHERE id=? AND application_status IN ('PENDING','APPLICANT_CONFIRMED','UNDER_REVIEW')
        `).bind(noteToSave, noteToSave, now, applicationId),
        writeAuditStmt(db, {
          actor: "MAIN",
          module: "SUBADMIN",
          action: "UNDER_REVIEW_APPLICATION",
          targetType: "SUBADMIN_APPLICATION",
          targetId: applicationId,
          summary: `Marked application ${applicationId} (@${row.username}) as UNDER_REVIEW`,
          details: { subadminId: row.subadmin_id, adminNote: noteToSave },
          createdAt: now
        })
      ]);
      if (!(res[0]?.meta?.changes > 0)) {
        return { status: 409, payload: { error: "Application already finalized." } };
      }
      return { status: 200, payload: { ok: true, applicationId, status: "UNDER_REVIEW", adminNote: noteToSave || row.admin_note } };
    }

    if (action === "APPROVE") {
      const res = await db.batch([
        db.prepare(`
          UPDATE subadmin_applications
          SET application_status='APPROVED', review_date=?, reviewed_by='MAIN',
              admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END, updated_at=?
          WHERE id=? AND application_status IN ('PENDING','APPLICANT_CONFIRMED','UNDER_REVIEW')
        `).bind(now, noteToSave, noteToSave, now, applicationId),
        db.prepare(`
          UPDATE subadmins
          SET active=1, approval_status='APPROVED', account_status='ACTIVE', approved_at=?, updated_at=?
          WHERE id=? AND changes()>0
        `).bind(now, now, row.subadmin_id),
        writeAuditStmt(db, {
          actor: "MAIN",
          module: "SUBADMIN",
          action: "APPROVE_APPLICATION",
          targetType: "SUBADMIN_APPLICATION",
          targetId: applicationId,
          summary: `Approved Sub Admin registration ${applicationId} (@${row.username})`,
          details: { subadminId: row.subadmin_id, adminNote: noteToSave },
          createdAt: now
        })
      ]);
      if (!(res[0]?.meta?.changes > 0)) {
        return { status: 409, payload: { error: "Application already reviewed." } };
      }
      return {
        status: 200,
        payload: {
          ok: true,
          applicationId,
          subadminId: row.subadmin_id,
          username: row.username,
          status: "APPROVED",
          applicationStatus: "APPROVED",
          approvalStatus: "APPROVED",
          reviewDate: now,
          adminNote: noteToSave || row.admin_note
        }
      };
    }

    const rejRes = await db.batch([
      db.prepare(`
        UPDATE subadmin_applications
        SET application_status='REJECTED', review_date=?, reviewed_by='MAIN', rejection_reason=?,
            admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END, updated_at=?
        WHERE id=? AND application_status IN ('PENDING','APPLICANT_CONFIRMED','UNDER_REVIEW')
      `).bind(now, rejReason, noteToSave, noteToSave, now, applicationId),
      db.prepare(`
        UPDATE subadmins
        SET active=0, approval_status='REJECTED', account_status='REJECTED', rejected_at=?, rejection_reason=?, updated_at=?
        WHERE id=? AND changes()>0
      `).bind(now, rejReason, now, row.subadmin_id),
      writeAuditStmt(db, {
        actor: "MAIN",
        module: "SUBADMIN",
        action: "REJECT_APPLICATION",
        targetType: "SUBADMIN_APPLICATION",
        targetId: applicationId,
        summary: `Rejected Sub Admin registration ${applicationId} (@${row.username}): ${rejReason}`,
        details: { subadminId: row.subadmin_id, rejectionReason: rejReason, adminNote: noteToSave },
        createdAt: now
      })
    ]);
    if (!(rejRes[0]?.meta?.changes > 0)) {
      return { status: 409, payload: { error: "Application already reviewed." } };
    }
    return {
      status: 200,
      payload: {
        ok: true,
        applicationId,
        subadminId: row.subadmin_id,
        username: row.username,
        status: "REJECTED",
        applicationStatus: "REJECTED",
        approvalStatus: "REJECTED",
        rejectionReason: rejReason,
        reviewDate: now,
        adminNote: noteToSave || row.admin_note
      }
    };
  }

  if (path === "/api/admin/subadmins/applications/review" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const applicationId = cleanStr(b.applicationId || b.id, 80);
    const action = cleanStr(b.action, 30).toUpperCase();
    const adminNote = cleanStr(b.adminNote || b.note, 400);
    const rejectionReason = cleanStr(b.rejectionReason || b.reason, 300);

    if (!applicationId || !["APPROVE", "REJECT", "UNDER_REVIEW", "ADD_NOTE"].includes(action)) {
      return json({ error: "Valid applicationId and action (APPROVE, REJECT, UNDER_REVIEW, ADD_NOTE) required" }, 400);
    }

    const res = await reviewApplicationRecord({ applicationId, action, adminNote, rejectionReason });
    return json(res.payload, res.status);
  }

  if (path === "/api/admin/subadmins/suspend" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const subadminId = cleanStr(b.subadminId, 80);
    const suspend = b.suspend === true;
    if (!subadminId) return json({ error: "subadminId required" }, 400);

    const existing = await db.prepare("SELECT id, username FROM subadmins WHERE id=?").bind(subadminId).first();
    if (!existing) return json({ error: "Subadmin not found" }, 404);

    const now = new Date().toISOString();
    const nextStatus = suspend ? "SUSPENDED" : "ACTIVE";
    const nextActive = suspend ? 0 : 1;

    await db.batch([
      db.prepare("UPDATE subadmins SET account_status=?, active=?, approval_status=CASE WHEN ?='ACTIVE' THEN 'APPROVED' ELSE approval_status END, updated_at=? WHERE id=?")
        .bind(nextStatus, nextActive, nextStatus, now, subadminId),
      writeAuditStmt(db, {
        actor: "MAIN",
        module: "SUBADMIN",
        action: suspend ? "SUSPEND" : "REACTIVATE",
        targetType: "SUBADMIN",
        targetId: subadminId,
        summary: `${suspend ? "Suspended" : "Reactivated"} subadmin ${existing.username}`,
        details: { subadminId, accountStatus: nextStatus },
        createdAt: now
      })
    ]);

    return json({ ok: true, subadminId, accountStatus: nextStatus, active: nextActive === 1 });
  }

  if (path === "/api/admin/subadmins/balance-requests" && method === "GET") {
    const url = new URL(req.url);
    const statusFilter = cleanStr(url.searchParams.get("status") || "ALL", 30).toUpperCase();

    let sql = `
      SELECT r.id, r.subadmin_id, r.amount, r.payment_method, r.recipient_upi, r.screenshot_id,
             r.utr_ref, r.status, r.duplicate_screenshot_warning, r.duplicate_screenshot_refs,
             r.admin_note, r.approved_by, r.approved_at, r.created_at, r.updated_at,
             s.username, s.first_name, s.last_name, s.balance AS current_balance
      FROM subadmin_balance_requests r
      JOIN subadmins s ON s.id = r.subadmin_id
    `;
    const params = [];
    if (statusFilter && statusFilter !== "ALL") {
      if (statusFilter === "PENDING") {
        sql += " WHERE r.status IN ('PENDING','PENDING_REVIEW')";
      } else {
        sql += " WHERE r.status = ?";
        params.push(statusFilter);
      }
    }
    sql += " ORDER BY r.created_at DESC LIMIT 500";

    const r = await db.prepare(sql).bind(...params).all();
    const list = (r.results || []).map((row) => ({
      ...row,
      duplicateScreenshotWarning: Number(row.duplicate_screenshot_warning) === 1,
      matchedScreenshotRefs: String(row.duplicate_screenshot_refs || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
    }));
    return json({ ok: true, balanceRequests: list });
  }

  if (path === "/api/admin/subadmins/balance-requests/screenshot" && method === "GET") {
    const url = new URL(req.url);
    const screenshotId = cleanStr(url.searchParams.get("screenshotId"), 80);
    const requestId = cleanStr(url.searchParams.get("requestId"), 80);

    const shot = screenshotId
      ? await db.prepare("SELECT * FROM payment_screenshots WHERE id=?").bind(screenshotId).first()
      : requestId
        ? await db.prepare("SELECT * FROM payment_screenshots WHERE order_id=?").bind(requestId).first()
        : null;

    if (!shot) return json({ error: "Screenshot not found" }, 404);

    const otherShotsRes = await db.prepare(
      "SELECT order_id FROM payment_screenshots WHERE sha256_hash=? AND id<>? ORDER BY uploaded_at DESC LIMIT 20"
    ).bind(shot.sha256_hash, shot.id).all();
    const matchedScreenshotRefs = (otherShotsRes.results || []).map((x) => x.order_id).filter(Boolean);

    return json({
      ok: true,
      screenshot: {
        id: shot.id,
        requestId: shot.order_id,
        mimeType: shot.mime_type,
        byteSize: Number(shot.byte_size || 0),
        width: Number(shot.width || 0),
        height: Number(shot.height || 0),
        sha256Hash: shot.sha256_hash,
        imageData: shot.image_data,
        dataUrl: `data:${shot.mime_type};base64,${shot.image_data}`,
        duplicateScreenshotWarning: matchedScreenshotRefs.length > 0,
        matchedScreenshotRefs,
        uploadedAt: shot.uploaded_at
      }
    });
  }

  async function reviewSubadminBalanceRequestRecord({ requestId, action, adminNote = "" }) {
    const reqRec = await db.prepare("SELECT * FROM subadmin_balance_requests WHERE id=?").bind(requestId).first();
    if (!reqRec) return { status: 404, payload: { error: "Balance request not found" } };

    const sub = await db.prepare("SELECT id, username, balance FROM subadmins WHERE id=?").bind(reqRec.subadmin_id).first();
    if (!sub) return { status: 404, payload: { error: "Subadmin not found" } };

    const now = new Date().toISOString();
    const noteToSave = cleanStr(adminNote, 300);

    if (action === "ADD_NOTE") {
      await db.batch([
        db.prepare(`
          UPDATE subadmin_balance_requests
          SET admin_note=?, updated_at=?
          WHERE id=?
        `).bind(noteToSave, now, requestId),
        writeAuditStmt(db, {
          actor: "MAIN",
          module: "BALANCE_REQUEST",
          action: "ADD_NOTE",
          targetType: "BALANCE_REQUEST",
          targetId: requestId,
          summary: `Added admin note to balance request ${requestId} (${sub.username})`,
          details: { subadminId: sub.id, adminNote: noteToSave },
          createdAt: now
        })
      ]);
      return { status: 200, payload: { ok: true, requestId, status: reqRec.status, adminNote: noteToSave } };
    }

    const allowedStates = ["PENDING", "PENDING_REVIEW", "UNDER_REVIEW"];
    if (!allowedStates.includes(reqRec.status)) {
      return { status: 409, payload: { error: `Request already finalized (current status: ${reqRec.status})` } };
    }

    if (action === "UNDER_REVIEW") {
      const res = await db.batch([
        db.prepare(`
          UPDATE subadmin_balance_requests
          SET status='UNDER_REVIEW', admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END, updated_at=?
          WHERE id=? AND status IN ('PENDING','PENDING_REVIEW','UNDER_REVIEW')
        `).bind(noteToSave, noteToSave, now, requestId),
        writeAuditStmt(db, {
          actor: "MAIN",
          module: "BALANCE_REQUEST",
          action: "UNDER_REVIEW",
          targetType: "BALANCE_REQUEST",
          targetId: requestId,
          summary: `Marked balance request ${requestId} (${sub.username}, INR ${reqRec.amount}) as UNDER_REVIEW`,
          details: { subadminId: sub.id, amount: reqRec.amount, adminNote: noteToSave },
          createdAt: now
        })
      ]);
      if (!(res[0]?.meta?.changes > 0)) {
        return { status: 409, payload: { error: "Request already finalized." } };
      }
      return { status: 200, payload: { ok: true, requestId, status: "UNDER_REVIEW", adminNote: noteToSave || reqRec.admin_note } };
    }

    if (action === "REJECT") {
      const res = await db.batch([
        db.prepare(`
          UPDATE subadmin_balance_requests
          SET status='REJECTED', admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END, updated_at=?
          WHERE id=? AND status IN ('PENDING','PENDING_REVIEW','UNDER_REVIEW')
        `).bind(noteToSave, noteToSave, now, requestId),
        writeAuditStmt(db, {
          actor: "MAIN",
          module: "BALANCE_REQUEST",
          action: "REJECT",
          targetType: "BALANCE_REQUEST",
          targetId: requestId,
          summary: `Rejected balance request ${requestId} (${sub.username}, INR ${reqRec.amount})${noteToSave ? " — " + noteToSave : ""}`,
          details: { subadminId: sub.id, amount: reqRec.amount, adminNote: noteToSave },
          createdAt: now
        })
      ]);
      if (!(res[0]?.meta?.changes > 0)) {
        return { status: 409, payload: { error: "Request already finalized." } };
      }
      return { status: 200, payload: { ok: true, requestId, status: "REJECTED", adminNote: noteToSave || reqRec.admin_note } };
    }

    // APPROVE -> atomic guard prevents double approval / race-condition double credit
    const balanceBefore = Number(sub.balance || 0);
    const creditAmount = Number(reqRec.amount);
    const balanceAfter = balanceBefore + creditAmount;

    const results = await db.batch([
      db.prepare(`
        UPDATE subadmin_balance_requests
        SET status='APPROVED', admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END, approved_by='MAIN', approved_at=?, updated_at=?
        WHERE id=? AND status IN ('PENDING','PENDING_REVIEW','UNDER_REVIEW')
      `).bind(noteToSave, noteToSave, now, now, requestId),
      db.prepare(`
        UPDATE subadmins
        SET balance=balance+?, updated_at=?
        WHERE id=? AND changes()>0
      `).bind(creditAmount, now, sub.id),
      db.prepare(`
        INSERT INTO wallet_transactions(
          id, subadmin_id, amount, type, note, actor_id, request_id,
          username_snapshot, key_hash, key_hint, balance_before, balance_after, created_at
        )
        SELECT ?, ?, ?, 'balance_request_approved', ?, 'MAIN', ?, ?, '', '', ?, ?, ?
        WHERE changes()>0
      `).bind(
        crypto.randomUUID(),
        sub.id,
        creditAmount,
        `Balance request approved (${requestId})${reqRec.utr_ref ? " UTR: " + reqRec.utr_ref : ""}${noteToSave ? " — " + noteToSave : ""}`,
        requestId,
        sub.username || "",
        balanceBefore,
        balanceAfter,
        now
      ),
      writeAuditStmt(db, {
        actor: "MAIN",
        module: "BALANCE_REQUEST",
        action: "APPROVE",
        targetType: "BALANCE_REQUEST",
        targetId: requestId,
        summary: `Approved balance request ${requestId}: credited INR ${creditAmount} to ${sub.username}`,
        details: { subadminId: sub.id, amount: creditAmount, balanceBefore, balanceAfter, utrRef: reqRec.utr_ref },
        createdAt: now
      })
    ]);

    if (!(results[0]?.meta?.changes > 0)) {
      return { status: 409, payload: { error: "Balance request was already approved or rejected (duplicate approval blocked)." } };
    }

    const updatedSub = await db.prepare("SELECT balance FROM subadmins WHERE id=?").bind(sub.id).first();

    return {
      status: 200,
      payload: {
        ok: true,
        requestId,
        status: "APPROVED",
        creditedAmount: creditAmount,
        newBalance: Number(updatedSub?.balance ?? balanceAfter),
        adminNote: noteToSave || reqRec.admin_note
      }
    };
  }

  if (path === "/api/admin/subadmins/balance-requests/review" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const requestId = cleanStr(b.requestId, 80);
    const action = cleanStr(b.action, 30).toUpperCase();
    const adminNote = cleanStr(b.adminNote || b.reason, 300);

    if (!requestId || !["APPROVE", "REJECT", "UNDER_REVIEW"].includes(action)) {
      return json({ error: "Valid requestId and action (APPROVE, REJECT, UNDER_REVIEW) required" }, 400);
    }

    const res = await reviewSubadminBalanceRequestRecord({ requestId, action, adminNote });
    return json(res.payload, res.status);
  }

  if (path === "/api/admin/subadmins/keys" && method === "GET") {
    const r = await db.prepare(`
      SELECT k.key_hint, k.owner_id, COALESCE(s.username, k.owner_id) AS owner_username,
             k.plan_name, k.paid_amount, k.status, k.revoked, COALESCE(k.disabled,0) AS disabled,
             k.expires_at, k.activated_at, k.created_at,
             (SELECT COUNT(*) FROM devices d WHERE d.key_hash = k.key_hash) AS device_count,
             k.max_devices
      FROM activation_keys k
      LEFT JOIN subadmins s ON s.id = k.owner_id
      WHERE k.owner_id <> 'MAIN' AND COALESCE(k.deleted, 0) = 0
      ORDER BY k.created_at DESC LIMIT 500
    `).all();
    return json({ ok: true, keys: r.results || [] });
  }

  if (path === "/api/admin/subadmins/pricing-overrides" && method === "GET") {
    const r = await db.prepare(`
      SELECT o.subadmin_id, s.username AS subadmin_username, o.plan_id,
             p.name AS plan_name, p.price AS default_price, o.price, o.active, o.updated_at
      FROM subadmin_pricing_overrides o
      LEFT JOIN subadmins s ON s.id = o.subadmin_id
      LEFT JOIN pricing_plans p ON p.id = o.plan_id
      ORDER BY o.updated_at DESC
    `).all();
    return json({ ok: true, overrides: r.results || [] });
  }

  if (path === "/api/admin/settings/whatsapp-group" && method === "GET") {
    const whatsappGroupUrl = await getSetting(db, "subadmin_whatsapp_group_url", DEFAULT_WA_GROUP_URL);
    return json({ ok: true, whatsappGroupUrl });
  }

  if (path === "/api/admin/settings/whatsapp-group" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const url = cleanStr(b.whatsappGroupUrl || b.url, 500);
    if (!url || !url.startsWith("https://chat.whatsapp.com/")) {
      return json({ error: "Valid https://chat.whatsapp.com/... invite link required" }, 400);
    }
    const now = new Date().toISOString();
    await db.batch([
      db.prepare(`
        INSERT INTO ul_settings(setting_key, setting_value) VALUES('subadmin_whatsapp_group_url', ?)
        ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value
      `).bind(url),
      writeAuditStmt(db, {
        actor: "MAIN",
        module: "SETTINGS",
        action: "UPDATE_WHATSAPP_GROUP",
        targetType: "SETTING",
        targetId: "subadmin_whatsapp_group_url",
        summary: "Updated Sub Admin WhatsApp group invite URL",
        details: { url },
        createdAt: now
      })
    ]);
    return json({ ok: true, whatsappGroupUrl: url });
  }

  if (path === "/api/admin/settings/server-domain" && method === "GET") {
    const serverDomain = await getSetting(db, "server_domain", DEFAULT_SERVER_DOMAIN);
    const buyPageUrl = await getSetting(db, "buy_page_url", serverDomain);
    const upiCfg = await getActiveUpiConfig(db);
    return json({
      ok: true,
      serverDomain,
      buyPageUrl,
      ownerUpiId: upiCfg.upiId,
      receiverName: upiCfg.receiverName,
      upiVerificationStatus: upiCfg.verificationStatus
    });
  }

  if (path === "/api/admin/settings/server-domain" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const serverDomain = cleanStr(b.serverDomain, 300).replace(/\/+$/, "");
    const buyPageUrl = cleanStr(b.buyPageUrl || serverDomain, 300);
    const hasExplicitUpi = typeof b.ownerUpiId === "string" && b.ownerUpiId.trim().length > 0;
    const ownerUpiId = hasExplicitUpi ? cleanStr(b.ownerUpiId, 120) : "";

    if (!/^https:\/\/[a-z0-9.-]+(:\d+)?(\/.*)?$/i.test(serverDomain)) {
      return json({ error: "Server Domain must be a valid https:// URL (e.g. https://ultra-loader.ultraloader.workers.dev)" }, 400);
    }
    if (!/^https:\/\/[a-z0-9.-]+(:\d+)?(\/.*)?$/i.test(buyPageUrl)) {
      return json({ error: "Buy Activation Key URL must be a valid https:// URL" }, 400);
    }
    if (hasExplicitUpi && !isValidUpiId(ownerUpiId)) {
      return json({ error: "Owner UPI ID must look like name@bank (e.g. merchant@okaxis)" }, 400);
    }

    const now = new Date().toISOString();
    const stmts = [
      db.prepare(`
        INSERT INTO ul_settings(setting_key, setting_value) VALUES('server_domain', ?)
        ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value
      `).bind(serverDomain),
      db.prepare(`
        INSERT INTO ul_settings(setting_key, setting_value) VALUES('buy_page_url', ?)
        ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value
      `).bind(buyPageUrl),
      writeAuditStmt(db, {
        actor: "MAIN",
        module: "SETTINGS",
        action: "UPDATE_SERVER_DOMAIN",
        targetType: "SETTING",
        targetId: "server_domain",
        summary: hasExplicitUpi
          ? `Updated server domain (${serverDomain}) and UPI ID (${ownerUpiId})`
          : `Updated server domain (${serverDomain})`,
        details: hasExplicitUpi ? { serverDomain, buyPageUrl, ownerUpiId } : { serverDomain, buyPageUrl },
        createdAt: now
      })
    ];
    if (hasExplicitUpi) {
      stmts.push(
        db.prepare(`
          INSERT INTO ul_settings(setting_key, setting_value) VALUES('owner_upi_id', ?)
          ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value
        `).bind(ownerUpiId),
        db.prepare(`
          INSERT INTO upi_configuration(id, active_upi_id, receiver_name, verification_status, verification_provider, updated_at, updated_by)
          VALUES(1, ?, '', 'UNVERIFIED', '', ?, 'MAIN')
          ON CONFLICT(id) DO UPDATE SET
            active_upi_id=excluded.active_upi_id,
            receiver_name='',
            verification_status='UNVERIFIED',
            verification_provider='',
            updated_at=excluded.updated_at,
            updated_by='MAIN'
        `).bind(ownerUpiId, now)
      );
    }
    await db.batch(stmts);
    const upiCfg = await getActiveUpiConfig(db);
    return json({
      ok: true,
      serverDomain,
      buyPageUrl,
      ownerUpiId: upiCfg.upiId,
      receiverName: upiCfg.receiverName,
      upiVerificationStatus: upiCfg.verificationStatus
    });
  }

  async function collectUnifiedSubadminForms({ subadminIdFilter = "", statusFilter = "ALL", formTypeFilter = "ALL", q = "" } = {}) {
    const subFilterClause = subadminIdFilter ? " WHERE t.subadmin_id = ?" : "";
    const subBind = subadminIdFilter ? [subadminIdFilter] : [];

    const [formsRes, balRes, appRes] = await Promise.all([
      db.prepare(`
        SELECT t.id, t.subadmin_id, t.form_type, t.subject, t.details_json, t.details_text,
               t.attachment_name, t.attachment_mime, t.attachment_size,
               CASE WHEN t.attachment_data<>'' THEN 1 ELSE 0 END AS has_attachment,
               t.status, t.admin_note, t.status_history_json, t.reviewed_by, t.reviewed_at,
               t.created_at, t.updated_at,
               s.username, s.first_name, s.last_name
        FROM subadmin_forms t
        JOIN subadmins s ON s.id = t.subadmin_id
        ${subFilterClause}
        ORDER BY t.created_at DESC LIMIT 300
      `).bind(...subBind).all(),
      db.prepare(`
        SELECT t.id, t.subadmin_id, t.amount, t.payment_method, t.recipient_upi, t.screenshot_id,
               t.utr_ref, t.status, t.duplicate_screenshot_warning, t.duplicate_screenshot_refs,
               t.admin_note, t.approved_by, t.approved_at, t.created_at, t.updated_at,
               s.username, s.first_name, s.last_name
        FROM subadmin_balance_requests t
        JOIN subadmins s ON s.id = t.subadmin_id
        ${subFilterClause}
        ORDER BY t.created_at DESC LIMIT 300
      `).bind(...subBind).all(),
      db.prepare(`
        SELECT t.id, t.subadmin_id, t.application_status, t.registration_date, t.review_date,
               t.reviewed_by, t.rejection_reason, t.admin_note, t.created_at, t.updated_at,
               s.username, s.first_name, s.last_name, s.country, s.location,
               s.mobile_country_code, s.mobile_number, s.whatsapp_country_code, s.whatsapp_number
        FROM subadmin_applications t
        JOIN subadmins s ON s.id = t.subadmin_id
        ${subFilterClause}
        ORDER BY t.created_at DESC LIMIT 300
      `).bind(...subBind).all()
    ]);

    const normalized = [];

    for (const r of (formsRes.results || [])) {
      const fullName = `${r.first_name || ""} ${r.last_name || ""}`.trim();
      normalized.push({
        id: r.id,
        sourceType: "FORM",
        subadminId: r.subadmin_id,
        username: r.username,
        fullName,
        formType: r.form_type || "GENERAL_FORM",
        subject: r.subject || "Sub Admin Form",
        submittedAt: r.created_at,
        updatedAt: r.updated_at,
        detailsSummary: r.details_text || "",
        details: parseJsonSafe(r.details_json, {}),
        hasAttachment: Number(r.has_attachment) === 1,
        attachmentType: r.attachment_mime && r.attachment_mime.startsWith("image/") ? "SCREENSHOT" : (Number(r.has_attachment) === 1 ? "DOCUMENT" : "NONE"),
        attachmentName: r.attachment_name || "",
        attachmentMime: r.attachment_mime || "",
        attachmentSize: Number(r.attachment_size || 0),
        attachmentId: r.id,
        status: r.status || "PENDING",
        adminNote: r.admin_note || "",
        reviewedBy: r.reviewed_by || "",
        reviewedAt: r.reviewed_at || "",
        statusHistory: parseJsonSafe(r.status_history_json, [{ status: r.status || "PENDING", actor: r.username, note: "Submitted", at: r.created_at }])
      });
    }

    for (const b of (balRes.results || [])) {
      const fullName = `${b.first_name || ""} ${b.last_name || ""}`.trim();
      const timeline = [{ status: "PENDING", actor: b.username, note: `Requested ₹${b.amount} via ${b.payment_method}`, at: b.created_at }];
      if (b.status === "UNDER_REVIEW") {
        timeline.push({ status: "UNDER_REVIEW", actor: "MAIN", note: b.admin_note || "Marked under review", at: b.updated_at });
      } else if (b.status === "APPROVED" || b.status === "REJECTED") {
        timeline.push({ status: b.status, actor: b.approved_by || "MAIN", note: b.admin_note || `Request ${b.status}`, at: b.approved_at || b.updated_at });
      }
      normalized.push({
        id: b.id,
        sourceType: "BALANCE_REQUEST",
        subadminId: b.subadmin_id,
        username: b.username,
        fullName,
        formType: "BALANCE_REQUEST_FORM",
        subject: `Wallet Top-up ₹${Number(b.amount || 0)} (${b.payment_method})`,
        submittedAt: b.created_at,
        updatedAt: b.updated_at,
        detailsSummary: `Amount: ₹${Number(b.amount || 0)} | Method: ${b.payment_method} | UTR: ${b.utr_ref || "None"} | Receiver UPI: ${b.recipient_upi}${Number(b.duplicate_screenshot_warning) === 1 ? " | [DUPLICATE SCREENSHOT WARNING]" : ""}`,
        details: {
          amount: Number(b.amount || 0),
          paymentMethod: b.payment_method,
          recipientUpi: b.recipient_upi,
          utrRef: b.utr_ref || "",
          duplicateScreenshotWarning: Number(b.duplicate_screenshot_warning) === 1,
          duplicateScreenshotRefs: String(b.duplicate_screenshot_refs || "").split(",").map(x => x.trim()).filter(Boolean)
        },
        hasAttachment: !!b.screenshot_id,
        attachmentType: b.screenshot_id ? "SCREENSHOT" : "NONE",
        attachmentName: b.screenshot_id ? `${b.id}_screenshot` : "",
        attachmentMime: "image/png",
        attachmentSize: 0,
        attachmentId: b.screenshot_id || "",
        status: b.status || "PENDING",
        adminNote: b.admin_note || "",
        reviewedBy: b.approved_by || "",
        reviewedAt: b.approved_at || "",
        statusHistory: timeline
      });
    }

    for (const a of (appRes.results || [])) {
      const fullName = `${a.first_name || ""} ${a.last_name || ""}`.trim();
      const timeline = [{ status: "PENDING", actor: a.username, note: "Registration application submitted", at: a.registration_date || a.created_at }];
      if (a.application_status === "UNDER_REVIEW") {
        timeline.push({ status: "UNDER_REVIEW", actor: "MAIN", note: a.admin_note || "Marked under review", at: a.updated_at });
      } else if (a.application_status === "APPROVED" || a.application_status === "REJECTED") {
        timeline.push({ status: a.application_status, actor: a.reviewed_by || "MAIN", note: a.rejection_reason || a.admin_note || `Application ${a.application_status}`, at: a.review_date || a.updated_at });
      }
      normalized.push({
        id: a.id,
        sourceType: "APPLICATION",
        subadminId: a.subadmin_id,
        username: a.username,
        fullName,
        formType: "REGISTRATION_FORM",
        subject: `Sub Admin Registration — ${fullName || a.username}`,
        submittedAt: a.registration_date || a.created_at,
        updatedAt: a.updated_at,
        detailsSummary: `Country: ${a.country || "-"} | Location: ${a.location || "-"} | Mobile: ${a.mobile_country_code || ""} ${a.mobile_number || ""} | WhatsApp: ${a.whatsapp_country_code || ""} ${a.whatsapp_number || ""}`,
        details: {
          country: a.country || "",
          location: a.location || "",
          mobileNumber: `${a.mobile_country_code || ""} ${a.mobile_number || ""}`.trim(),
          whatsappNumber: `${a.whatsapp_country_code || ""} ${a.whatsapp_number || ""}`.trim(),
          rejectionReason: a.rejection_reason || ""
        },
        hasAttachment: true,
        attachmentType: "DOCUMENT",
        attachmentName: `${a.id}_application.pdf`,
        attachmentMime: "application/pdf",
        attachmentSize: 0,
        attachmentId: a.id,
        status: a.application_status || "PENDING",
        adminNote: a.admin_note || "",
        reviewedBy: a.reviewed_by || "",
        reviewedAt: a.review_date || "",
        statusHistory: timeline
      });
    }

    normalized.sort((x, y) => String(y.submittedAt || "").localeCompare(String(x.submittedAt || "")));

    const summary = {
      total: normalized.length,
      pending: normalized.filter((x) => ["PENDING", "PENDING_REVIEW", "APPLICANT_CONFIRMED"].includes(x.status)).length,
      underReview: normalized.filter((x) => x.status === "UNDER_REVIEW").length,
      approved: normalized.filter((x) => x.status === "APPROVED").length,
      rejected: normalized.filter((x) => x.status === "REJECTED").length
    };

    const qLower = cleanStr(q, 100).toLowerCase();
    const filtered = normalized.filter((item) => {
      if (formTypeFilter && formTypeFilter !== "ALL" && item.formType !== formTypeFilter) return false;
      if (statusFilter && statusFilter !== "ALL") {
        if (statusFilter === "PENDING") {
          if (!["PENDING", "PENDING_REVIEW", "APPLICANT_CONFIRMED"].includes(item.status)) return false;
        } else if (item.status !== statusFilter) {
          return false;
        }
      }
      if (qLower) {
        const hay = `${item.id} ${item.subadminId} ${item.username} ${item.fullName} ${item.formType} ${item.subject} ${item.detailsSummary} ${item.adminNote}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    return { forms: filtered, summary };
  }

  if (path === "/api/admin/subadmins/forms" && method === "GET") {
    const url = new URL(req.url);
    const statusFilter = cleanStr(url.searchParams.get("status") || "ALL", 30).toUpperCase();
    const formTypeFilter = cleanStr(url.searchParams.get("formType") || "ALL", 40).toUpperCase();
    const subadminIdFilter = cleanStr(url.searchParams.get("subadminId"), 80);
    const q = cleanStr(url.searchParams.get("q"), 100);
    const result = await collectUnifiedSubadminForms({ subadminIdFilter, statusFilter, formTypeFilter, q });
    return json({ ok: true, forms: result.forms, summary: result.summary });
  }

  if (path === "/api/admin/subadmins/forms/detail" && method === "GET") {
    const url = new URL(req.url);
    const id = cleanStr(url.searchParams.get("id"), 80);
    const sourceType = cleanStr(url.searchParams.get("sourceType"), 30).toUpperCase();
    if (!id) return json({ error: "Form request ID required" }, 400);

    const allRes = await collectUnifiedSubadminForms({});
    const current = allRes.forms.find((x) => x.id === id && (!sourceType || x.sourceType === sourceType));
    if (!current) return json({ error: "Sub Admin form request not found" }, 404);

    const previousRequests = allRes.forms.filter((x) => x.subadminId === current.subadminId && x.id !== current.id).slice(0, 50);
    return json({
      ok: true,
      form: current,
      previousRequests
    });
  }

  if (path === "/api/admin/subadmins/forms/attachment" && method === "GET") {
    const url = new URL(req.url);
    const id = cleanStr(url.searchParams.get("id"), 80);
    const sourceType = cleanStr(url.searchParams.get("sourceType") || "FORM", 30).toUpperCase();
    if (!id) return json({ error: "Form request ID required" }, 400);

    if (sourceType === "BALANCE_REQUEST") {
      const shot = await db.prepare("SELECT * FROM payment_screenshots WHERE order_id=?").bind(id).first();
      if (!shot) return json({ error: "Screenshot not found" }, 404);
      return json({
        ok: true,
        attachment: {
          id: shot.id,
          requestId: shot.order_id,
          fileName: `${id}_screenshot`,
          mimeType: shot.mime_type,
          byteSize: Number(shot.byte_size || 0),
          width: Number(shot.width || 0),
          height: Number(shot.height || 0),
          dataUrl: `data:${shot.mime_type};base64,${shot.image_data}`
        }
      });
    }

    if (sourceType === "APPLICATION") {
      const row = await db.prepare(`
        SELECT a.*, s.username, s.first_name, s.last_name,
               s.mobile_number, s.mobile_country_code,
               s.whatsapp_number, s.whatsapp_country_code,
               s.mobile_verification_status, s.whatsapp_verification_status,
               s.date_of_birth, s.country, s.location
        FROM subadmin_applications a
        JOIN subadmins s ON s.id = a.subadmin_id
        WHERE a.id=?
      `).bind(id).first();
      if (!row) return json({ error: "Application not found" }, 404);
      const whatsappGroupUrl = await getSetting(db, "subadmin_whatsapp_group_url", DEFAULT_WA_GROUP_URL);
      const pdfBytes = generateSubAdminApplicationPdf({
        appId: row.id,
        firstName: row.first_name,
        lastName: row.last_name,
        username: row.username,
        mobileNumber: `${row.mobile_country_code || ""} ${row.mobile_number || ""}`.trim(),
        whatsappNumber: `${row.whatsapp_country_code || ""} ${row.whatsapp_number || ""}`.trim(),
        dateOfBirth: row.date_of_birth,
        country: row.country,
        location: row.location,
        createdAt: row.registration_date || row.created_at,
        mobileVerificationStatus: row.mobile_verification_status,
        whatsappVerificationStatus: row.whatsapp_verification_status,
        applicationStatus: row.application_status,
        whatsappGroupUrl
      });
      return json({
        ok: true,
        attachment: {
          id: row.id,
          requestId: row.id,
          fileName: `${row.id}_application.pdf`,
          mimeType: "application/pdf",
          byteSize: pdfBytes.length,
          dataUrl: `data:application/pdf;base64,${bytesToBase64(pdfBytes)}`
        }
      });
    }

    const formRow = await db.prepare(
      "SELECT id, attachment_name, attachment_mime, attachment_size, attachment_data FROM subadmin_forms WHERE id=?"
    ).bind(id).first();
    if (!formRow || !formRow.attachment_data) {
      return json({ error: "Attachment not found" }, 404);
    }
    const mime = formRow.attachment_mime || "application/octet-stream";
    return json({
      ok: true,
      attachment: {
        id: formRow.id,
        requestId: formRow.id,
        fileName: formRow.attachment_name || `attachment_${formRow.id}`,
        mimeType: mime,
        byteSize: Number(formRow.attachment_size || 0),
        dataUrl: `data:${mime};base64,${formRow.attachment_data}`
      }
    });
  }

  if (path === "/api/admin/subadmins/forms/review" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const id = cleanStr(b.id || b.formId || b.requestId, 80);
    let sourceType = cleanStr(b.sourceType, 30).toUpperCase();
    const action = cleanStr(b.action, 30).toUpperCase();
    const adminNote = cleanStr(b.adminNote || b.note || b.reason, 400);

    if (!id || !["APPROVE", "REJECT", "UNDER_REVIEW", "ADD_NOTE"].includes(action)) {
      return json({ error: "Valid form id and action (APPROVE, REJECT, UNDER_REVIEW, ADD_NOTE) required" }, 400);
    }
    if (action === "ADD_NOTE" && !adminNote) {
      return json({ error: "Enter an admin note before saving." }, 400);
    }

    if (!sourceType) {
      if (id.startsWith("BALREQ-")) sourceType = "BALANCE_REQUEST";
      else if (id.startsWith("SUBAPP-") || id.startsWith("APP-")) sourceType = "APPLICATION";
      else {
        const fRow = await db.prepare("SELECT id FROM subadmin_forms WHERE id=?").bind(id).first();
        if (fRow) sourceType = "FORM";
        else {
          const bRow = await db.prepare("SELECT id FROM subadmin_balance_requests WHERE id=?").bind(id).first();
          if (bRow) sourceType = "BALANCE_REQUEST";
        }
      }
    }

    if (sourceType === "APPLICATION") {
      const res = await reviewApplicationRecord({ applicationId: id, action, adminNote, rejectionReason: b.rejectionReason || b.reason || adminNote });
      return json({ ...res.payload, sourceType: "APPLICATION", id }, res.status);
    }

    if (sourceType === "BALANCE_REQUEST") {
      const res = await reviewSubadminBalanceRequestRecord({ requestId: id, action, adminNote });
      return json({ ...res.payload, sourceType: "BALANCE_REQUEST", id }, res.status);
    }

    const formRow = await db.prepare(`
      SELECT f.*, s.username FROM subadmin_forms f JOIN subadmins s ON s.id = f.subadmin_id WHERE f.id=?
    `).bind(id).first();
    if (!formRow) return json({ error: "Form request not found" }, 404);

    const now = new Date().toISOString();
    const history = parseJsonSafe(formRow.status_history_json, []);
    let nextStatus = formRow.status;

    if (action === "ADD_NOTE") {
      history.push({ status: formRow.status, actor: "MAIN", note: `Admin Note: ${adminNote}`, at: now });
      await db.batch([
        db.prepare("UPDATE subadmin_forms SET admin_note=?, status_history_json=?, updated_at=? WHERE id=?")
          .bind(adminNote, JSON.stringify(history), now, id),
        writeAuditStmt(db, {
          actor: "MAIN",
          module: "SUBADMIN_FORM",
          action: "ADD_NOTE",
          targetType: "SUBADMIN_FORM",
          targetId: id,
          summary: `Added admin note on form ${id} (@${formRow.username})`,
          details: { subadminId: formRow.subadmin_id, formType: formRow.form_type, adminNote },
          createdAt: now
        })
      ]);
      return json({ ok: true, id, sourceType: "FORM", status: formRow.status, adminNote, statusHistory: history });
    }

    if (action === "UNDER_REVIEW") {
      if (!["PENDING", "UNDER_REVIEW"].includes(formRow.status)) {
        return json({ error: `Form request already finalized (${formRow.status})` }, 409);
      }
      nextStatus = "UNDER_REVIEW";
      history.push({ status: nextStatus, actor: "MAIN", note: adminNote || "Marked under review by Main Admin", at: now });
      await db.batch([
        db.prepare(`
          UPDATE subadmin_forms
          SET status='UNDER_REVIEW', admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
              status_history_json=?, reviewed_by='MAIN', updated_at=?
          WHERE id=? AND status IN ('PENDING','UNDER_REVIEW')
        `).bind(adminNote, adminNote, JSON.stringify(history), now, id),
        writeAuditStmt(db, {
          actor: "MAIN",
          module: "SUBADMIN_FORM",
          action: "UNDER_REVIEW",
          targetType: "SUBADMIN_FORM",
          targetId: id,
          summary: `Marked form ${id} (@${formRow.username}, ${formRow.form_type}) as UNDER_REVIEW`,
          details: { subadminId: formRow.subadmin_id, formType: formRow.form_type, adminNote },
          createdAt: now
        })
      ]);
      return json({ ok: true, id, sourceType: "FORM", status: nextStatus, adminNote: adminNote || formRow.admin_note, statusHistory: history });
    }

    if (!["PENDING", "UNDER_REVIEW"].includes(formRow.status)) {
      return json({ error: `Form request already finalized (current status: ${formRow.status})` }, 409);
    }

    nextStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
    history.push({
      status: nextStatus,
      actor: "MAIN",
      note: adminNote || `${nextStatus === "APPROVED" ? "Approved" : "Rejected"} by Main Admin`,
      at: now
    });

    const batchRes = await db.batch([
      db.prepare(`
        UPDATE subadmin_forms
        SET status=?, admin_note=CASE WHEN ?<>'' THEN ? ELSE admin_note END,
            status_history_json=?, reviewed_by='MAIN', reviewed_at=?, updated_at=?
        WHERE id=? AND status IN ('PENDING','UNDER_REVIEW')
      `).bind(nextStatus, adminNote, adminNote, JSON.stringify(history), now, now, id),
      writeAuditStmt(db, {
        actor: "MAIN",
        module: "SUBADMIN_FORM",
        action: nextStatus,
        targetType: "SUBADMIN_FORM",
        targetId: id,
        summary: `${nextStatus} sub-admin form ${id} (@${formRow.username}, ${formRow.form_type})${adminNote ? " — " + adminNote : ""}`,
        details: { subadminId: formRow.subadmin_id, formType: formRow.form_type, adminNote },
        createdAt: now
      })
    ]);

    if (!(batchRes[0]?.meta?.changes > 0)) {
      return json({ error: "Form request was already finalized." }, 409);
    }

    return json({
      ok: true,
      id,
      sourceType: "FORM",
      status: nextStatus,
      adminNote: adminNote || formRow.admin_note,
      reviewedAt: now,
      statusHistory: history
    });
  }

  if (path === "/api/admin/subadmins/login-history" && method === "GET") {
    const r = await db.prepare("SELECT * FROM subadmin_login_history ORDER BY created_at DESC LIMIT 500").all();
    return json({ ok: true, loginHistory: r.results || [] });
  }

  return null;
}
