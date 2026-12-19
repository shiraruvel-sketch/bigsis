import { isNativeApp } from "./native";

/** Phone / messaging abstraction (tel:, sms:, WhatsApp). Swap for Capacitor App/Browser later. */
export const HOTLINE_105 = "105";
/** Official 105 WhatsApp line: 052-1210105. */
export const HOTLINE_105_WHATSAPP = "972521210105";
export const HOTLINE_105_WHATSAPP_DISPLAY = "052-1210105";
export const HELP_MESSAGE = "היי, אני צריכה עזרה רגע, אפשר להתקשר אליי?";
export const SUPPORT_INVITE_MESSAGE =
  'היי! הוספתי אותך כאיש חירום שלי באפליקציית "האחות הגדולה". אם פעם אשלח לך הודעה שאני צריכה עזרה — תתקשרי אליי';

function normalizePhone(phone) {
  return String(phone || "").replace(/[^\d+]/g, "");
}

function open(url) {
  window.location.href = url;
}

export function callNumber(phone) {
  open(`tel:${normalizePhone(phone)}`);
}

export function call105() {
  callNumber(HOTLINE_105);
}

export function sendSms(phone, message = HELP_MESSAGE) {
  open(`sms:${normalizePhone(phone)}?body=${encodeURIComponent(message)}`);
}

/** Israeli local numbers (05x...) are converted to the international 972 format for wa.me. */
export function openWhatsApp(phone, message = HELP_MESSAGE) {
  let digits = normalizePhone(phone).replace(/^\+/, "");
  if (digits.startsWith("0")) digits = "972" + digits.slice(1);
  const url = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  if (isNativeApp()) open(url);
  else window.open(url, "_blank", "noopener");
}

/** Opens the official 105 WhatsApp chat (no pre-filled text — she decides what to write). */
export function openHotlineWhatsApp() {
  const url = `https://wa.me/${HOTLINE_105_WHATSAPP}`;
  if (isNativeApp()) open(url);
  else window.open(url, "_blank", "noopener");
}
