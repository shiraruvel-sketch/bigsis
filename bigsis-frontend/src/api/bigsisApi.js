/**
 * BigSis backend API client.
 * Base URL: Settings override → VITE_API_URL → http://localhost:8000 (see services/apiConfig.js).
 */
import { getApiUrl, isDemoMode } from "../services/apiConfig";
import { demoAnalyzeImage, demoAnalyzeMessage, demoGenerateReport, demoUpdateSummary } from "./demoAnalysis";

export const LIVE_TIMEOUT_MS = 8000; // live chat (fail-open). Same as the Android app: risky replies take 3–5 s
export const MANUAL_TIMEOUT_MS = 10000; // manual check
export const REPORT_TIMEOUT_MS = 20000; // evidence report
export const HEALTH_TIMEOUT_MS = 4000;
export const SUMMARY_TIMEOUT_MS = 7000; // background local profile update (fail-open)

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** A gentle, user-facing error (message is already in Hebrew). */
export class BigSisApiError extends Error {
  constructor(message, { status, cause } = {}) {
    super(message);
    this.name = "BigSisApiError";
    this.status = status;
    this.cause = cause;
  }
}

const GENTLE_ERROR = "לא הצלחתי להתחבר לבדיקה כרגע. אפשר לנסות שוב בעוד רגע 💜";
const TIMEOUT_ERROR = "הבדיקה לוקחת יותר זמן מהרגיל. אפשר לנסות שוב בעוד רגע.";

/** The "nothing found" response used for fail-open. */
export const SAFE_RESPONSE = Object.freeze({
  is_risky: false,
  risk_level: "none",
  title: "",
  xray_explanation: "",
  detected_patterns: [],
  suggested_replies: [],
  suggest_documentation: false,
});

