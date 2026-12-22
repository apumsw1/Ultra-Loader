export const UPI_HANDLE_REGEX = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/;
export const MAX_SCREENSHOT_BYTES = 1536 * 1024; // 1.5 MB full resolution
export const MIN_SCREENSHOT_BYTES = 32;
export const MIN_SCREENSHOT_DIM = 150;
export const MAX_SCREENSHOT_DIM = 6000;
export const ORDER_WINDOW_MS = 5 * 60 * 1000; // Strict 5-minute payment window
export const DEFAULT_SCREENSHOT_RETENTION_DAYS = 60;
export const DEFAULT_TIME_TOLERANCE_SEC = 120; // 2 min past clock skew tolerance
export const DEFAULT_AI_CONFIDENCE_THRESHOLD = 75;
export const DEFAULT_WORKERS_AI_VISION_MODEL = "@cf/moondream/moondream3.1-9B-A2B";
export const DEPRECATED_WORKERS_AI_VISION_MODELS = new Set([
  "@cf/llava-hf/llava-1.5-7b-hf"
]);
export const SUPPORTED_WORKERS_AI_VISION_MODELS = [
  "@cf/moondream/moondream3.1-9B-A2B",
  "@cf/meta/llama-3.2-11b-vision-instruct"
];
export const DEFAULT_WORKERS_AI_TIMEOUT_MS = 25000;
export const MAX_APK_BYTES = 25 * 1024 * 1024; // 25 MB per APK upload
export const APK_CHUNK_BYTES = 450 * 1024; // 450 KB raw chunk (~600 KB base64) for D1

const EDITING_TOOLS_REGEX = /\b(adobe\s*photoshop|photoshop|gimp|canva|picsart|pixlr|snapseed|lightroom|fotor|remini|affinity\s*photo|coreldraw|mspaint|paint\.net|illustrator|pixelmator)\b/i;
const AI_GEN_REGEX = /\b(stable\s*diffusion|midjourney|dall[\s\-]?e|comfyui|automatic1111|firefly|nightcafe|novelai|generated\s+by\s+ai|ai[\s\-]?generated|synthetic\s+image|c2pa|dreamstudio|leonardo\.ai)\b/i;

export const cleanStr = (v, max = 500) => String(v ?? "").trim().slice(0, max);

export function isValidUpiId(raw) {
  const s = cleanStr(raw, 120);
  if (!s || /\s/.test(s)) return false;
  return UPI_HANDLE_REGEX.test(s);
}

export function normalizeRemark(raw) {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .slice(0, 64);
}

export function generateUniquePaymentRemark() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `ULORDER-${suffix}`;
}

export function normalizeUtr(raw) {
  return String(raw ?? "")
    .trim()
    .replace(/[\s\-_.:/]+/g, "")
    .toUpperCase()
    .slice(0, 100);
}

export function utrNormSql(colExpr) {
  return `REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(UPPER(COALESCE(${colExpr},'')),' ',''),'-',''),':',''),'_',''),'/',''),'.','')`;
}

export async function sha256Bytes(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)]
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256(strInput) {
  return sha256Bytes(new TextEncoder().encode(String(strInput ?? "")));
}

export function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  const clean = String(b64 || "")
    .replace(/^data:image\/[a-z0-9+.-]+;base64,/i, "")
    .replace(/\s+/g, "");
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

export function inspectImageBytes(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new Error("Invalid image buffer");
  }
  if (bytes.length < MIN_SCREENSHOT_BYTES) {
    throw new Error("Uploaded screenshot is empty or corrupted");
  }
  if (bytes.length > MAX_SCREENSHOT_BYTES) {
    throw new Error(`Screenshot exceeds ${Math.round(MAX_SCREENSHOT_BYTES / 1024)} KB size limit`);
  }

  let mimeType = "";
  let width = 0;
  let height = 0;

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

export function extractPngTextChunks(bytes) {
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
    if (type === "tEXt" || type === "iTXt" || type === "eXIf") {
      const slice = bytes.subarray(dataStart, Math.min(dataEnd, dataStart + 4096));
      parts.push(dec.decode(slice).replace(/\u0000+/g, ": ").trim());
    }
    if (type === "IEND") break;
    offset = dataEnd + 4;
  }
  return parts.join("\n").trim();
}

function extractPrintableMetadataText(bytes, imageInfo) {
  const dec = new TextDecoder("latin1");
  const chunks = [];
  if (imageInfo.mimeType === "image/png") {
    const pngTxt = extractPngTextChunks(bytes);
    if (pngTxt) chunks.push(pngTxt);
  } else if (imageInfo.mimeType === "image/jpeg") {
    let offset = 2;
    let dqtCount = 0;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xFF) { offset++; continue; }
      while (offset < bytes.length && bytes[offset] === 0xFF) offset++;
      if (offset >= bytes.length) break;
      const marker = bytes[offset++];
      if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue;
      if (offset + 1 >= bytes.length) break;
      const segLen = (bytes[offset] << 8) | bytes[offset + 1];
      if (segLen < 2 || offset + segLen > bytes.length) break;
      if (marker === 0xDB) dqtCount++;
      // APP1..APP15 or COM (NOTE: APP0/JFIF DPI metadata is intentionally never flagged!)
      if ((marker >= 0xE1 && marker <= 0xEF) || marker === 0xFE) {
        const seg = bytes.subarray(offset + 2, Math.min(offset + segLen, offset + 2 + 4096));
        chunks.push(dec.decode(seg).replace(/[^\x20-\x7E]+/g, " ").trim());
      }
      offset += segLen;
    }
    return { metadataText: chunks.join("\n"), dqtCount };
  }
  return { metadataText: chunks.join("\n"), dqtCount: 0 };
}

export function analyzeImageForensics(bytes, imageInfo) {
  const { metadataText, dqtCount } = extractPrintableMetadataText(bytes, imageInfo);
  const editingIndicators = [];
  const aiIndicators = [];
  const metadataFlags = [];
  let manipulationScore = 0;

  const editMatch = metadataText.match(EDITING_TOOLS_REGEX);
  if (editMatch) {
    editingIndicators.push(`Image editor software tag detected in metadata: ${editMatch[0]}`);
    metadataFlags.push(editMatch[0]);
    manipulationScore += 65;
  }

  const aiMatch = metadataText.match(AI_GEN_REGEX);
  if (aiMatch) {
    aiIndicators.push(`AI image generation signature detected in metadata: ${aiMatch[0]}`);
    metadataFlags.push(aiMatch[0]);
    manipulationScore += 80;
  }

  // Check JPEG double/anomalous quantization table patterns (>4 DQT tables indicates heavy re-saving/splicing)
  if (imageInfo.mimeType === "image/jpeg" && dqtCount > 4) {
    editingIndicators.push(`Multiple JPEG quantization tables detected (${dqtCount}), suggesting multi-pass recompression or region splicing.`);
    manipulationScore += 30;
  }

  // Shannon byte entropy sampling
  const sampleLen = Math.min(bytes.length, 65536);
  const freq = new Uint32Array(256);
  for (let i = 0; i < sampleLen; i++) freq[bytes[i]]++;
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (freq[i] > 0) {
      const p = freq[i] / sampleLen;
      entropy -= p * Math.log2(p);
    }
  }

  const clampedScore = Math.min(100, Math.round(manipulationScore));
  return {
    format: imageInfo.mimeType,
    width: imageInfo.width,
    height: imageInfo.height,
    byteSize: imageInfo.byteSize,
    entropy: Number(entropy.toFixed(3)),
    dqtTableCount: dqtCount,
    metadataFlags,
    editingIndicators,
    aiIndicators,
    manipulationScore: clampedScore,
    suspiciousRegions: clampedScore >= 30
      ? [{ label: "Primary Text & Amount Band", xPct: 8, yPct: 18, wPct: 84, hPct: 48, reason: "Inspect amount, UTR, and timestamp pixels at high zoom" }]
      : [],
    dpiNote: "DPI metadata alone is never used to mark an image fraudulent."
  };
}

