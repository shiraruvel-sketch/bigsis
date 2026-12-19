import { isNativeApp, saveNativeFile, saveNativeTextFile } from "./native";

/**
 * Saves files on this device only.
 * Android app: Downloads/BigSis via MediaStore (a WebView can't do blob downloads).
 * Browser: a regular download.
 * Each function resolves with a readable location string, or null if saving failed.
 */
function browserDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "תיקיית ההורדות";
}

export async function downloadTextFile(filename, text) {
  if (isNativeApp()) return saveNativeTextFile(filename, text);
  return browserDownload(filename, new Blob(["﻿" + text], { type: "text/plain;charset=utf-8" }));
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
  if (isNativeApp()) return saveNativeFile(filename, await blobToBase64(blob), blob.type || "application/octet-stream");
  return browserDownload(filename, blob);
}
