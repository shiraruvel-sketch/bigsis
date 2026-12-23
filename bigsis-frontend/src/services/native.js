/**
 * Bridge to the native Android layer (android/app/src/main/java/com/bigsis/app/BigSisPlugin.kt).
 * In a normal browser every helper is a safe no-op, so the web/PWA version keeps working.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

const BigSis = registerPlugin("BigSis");

export const isNativeApp = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

/** Permission checklist shown in onboarding and settings (4.1). */
export const PERMISSIONS = [
  {
    key: "notificationAccess",
    title: "גישה להתראות",
    why: "ככה אני רואה הודעות חדשות מהאנשים שבחרת — רק מהם, ורק בזמן שההגנה פועלת. כלום לא נשמר.",
    action: "openNotificationAccessSettings",
    required: true,
  },
  {
    key: "overlay",
    title: "הצגה מעל אפליקציות",
    why: "כדי שבועה קטנה תופיע מעל הצ׳אט אם משהו נראה לא בסדר — בלי לחסום כלום.",
    action: "openOverlaySettings",
    required: true,
  },
  {
    key: "postNotifications",
    title: "שליחת התראות",
    why: "בשביל ההתראה השקטה ״ההגנה פעילה״, ואם הבועה לא זמינה — התראה רגילה.",
    action: "requestPostNotifications",
    required: true,
  },
  {
    key: "batteryUnrestricted",
    title: "בלי חיסכון בסוללה",
    why: "שהטלפון לא ״ירדים״ אותי ברקע. כמעט לא משפיע על הסוללה.",
    action: "requestBatteryExemption",
    required: false,
  },
];

export function missingPermissions(status) {
  if (!status?.native) return [];
  return PERMISSIONS.filter((p) => !status[p.key]);
}

async function safe(fn, fallback = null) {
  if (!isNativeApp()) return fallback;
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export const getNativeStatus = () => safe(() => BigSis.getStatus());
export const requestPermission = (action) => safe(() => BigSis[action]());
export const openAppDetails = () => safe(() => BigSis.openAppDetails());
export const syncNativeState = (state) => safe(() => BigSis.syncState({ state }));
export const consumeRiskEvents = () => safe(async () => (await BigSis.consumeRiskEvents()).events || [], []);
export const consumeLaunchRoute = () => safe(async () => (await BigSis.consumeLaunchRoute()).route || null);
export const pickPhoneContact = () => safe(() => BigSis.pickContact());
export const showTestAlert = (level = "high") => safe(() => BigSis.showTestAlert({ level }));
export const clearNativeData = () => safe(() => BigSis.clearAll());

/** Phone-book contacts for the onboarding picker: { granted, contacts: [{ name, phone }] } or null on web. */
export const listPhoneContacts = () => safe(() => BigSis.listPhoneContacts());
/** New unknown senders put on trial in the background, and "add to permanent monitoring" taps in the bubble. */
export const consumeContactEvents = () => safe(async () => (await BigSis.consumeContactEvents()).events || [], []);
/** Flagged messages kept in the native RAM buffer: [{ contactId, at, quote }]. */
export const getIncidentQuotes = () => safe(async () => (await BigSis.getIncidentQuotes()).quotes || [], []);
/** Saves a binary file (base64) in Downloads/BigSis + FileProvider copy; resolves with { location, filePath, mime, filename } or null. */
export const saveNativeFile = (filename, base64, mime) =>
  safe(async () => {
    const res = await BigSis.saveFile({ filename, base64, mime });
    return res?.location ? res : null;
  });

/** Saves a text file on the device; resolves with { location, filePath, mime, filename } or null. */
export const saveNativeTextFile = (filename, text) =>
  safe(async () => {
    const res = await BigSis.saveTextFile({ filename, text });
    return res?.location ? res : null;
  });

/** Immediately opens a saved report file via Android FileProvider + ACTION_VIEW. */
export const openNativeFile = (filePath, mime = "application/pdf") =>
  safe(async () => (await BigSis.openFile({ filePath, mime }))?.status || "missing", "missing");

/** Subscribes to a native event; returns an unsubscribe function. */
export function onNativeEvent(name, handler) {
  if (!isNativeApp()) return () => {};
  const handle = BigSis.addListener(name, handler);
  return () => {
    Promise.resolve(handle).then((h) => h?.remove?.());
  };
}