async function request(path, { method = "GET", body, headers, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getApiUrl()}${path}`, {
      method,
      body,
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = "";
      try {
        const data = await res.json();
        if (typeof data?.detail === "string") detail = data.detail;
      } catch {
        /* ignore */
      }
      throw new BigSisApiError(detail || GENTLE_ERROR, { status: res.status });
    }
    return await res.json();
  } catch (err) {
    if (err instanceof BigSisApiError) throw err;
    if (err?.name === "AbortError") throw new BigSisApiError(TIMEOUT_ERROR, { cause: err });
    throw new BigSisApiError(GENTLE_ERROR, { cause: err });
  } finally {
    clearTimeout(timer);
  }
}

/** Makes sure the UI always receives the 7-field contract, even from a partial response. */
export function normalizeAnalysis(data) {
  const level = ["none", "medium", "high"].includes(data?.risk_level) ? data.risk_level : "none";
  const isRisky = Boolean(data?.is_risky) && level !== "none";
  return {
    is_risky: isRisky,
    risk_level: isRisky ? level : "none",
    title: String(data?.title || ""),
    xray_explanation: String(data?.xray_explanation || ""),
    detected_patterns: Array.isArray(data?.detected_patterns) ? data.detected_patterns.map(String) : [],
    suggested_replies: Array.isArray(data?.suggested_replies) ? data.suggested_replies.map(String).slice(0, 3) : [],
    suggest_documentation: Boolean(data?.suggest_documentation),
  };
}

const json = (obj) => ({
  body: JSON.stringify(obj),
  headers: { "Content-Type": "application/json" },
});

/** GET /health (always the real server, also in demo mode) */
export function getHealth() {
  return request("/health", { timeoutMs: HEALTH_TIMEOUT_MS });
}

/**
 * POST /analyze
 * mode "live": 8s timeout, never throws — returns SAFE_RESPONSE on any failure (fail-open),
 *              with `_failedOpen: true` so the simulator can show a subtle status.
 * mode "manual": 10s timeout, throws BigSisApiError with a gentle Hebrew message.
 */
export async function analyzeMessage(
  { sender, message, recent_messages = [], conversation_summary = "" },
  { mode = "manual" } = {}
) {
  const payload = {
    sender: sender || "בדיקה ידנית",
    message,
    recent_messages: recent_messages.slice(-3),
  };
  if (conversation_summary && String(conversation_summary).trim()) {
    payload.conversation_summary = String(conversation_summary).trim().slice(0, 350);
  }
  if (isDemoMode()) return normalizeAnalysis(await demoAnalyzeMessage(payload));
  if (mode === "live") {
    try {
      const data = await request("/analyze", { method: "POST", ...json(payload), timeoutMs: LIVE_TIMEOUT_MS });
      return normalizeAnalysis(data);
    } catch {
      return { ...SAFE_RESPONSE, _failedOpen: true };
    }
  }
  const data = await request("/analyze", { method: "POST", ...json(payload), timeoutMs: MANUAL_TIMEOUT_MS });
  return normalizeAnalysis(data);
}

/** Client-side validation for screenshots. Returns a Hebrew error string or null. */
export function validateImageFile(file) {
  if (!file) return "לא נבחר קובץ.";
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) return "אפשר להעלות רק תמונה מסוג PNG, JPEG או WEBP.";
  if (file.size > MAX_IMAGE_BYTES) return "התמונה גדולה מדי. הגודל המרבי הוא 8MB.";
  if (file.size === 0) return "הקובץ ריק.";
  return null;
}

/** POST /analyze-image (multipart, field "file") */
export async function analyzeImage(file) {
  const error = validateImageFile(file);
  if (error) throw new BigSisApiError(error);
  if (isDemoMode()) return normalizeAnalysis(await demoAnalyzeImage(file));
  const form = new FormData();
  form.append("file", file, file.name);
  const data = await request("/analyze-image", { method: "POST", body: form, timeoutMs: MANUAL_TIMEOUT_MS });
  return normalizeAnalysis(data);
}

/** POST /generate-report */
export async function generateReport({ sender, platform, messages, detected_patterns, notes }) {
  const payload = {
    sender: sender || "לא צוין",
    platform: platform || "לא צוינה",
    messages: messages || [],
    detected_patterns: detected_patterns || [],
  };
  if (notes && notes.trim()) payload.notes = notes.trim();
  if (isDemoMode()) return demoGenerateReport(payload);
  return request("/generate-report", { method: "POST", ...json(payload), timeoutMs: REPORT_TIMEOUT_MS });
}

/**
 * POST /update-summary (background, fail-open).
 * Updates the compact on-device sandbox profile without storing raw message text.
 */
export async function updateConversationSummary({
  current_summary = "",
  claimed_facts = [],
  message = "",
  detected_patterns = [],
  risk_level = "none",
}) {
  if (!String(message || "").trim()) return null;
  const payload = {
    current_summary: String(current_summary || "").slice(0, 300),
    claimed_facts: Array.isArray(claimed_facts) ? claimed_facts.slice(0, 6).map(String) : [],
    message: String(message).slice(0, 1500),
    detected_patterns: Array.isArray(detected_patterns) ? detected_patterns.slice(0, 3).map(String) : [],
    risk_level: ["none", "medium", "high"].includes(risk_level) ? risk_level : "none",
  };
  try {
    const data = isDemoMode()
      ? await demoUpdateSummary(payload)
      : await request("/update-summary", { method: "POST", ...json(payload), timeoutMs: SUMMARY_TIMEOUT_MS });
    return {
      updated: Boolean(data?.updated),
      conversation_summary: String(data?.conversation_summary || "").trim().slice(0, 280),
      claimed_facts: Array.isArray(data?.claimed_facts) ? data.claimed_facts.map(String).filter(Boolean).slice(0, 6) : [],
      contradiction_detected: Boolean(data?.contradiction_detected),
      contradiction_note: String(data?.contradiction_note || "").trim().slice(0, 140),
    };
  } catch {
    return null; // fail-open: background summary never blocks or errors the chat
  }
}
