import { cleanStr, sha256, bytesToBase64, base64ToBytes } from "./forensics.js";
import { generateSubAdminApplicationPdf } from "./pdf.js";
import { sendWhatsAppOtp } from "./whatsapp.js";
import { COUNTRIES } from "./countries.js";

const enc = new TextEncoder();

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

export function generateUsername(firstName, dobStr) {
  const cleanFirst = cleanStr(firstName, 40).replace(/[^A-Za-z]/g, "").toUpperCase();
  let ddmm = "0101";
  if (dobStr) {
    const parts = dobStr.split(/[\/\-\.]/);
    if (parts.length >= 2) {
      const d = parts[0].padStart(2, "0");
      const m = parts[1].padStart(2, "0");
      if (/^\d{2}$/.test(d) && /^\d{2}$/.test(m)) {
        ddmm = d + m;
      }
    } else if (dobStr.length >= 4) {
      ddmm = dobStr.slice(0, 4);
    }
  }
  return (cleanFirst || "USER") + ddmm;
}

export async function resolveUniqueUsername(db, firstName, dobStr) {
  const base = generateUsername(firstName, dobStr);
  let candidate = base;
  let counter = 1;
  while (true) {
    const existing = await db.prepare("SELECT id FROM subadmins WHERE username=?").bind(candidate).first();
    if (!existing) return candidate;
    counter++;
    candidate = `${base}-${counter}`;
  }
}

