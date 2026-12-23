import { isNativeApp, openNativeFile, saveNativeFile, saveNativeTextFile } from "./native";

/**
 * Saves files on this device only and returns a handle with an immediate `open()` helper:
 * - Android app: saves to Downloads/BigSis + FileProvider copy; `open()` launches ACTION_VIEW.
 * - Browser/Web: triggers a normal download and keeps the Blob URL alive long enough for the
 *   immediate "פתחי דוח" banner to open it in a new tab.
 */
function browserDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return {
    location: "תיקיית ההורדות",
    filename,
    mime: blob.type || "application/octet-stream",
    open: async () => {
      const opened = window.open(url, "_blank", "noopener");
      return opened ? "opened" : "no_app";
    },
  };
}

function wrapNativeSaved(saved, fallbackMime) {
  if (!saved) return null;
  const mime = saved.mime || fallbackMime;
  return {
    location: saved.location,
    filePath: saved.filePath,
    filename: saved.filename,
    mime,
    open: () => openNativeFile(saved.filePath, mime),
  };
}

export async function downloadTextFile(filename, text) {
  if (isNativeApp()) return wrapNativeSaved(await saveNativeTextFile(filename, text), "text/plain");
  return browserDownload(filename, new Blob(["\uFEFF" + text], { type: "text/plain;charset=utf-8" }));
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function downloadBlob(filename, blob) {
  const mime = blob.type || "application/octet-stream";
  if (isNativeApp()) return wrapNativeSaved(await saveNativeFile(filename, await blobToBase64(blob), mime), mime);
  return browserDownload(filename, blob);
}