export function parsePaymentTimestampFromStrings(text, explicitDate = "", explicitTime = "", explicitIso = "") {
  const combined = [explicitIso, explicitDate && explicitTime ? `${explicitDate} ${explicitTime}` : "", explicitDate, text].filter(Boolean).join("\n");

  if (explicitIso) {
    const ms = Date.parse(explicitIso);
    if (Number.isFinite(ms)) {
      return { ms, iso: new Date(ms).toISOString(), dateLabel: explicitDate || new Date(ms).toISOString().slice(0, 10), timeLabel: explicitTime || new Date(ms).toISOString().slice(11, 16) };
    }
  }

  const isoAmPmMatch = combined.match(/\b(20\d{2}-\d{2}-\d{2})[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)\b/i);
  if (isoAmPmMatch) {
    const [y, m, d] = isoAmPmMatch[1].split("-").map(Number);
    let hour = Number(isoAmPmMatch[2]);
    const min = Number(isoAmPmMatch[3]);
    const sec = Number(isoAmPmMatch[4] || 0);
    const ampm = isoAmPmMatch[5].toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
    const utcMs = Date.UTC(y, m - 1, d, hour, min, sec);
    return {
      ms: utcMs,
      altIstMs: utcMs - 330 * 60000,
      iso: new Date(utcMs).toISOString(),
      dateLabel: isoAmPmMatch[1],
      timeLabel: `${String(isoAmPmMatch[2]).padStart(2, "0")}:${isoAmPmMatch[3]} ${ampm}`
    };
  }

  const isoMatch = combined.match(/\b(20\d{2}-\d{2}-\d{2})[T\s](\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/i);
  if (isoMatch) {
    const hasExplicitTz = /(?:Z|[+-]\d)/i.test(isoMatch[2]);
    const candidate = isoMatch[0].includes("T") ? isoMatch[0] : `${isoMatch[1]}T${isoMatch[2]}${hasExplicitTz ? "" : "Z"}`;
    const ms = Date.parse(candidate);
    if (Number.isFinite(ms)) {
      return {
        ms,
        altIstMs: hasExplicitTz ? undefined : (ms - 330 * 60000),
        iso: new Date(ms).toISOString(),
        dateLabel: isoMatch[1],
        timeLabel: isoMatch[2]
      };
    }
  }

  const monthMap = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

  const buildAmPmResult = (year, monthIdx, day, rawHour, minStr, secStr, rawAmPm, dateLabel) => {
    let hour = Number(rawHour);
    const min = Number(minStr);
    const sec = Number(secStr || 0);
    const ampm = String(rawAmPm || "").toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
    const utcMs = Date.UTC(Number(year), monthIdx, Number(day), hour, min, sec);
    const istMs = utcMs - 330 * 60000;
    return {
      ms: utcMs,
      altIstMs: istMs,
      iso: new Date(utcMs).toISOString(),
      dateLabel,
      timeLabel: `${String(rawHour).padStart(2, "0")}:${minStr}${ampm ? " " + ampm : ""}`
    };
  };

  // PhonePe format: "02:20 pm on 18 Dec 2026" or "14:20 on 18 Dec 2026"
  const timeBeforeDate = combined.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?\s+(?:on\s+)?(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,]+(20\d{2})\b/i);
  if (timeBeforeDate) {
    return buildAmPmResult(
      timeBeforeDate[7],
      monthMap[timeBeforeDate[6].slice(0, 3).toLowerCase()],
      timeBeforeDate[5],
      timeBeforeDate[1],
      timeBeforeDate[2],
      timeBeforeDate[3],
      timeBeforeDate[4],
      `${timeBeforeDate[5]} ${timeBeforeDate[6]} ${timeBeforeDate[7]}`
    );
  }

  // Standard Indian format: "18 Dec 2026, 02:20 PM" or "18 Dec 2026 at 14:20"
  const namedMonth = combined.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,]+(20\d{2})(?:[\s,]+at|\s*,|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?\b/i);
  if (namedMonth) {
    return buildAmPmResult(
      namedMonth[3],
      monthMap[namedMonth[2].slice(0, 3).toLowerCase()],
      namedMonth[1],
      namedMonth[4],
      namedMonth[5],
      namedMonth[6],
      namedMonth[7],
      `${namedMonth[1]} ${namedMonth[2]} ${namedMonth[3]}`
    );
  }

  // Month-first format: "Dec 18, 2026 at 2:20 PM" or "Dec 18 2026, 14:20"
  const monthFirst = combined.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})[\s,]+(20\d{2})(?:[\s,]+at|\s*,|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?\b/i);
  if (monthFirst) {
    return buildAmPmResult(
      monthFirst[3],
      monthMap[monthFirst[1].slice(0, 3).toLowerCase()],
      monthFirst[2],
      monthFirst[4],
      monthFirst[5],
      monthFirst[6],
      monthFirst[7],
      `${monthFirst[2]} ${monthFirst[1]} ${monthFirst[3]}`
    );
  }

  // Numeric slash/dash date: "18/12/2026 14:20" or "18-12-2026, 02:20 PM"
  const slashDate = combined.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})(?:[\s,]+at|\s*,|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?\b/i);
  if (slashDate) {
    return buildAmPmResult(
      slashDate[3],
      Number(slashDate[2]) - 1,
      slashDate[1],
      slashDate[4],
      slashDate[5],
      slashDate[6],
      slashDate[7],
      `${slashDate[1]}/${slashDate[2]}/${slashDate[3]}`
    );
  }

  return null;
}

function toStrictBool(val) {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  if (typeof val === "string") {
    const s = val.trim().toLowerCase();
    return s === "true" || s === "yes" || s === "1";
  }
  return false;
}

function parseNumericAmount(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
  if (typeof val === "string") {
    const cleaned = val.replace(/(?:₹|rs\.?|inr|\$|usd|,|\s)+/gi, "").trim();
    if (!cleaned) return NaN;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : NaN;
  }
  return NaN;
}

