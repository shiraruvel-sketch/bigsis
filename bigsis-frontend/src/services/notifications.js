/**
 * Notification abstraction. On the web it uses the Notification API when the user allowed it;
 * on Android it can later be replaced with Capacitor Local Notifications.
 */
export function notificationsSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}

export async function requestNotificationPermission() {
  if (!notificationsSupported()) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied";
  }
}

/** Shows a calm system notification only when the app is in the background. */
export function notifyRisk(title, body) {
  if (!notificationsSupported() || Notification.permission !== "granted") return false;
  if (!document.hidden) return false;
  try {
    new Notification(title, { body, icon: "/icons/icon-192.png", lang: "he", dir: "rtl", tag: "bigsis-risk" });
    return true;
  } catch {
    return false;
  }
}
