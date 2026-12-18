export const OWNER_UPI_ID = "9339310095@ybl";
export const MAX_SCREENSHOT_BYTES = 1536 * 1024; // 1.5 MB full resolution
export const MIN_SCREENSHOT_BYTES = 32;
export const MIN_SCREENSHOT_DIM = 150;
export const MAX_SCREENSHOT_DIM = 6000;
export const ORDER_WINDOW_MS = 10 * 60 * 1000; // 10 min configurable window
export const DEFAULT_TIME_TOLERANCE_SEC = 120; // 2 min past clock skew tolerance
export const DEFAULT_AI_CONFIDENCE_THRESHOLD = 75;
export const MAX_APK_BYTES = 25 * 1024 * 1024; // 25 MB per APK upload
export const APK_CHUNK_BYTES = 450 * 1024; // 450 KB raw chunk (~600 KB base64) for D1

const EDITING_TOOLS_REGEX = /\b(adobe\s*photoshop|photoshop|gimp|canva|picsart|pixlr|snapseed|lightroom|fotor|remini|affinity\s*photo|coreldraw|mspaint|paint\.net|illustrator|pixelmator)\b/i;
const AI_GEN_REGEX = /\b(stable\s*diffusion|midjourney|dall[\s\-]?e|comfyui|automatic1111|firefly|nightcafe|novelai|generated\s+by\s+ai|ai[\s\-]?generated|synthetic\s+image|c2pa|dreamstudio|leonardo\.ai)\b/i;

export const cleanStr = (v, max = 500) => String(v ?? "").trim().slice(0, max);

export async function sha256Bytes(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)]
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");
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

  const isoMatch = combined.match(/\b(20\d{2}-\d{2}-\d{2})[T\s](\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/i);
  if (isoMatch) {
    const candidate = isoMatch[0].includes("T") ? isoMatch[0] : `${isoMatch[1]}T${isoMatch[2]}${/(?:Z|[+-]\d)/i.test(isoMatch[2]) ? "" : "Z"}`;
    const ms = Date.parse(candidate);
    if (Number.isFinite(ms)) {
      return { ms, iso: new Date(ms).toISOString(), dateLabel: isoMatch[1], timeLabel: isoMatch[2] };
    }
  }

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

export function parseUpiReceiptText(rawText, structured = {}, orderId = "") {
  const text = String(rawText || "");

  let status = cleanStr(structured.status || "", 40).toUpperCase();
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
  const receiverUpi = cleanStr(structured.receiverUpi || structured.receiver || "", 120).toLowerCase()
    || (normalizedUpis.includes(OWNER_UPI_ID.toLowerCase()) ? OWNER_UPI_ID.toLowerCase() : (normalizedUpis[0] || ""));

  const payerInfo = cleanStr(structured.payerInfo || structured.payer || "", 160);

  let txnRef = cleanStr(structured.txnRef || structured.upiTxnRef || structured.utr || structured.transactionId || "", 80);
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
    cleanStr(structured.paymentDate || "", 60),
    cleanStr(structured.paymentTime || "", 40),
    cleanStr(structured.paymentTimestamp || "", 80)
  );

  const aiGenerated = Boolean(structured.aiGenerated) || AI_GEN_REGEX.test(text);
  const edited = Boolean(structured.edited || structured.manipulated) || Boolean(structured.fontAnomaly) || Boolean(structured.misalignedText);
  const uncertain = Boolean(structured.blurry || structured.uncertain);
  const ocrConfidence = Number.isFinite(Number(structured.confidence))
    ? Math.max(0, Math.min(100, Number(structured.confidence)))
    : (status === "SUCCESS" && txnRef && Number.isFinite(detectedAmount) ? 92 : 0);

  return {
    status,
    detectedAmount,
    amountCandidates,
    receiverUpi,
    normalizedUpis,
    payerInfo,
    txnRef,
    parsedTime,
    aiGenerated,
    edited,
    fontAnomaly: Boolean(structured.fontAnomaly),
    misalignedText: Boolean(structured.misalignedText),
    compressionAnomaly: Boolean(structured.compressionAnomaly),
    clonedRegion: Boolean(structured.clonedRegion),
    uncertain,
    ocrConfidence,
    notes: Array.isArray(structured.indicators) ? structured.indicators.map(String) : [],
    rawText: cleanStr(text, 4000)
  };
}