export function parseUpiReceiptText(rawText, structured = {}, orderId = "", expectedUpi = "") {
  const text = String(rawText || "");
  const expectedUpiLower = cleanStr(expectedUpi || "", 120).toLowerCase();
  const expectedPhonePrefix = expectedUpiLower.split("@")[0].replace(/[^a-z0-9]/gi, "");

  let status = cleanStr(structured.status || "", 40).toUpperCase();
  if (status) {
    if (/\b(FAILED|DECLINED|REJECTED|CANCELLED|CANCELED|UNSUCCESSFUL|ERROR)\b/i.test(status)) {
      status = "FAILED";
    } else if (/\b(PENDING|PROCESSING|IN\s+PROGRESS)\b/i.test(status)) {
      status = "PENDING";
    } else if (/\b(SUCCESS|SUCCESSFUL|COMPLETED|PAID|MONEY\s+SENT|DONE)\b/i.test(status)) {
      status = "SUCCESS";
    }
  }
  if (!status) {
    if (/\b(failed|declined|rejected|cancelled|canceled|unsuccessful|error|pending|processing|in\s+progress)\b/i.test(text)) {
      const m = text.match(/\b(failed|declined|rejected|cancelled|canceled|unsuccessful|pending|processing)\b/i);
      status = (m ? m[1] : "FAILED").toUpperCase();
    } else if (/\b(payment\s+successful|transaction\s+successful|paid\s+successfully|completed|success|successful|money\s+sent)\b/i.test(text)) {
      status = "SUCCESS";
    }
  }

  let detectedAmount = parseNumericAmount(structured.amount);
  if (Number.isFinite(detectedAmount) && detectedAmount <= 0) {
    detectedAmount = NaN;
  }
  const amountCandidates = [];
  if (Number.isFinite(detectedAmount)) amountCandidates.push(detectedAmount);
  const amtRegex = /(?:₹|rs\.?|inr|\$|usd|amount\s*[:\-]?\s*(?:₹|rs\.?|inr|\$)?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
  let m;
  while ((m = amtRegex.exec(text)) !== null) {
    const val = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0) amountCandidates.push(val);
  }
  if (!Number.isFinite(detectedAmount) && amountCandidates.length > 0) {
    detectedAmount = amountCandidates[0];
  }

  const upiMatches = text.match(/[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}/g) || [];
  const normalizedUpis = [...new Set(upiMatches.map(u => u.toLowerCase()))];
  const rawStructuredReceiver = cleanStr(structured.receiverUpi || structured.receiver || "", 160).toLowerCase();
  const extractedReceiverMatch = rawStructuredReceiver.match(/[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}/);
  const receiverUpi = extractedReceiverMatch
    ? extractedReceiverMatch[0].toLowerCase()
    : (expectedUpiLower && normalizedUpis.includes(expectedUpiLower) ? expectedUpiLower : (normalizedUpis[0] || ""));
  const receiverName = cleanStr(
    structured.receiverName || (!extractedReceiverMatch ? (structured.receiverUpi || structured.receiver || "") : ""),
    160
  );

  const payerName = cleanStr(structured.payerName || structured.payerInfo || structured.payer || "", 160);
  const payerInfo = payerName;

  const normOrderId = normalizeUtr(orderId);
  const cleanTxnCandidate = (rawVal) => {
    const n = normalizeUtr(rawVal);
    if (!n || n.length < 8) return "";
    if (normOrderId && n === normOrderId) return "";
    if (/^ULORDER[A-Z0-9]+$/.test(n)) return "";
    if (expectedPhonePrefix && n.toLowerCase() === expectedPhonePrefix) return "";
    return n;
  };

  let utr = cleanTxnCandidate(structured.utr || "");
  let transactionId = cleanTxnCandidate(structured.transactionId || "");
  let txnRef = cleanTxnCandidate(structured.txnRef || structured.upiTxnRef || "");

  if (!utr) {
    const explicitUtr = text.match(/(?:utr|upi\s*ref(?:erence)?\s*(?:no\.?|id)?)\s*[:\-]?\s*([0-9]{4}[\s\-]?[0-9]{4}[\s\-]?[0-9]{4}|[0-9]{12,16})(?=\s|$|[^0-9])/i)
      || text.match(/\b([0-9]{4}[\s\-]+[0-9]{4}[\s\-]+[0-9]{4})\b/)
      || text.match(/\b([0-9]{12})\b/);
    utr = cleanTxnCandidate(explicitUtr?.[1] || "");
  }

  if (!transactionId) {
    const explicitTxn = text.match(/(?:upi\s*transaction\s*id|transaction\s*id|txn\s*(?:id|ref)|ref(?:erence)?\s*(?:no\.?|id|#))\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-_.:/ ]{6,34}[A-Za-z0-9])/i)
      || text.match(/\b([T][0-9]{12,28})\b/);
    transactionId = cleanTxnCandidate(explicitTxn?.[1] || "");
  }

  if (!txnRef) {
    const labeledTokenUtr = text.match(/(?:utr|upi\s*(?:transaction\s*)?(?:ref(?:erence)?|id)|transaction\s*id|txn\s*(?:id|ref)|ref(?:erence)?\s*(?:no\.?|id|#))\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-_.:/]{6,34}[A-Za-z0-9])/i);
    const spacedDigitsUtr = text.match(/\b([0-9]{4}[\s\-]+[0-9]{4}[\s\-]+[0-9]{4})\b/);
    const labeledSpacedUtr = text.match(/(?:utr|upi\s*(?:transaction\s*)?(?:ref(?:erence)?|id)|transaction\s*id|txn\s*(?:id|ref)|ref(?:erence)?\s*(?:no\.?|id|#))\s*[:\-]?\s*([A-Za-z0-9](?:[A-Za-z0-9 ]{6,34}[A-Za-z0-9]))/i);
    const phonePeTxn = text.match(/\b([T][0-9]{12,28})\b/);
    const plainDigitsUtr = text.match(/\b([0-9]{12})\b/);
    const candidate = [
      utr,
      transactionId,
      labeledTokenUtr?.[1],
      spacedDigitsUtr?.[1],
      labeledSpacedUtr?.[1],
      phonePeTxn?.[1],
      plainDigitsUtr?.[1]
    ]
      .map(cleanTxnCandidate)
      .find(Boolean);
    if (candidate) {
      txnRef = candidate;
    }
  }
  if (!utr && /^[0-9]{12}$/.test(txnRef)) utr = txnRef;
  if (!transactionId && txnRef) transactionId = txnRef;
  if (!txnRef) txnRef = utr || transactionId;

  const remarkRegexMatch = text.match(/\b(ULORDER[-_ ]?[A-Z0-9]{4,20})\b/i);
  const labeledRemarkMatch = text.match(/(?:remark|note|comment|description|message|payment\s*note|upi\s*remark)\s*[:\-]\s*([^\n\r,;]{3,64})/i);
  const paymentRemark = cleanStr(
    structured.paymentRemark || structured.remark || structured.note || structured.comment || remarkRegexMatch?.[1] || labeledRemarkMatch?.[1] || "",
    80
  );

  let paymentApp = cleanStr(structured.paymentApp || structured.app || "", 60);
  if (!paymentApp) {
    if (/\bphonepe\b/i.test(text)) paymentApp = "PhonePe";
    else if (/\b(google\s*pay|gpay)\b/i.test(text)) paymentApp = "Google Pay";
    else if (/\bpaytm\b/i.test(text)) paymentApp = "Paytm";
    else if (/\bbhim\b/i.test(text)) paymentApp = "BHIM";
    else if (/\bamazon\s*pay\b/i.test(text)) paymentApp = "Amazon Pay";
    else if (/\bcred\b/i.test(text)) paymentApp = "CRED";
  }

  const parsedTime = parsePaymentTimestampFromStrings(
    text,
    cleanStr(structured.paymentDate || "", 60),
    cleanStr(structured.paymentTime || "", 40),
    cleanStr(structured.paymentTimestamp || "", 80)
  );

  const assessment = cleanStr(structured.assessment || structured.verdict || "", 40).toUpperCase();
  const genuineExplicitFalse = structured.genuine === false || String(structured.genuine || "").trim().toLowerCase() === "false";
  const aiGenerated = toStrictBool(structured.aiGenerated) || AI_GEN_REGEX.test(text);
  const edited = toStrictBool(structured.edited) || toStrictBool(structured.manipulated) || toStrictBool(structured.fontAnomaly) || toStrictBool(structured.misalignedText) || ["FORGED", "EDITED", "FAKE", "MANIPULATED"].includes(assessment);
  const suspicious = toStrictBool(structured.suspicious) || genuineExplicitFalse || assessment === "SUSPICIOUS";
  const incomplete = toStrictBool(structured.incomplete) || assessment === "INCOMPLETE";
  const unreadable = toStrictBool(structured.unreadable) || toStrictBool(structured.blurry) || assessment === "UNREADABLE";
  const unrelated = toStrictBool(structured.unrelated) || assessment === "UNRELATED";
  const uncertain = toStrictBool(structured.uncertain) || unreadable || incomplete || suspicious;

  let rawConf = Number(structured.confidence);
  if (Number.isFinite(rawConf) && rawConf > 0 && rawConf <= 1) {
    rawConf = rawConf * 100;
  }
  const ocrConfidence = Number.isFinite(rawConf) && rawConf >= 0
    ? Math.max(0, Math.min(100, rawConf))
    : (status === "SUCCESS" && txnRef && Number.isFinite(detectedAmount) && !uncertain && !unrelated ? 92 : 0);

  return {
    status,
    detectedAmount,
    amountCandidates,
    receiverUpi,
    receiverName,
    normalizedUpis,
    payerInfo,
    payerName,
    transactionId,
    utr,
    txnRef,
    paymentRemark,
    paymentApp,
    parsedTime,
    assessment,
    genuine: !genuineExplicitFalse && !aiGenerated && !edited && !suspicious && !unrelated,
    suspicious,
    incomplete,
    unreadable,
    unrelated,
    aiGenerated,
    edited,
    fontAnomaly: toStrictBool(structured.fontAnomaly),
    misalignedText: toStrictBool(structured.misalignedText),
    compressionAnomaly: toStrictBool(structured.compressionAnomaly),
    clonedRegion: toStrictBool(structured.clonedRegion),
    uncertain,
    ocrConfidence,
    notes: Array.isArray(structured.indicators) ? structured.indicators.map(String) : [],
    rawText: cleanStr(text, 4000)
  };
}

const GEMINI_RECEIPT_SCHEMA = {
  type: "object",
  properties: {
    status: { type: "string", description: "Payment status: SUCCESS, FAILED, PENDING, or UNKNOWN" },
    amount: { type: "number", description: "Numeric transaction amount paid, or 0 if unreadable" },
    receiverUpi: { type: "string", description: "Receiver UPI ID handle visible on receipt (e.g. name@bank)" },
    receiverName: { type: "string", description: "Receiver / merchant display name visible on receipt" },
    payerName: { type: "string", description: "Sender / payer name, bank, or UPI handle if visible" },
    payerInfo: { type: "string", description: "Payer name, bank, or UPI handle if visible" },
    transactionId: { type: "string", description: "UPI Transaction ID visible on receipt" },
    utr: { type: "string", description: "12-digit UTR / Bank reference number visible on receipt" },
    txnRef: { type: "string", description: "Primary UPI Transaction ID or 12-digit UTR reference number" },
    paymentRemark: { type: "string", description: "Payment remark, note, message, or ULORDER code visible on receipt" },
    paymentApp: { type: "string", description: "UPI app used (PhonePe, Google Pay, Paytm, BHIM, etc.)" },
    paymentDate: { type: "string", description: "Transaction date visible on receipt" },
    paymentTime: { type: "string", description: "Transaction time visible on receipt" },
    confidence: { type: "number", description: "OCR & authenticity confidence score from 0 to 100" },
    aiGenerated: { type: "boolean", description: "True if screenshot looks AI-generated or synthetic" },
    edited: { type: "boolean", description: "True if screenshot text or amount appears manually edited" },
    fontAnomaly: { type: "boolean", description: "True if font mismatch is visible across fields" },
    misalignedText: { type: "boolean", description: "True if text baselines look misaligned or pasted" },
    blurry: { type: "boolean", description: "True if critical receipt details are blurry or unreadable" },
    indicators: { type: "array", items: { type: "string" }, description: "Short list of forensic findings" },
    rawText: { type: "string", description: "Verbatim text extracted from the screenshot" }
  },
  required: ["status", "amount", "receiverUpi", "txnRef", "paymentDate", "paymentTime", "confidence", "aiGenerated", "edited", "blurry", "rawText"]
};

function extractInteractionText(gData) {
  if (typeof gData?.output_text === "string" && gData.output_text.trim()) {
    return gData.output_text.trim();
  }
  if (Array.isArray(gData?.steps)) {
    const out = [];
    for (const step of gData.steps) {
      if (step?.type !== "model_output") continue;
      if (typeof step.text === "string") out.push(step.text);
      else if (Array.isArray(step.content)) {
        for (const c of step.content) {
          if (c?.type === "text" && typeof c.text === "string") out.push(c.text);
        }
      }
    }
    if (out.length) return out.join("\n").trim();
  }
  return String(
    (gData?.candidates?.[0]?.content?.parts || []).map(p => p?.text || "").join("\n")
  ).trim();
}

function parseVisionResponseText(responseText) {
  let rawText = String(responseText || "").trim();
  let structured = {};
  let jsonParseFailed = false;
  if (!rawText) return { rawText: "", structured, jsonParseFailed };

  const unfenced = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  const jsonMatch = unfenced.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        structured = parsed;
        if (parsed.rawText) rawText = String(parsed.rawText);
      } else {
        jsonParseFailed = true;
      }
    } catch {
      jsonParseFailed = true;
    }
  }
  return { rawText, structured, jsonParseFailed };
}

export function sanitizeAiDiagnostic(text) {
  return cleanStr(
    String(text || "")
      .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[REDACTED_KEY]")
      .replace(/Bearer\s+[0-9A-Za-z._\-+/=]+/gi, "Bearer [REDACTED]")
      .replace(/x-goog-api-key\s*[:=]\s*\S+/gi, "x-goog-api-key=[REDACTED]")
      .replace(/api[_-]?key\s*[:=]\s*\S+/gi, "api_key=[REDACTED]"),
    240
  );
}

export function resolveWorkersAiVisionModel(env, overrideModel = "") {
  const requested = cleanStr(
    overrideModel || env?.WORKERS_AI_VISION_MODEL || DEFAULT_WORKERS_AI_VISION_MODEL,
    120
  );
  const candidate = requested || DEFAULT_WORKERS_AI_VISION_MODEL;
  const isDeprecated = DEPRECATED_WORKERS_AI_VISION_MODELS.has(candidate) || /llava-1\.5-7b-hf/i.test(candidate);
  const isSupported = !isDeprecated && SUPPORTED_WORKERS_AI_VISION_MODELS.includes(candidate);
  return {
    model: candidate,
    effectiveModel: isSupported ? candidate : DEFAULT_WORKERS_AI_VISION_MODEL,
    isDeprecated,
    isSupported,
    reason: isDeprecated
      ? `Deprecated Workers AI model (${candidate}) has been retired and is blocked.`
      : !isSupported
        ? `Model (${candidate}) is not in the supported Workers AI vision model list.`
        : ""
  };
}

export function classifyWorkersAiError(errOrRes, model = DEFAULT_WORKERS_AI_VISION_MODEL) {
  const cfErrObj = Array.isArray(errOrRes?.errors) && errOrRes.errors.length ? errOrRes.errors[0] : null;
  const rawCode = Number(errOrRes?.cfCode ?? errOrRes?.code ?? cfErrObj?.code ?? 0);
  const httpStatus = Number(errOrRes?.httpStatus ?? errOrRes?.status ?? errOrRes?.statusCode ?? 0);
  const rawMessage = sanitizeAiDiagnostic(
    cfErrObj?.message || errOrRes?.message || errOrRes?.error || String(errOrRes || "")
  );

  const codeFromMsgMatch = rawMessage.match(/\b(5028|50\d{2})\b/);
  const extractedCode = Number.isFinite(rawCode) && rawCode > 0
    ? rawCode
    : (codeFromMsgMatch ? Number(codeFromMsgMatch[1]) : 0);

  if (
    extractedCode === 5028 ||
    httpStatus === 410 ||
    errOrRes?.code === "WORKERS_AI_MODEL_5028_UNAVAILABLE" ||
    /\b5028\b|model.*deprecated|deprecated.*model|no longer available|not found in.*catalog|no such model/i.test(rawMessage)
  ) {
    return {
      code: "WORKERS_AI_MODEL_5028_UNAVAILABLE",
      cfCode: 5028,
      httpStatus: 410,
      model,
      retryable: false,
      message: sanitizeAiDiagnostic(
        `Cloudflare Workers AI error 5028: model ${model} is deprecated or unavailable in the account's Workers AI catalog.`
      )
    };
  }

  if (
    errOrRes?.code === "WORKERS_AI_UNSUPPORTED_MODEL" ||
    /not a supported vision model/i.test(rawMessage)
  ) {
    return {
      code: "WORKERS_AI_UNSUPPORTED_MODEL",
      cfCode: extractedCode || 400,
      httpStatus: 400,
      model,
      retryable: false,
      message: rawMessage || `Workers AI model ${model} is not a supported vision model.`
    };
  }

  if (
    errOrRes?.name === "AbortError" ||
    errOrRes?.code === "WORKERS_AI_TIMEOUT" ||
    httpStatus === 504 ||
    httpStatus === 408 ||
    /timeout|timed?\s*out|aborted|deadline exceeded/i.test(rawMessage)
  ) {
    return {
      code: "WORKERS_AI_TIMEOUT",
      cfCode: extractedCode || 408,
      httpStatus: 504,
      model,
      retryable: true,
      message: sanitizeAiDiagnostic(
        `Cloudflare Workers AI request timed out for ${model}${rawMessage ? `: ${rawMessage}` : "."}`
      )
    };
  }

  if (
    errOrRes?.code === "WORKERS_AI_INVALID_IMAGE" ||
    /invalid image|unsupported image|corrupt.*image|decode.*image|invalid base64|data uri|image payload/i.test(rawMessage)
  ) {
    return {
      code: "WORKERS_AI_INVALID_IMAGE",
      cfCode: extractedCode || 400,
      httpStatus: 400,
      model,
      retryable: false,
      message: sanitizeAiDiagnostic(
        `Cloudflare Workers AI rejected invalid image payload for ${model}${rawMessage ? `: ${rawMessage}` : "."}`
      )
    };
  }

  if (
    errOrRes?.code === "WORKERS_AI_MALFORMED_RESPONSE" ||
    /empty or malformed|malformed ai response|empty response payload/i.test(rawMessage)
  ) {
    return {
      code: "WORKERS_AI_MALFORMED_RESPONSE",
      cfCode: extractedCode || 502,
      httpStatus: 502,
      model,
      retryable: false,
      message: sanitizeAiDiagnostic(
        `Cloudflare Workers AI returned an empty or malformed response from ${model}${rawMessage ? `: ${rawMessage}` : "."}`
      )
    };
  }

  if (
    (extractedCode >= 5000 && extractedCode < 6000) ||
    (httpStatus >= 500 && httpStatus < 600) ||
    /service unavailable|internal error|workers ai.*failed|upstream error/i.test(rawMessage)
  ) {
    return {
      code: "WORKERS_AI_SERVICE_5XXX",
      cfCode: extractedCode || httpStatus || 5000,
      httpStatus: httpStatus >= 500 ? httpStatus : 500,
      model,
      retryable: true,
      message: sanitizeAiDiagnostic(
        `Cloudflare Workers AI service error (${extractedCode || httpStatus || "5000-series"}) on ${model}${rawMessage ? `: ${rawMessage}` : "."}`
      )
    };
  }

  return {
    code: "WORKERS_AI_ERROR",
    cfCode: extractedCode || 0,
    httpStatus: httpStatus || 500,
    model,
    retryable: false,
    message: sanitizeAiDiagnostic(
      `Cloudflare Workers AI error on ${model}: ${rawMessage || "WORKERS_AI_FAILED"}`
    )
  };
}

function makeClassifiedWorkersAiError(classified) {
  const err = new Error(classified.message);
  err.code = classified.code;
  err.cfCode = classified.cfCode;
  err.httpStatus = classified.httpStatus;
  err.model = classified.model;
  err.classified = classified;
  return err;
}

export function getAiVisionStatus(env, overrideWorkersAiModel = "") {
  const hasCustom = typeof env?.SCREENSHOT_ANALYZER === "function";
  const hasGemini = Boolean(cleanStr(env?.GEMINI_API_KEY || "", 300));
  const hasWorkersAi = Boolean(env?.AI && typeof env.AI.run === "function");
  const configuredModel = cleanStr(env?.GEMINI_VISION_MODEL || "", 80);
  const resolvedWorkers = resolveWorkersAiVisionModel(env, overrideWorkersAiModel);
  const primaryProvider = hasCustom
    ? "CUSTOM_ANALYZER"
    : hasWorkersAi
      ? "WORKERS_AI"
      : hasGemini
        ? "GEMINI_VISION"
        : "NONE";
  return {
    active: hasCustom || hasWorkersAi || hasGemini,
    primaryProvider,
    defaultProvider: "WORKERS_AI",
    defaultWorkersAiModel: DEFAULT_WORKERS_AI_VISION_MODEL,
    geminiConfigured: hasGemini,
    geminiOptional: true,
    geminiStatus: hasGemini ? "CONFIGURED (OPTIONAL)" : "OPTIONAL / NOT CONFIGURED",
    geminiModel: configuredModel || "gemini-2.5-flash",
    workersAiBound: hasWorkersAi,
    workersAiModel: hasWorkersAi ? resolvedWorkers.effectiveModel : "",
    configuredWorkersAiModel: resolvedWorkers.effectiveModel,
    workersAiModelSupported: resolvedWorkers.isSupported,
    workersAiModelDeprecated: resolvedWorkers.isDeprecated,
    supportedWorkersAiModels: [...SUPPORTED_WORKERS_AI_VISION_MODELS],
    deprecatedModelsRemoved: true
  };
}

function buildWorkersAiProbePayload(model, probePngB64) {
  const dataUri = `data:image/png;base64,${probePngB64}`;
  if (String(model || "").startsWith("@cf/moondream/")) {
    return {
      task: "query",
      image: dataUri,
      question: "Reply with OK.",
      reasoning: false,
      temperature: 0,
      max_tokens: 16,
      stream: false
    };
  }
  return {
    messages: [{
      role: "user",
      content: [
        { type: "text", text: "Reply with OK." },
        { type: "image_url", image_url: { url: dataUri } }
      ]
    }],
    temperature: 0,
    max_tokens: 16
  };
}

export async function checkWorkersAiModelAvailability(env, overrideWorkersAiModel = "") {
  const resolved = resolveWorkersAiVisionModel(env, overrideWorkersAiModel);
  const checkedAt = new Date().toISOString();
  const hasGemini = Boolean(cleanStr(env?.GEMINI_API_KEY || "", 300));
  const geminiStatus = hasGemini ? "CONFIGURED (OPTIONAL)" : "OPTIONAL / NOT CONFIGURED";

  if (resolved.isDeprecated) {
    return {
      ok: false,
      available: false,
      healthy: false,
      provider: "WORKERS_AI",
      model: resolved.model,
      code: "WORKERS_AI_MODEL_5028_UNAVAILABLE",
      cfCode: 5028,
      checkedAt,
      geminiConfigured: hasGemini,
      geminiStatus,
      message: resolved.reason
    };
  }
  if (!resolved.isSupported) {
    return {
      ok: false,
      available: false,
      healthy: false,
      provider: "WORKERS_AI",
      model: resolved.model,
      code: "WORKERS_AI_UNSUPPORTED_MODEL",
      cfCode: 400,
      checkedAt,
      geminiConfigured: hasGemini,
      geminiStatus,
      message: `${resolved.reason} Refusing to fall back to a text-only model.`
    };
  }

  let catalogVerified = false;
  const accountId = cleanStr(env?.CLOUDFLARE_ACCOUNT_ID || "", 100);
  const apiToken = cleanStr(env?.CLOUDFLARE_API_TOKEN || "", 200);
  if (accountId && apiToken) {
    try {
      const resp = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/models/search?search=${encodeURIComponent(resolved.model)}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${apiToken}` }
        }
      );
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.success) {
        const found = (data.result || []).some(m => String(m?.name || "").toLowerCase() === resolved.model.toLowerCase());
        if (!found) {
          return {
            ok: false,
            available: false,
            healthy: false,
            provider: "WORKERS_AI",
            model: resolved.model,
            code: "WORKERS_AI_MODEL_5028_UNAVAILABLE",
            cfCode: 5028,
            checkedAt,
            geminiConfigured: hasGemini,
            geminiStatus,
            message: `Model ${resolved.model} was not found in the account's Workers AI catalog.`
          };
        }
        catalogVerified = true;
        if (!env?.AI || typeof env.AI.run !== "function") {
          return {
            ok: true,
            available: true,
            healthy: true,
            catalogVerified: true,
            provider: "WORKERS_AI",
            model: resolved.model,
            code: "AVAILABLE_IN_CATALOG",
            checkedAt,
            geminiConfigured: hasGemini,
            geminiStatus,
            message: `Verified ${resolved.model} in Cloudflare account catalog.`
          };
        }
      }
    } catch (e) {
      return {
        ok: false,
        available: false,
        healthy: false,
        provider: "WORKERS_AI",
        model: resolved.model,
        code: "WORKERS_AI_CATALOG_CHECK_FAILED",
        checkedAt,
        geminiConfigured: hasGemini,
        geminiStatus,
        message: sanitizeAiDiagnostic(e?.message || "Failed to query Workers AI catalog.")
      };
    }
  }

  if (!env?.AI || typeof env.AI.run !== "function") {
    return {
      ok: false,
      available: false,
      healthy: false,
      provider: "WORKERS_AI",
      model: resolved.model,
      code: "WORKERS_AI_NOT_BOUND",
      checkedAt,
      geminiConfigured: hasGemini,
      geminiStatus,
      message: "Cloudflare Workers [ai] binding (env.AI) is not attached."
    };
  }

  // Minimal 1x1 PNG probe via official binding schema for the selected model to catch 5028 / 5000 / timeout errors cleanly
  const probePngB64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const payload = buildWorkersAiProbePayload(resolved.model, probePngB64);
  const timeoutMs = Math.max(50, Number(env?.WORKERS_AI_TIMEOUT_MS) || DEFAULT_WORKERS_AI_TIMEOUT_MS);
  const startedAt = Date.now();
  let timerId = null;
  try {
    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        const err = new Error(`Timed out after ${timeoutMs}ms`);
        err.code = "WORKERS_AI_TIMEOUT";
        err.httpStatus = 504;
        reject(err);
      }, timeoutMs);
    });
    const res = await Promise.race([env.AI.run(resolved.model, payload), timeoutPromise]);
    const latencyMs = Math.max(0, Date.now() - startedAt);
    if (res === null || res === undefined || typeof res === "number" || typeof res === "boolean") {
      const classified = classifyWorkersAiError({ code: "WORKERS_AI_MALFORMED_RESPONSE", message: "Empty or non-object response returned from Workers AI." }, resolved.model);
      return { ok: false, available: false, healthy: false, provider: "WORKERS_AI", latencyMs, checkedAt, geminiConfigured: hasGemini, geminiStatus, ...classified };
    }
    if (res?.success === false || (Array.isArray(res?.errors) && res.errors.length > 0)) {
      const classified = classifyWorkersAiError(res, resolved.model);
      return { ok: false, available: false, healthy: false, provider: "WORKERS_AI", latencyMs, checkedAt, geminiConfigured: hasGemini, geminiStatus, ...classified };
    }
    const rawCandidate = typeof res === "string"
      ? res
      : (res?.result?.answer ??
        res?.answer ??
        res?.result?.response ??
        res?.response ??
        res?.description ??
        res?.caption ??
        res?.result?.caption ??
        null);
    if (rawCandidate === null || rawCandidate === undefined || (typeof rawCandidate === "string" && !rawCandidate.trim())) {
      const classified = classifyWorkersAiError({ code: "WORKERS_AI_MALFORMED_RESPONSE", message: "Health check received an empty answer from Workers AI." }, resolved.model);
      return { ok: false, available: false, healthy: false, provider: "WORKERS_AI", latencyMs, checkedAt, geminiConfigured: hasGemini, geminiStatus, ...classified };
    }
    const sampleResponse = sanitizeAiDiagnostic(
      typeof rawCandidate === "string" ? rawCandidate : JSON.stringify(rawCandidate)
    ).slice(0, 80);
    return {
      ok: true,
      available: true,
      healthy: true,
      catalogVerified,
      provider: "WORKERS_AI",
      model: resolved.model,
      code: "AVAILABLE_VIA_BINDING",
      latencyMs,
      checkedAt,
      sampleResponse,
      geminiConfigured: hasGemini,
      geminiStatus,
      message: `Workers AI connection healthy for ${resolved.model} (${latencyMs} ms).`
    };
  } catch (e) {
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const classified = classifyWorkersAiError(e, resolved.model);
    return { ok: false, available: false, healthy: false, provider: "WORKERS_AI", latencyMs, checkedAt, geminiConfigured: hasGemini, geminiStatus, ...classified };
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}

