import { cleanStr } from "./forensics.js";

export async function sendWhatsAppOtp({ env, toNumber, otpCode }) {
  const accessToken = cleanStr(env?.WHATSAPP_ACCESS_TOKEN, 500);
  const phoneNumberId = cleanStr(env?.WHATSAPP_PHONE_NUMBER_ID, 100);
  const templateName = cleanStr(env?.WHATSAPP_OTP_TEMPLATE_NAME || "subadmin_auth_otp", 80);
  const templateLang = cleanStr(env?.WHATSAPP_TEMPLATE_LANG || "en", 20);

  if (!accessToken || !phoneNumberId) {
    return {
      success: false,
      delivered: false,
      configured: false,
      error: "Meta WhatsApp Cloud API credentials (WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID) are not configured."
    };
  }

  const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
  const payload = {
    messaging_product: "whatsapp",
    to: toNumber.replace(/[^0-9]/g, ""),
    type: "template",
    template: {
      name: templateName,
      language: { code: templateLang },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: otpCode }
          ]
        }
      ]
    }
  };

  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await resp.json();
    if (resp.ok && data?.messages?.[0]?.id) {
      return {
        success: true,
        delivered: true,
        messageId: data.messages[0].id
      };
    } else {
      return {
        success: false,
        delivered: false,
        error: data?.error?.message || `WhatsApp API error HTTP ${resp.status}`
      };
    }
  } catch (e) {
    return {
      success: false,
      delivered: false,
      error: cleanStr(e?.message || "Network request failed", 120)
    };
  }
}