export async function analyzeScreenshotEvidence({ env, order, bytes, imageInfo, clientOcrText }) {
  let analyzerSource = "NONE";
  let rawText = "";
  let structured = {};
  const forensics = analyzeImageForensics(bytes, imageInfo);

  if (typeof env?.SCREENSHOT_ANALYZER === "function") {
    analyzerSource = "CUSTOM_ANALYZER";
    const res = await env.SCREENSHOT_ANALYZER({ bytes, imageInfo, order, forensics });
    if (typeof res === "string") {
      rawText = res;
    } else if (res && typeof res === "object") {
      rawText = String(res.rawText || res.text || "");
      structured = res;
    }
  } else if (env?.GEMINI_API_KEY) {
    try {
      analyzerSource = "GEMINI_VISION";
      const model = cleanStr(env.GEMINI_VISION_MODEL || "gemini-2.5-flash", 80);
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
      const prompt = [
        "Analyze this UPI payment screenshot strictly for OCR extraction and authenticity forensics.",
        `Expected receiver UPI ID is ${OWNER_UPI_ID}; expected order amount is ${order.currency} ${order.amount}.`,
        "Return ONLY valid JSON with these exact keys:",
        '{"status":"SUCCESS|FAILED|PENDING|UNKNOWN","amount":number_or_null,"receiverUpi":"string","payerInfo":"string","txnRef":"string","paymentDate":"string","paymentTime":"string","confidence":0_to_100,"aiGenerated":boolean,"edited":boolean,"fontAnomaly":boolean,"misalignedText":boolean,"blurry":boolean,"indicators":["string"],"rawText":"verbatim OCR text"}',
        "Flag aiGenerated, edited, fontAnomaly, misalignedText, or blurry truthfully if pixels look forged, blurry, or reconstructed."
      ].join("\n");
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { text: prompt },
              { inline_data: { mime_type: imageInfo.mimeType, data: bytesToBase64(bytes) } }
            ]
          }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json"
          }
        })
      });
      if (resp.ok) {
        const gData = await resp.json();
        const responseText = String(
          (gData?.candidates?.[0]?.content?.parts || []).map(p => p?.text || "").join("\n")
        );
        rawText = responseText;
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          structured = JSON.parse(jsonMatch[0]);
          if (structured.rawText) rawText = String(structured.rawText);
        }
      } else {
        analyzerSource = "GEMINI_VISION_HTTP_ERROR";
      }
    } catch {
      analyzerSource = "GEMINI_VISION_FALLBACK";
    }
  } else if (env?.AI && typeof env.AI.run === "function") {
    try {
      analyzerSource = "WORKERS_AI";
      const aiRes = await env.AI.run("@cf/meta/llama-3.2-11b-vision-instruct", {
        prompt: "Analyze this UPI payment screenshot strictly for OCR + authenticity forensics. Return ONLY JSON: {status, amount, receiverUpi, payerInfo, txnRef, paymentDate, paymentTime, confidence, aiGenerated, edited, fontAnomaly, misalignedText, blurry, indicators, rawText}.",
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

  if (!rawText && env?.ALLOW_PNG_TEXT_CHUNKS === "true" && imageInfo.mimeType === "image/png") {
    const chunkText = extractPngTextChunks(bytes);
    if (chunkText) {
      analyzerSource = "PNG_TEXT_CHUNK";
      rawText = chunkText;
    }
  }

  if (!rawText && clientOcrText) {
    analyzerSource = "CLIENT_OCR";
    rawText = String(clientOcrText);
  }

  const parsed = parseUpiReceiptText(rawText, structured, order.id);
  return { analyzerSource, parsed, forensics };
}

export function evaluateVerificationChecks({
  order,
  parsed,
  forensics,
  nowMs,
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

  // Unreadable / blurry / missing OCR extraction (without manipulation flags) -> REVIEW REQUIRED
  if (!hardRejection && !parsed.rawText && !parsed.status && !parsed.txnRef && !Number.isFinite(parsed.detectedAmount)) {
    return {
      approved: false,
      hardRejection: false,
      resultCode: "REVIEW REQUIRED",
      verificationConfidence: 15,
      manipulationScore,
      timestampComparison: { consistent: false, note: "Unreadable screenshot timestamp" },
      aiAnalysis: { forensics, manipIndicators, extracted: parsed },
      reasons: ["Screenshot details could not be automatically extracted (blurry, unreadable, or OCR unavailable). Queued for Main Admin manual verification."]
    };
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

  // 2. Amount check
  const expectedAmount = Number(order.amount);
  const exactMatch = parsed.amountCandidates.some(v => Math.abs(v - expectedAmount) <= 0.01);
  if (!Number.isFinite(parsed.detectedAmount) || !exactMatch) {
    if (Number.isFinite(parsed.detectedAmount)) hardRejection = true;
    reasons.push(`Amount mismatch: expected ${order.currency} ${expectedAmount}, detected ${Number.isFinite(parsed.detectedAmount) ? parsed.detectedAmount : "NONE"}.`);
  }

  // 3. Receiver UPI check (when visible on receipt)
  const ownerLower = OWNER_UPI_ID.toLowerCase();
  const conflictingUpi = parsed.receiverUpi && parsed.receiverUpi !== ownerLower;
  if (conflictingUpi) {
    hardRejection = true;
    reasons.push(`Receiver UPI mismatch: expected ${OWNER_UPI_ID}, detected ${parsed.receiverUpi}.`);
  }

  // 4. Transaction ID / UTR check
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

  if (reasons.length === 0 && !hardRejection && confidence >= confidenceThreshold) {
    return {
      approved: true,
      hardRejection: false,
      resultCode: "SCREENSHOT_VERIFIED",
      verificationConfidence: Math.round(confidence),
      manipulationScore,
      timestampComparison,
      aiAnalysis: { forensics, manipIndicators, extracted: parsed, confidence: Math.round(confidence) },
      reasons: [
        `AI screenshot verification passed (${Math.round(confidence)}% confidence; Status, Amount, UTR, Timestamp & Image Forensics). Note: Screenshot verification is not independent bank confirmation.`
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
    aiAnalysis: { forensics, manipIndicators, extracted: parsed, confidence: Math.round(confidence) },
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