async function runWorkersAiVision(ai, { bytes, imageInfo, prompt, imgB64, model = DEFAULT_WORKERS_AI_VISION_MODEL, timeoutMs = DEFAULT_WORKERS_AI_TIMEOUT_MS }) {
  const targetModel = cleanStr(model || DEFAULT_WORKERS_AI_VISION_MODEL, 120) || DEFAULT_WORKERS_AI_VISION_MODEL;
  if (DEPRECATED_WORKERS_AI_VISION_MODELS.has(targetModel) || /llava-1\.5-7b-hf/i.test(targetModel)) {
    throw makeClassifiedWorkersAiError(
      classifyWorkersAiError({ code: 5028, httpStatus: 410, message: `Model ${targetModel} is deprecated (5028).` }, targetModel)
    );
  }
  if (!SUPPORTED_WORKERS_AI_VISION_MODELS.includes(targetModel)) {
    throw makeClassifiedWorkersAiError(
      classifyWorkersAiError({
        code: "WORKERS_AI_UNSUPPORTED_MODEL",
        message: `Configured model ${targetModel} is not a supported vision model.`
      }, targetModel)
    );
  }

  const allowedMimes = new Set(["image/png", "image/jpeg", "image/webp"]);
  if (!(bytes instanceof Uint8Array) || bytes.length < MIN_SCREENSHOT_BYTES || !allowedMimes.has(String(imageInfo?.mimeType || "")) || !imgB64 || !/^[A-Za-z0-9+/=]+$/.test(imgB64)) {
    throw makeClassifiedWorkersAiError(
      classifyWorkersAiError({
        code: "WORKERS_AI_INVALID_IMAGE",
        message: "Invalid or corrupted image payload / data URI for Workers AI vision."
      }, targetModel)
    );
  }

  const imageDataUri = `data:${imageInfo.mimeType};base64,${imgB64}`;
  const isMoondream = targetModel.startsWith("@cf/moondream/");
  const payload = isMoondream
    ? {
        task: "query",
        image: imageDataUri,
        question: prompt,
        reasoning: false,
        temperature: 0,
        max_tokens: 1024,
        stream: false
      }
    : {
        messages: [{
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: imageDataUri } }
          ]
        }],
        temperature: 0,
        max_tokens: 1024
      };

  const effectiveTimeoutMs = Math.max(50, Number(timeoutMs) || DEFAULT_WORKERS_AI_TIMEOUT_MS);
  const callModelWithTimeout = async () => {
    let timerId = null;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
          const err = new Error(`Timed out after ${effectiveTimeoutMs}ms`);
          err.code = "WORKERS_AI_TIMEOUT";
          err.httpStatus = 504;
          reject(err);
        }, effectiveTimeoutMs);
      });
      return await Promise.race([ai.run(targetModel, payload), timeoutPromise]);
    } finally {
      if (timerId !== null) clearTimeout(timerId);
    }
  };

  let aiRes;
  try {
    aiRes = await callModelWithTimeout();
  } catch (err) {
    if (!isMoondream && /agree/i.test(String(err?.message || ""))) {
      try {
        await ai.run(targetModel, { prompt: "agree" });
        aiRes = await callModelWithTimeout();
      } catch (retryErr) {
        throw makeClassifiedWorkersAiError(classifyWorkersAiError(retryErr, targetModel));
      }
    } else {
      throw makeClassifiedWorkersAiError(classifyWorkersAiError(err, targetModel));
    }
  }

  if (aiRes === null || aiRes === undefined || typeof aiRes === "number" || typeof aiRes === "boolean") {
    throw makeClassifiedWorkersAiError(
      classifyWorkersAiError({
        code: "WORKERS_AI_MALFORMED_RESPONSE",
        message: "Empty or non-object response returned from Workers AI."
      }, targetModel)
    );
  }

  if (aiRes?.success === false || (Array.isArray(aiRes?.errors) && aiRes.errors.length > 0)) {
    throw makeClassifiedWorkersAiError(classifyWorkersAiError(aiRes, targetModel));
  }

  const rawCandidate = typeof aiRes === "string"
    ? aiRes
    : (aiRes?.result?.answer ??
      aiRes?.answer ??
      aiRes?.result?.response ??
      aiRes?.response ??
      aiRes?.description ??
      aiRes?.caption ??
      aiRes?.result?.caption ??
      null);

  if (rawCandidate === null || rawCandidate === undefined) {
    throw makeClassifiedWorkersAiError(
      classifyWorkersAiError({
        code: "WORKERS_AI_MALFORMED_RESPONSE",
        message: "Response object missing answer/response text from Workers AI."
      }, targetModel)
    );
  }

  if (typeof rawCandidate === "object") {
    if (Object.keys(rawCandidate).length === 0) {
      throw makeClassifiedWorkersAiError(
        classifyWorkersAiError({
          code: "WORKERS_AI_MALFORMED_RESPONSE",
          message: "Empty structured object returned from Workers AI."
        }, targetModel)
      );
    }
    return {
      rawText: String(rawCandidate.rawText || JSON.stringify(rawCandidate)),
      structured: rawCandidate,
      modelUsed: targetModel
    };
  }

  const rawStr = String(rawCandidate).trim();
  if (!rawStr) {
    throw makeClassifiedWorkersAiError(
      classifyWorkersAiError({
        code: "WORKERS_AI_MALFORMED_RESPONSE",
        message: "Empty text answer returned from Workers AI."
      }, targetModel)
    );
  }

  const parsedOut = parseVisionResponseText(rawStr);
  const looksLikeBrokenJson = parsedOut.jsonParseFailed && Object.keys(parsedOut.structured).length === 0;
  const looksLikeHtmlError = /^\s*<(?:!doctype|html|head|body)\b/i.test(rawStr);
  if (looksLikeBrokenJson || looksLikeHtmlError) {
    throw makeClassifiedWorkersAiError(
      classifyWorkersAiError({
        code: "WORKERS_AI_MALFORMED_RESPONSE",
        message: looksLikeHtmlError ? "Unexpected HTML error page returned instead of AI JSON." : "Malformed JSON response returned from Workers AI."
      }, targetModel)
    );
  }

  return {
    rawText: parsedOut.rawText,
    structured: parsedOut.structured,
    modelUsed: targetModel
  };
}

