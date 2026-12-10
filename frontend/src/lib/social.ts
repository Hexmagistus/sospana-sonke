/** Official Sospana Sonke social links. Override via env at build time if the channel ever changes. */
export const WHATSAPP_CHANNEL_URL =
  process.env.NEXT_PUBLIC_WHATSAPP_CHANNEL_URL ||
  "https://whatsapp.com/channel/0029VbDRxdBFy72Keo1GCv11";

/** Soso — the Sospana Sonke WhatsApp assistant (the Cloud API bot).
 * NOTE: this defaults to the Meta *test* number, which only replies to the
 * phone numbers verified in the WhatsApp API setup. Once a production WhatsApp
 * number is live, set NEXT_PUBLIC_SOSO_WHATSAPP_NUMBER (digits only, incl.
 * country code, no "+") so the public button reaches everyone. */
export const SOSO_WHATSAPP_NUMBER =
  process.env.NEXT_PUBLIC_SOSO_WHATSAPP_NUMBER || "15556295761";
export const SOSO_WHATSAPP_URL = `https://wa.me/${SOSO_WHATSAPP_NUMBER}?text=${encodeURIComponent(
  "hi"
)}`;