export async function handleSubadminSignupApi(req, env, db, path, json) {
  const method = req.method.toUpperCase();

  if (path === "/api/public/config" && method === "GET") {
    const upiRow = await db.prepare("SELECT setting_value FROM ul_settings WHERE setting_key='owner_upi_id'").first();
    const groupRow = await db.prepare("SELECT setting_value FROM ul_settings WHERE setting_key='subadmin_whatsapp_group_url'").first();
    return json({
      ok: true,
      upiId: upiRow?.setting_value || "8116598478-2@ybl",
      whatsappGroupUrl: groupRow?.setting_value || "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=sh&p=a&iam=2",
      countries: COUNTRIES
    });
  }

  if (path === "/api/subadmin/signup/start" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const mobileCountry = cleanStr(b.mobileCountryCode || "+91", 10);
    const mobileNumber = cleanStr(b.mobileNumber, 30).replace(/[^0-9]/g, "");
    const sameAsMobile = b.sameAsMobile === true;
    const whatsappCountry = sameAsMobile ? mobileCountry : cleanStr(b.whatsappCountryCode || "+91", 10);
    const whatsappNumber = sameAsMobile ? mobileNumber : cleanStr(b.whatsappNumber, 30).replace(/[^0-9]/g, "");

    if (!mobileNumber || mobileNumber.length < 7) {
      return json({ error: "Valid mobile number is required" }, 400);
    }
    if (!whatsappNumber || whatsappNumber.length < 7) {
      return json({ error: "Valid WhatsApp number is required" }, 400);
    }

    const dup = await db.prepare("SELECT id FROM subadmins WHERE mobile_number=? OR whatsapp_number=?").bind(mobileNumber, whatsappNumber).first();
    if (dup) {
      return json({ error: "An account with this mobile or WhatsApp number already exists." }, 409);
    }

    const sessionId = "SESS-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    await db.prepare(`
      INSERT INTO subadmin_signup_sessions(id, mobile_number, mobile_country_code, whatsapp_number, whatsapp_country_code, same_as_mobile, mobile_verified, whatsapp_verified, expires_at, consumed, created_at)
      VALUES(?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?)
    `).bind(sessionId, mobileNumber, mobileCountry, whatsappNumber, whatsappCountry, sameAsMobile ? 1 : 0, expiresAt, now).run();

    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    const otpHashed = await sha256(otpCode);
    const otpId = "OTP-" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    const otpExpires = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    let deliveryRes = { success: false, delivered: false, error: "Meta WhatsApp Cloud API not configured" };
    try {
      deliveryRes = await sendWhatsAppOtp({ env, toNumber: whatsappCountry + whatsappNumber, otpCode });
    } catch (e) {
      deliveryRes = { success: false, delivered: false, error: e.message };
    }

    await db.prepare(`
      INSERT INTO whatsapp_otps(id, session_id, whatsapp_number, otp_hash, expires_at, attempt_count, max_attempts, status, delivery_status, delivery_error, meta_message_id, last_sent_at, created_at)
      VALUES(?, ?, ?, ?, ?, 0, 5, 'PENDING', ?, ?, ?, ?, ?)
    `).bind(
      otpId, sessionId, whatsappNumber, otpHashed, otpExpires,
      deliveryRes.delivered ? "DELIVERED" : "FAILED",
      deliveryRes.error || "",
      deliveryRes.messageId || "",
      now, now
    ).run();

    return json({
      ok: true,
      sessionId,
      whatsappNumber,
      otpDelivery: deliveryRes,
      note: deliveryRes.delivered ? "WhatsApp OTP sent successfully." : "WhatsApp OTP delivery unconfigured or failed; registration can still proceed unverified."
    });
  }

  if (path === "/api/subadmin/signup/verify-otp" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const sessionId = cleanStr(b.sessionId, 60);
    const otpCode = cleanStr(b.otpCode, 10);
    if (!sessionId || !otpCode) {
      return json({ error: "Session ID and OTP code required" }, 400);
    }

    const otpRecord = await db.prepare("SELECT * FROM whatsapp_otps WHERE session_id=? AND status='PENDING' ORDER BY created_at DESC LIMIT 1").bind(sessionId).first();
    if (!otpRecord) {
      return json({ error: "No active OTP session found or OTP already verified." }, 404);
    }

    if (new Date(otpRecord.expires_at).getTime() <= Date.now()) {
      await db.prepare("UPDATE whatsapp_otps SET status='EXPIRED' WHERE id=?").bind(otpRecord.id).run();
      return json({ error: "OTP has expired (5 minute limit)." }, 400);
    }

    if (otpRecord.attempt_count >= 5) {
      await db.prepare("UPDATE whatsapp_otps SET status='LOCKED' WHERE id=?").bind(otpRecord.id).run();
      return json({ error: "Maximum incorrect OTP attempts exceeded." }, 400);
    }

    const hashedInput = await sha256(otpCode);
    if (hashedInput !== otpRecord.otp_hash) {
      const nextAttempts = otpRecord.attempt_count + 1;
      await db.prepare("UPDATE whatsapp_otps SET attempt_count=? WHERE id=?").bind(nextAttempts, otpRecord.id).run();
      return json({ error: `Incorrect OTP. ${5 - nextAttempts} attempts remaining.` }, 400);
    }

    await db.batch([
      db.prepare("UPDATE whatsapp_otps SET status='VERIFIED' WHERE id=?").bind(otpRecord.id),
      db.prepare("UPDATE subadmin_signup_sessions SET whatsapp_verified=1, mobile_verified=1 WHERE id=?").bind(sessionId)
    ]);

    return json({ ok: true, verified: true, message: "WhatsApp number verified successfully!" });
  }

  if (path === "/api/subadmin/signup/resend-otp" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const sessionId = cleanStr(b.sessionId, 60);
    if (!sessionId) return json({ error: "Session ID required" }, 400);

    const session = await db.prepare("SELECT * FROM subadmin_signup_sessions WHERE id=?").bind(sessionId).first();
    if (!session) return json({ error: "Signup session not found" }, 404);

    const lastOtp = await db.prepare("SELECT * FROM whatsapp_otps WHERE session_id=? ORDER BY created_at DESC LIMIT 1").bind(sessionId).first();
    const nowMs = Date.now();
    if (lastOtp && (nowMs - new Date(lastOtp.created_at).getTime() < 60000)) {
      const waitSec = Math.ceil((60000 - (nowMs - new Date(lastOtp.created_at).getTime())) / 1000);
      return json({ error: `Please wait ${waitSec} seconds before requesting another OTP.` }, 429);
    }

    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    const otpHashed = await sha256(otpCode);
    const otpId = "OTP-" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    const otpExpires = new Date(nowMs + 5 * 60 * 1000).toISOString();
    const nowIso = new Date(nowMs).toISOString();

    let deliveryRes = { success: false, delivered: false, error: "Meta WhatsApp Cloud API not configured" };
    try {
      deliveryRes = await sendWhatsAppOtp({ env, toNumber: session.whatsapp_country_code + session.whatsapp_number, otpCode });
    } catch (e) {
      deliveryRes = { success: false, delivered: false, error: e.message };
    }

    await db.prepare(`
      INSERT INTO whatsapp_otps(id, session_id, whatsapp_number, otp_hash, expires_at, attempt_count, max_attempts, status, delivery_status, delivery_error, meta_message_id, last_sent_at, created_at)
      VALUES(?, ?, ?, ?, ?, 0, 5, 'PENDING', ?, ?, ?, ?, ?)
    `).bind(
      otpId, sessionId, session.whatsapp_number, otpHashed, otpExpires,
      deliveryRes.delivered ? "DELIVERED" : "FAILED",
      deliveryRes.error || "",
      deliveryRes.messageId || "",
      nowIso, nowIso
    ).run();

    return json({ ok: true, resent: true, delivery: deliveryRes });
  }

  if (path === "/api/subadmin/username/suggest" && method === "GET") {
    const url = new URL(req.url);
    const firstName = url.searchParams.get("firstName") || "";
    const dob = url.searchParams.get("dob") || "";
    const username = await resolveUniqueUsername(db, firstName, dob);
    return json({ ok: true, username });
  }

  if (path === "/api/subadmin/signup/complete" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const sessionId = cleanStr(b.sessionId, 60);
    const firstName = cleanStr(b.firstName, 80);
    const lastName = cleanStr(b.lastName, 80);
    const username = cleanStr(b.username, 50);
    const dob = cleanStr(b.dateOfBirth, 30);
    const country = cleanStr(b.country, 60);
    const location = cleanStr(b.location, 120);
    const password = String(b.password || "");
    const confirmPassword = String(b.confirmPassword || "");

    if (!firstName || !lastName || !username || !dob || !country || !password) {
      return json({ error: "All required fields (First Name, Last Name, Username, Date of Birth, Country, Password) must be filled." }, 400);
    }
    if (password.length < 8) {
      return json({ error: "Password must be at least 8 characters long." }, 400);
    }
    if (password !== confirmPassword) {
      return json({ error: "Password and Confirm Password do not match." }, 400);
    }
    if (!/^[A-Za-z0-9_.-]{3,50}$/.test(username)) {
      return json({ error: "Username must be 3-50 alphanumeric characters, hyphens, underscores, or dots." }, 400);
    }

    const existingU = await db.prepare("SELECT id FROM subadmins WHERE username=?").bind(username).first();
    if (existingU) {
      return json({ error: "Username already exists. Please choose another username." }, 409);
    }

    const session = sessionId ? await db.prepare("SELECT * FROM subadmin_signup_sessions WHERE id=?").bind(sessionId).first() : null;
    const mobileNumber = session ? session.mobile_number : cleanStr(b.mobileNumber, 30).replace(/[^0-9]/g, "");
    const whatsappNumber = session ? session.whatsapp_number : cleanStr(b.whatsappNumber, 30).replace(/[^0-9]/g, "");
    const mobileVer = session && session.mobile_verified === 1 ? "VERIFIED" : "UNVERIFIED";
    const whatsappVer = session && session.whatsapp_verified === 1 ? "VERIFIED" : "UNVERIFIED";

    if (!mobileNumber) {
      return json({ error: "Mobile number is required" }, 400);
    }

    const subadminId = "SUB-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const appId = "APP-" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
    const passwordHashHex = await passwordHash(password, salt);
    const now = new Date().toISOString();
    const pdfToken = b64u(crypto.getRandomValues(new Uint8Array(24)));

    await db.batch([
      db.prepare(`
        INSERT INTO subadmins(
          id, username, password_hash, salt, balance, active, created_at, updated_at,
          first_name, last_name, mobile_number, mobile_country_code, whatsapp_number, whatsapp_country_code,
          mobile_verification_status, whatsapp_verification_status, date_of_birth, country, location,
          approval_status, account_status, applicant_submission_status
        ) VALUES(?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'PENDING', 'PENDING')
      `).bind(
        subadminId, username, passwordHashHex, salt, now, now,
        firstName, lastName, mobileNumber, session?.mobile_country_code || "+91",
        whatsappNumber, session?.whatsapp_country_code || "+91",
        mobileVer, whatsappVer, dob, country, location
      ),
      db.prepare(`
        INSERT INTO subadmin_applications(
          id, subadmin_id, application_status, pdf_token_hash, registration_date, created_at, updated_at
        ) VALUES(?, ?, 'PENDING', ?, ?, ?, ?)
      `).bind(appId, subadminId, await sha256(pdfToken), now, now, now)
    ]);

    const groupRow = await db.prepare("SELECT setting_value FROM ul_settings WHERE setting_key='subadmin_whatsapp_group_url'").first();
    const whatsappGroupUrl = groupRow?.setting_value || "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=sh&p=a&iam=2";

    return json({
      ok: true,
      subadminId,
      appId,
      username,
      applicationStatus: "PENDING",
      pdfDownloadUrl: `/api/subadmin/application/pdf?applicationId=${encodeURIComponent(appId)}&token=${encodeURIComponent(pdfToken)}`,
      whatsappGroupUrl
    });
  }

  if (path === "/api/subadmin/application/pdf" && method === "GET") {
    const url = new URL(req.url);
    const appId = url.searchParams.get("applicationId");
    const token = url.searchParams.get("token");
    if (!appId) return new Response("Application ID required", { status: 400 });

    const appRec = await db.prepare("SELECT * FROM subadmin_applications WHERE id=?").bind(appId).first();
    if (!appRec) return new Response("Application not found", { status: 404 });

    const sub = await db.prepare("SELECT * FROM subadmins WHERE id=?").bind(appRec.subadmin_id).first();
    if (!sub) return new Response("Subadmin record not found", { status: 404 });

    const tokenValid = token && (await sha256(token)) === appRec.pdf_token_hash;
    if (!tokenValid) {
      return new Response("Unauthorized PDF download token", { status: 403 });
    }

    const pdfBytesStr = generateSubAdminApplicationPdf({
      appId: appRec.id,
      firstName: sub.first_name,
      lastName: sub.last_name,
      username: sub.username,
      mobileNumber: sub.mobile_number,
      whatsappNumber: sub.whatsapp_number,
      dateOfBirth: sub.date_of_birth,
      country: sub.country,
      location: sub.location,
      createdAt: appRec.registration_date,
      mobileVerificationStatus: sub.mobile_verification_status,
      whatsappVerificationStatus: sub.whatsapp_verification_status,
      applicationStatus: appRec.application_status
    });

    return new Response(pdfBytesStr, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="UltraLoader_SubAdmin_Application_${appId}.pdf"`,
        "Cache-Control": "no-store"
      }
    });
  }

  if (path === "/api/subadmin/application/confirm" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const appId = cleanStr(b.appId, 60);
    if (!appId) return json({ error: "Application ID required" }, 400);

    const now = new Date().toISOString();
    const appRec = await db.prepare("SELECT * FROM subadmin_applications WHERE id=?").bind(appId).first();
    if (!appRec) return json({ error: "Application not found" }, 404);

    await db.batch([
      db.prepare("UPDATE subadmin_applications SET application_status='APPLICANT_CONFIRMED', updated_at=? WHERE id=?").bind(now, appId),
      db.prepare("UPDATE subadmins SET applicant_submission_status='APPLICANT_CONFIRMED', applicant_confirmed_at=? WHERE id=?").bind(now, appRec.subadmin_id)
    ]);

    return json({ ok: true, status: "APPLICANT_CONFIRMED", confirmedAt: now });
  }

  if (path === "/api/subadmin/balance/request" && method === "POST") {
    // handled in subadmin routes or main handler
  }

  return null;
}

