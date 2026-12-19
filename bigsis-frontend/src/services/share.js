/** Native share sheet (Android / supported browsers); Capacitor Share can replace it later. */
export function canShare() {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

/** Returns true if the share sheet was shown, false if unsupported or cancelled. */
export async function shareText(title, text) {
  if (!canShare()) return false;
  try {
    await navigator.share({ title, text });
    return true;
  } catch {
    return false;
  }
}
