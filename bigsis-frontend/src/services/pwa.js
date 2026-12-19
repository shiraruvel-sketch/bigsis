import { isNativeApp } from "./native";

/**
 * Registers the service worker (PWA installability + offline shell).
 * Browsers only allow this on https or localhost; on a plain-http LAN address it is skipped
 * silently (see README for Android options). Not needed inside a Capacitor build.
 */
export function registerServiceWorker() {
  if (isNativeApp()) return;
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* PWA features are optional */
    });
  });
}