export async function handleSubadminDashboardApi(req, env, db, path, json, subadminAuth) {
  const method = req.method.toUpperCase();
  const subId = subadminAuth.subadminId;

  if (path === "/api/subadmin/dashboard" && method === "GET") {
    const sub = await db.prepare("SELECT * FROM subadmins WHERE id=?").bind(subId).first();
    if (!sub) return json({ error: "Subadmin not found" }, 404);

    const keysRes = await db.prepare(`
      SELECT
        COUNT(*) AS total_keys,
        SUM(CASE WHEN revoked=0 AND COALESCE(disabled,0)=0 AND expires_at > ? THEN 1 ELSE 0 END) AS active_keys,
        SUM(CASE WHEN expires_at <= ? AND revoked=0 THEN 1 ELSE 0 END) AS expired_keys,
        SUM(CASE WHEN revoked=1 THEN 1 ELSE 0 END) AS revoked_keys
      FROM activation_keys WHERE owner_id=? AND COALESCE(deleted,0)=0
    `).bind(new Date().toISOString(), new Date().toISOString(), subId).first();

    const txRes = await db.prepare("SELECT * FROM wallet_transactions WHERE subadmin_id=? ORDER BY created_at DESC LIMIT 50").bind(subId).all();
    const reqRes = await db.prepare("SELECT * FROM subadmin_balance_requests WHERE subadmin_id=? ORDER BY created_at DESC LIMIT 20").bind(subId).all();

    const totalAddedRes = await db.prepare("SELECT SUM(amount) AS total FROM wallet_transactions WHERE subadmin_id=? AND amount > 0").bind(subId).first();
    const totalUsedRes = await db.prepare("SELECT SUM(ABS(amount)) AS total FROM wallet_transactions WHERE subadmin_id=? AND amount < 0").bind(subId).first();

    return json({
      ok: true,
      profile: {
        id: sub.id,
        firstName: sub.first_name || "",
        lastName: sub.last_name || "",
        username: sub.username,
        mobileNumber: sub.mobile_number || "",
        whatsappNumber: sub.whatsapp_number || "",
        mobileVerificationStatus: sub.mobile_verification_status || "UNVERIFIED",
        whatsappVerificationStatus: sub.whatsapp_verification_status || "UNVERIFIED",
        dateOfBirth: sub.date_of_birth || "",
        country: sub.country || "",
        location: sub.location || "",
        accountStatus: sub.account_status || "ACTIVE",
        approvalStatus: sub.approval_status || "APPROVED",
        balance: Number(sub.balance || 0),
        totalBalanceAdded: Number(totalAddedRes?.total || 0),
        totalBalanceUsed: Number(totalUsedRes?.total || 0)
      },
      stats: {
        totalKeys: Number(keysRes?.total_keys || 0),
        activeKeys: Number(keysRes?.active_keys || 0),
        expiredKeys: Number(keysRes?.expired_keys || 0),
        revokedKeys: Number(keysRes?.revoked_keys || 0)
      },
      recentTransactions: txRes.results || [],
      balanceRequests: reqRes.results || []
    });
  }

  if (path === "/api/subadmin/balance/request" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const amount = Number(b.amount);
    const utrRef = cleanStr(b.utrRef || b.transactionId, 100);
    const paymentMethod = cleanStr(b.paymentMethod || "UPI", 30).toUpperCase();
    const screenshotData = String(b.screenshotBase64 || b.screenshot || "").trim();

    if (!Number.isFinite(amount) || amount < 1 || amount > 10000000) {
      return json({ error: "Enter a valid positive amount (e.g. 500, 1000)." }, 400);
    }
    if (!screenshotData) {
      return json({ error: "Payment screenshot is required for verification." }, 400);
    }

    const upiRow = await db.prepare("SELECT setting_value FROM ul_settings WHERE setting_key='owner_upi_id'").first();
    const recipientUpi = upiRow?.setting_value || "8116598478-2@ybl";

    let imageBytes;
    try {
      imageBytes = base64ToBytes(screenshotData);
    } catch {
      return json({ error: "Invalid screenshot base64 encoding." }, 400);
    }

    const shotId = "SHOT-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const reqId = "REQ-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const now = new Date().toISOString();
    const fileSha256 = await sha256(imageBytes);

    await db.batch([
      db.prepare(`
        INSERT INTO payment_screenshots(id, order_id, mime_type, byte_size, width, height, sha256_hash, image_data, uploaded_at)
        VALUES(?, ?, 'image/jpeg', ?, 800, 600, ?, ?, ?)
      `).bind(shotId, reqId, imageBytes.length, fileSha256, bytesToBase64(imageBytes), now),
      db.prepare(`
        INSERT INTO subadmin_balance_requests(id, subadmin_id, amount, payment_method, recipient_upi, screenshot_id, utr_ref, status, created_at, updated_at)
        VALUES(?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', ?, ?)
      `).bind(reqId, subId, amount, paymentMethod, recipientUpi, shotId, utrRef, now, now)
    ]);

    return json({ ok: true, balanceRequestId: reqId, status: "PENDING_REVIEW" });
  }

  return null;
}