export async function analyzeScreenshotEvidence({ env, order, bytes, imageInfo, clientOcrText, workersAiModel = "" }) {
  let analyzerSource = "NONE";
  let analyzerDiagnostic = "";
  let analyzerError = null;
  let modelUsed = "";
  let rawText = "";
  let structured = {};
  const forensics = analyzeImageForensics(bytes, imageInfo);
  const expectedUpi = cleanStr(order?.recipient_upi || "", 120);
  const expectedAmount = Number(order?.expected_amount || order?.amount || 0);
  const expectedRemark = cleanStr(order?.unique_remark || "", 80);

  if (typeof env?.SCREENSHOT_ANALYZER === "function") {
    analyzerSource = "CUSTOM_ANALYZER";
    const res = await env.SCREENSHOT_ANALYZER({ bytes, imageInfo, order, forensics });
    if (typeof res === "string") {
      rawText = res;
    } else if (res && typeof res === "object") {
      rawText = String(res.rawText || res.text || "");
      structured = res;
    }
  } else {
    const geminiApiKey = cleanStr(env?.GEMINI_API_KEY || "", 300);
    const hasWorkersAi = Boolean(env?.AI && typeof env.AI.run === "function");
    const resolvedWorkers = resolveWorkersAiVisionModel(env, workersAiModel);
    const prompt = [
      "Analyze this UPI payment screenshot strictly for OCR extraction and authenticity verification.",
      `Expected receiver UPI ID is ${expectedUpi || "UNKNOWN"}; expected order amount is ${order.currency} ${expectedAmount}${expectedRemark ? `; expected unique payment remark is ${expectedRemark}` : ""}.`,
      "Inspect and extract:",
      "- status: SUCCESS, FAILED, PENDING, or UNKNOWN",
      "- amount: numeric payment amount paid (or 0 if unreadable/unrelated)",
      "- transactionId: UPI Transaction ID",
      "- utr: 12-digit UTR / bank reference number",
      "- txnRef: primary UPI Transaction ID or UTR reference number",
      "- paymentRemark: UPI payment remark, note, message, or ULORDER code when visible",
      "- paymentApp: UPI app name (PhonePe, Google Pay, Paytm, BHIM, etc.)",
      "- paymentDate and paymentTime: exact transaction date and time when visible",
      "- payerName, payerInfo, receiverUpi, receiverName",
      "- assessment: GENUINE, SUSPICIOUS, INCOMPLETE, UNREADABLE, UNRELATED, or FORGED",
      "- genuine (boolean), suspicious (boolean), incomplete (boolean), unreadable (boolean), unrelated (boolean)",
      "- aiGenerated, edited, fontAnomaly, misalignedText, blurry (booleans), confidence (0-100), indicators (array of short reasons), rawText (verbatim text).",
      "Return ONLY valid JSON with keys: {status, amount, receiverUpi, receiverName, payerName, payerInfo, transactionId, utr, txnRef, paymentRemark, paymentApp, paymentDate, paymentTime, assessment, genuine, suspicious, incomplete, unreadable, unrelated, confidence, aiGenerated, edited, fontAnomaly, misalignedText, blurry, indicators, rawText}."
    ].join("\n");
    const imgB64 = (geminiApiKey || hasWorkersAi) ? bytesToBase64(bytes) : "";

    if (hasWorkersAi) {
      const timeoutMs = Number(env?.WORKERS_AI_TIMEOUT_MS) || DEFAULT_WORKERS_AI_TIMEOUT_MS;
      const targetWorkersModel = resolvedWorkers.isSupported && !resolvedWorkers.isDeprecated
        ? resolvedWorkers.effectiveModel
        : resolvedWorkers.model;
      try {
        const workersOut = await runWorkersAiVision(env.AI, {
          bytes,
          imageInfo,
          prompt,
          imgB64,
          model: targetWorkersModel,
          timeoutMs
        });
        analyzerSource = "WORKERS_AI";
        modelUsed = workersOut.modelUsed || targetWorkersModel;
        analyzerDiagnostic = "";
        analyzerError = null;
        rawText = workersOut.rawText;
        structured = workersOut.structured;
      } catch (e) {
        const classified = e?.classified || classifyWorkersAiError(e, targetWorkersModel);
        analyzerError = classified;
        analyzerSource = "WORKERS_AI_ERROR";
        modelUsed = targetWorkersModel;
        analyzerDiagnostic = sanitizeAiDiagnostic(classified.message);
        rawText = "";
        structured = {};
      }
    } else if (geminiApiKey) {
      const configuredModel = cleanStr(env?.GEMINI_VISION_MODEL || "", 80);
      const interactionModel = configuredModel || "gemini-helium";
      try {
        analyzerSource = "GEMINI_VISION";
        const resp = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiApiKey,
            "User-Agent": "aistudio-build"
          },
          body: JSON.stringify({
            model: interactionModel,
            input: [
              { type: "image", mime_type: imageInfo.mimeType, data: imgB64 },
              { type: "text", text: prompt }
            ],
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: GEMINI_RECEIPT_SCHEMA
            }
          })
        });
        if (resp.ok) {
          const gData = await resp.json().catch(() => null);
          const parsedOut = parseVisionResponseText(extractInteractionText(gData));
          rawText = parsedOut.rawText;
          structured = parsedOut.structured;
          modelUsed = interactionModel;
        } else {
          analyzerDiagnostic = `INTERACTIONS_HTTP_${resp.status}`;
        }
      } catch (e) {
        analyzerDiagnostic = sanitizeAiDiagnostic(e?.message || "INTERACTIONS_NETWORK_ERROR");
      }

      if (!rawText) {
        const candidateModels = [...new Set(
          configuredModel && configuredModel !== "gemini-helium"
            ? [configuredModel, "gemini-2.5-flash", "gemini-2.0-flash"]
            : ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"]
        )];
        for (const candModel of candidateModels) {
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candModel)}:generateContent`;
            const makeGcBody = (withSchema) => JSON.stringify({
              contents: [{
                role: "user",
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: imageInfo.mimeType, data: imgB64 } }
                ]
              }],
              generationConfig: withSchema
                ? { temperature: 0, responseMimeType: "application/json", responseSchema: GEMINI_RECEIPT_SCHEMA }
                : { temperature: 0, responseMimeType: "application/json" }
            });
            let gcResp = await fetch(url, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": geminiApiKey,
                "User-Agent": "aistudio-build"
              },
              body: makeGcBody(true)
            });
            if (gcResp.status === 400) {
              gcResp = await fetch(url, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-goog-api-key": geminiApiKey,
                  "User-Agent": "aistudio-build"
                },
                body: makeGcBody(false)
              });
            }
            if (gcResp.ok) {
              const gcData = await gcResp.json().catch(() => null);
              const parsedOut = parseVisionResponseText(extractInteractionText(gcData));
              if (parsedOut.rawText || Object.keys(parsedOut.structured).length > 0) {
                rawText = parsedOut.rawText;
                structured = parsedOut.structured;
                analyzerSource = "GEMINI_VISION";
                modelUsed = candModel;
                analyzerDiagnostic = "";
                break;
              }
            } else {
              analyzerDiagnostic = sanitizeAiDiagnostic(`${analyzerDiagnostic ? analyzerDiagnostic + "_" : ""}GC_${candModel}_${gcResp.status}`);
            }
          } catch (e) {
            analyzerDiagnostic = sanitizeAiDiagnostic(e?.message || "GEMINI_NETWORK_ERROR");
          }
        }
        if (!rawText) {
          analyzerSource = "GEMINI_VISION_ERROR";
        }
      }
    }

    if (analyzerSource === "NONE" && !analyzerDiagnostic) {
      analyzerDiagnostic = "NO_VISION_PROVIDER_CONFIGURED";
    }
  }

  const aiExplicitlyFailed = analyzerSource.endsWith("_ERROR");
  if (!rawText && !aiExplicitlyFailed && env?.ALLOW_PNG_TEXT_CHUNKS === "true" && imageInfo.mimeType === "image/png") {
    const chunkText = extractPngTextChunks(bytes);
    if (chunkText) {
      analyzerSource = "PNG_TEXT_CHUNK";
      analyzerDiagnostic = "";
      analyzerError = null;
      rawText = chunkText;
    }
  }

  if (!rawText && !aiExplicitlyFailed && clientOcrText) {
    analyzerSource = "CLIENT_OCR";
    analyzerDiagnostic = "";
    analyzerError = null;
    rawText = String(clientOcrText);
  }

  const parsed = parseUpiReceiptText(rawText, structured, order.id, expectedUpi);
  return { analyzerSource, analyzerDiagnostic, analyzerError, modelUsed, parsed, forensics };
}

export function evaluateVerificationChecks({
  order,
  parsed,
  forensics,
  nowMs,
  analyzerSource = "",
  analyzerDiagnostic = "",
  modelUsed = "",
  confidenceThreshold = DEFAULT_AI_CONFIDENCE_THRESHOLD,
  pastToleranceSec = DEFAULT_TIME_TOLERANCE_SEC
}) {
  const reasons = [];
  let hardRejection = false;
  let manipulationScore = forensics?.manipulationScore || 0;
  const manipIndicators = [
    ...(forensics?.editingIndicators || []),
    ...(forensics?.aiIndicators || []),
    ...(parsed?.notes || [])
  ];

  if (parsed.aiGenerated) {
    manipulationScore = Math.max(manipulationScore, 90);
    manipIndicators.push("AI-generated payment template indicators detected.");
    hardRejection = true;
  }
  if (parsed.edited || parsed.fontAnomaly || parsed.misalignedText || parsed.compressionAnomaly || parsed.clonedRegion) {
    manipulationScore = Math.max(manipulationScore, 75);
    if (parsed.fontAnomaly) manipIndicators.push("Inconsistent font glyphs detected across transaction fields.");
    if (parsed.misalignedText) manipIndicators.push("Misaligned text baseline or reconstructed template geometry.");
    if (parsed.compressionAnomaly) manipIndicators.push("Local compression / splicing anomaly detected.");
    if (parsed.clonedRegion) manipIndicators.push("Cloned pixel region detected.");
    if (parsed.edited && !parsed.fontAnomaly && !parsed.misalignedText) manipIndicators.push("Suspicious visual image editing detected.");
    hardRejection = true;
  }

  if (manipulationScore >= 50) {
    hardRejection = true;
    reasons.push(...(manipIndicators.length ? manipIndicators : ["Image manipulation or synthetic screenshot indicators detected."]));
  }

  if (parsed.unrelated) {
    hardRejection = true;
    manipIndicators.push("Uploaded image is unrelated to a UPI payment transaction receipt.");
    reasons.push("Uploaded image does not appear to be a valid UPI payment receipt screenshot.");
  }

  // Unreadable / blurry / AI error / missing OCR extraction (without manipulation or unrelated flags) -> REVIEW REQUIRED
  if (!hardRejection && !parsed.rawText && (!parsed.status || parsed.status === "UNKNOWN") && !parsed.txnRef && !Number.isFinite(parsed.detectedAmount)) {
    const unavailableReason = analyzerDiagnostic === "NO_VISION_PROVIDER_CONFIGURED" || analyzerSource === "NONE"
      ? "Automatic AI screenshot verification is currently unavailable because the server AI vision service is not active. Your screenshot has been saved and queued for manual review."
      : analyzerSource.endsWith("_ERROR")
        ? `Automatic AI vision check encountered a service error (${analyzerDiagnostic || analyzerSource}). Your screenshot has been saved and queued for manual review.`
        : "Screenshot details could not be automatically extracted (blurry, unreadable, or OCR unavailable). Queued for Main Admin manual verification.";
    return {
      approved: false,
      hardRejection: false,
      resultCode: "REVIEW REQUIRED",
      verificationConfidence: 15,
      manipulationScore,
      timestampComparison: { consistent: false, note: "Unreadable screenshot timestamp" },
      aiAnalysis: { analyzerSource, analyzerDiagnostic, modelUsed, forensics, manipIndicators, extracted: parsed },
      reasons: [unavailableReason]
    };
  }

  if (parsed.unreadable || parsed.incomplete) {
    reasons.push("Screenshot payment details are incomplete, blurry, or partially unreadable. Queued for manual admin review.");
  }
  if (parsed.suspicious && !hardRejection) {
    reasons.push("AI vision marked this screenshot as suspicious or unconfirmed. Manual admin verification required.");
  }

  // 1. Payment status
  if (!parsed.status || !["SUCCESS", "SUCCESSFUL", "COMPLETED", "PAID"].includes(parsed.status)) {
    if (["FAILED", "DECLINED", "REJECTED", "CANCELLED", "CANCELED", "UNSUCCESSFUL"].includes(parsed.status)) {
      hardRejection = true;
      reasons.push(`Payment status shows ${parsed.status} instead of Success/Completed.`);
    } else {
      reasons.push(`Payment status uncertain or non-final (detected: ${parsed.status || "MISSING"}).`);
    }
  }

  // 2. Amount check (exact package amount equality)
  const expectedAmount = Number(order?.expected_amount || order?.amount || 0);
  const exactMatch = parsed.amountCandidates.some(v => Math.abs(v - expectedAmount) <= 0.01);
  if (!Number.isFinite(parsed.detectedAmount) || !exactMatch) {
    if (Number.isFinite(parsed.detectedAmount)) hardRejection = true;
    reasons.push(`Amount mismatch: expected ${order.currency} ${expectedAmount}, detected ${Number.isFinite(parsed.detectedAmount) ? parsed.detectedAmount : "NONE"}.`);
  }

  // 3. Receiver UPI / recipient details check
  const expectedUpi = cleanStr(order?.recipient_upi || "", 120);
  if (!expectedUpi) {
    reasons.push("Expected receiver UPI ID is missing from order configuration.");
  } else {
    const ownerLower = expectedUpi.toLowerCase();
    const ownerLocal = ownerLower.split("@")[0].replace(/[^a-z0-9]/gi, "");
    const ownerTail = ownerLocal.slice(-4);
    const expectedReceiverName = cleanStr(order?.recipient_name || "", 120).toLowerCase();
    const conflictingUpi = parsed.receiverUpi && parsed.receiverUpi !== ownerLower;
    if (conflictingUpi) {
      hardRejection = true;
      reasons.push(`Receiver UPI mismatch: expected ${expectedUpi}, detected ${parsed.receiverUpi}.`);
    } else if (!parsed.receiverUpi) {
      const recCorpus = `${parsed.receiverName || ""} ${parsed.rawText || ""}`.toLowerCase();
      const hasExpectedRecipientCue = (expectedReceiverName && expectedReceiverName.length >= 3 && recCorpus.includes(expectedReceiverName))
        || (ownerLocal.length >= 4 && recCorpus.includes(ownerLocal))
        || (ownerTail.length === 4 && new RegExp(`(?:x{2,}|\\*{2,}|•{2,})${ownerTail}\\b`, "i").test(recCorpus));
      if (!hasExpectedRecipientCue) {
        reasons.push(`Receiver UPI ID / recipient details could not be verified on screenshot (expected ${expectedUpi}).`);
      }
    }
  }

  // 4. Unique Order Remark check (when present on order)
  const expectedRemarkNorm = normalizeRemark(order?.unique_remark || "");
  if (expectedRemarkNorm) {
    const parsedRemarkNorm = normalizeRemark(parsed.paymentRemark || "");
    const rawNorm = normalizeRemark(parsed.rawText || "");
    const remarkFoundInRaw = rawNorm.includes(expectedRemarkNorm);
    const otherRemarkMatch = `${parsed.paymentRemark || ""} ${parsed.rawText || ""}`.toUpperCase().match(/\bULORDER[-_ ]?[A-Z0-9]{4,20}\b/);
    const otherRemarkNorm = otherRemarkMatch ? normalizeRemark(otherRemarkMatch[0]) : "";
    if (otherRemarkNorm && otherRemarkNorm !== expectedRemarkNorm) {
      hardRejection = true;
      reasons.push(`Payment remark mismatch: expected ${order.unique_remark}, detected ${otherRemarkMatch[0]}.`);
    } else if (parsedRemarkNorm && parsedRemarkNorm !== expectedRemarkNorm && !remarkFoundInRaw) {
      if (parsedRemarkNorm.startsWith("ULORDER")) {
        hardRejection = true;
        reasons.push(`Payment remark mismatch: expected ${order.unique_remark}, detected ${parsed.paymentRemark}.`);
      } else {
        reasons.push(`Payment remark (${parsed.paymentRemark}) does not match expected order remark (${order.unique_remark}). Manual review required.`);
      }
    } else if (!parsedRemarkNorm && !remarkFoundInRaw) {
      // Many UPI apps omit the tn= note/remark on shareable payment confirmation screens;
      // only reject/flag if a DIFFERENT remark was detected on the screenshot.
      parsed.remarkMatched = false;
    } else {
      parsed.remarkMatched = true;
    }
  }

  // 5. Transaction ID / UTR check
  if (!parsed.txnRef || parsed.txnRef.length < 8 || parsed.txnRef === order.id) {
    reasons.push("Missing or unclear UPI Transaction ID / UTR (requires >= 8 alphanumeric characters).");
  }

  // 5. Timestamp consistency check (old screenshot / future manipulated timestamp)
  const createdMs = Date.parse(order.created_at);
  const expiresMs = Date.parse(order.expires_at || "") || (createdMs + ORDER_WINDOW_MS);
  const pastTolMs = Math.max(30, Number(pastToleranceSec) || DEFAULT_TIME_TOLERANCE_SEC) * 1000;
  const futureTolMs = 120 * 1000;
  let timestampComparison = {
    orderCreatedAt: order.created_at,
    orderExpiresAt: new Date(expiresMs).toISOString(),
    paymentTimestamp: parsed.parsedTime?.iso || "",
    deltaSeconds: null,
    tolerancePastSeconds: Math.round(pastTolMs / 1000),
    consistent: false,
    note: "Timestamp missing"
  };

  if (!parsed.parsedTime) {
    reasons.push("Missing or unreadable payment date/time on screenshot.");
  } else {
    const windowMin = createdMs - pastTolMs;
    const windowMax = Math.max(expiresMs, nowMs) + futureTolMs;
    const fitsPrimary = parsed.parsedTime.ms >= windowMin && parsed.parsedTime.ms <= windowMax;
    const fitsIst = Number.isFinite(parsed.parsedTime.altIstMs) &&
      parsed.parsedTime.altIstMs >= windowMin &&
      parsed.parsedTime.altIstMs <= windowMax;
    const effectiveMs = fitsIst && !fitsPrimary ? parsed.parsedTime.altIstMs : parsed.parsedTime.ms;
    const deltaSec = Math.round((effectiveMs - createdMs) / 1000);
    timestampComparison.deltaSeconds = deltaSec;
    timestampComparison.consistent = fitsPrimary || fitsIst;

    if (!timestampComparison.consistent) {
      hardRejection = true;
      timestampComparison.note = effectiveMs < windowMin
        ? `Transaction appears older than payment order (${Math.abs(deltaSec)}s before order creation)`
        : "Transaction timestamp is in the future or manipulated";
      reasons.push(`${timestampComparison.note} (${parsed.parsedTime.iso}).`);
    } else {
      timestampComparison.note = "Consistent with order window (Note: timestamp consistency alone does not confirm settlement)";
    }
  }

  // 6. Confidence & uncertainty check
  let confidence = parsed.ocrConfidence || 0;
  if (hardRejection) {
    confidence = Math.max(5, Math.min(confidence || 40, 100 - manipulationScore));
  } else if (reasons.length === 0) {
    confidence = Math.max(confidence, 88) - Math.min(30, manipulationScore);
  } else {
    confidence = Math.min(confidence || 55, 65);
  }

  if (parsed.uncertain || (!hardRejection && confidence < confidenceThreshold)) {
    if (!reasons.length) {
      reasons.push(`AI verification confidence (${confidence}%) below configured threshold (${confidenceThreshold}%).`);
    }
  }

  if (reasons.length === 0 && !hardRejection && !parsed.uncertain && confidence >= confidenceThreshold) {
    return {
      approved: true,
      hardRejection: false,
      resultCode: "SCREENSHOT_MATCHED",
      verificationConfidence: Math.round(confidence),
      manipulationScore,
      timestampComparison,
      aiAnalysis: { analyzerSource, analyzerDiagnostic, modelUsed, forensics, manipIndicators, extracted: parsed, confidence: Math.round(confidence) },
      reasons: [
        `Screenshot fields matched (${Math.round(confidence)}% confidence; Status, Amount, Receiver UPI, Unique Remark, UTR, Timestamp & Forensics). Awaiting verified provider confirmation or Main Admin approval before key issuance.`
      ]
    };
  }

  return {
    approved: false,
    hardRejection,
    resultCode: hardRejection ? "REJECTED" : "REVIEW REQUIRED",
    verificationConfidence: Math.round(confidence),
    manipulationScore,
    timestampComparison,
    aiAnalysis: { analyzerSource, analyzerDiagnostic, modelUsed, forensics, manipIndicators, extracted: parsed, confidence: Math.round(confidence) },
    reasons
  };
}

export function inspectApkBytes(bytes, fileName = "", mimeType = "") {
  if (!(bytes instanceof Uint8Array)) {
    throw new Error("Invalid APK binary payload");
  }
  const lowerName = String(fileName || "").toLowerCase().trim();
  if (!lowerName.endsWith(".apk")) {
    throw new Error("Invalid file extension: only .apk files are permitted");
  }
  const cleanMime = String(mimeType || "").toLowerCase().trim();
  const allowedMimes = new Set([
    "",
    "application/vnd.android.package-archive",
    "application/octet-stream",
    "application/zip",
    "application/x-zip-compressed"
  ]);
  if (!allowedMimes.has(cleanMime)) {
    throw new Error(`Unsupported MIME type for APK upload: ${cleanMime}`);
  }
  if (bytes.length < 64) {
    throw new Error("APK file is too small or empty");
  }
  if (bytes.length > MAX_APK_BYTES) {
    throw new Error(`APK file exceeds ${Math.round(MAX_APK_BYTES / (1024 * 1024))} MB limit`);
  }
  // Standard ZIP / APK magic header PK\x03\x04
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4B || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    throw new Error("Invalid APK binary signature (expected ZIP/APK PK header)");
  }
  // Verify AndroidManifest.xml entry appears in the APK archive entries
  const manifestBytes = new TextEncoder().encode("AndroidManifest.xml");
  let hasManifest = false;
  outer: for (let i = 0; i <= bytes.length - manifestBytes.length; i++) {
    if (bytes[i] !== manifestBytes[0]) continue;
    for (let j = 1; j < manifestBytes.length; j++) {
      if (bytes[i + j] !== manifestBytes[j]) continue outer;
    }
    hasManifest = true;
    break;
  }
  if (!hasManifest) {
    throw new Error("Invalid APK archive: missing AndroidManifest.xml entry");
  }
  return {
    fileName: cleanStr(fileName.replace(/[^A-Za-z0-9._-]/g, "_"), 120),
    mimeType: "application/vnd.android.package-archive",
    fileSize: bytes.length
  };
}

export const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  "html", "htm", "xhtml", "svg", "svgz", "js", "mjs", "cjs", "jsx", "tsx",
  "exe", "msi", "bat", "cmd", "ps1", "sh", "bash", "php", "phtml", "asp",
  "aspx", "jsp", "vbs", "vbe", "wsf", "wsh", "scr", "cpl", "dll", "sys", "com"
]);

const EXT_METADATA_MAP = {
  apk: { category: "APK", mime: "application/vnd.android.package-archive" },
  aab: { category: "APK", mime: "application/octet-stream" },
  xapk: { category: "APK", mime: "application/octet-stream" },
  apks: { category: "APK", mime: "application/octet-stream" },
  png: { category: "IMAGE", mime: "image/png" },
  jpg: { category: "IMAGE", mime: "image/jpeg" },
  jpeg: { category: "IMAGE", mime: "image/jpeg" },
  webp: { category: "IMAGE", mime: "image/webp" },
  gif: { category: "IMAGE", mime: "image/gif" },
  mp4: { category: "VIDEO", mime: "video/mp4" },
  webm: { category: "VIDEO", mime: "video/webm" },
  mov: { category: "VIDEO", mime: "video/quicktime" },
  mkv: { category: "VIDEO", mime: "video/x-matroska" },
  avi: { category: "VIDEO", mime: "video/x-msvideo" },
  pdf: { category: "DOCUMENT", mime: "application/pdf" },
  txt: { category: "DOCUMENT", mime: "text/plain; charset=utf-8" },
  md: { category: "DOCUMENT", mime: "text/plain; charset=utf-8" },
  csv: { category: "DOCUMENT", mime: "text/csv; charset=utf-8" },
  json: { category: "DOCUMENT", mime: "application/json" },
  doc: { category: "DOCUMENT", mime: "application/msword" },
  docx: { category: "DOCUMENT", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  zip: { category: "ARCHIVE", mime: "application/zip" },
  tar: { category: "ARCHIVE", mime: "application/x-tar" },
  gz: { category: "ARCHIVE", mime: "application/gzip" },
  "7z": { category: "ARCHIVE", mime: "application/x-7z-compressed" },
  rar: { category: "ARCHIVE", mime: "application/vnd.rar" }
};

export function inspectAppUploadFile(bytes, fileName = "", providedMime = "") {
  if (!(bytes instanceof Uint8Array)) {
    throw new Error("Invalid file binary payload");
  }
  const safeName = cleanStr(String(fileName || "").trim().replace(/[^A-Za-z0-9._-]/g, "_"), 120);
  if (!safeName || !safeName.includes(".")) {
    throw new Error("Uploaded file must have a valid file name and extension");
  }
  if (bytes.length < 1) {
    throw new Error("Uploaded file is empty");
  }
  if (bytes.length > MAX_APK_BYTES) {
    throw new Error(`Uploaded file exceeds ${Math.round(MAX_APK_BYTES / (1024 * 1024))} MB storage limit`);
  }

  const ext = safeName.split(".").pop().toLowerCase();
  if (BLOCKED_UPLOAD_EXTENSIONS.has(ext)) {
    throw new Error(`File type .${ext} is blocked for security reasons`);
  }

  // Strict binary verification for known critical formats
  if (ext === "apk") {
    const apkInfo = inspectApkBytes(bytes, safeName, providedMime);
    return {
      fileName: apkInfo.fileName,
      mimeType: apkInfo.mimeType,
      fileType: "APK (.apk)",
      fileCategory: "APK",
      fileExtension: "apk",
      fileSize: bytes.length
    };
  }

  if (ext === "png") {
    if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4E || bytes[3] !== 0x47) {
      throw new Error("Invalid PNG binary signature");
    }
  } else if (ext === "jpg" || ext === "jpeg") {
    if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8 || bytes[2] !== 0xFF) {
      throw new Error("Invalid JPEG binary signature");
    }
  } else if (ext === "webp") {
    if (bytes.length < 12 || bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46 ||
        bytes[8] !== 0x57 || bytes[9] !== 0x45 || bytes[10] !== 0x42 || bytes[11] !== 0x50) {
      throw new Error("Invalid WebP binary signature");
    }
  } else if (ext === "pdf") {
    if (bytes.length < 5 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46 || bytes[4] !== 0x2D) {
      throw new Error("Invalid PDF binary signature (expected %PDF-)");
    }
  } else if (ext === "zip" || ext === "xapk" || ext === "aab" || ext === "apks") {
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4B || (bytes[2] !== 0x03 && bytes[2] !== 0x05)) {
      throw new Error(`Invalid .${ext} archive signature (expected PK header)`);
    }
  }

  const meta = EXT_METADATA_MAP[ext];
  const cleanMime = cleanStr(String(providedMime || "").toLowerCase(), 120);
  if (cleanMime.includes("html") || cleanMime.includes("svg") || cleanMime.includes("javascript")) {
    throw new Error(`Unsafe MIME type rejected: ${cleanMime}`);
  }

  const resolvedMime = meta?.mime || (cleanMime && cleanMime !== "application/octet-stream" ? cleanMime : "application/octet-stream");
  const category = meta?.category || "OTHER";
  return {
    fileName: safeName,
    mimeType: resolvedMime,
    fileType: `${category} (.${ext})`,
    fileCategory: category,
    fileExtension: ext,
    fileSize: bytes.length
  };
}

