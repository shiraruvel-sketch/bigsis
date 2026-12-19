import { KEYS, loadJSON } from "./storage";

const ENV_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function trimUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

/**
 * The default backend URL. When the app is opened from another device on the LAN
 * (e.g. an Android phone at http://192.168.1.20:5173) "localhost" would point at the phone,
 * so the PC's host name is reused with port 8000.
 */
export function getDefaultApiUrl() {
  try {
    const envUrl = new URL(ENV_URL);
    const host = window.location.hostname;
    const envIsLocal = ["localhost", "127.0.0.1"].includes(envUrl.hostname);
    const pageIsLocal = ["localhost", "127.0.0.1", ""].includes(host);
    if (envIsLocal && !pageIsLocal) {
      return `${envUrl.protocol}//${host}:${envUrl.port || 8000}`;
    }
  } catch {
    /* ignore */
  }
  return trimUrl(ENV_URL);
}

/** User override from Settings wins; otherwise the smart default. */
export function getApiUrl() {
  const custom = trimUrl(loadJSON(KEYS.settings, {})?.apiUrl);
  return custom || getDefaultApiUrl();
}

/** Demo mode answers locally (keyword rules) instead of calling the backend. */
export function isDemoMode() {
  return Boolean(loadJSON(KEYS.settings, {})?.demoMode);
}