export async function handleAdminSubadminExtensions(req, env, db, path, json) {
  const method = req.method.toUpperCase();

  if (path === "/api/admin/subadmins/applications" && method === "GET") {
    const url = new URL(req.url);
    const statusFilter = cleanStr(url.searchParams.get("status") || "ALL", 30).toUpperCase();
    const q = cleanStr(url.searchParams.get("q"), 80).toLowerCase();

    let sql = `
      SELECT a.*, s.username, s.first_name, s.last_name, s.mobile_number, s.whatsapp_number,
             s.date_of_birth, s.country, s.location, s.mobile_verification_status, s.whatsapp_verification_status,
             s.applicant_submission_status, s.applicant_confirmed_at
      FROM subadmin_applications a
      JOIN subadmins s ON s.id = a.subadmin_id
    `;
    const params = [];
    const conditions = [];

    if (statusFilter && statusFilter !== "ALL") {
      conditions.push("a.application_status = ?");
      params.push(statusFilter);
    }
    if (q) {
      conditions.push("(LOWER(s.username) LIKE ? OR LOWER(s.first_name) LIKE ? OR LOWER(s.last_name) LIKE ? OR s.mobile_number LIKE ? OR a.id LIKE ?)");
      const lq = `%${q}%`;
      params.push(lq, lq, lq, lq, lq);
    }

    if (conditions.length > 0) {
      sql += " WHERE " + conditions.join(" AND ");
    }
    sql += " ORDER BY a.created_at DESC LIMIT 500";

    const r = await db.prepare(sql).bind(...params).all();
    return json({ ok: true, applications: r.results || [] });
  }

  if (path === "/api/admin/subadmins/applications/detail" && method === "GET") {
    const url = new URL(req.url);
    const id = cleanStr(url.searchParams.get("id"), 80);
    if (!id) return json({ error: "Application ID required" }, 400);

    const appRec = await db.prepare(`
      SELECT a.*, s.username, s.first_name, s.last_name, s.mobile_number, s.whatsapp_number,
             s.date_of_birth, s.country, s.location, s.mobile_verification_status, s.whatsapp_verification_status,
             s.applicant_submission_status, s.applicant_confirmed_at, s.balance, s.active
      FROM subadmin_applications a
      JOIN subadmins s ON s.id = a.subadmin_id
      WHERE a.id = ?
    `).bind(id).first();

    if (!appRec) return json({ error: "Application not found" }, 404);
    return json({ ok: true, application: appRec });
  }

  if (path === "/api/admin/subadmins/applications/review" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const appId = cleanStr(b.applicationId, 80);
    const action = cleanStr(b.action, 30).toUpperCase();
    const reason = cleanStr(b.reason || b.rejectionReason, 300);

    if (!appId || !["APPROVE", "REJECT"].includes(action)) {
      return json({ error: "Valid applicationId and action (APPROVE, REJECT) required" }, 400);
    }

    const appRec = await db.prepare("SELECT * FROM subadmin_applications WHERE id=?").bind(appId).first();
    if (!appRec) return json({ error: "Application not found" }, 404);

    const now = new Date().toISOString();
    const nextAppStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
    const nextAccountStatus = action === "APPROVE" ? "ACTIVE" : "REJECTED";
    const isActive = action === "APPROVE" ? 1 : 0;

    await db.batch([
      db.prepare("UPDATE subadmin_applications SET application_status=?, review_date=?, reviewed_by='MAIN', rejection_reason=?, updated_at=? WHERE id=?")
        .bind(nextAppStatus, now, action === "REJECT" ? reason : "", now, appId),
      db.prepare("UPDATE subadmins SET approval_status=?, account_status=?, active=?, approved_at=CASE WHEN ?='APPROVE' THEN ? else approved_at END, rejected_at=CASE WHEN ?='REJECT' THEN ? else rejected_at END, rejection_reason=? WHERE id=?")
        .bind(nextAppStatus, nextAccountStatus, isActive, action, now, action, now, action === "REJECT" ? reason : "", appRec.subadmin_id)
    ]);

    return json({ ok: true, applicationId: appId, status: nextAppStatus });
  }

  if (path === "/api/admin/subadmins/suspend" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const subadminId = cleanStr(b.subadminId, 80);
    const suspend = b.suspend === true;
    if (!subadminId) return json({ error: "subadminId required" }, 400);

    const now = new Date().toISOString();
    const nextStatus = suspend ? "SUSPENDED" : "ACTIVE";
    const nextActive = suspend ? 0 : 1;

    await db.prepare("UPDATE subadmins SET account_status=?, active=?, updated_at=? WHERE id=?")
      .bind(nextStatus, nextActive, now, subadminId).run();

    return json({ ok: true, subadminId, accountStatus: nextStatus });
  }

  if (path === "/api/admin/subadmins/balance-requests" && method === "GET") {
    const url = new URL(req.url);
    const statusFilter = cleanStr(url.searchParams.get("status") || "ALL", 30).toUpperCase();

    let sql = `
      SELECT r.*, s.username, s.first_name, s.last_name, s.balance AS current_balance
      FROM subadmin_balance_requests r
      JOIN subadmins s ON s.id = r.subadmin_id
    `;
    const params = [];
    if (statusFilter && statusFilter !== "ALL") {
      sql += " WHERE r.status = ?";
      params.push(statusFilter);
    }
    sql += " ORDER BY r.created_at DESC LIMIT 500";

    const r = await db.prepare(sql).bind(...params).all();
    return json({ ok: true, balanceRequests: r.results || [] });
  }

  if (path === "/api/admin/subadmins/balance-requests/review" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const requestId = cleanStr(b.requestId, 80);
    const action = cleanStr(b.action, 30).toUpperCase();
    const adminNote = cleanStr(b.adminNote || b.reason, 300);

    if (!requestId || !["APPROVE", "REJECT"].includes(action)) {
      return json({ error: "Valid requestId and action (APPROVE, REJECT) required" }, 400);
    }

    const reqRec = await db.prepare("SELECT * FROM subadmin_balance_requests WHERE id=?").bind(requestId).first();
    if (!reqRec) return json({ error: "Balance request not found" }, 404);
    if (reqRec.status !== "PENDING_REVIEW") {
      return json({ error: `Request already processed (current status: ${reqRec.status})` }, 409);
    }

    const sub = await db.prepare("SELECT * FROM subadmins WHERE id=?").bind(reqRec.subadmin_id).first();
    if (!sub) return json({ error: "Subadmin not found" }, 404);

    const now = new Date().toISOString();
    if (action === "REJECT") {
      await db.prepare("UPDATE subadmin_balance_requests SET status='REJECTED', admin_note=?, updated_at=? WHERE id=?")
        .bind(adminNote, now, requestId).run();
      return json({ ok: true, requestId, status: "REJECTED" });
    }

    // APPROVE -> credit balance atomically
    const balanceBefore = Number(sub.balance || 0);
    const creditAmount = Number(reqRec.amount);
    const balanceAfter = balanceBefore + creditAmount;

    await db.batch([
      db.prepare("UPDATE subadmin_balance_requests SET status='APPROVED', admin_note=?, approved_by='MAIN', approved_at=?, updated_at=? WHERE id=?")
        .bind(adminNote, now, now, requestId),
      db.prepare("UPDATE subadmins SET balance=balance+?, updated_at=? WHERE id=?").bind(creditAmount, now, sub.id),
      db.prepare(`
        INSERT INTO wallet_transactions(id, subadmin_id, amount, type, note, actor_id, request_id, username_snapshot, balance_before, balance_after, created_at)
        VALUES(?, ?, ?, 'topup', ?, 'MAIN', ?, ?, ?, ?, ?)
      `).bind(
        crypto.randomUUID(), sub.id, creditAmount,
        `Balance request approved (${requestId})${adminNote ? ": " + adminNote : ""}`,
        requestId, sub.username || "", balanceBefore, balanceAfter, now
      )
    ]);

    return json({ ok: true, requestId, status: "APPROVED", creditedAmount: creditAmount, newBalance: balanceAfter });
  }

  if (path === "/api/admin/settings/whatsapp-group" && method === "GET") {
    const row = await db.prepare("SELECT setting_value FROM ul_settings WHERE setting_key='subadmin_whatsapp_group_url'").first();
    return json({ ok: true, whatsappGroupUrl: row?.setting_value || "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=sh&p=a&iam=2" });
  }

  if (path === "/api/admin/settings/whatsapp-group" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const url = cleanStr(b.whatsappGroupUrl || b.url, 500);
    if (!url || !url.startsWith("https://chat.whatsapp.com/")) {
      return json({ error: "Valid https://chat.whatsapp.com/... invite link required" }, 400);
    }
    await db.prepare(`
      INSERT INTO ul_settings(setting_key, setting_value) VALUES('subadmin_whatsapp_group_url', ?)
      ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value
    `).bind(url).run();
    return json({ ok: true, whatsappGroupUrl: url });
  }

  if (path === "/api/admin/subadmins/login-history" && method === "GET") {
    const r = await db.prepare("SELECT * FROM subadmin_login_history ORDER BY created_at DESC LIMIT 500").all();
    return json({ ok: true, loginHistory: r.results || [] });
  }

  return null;
}
