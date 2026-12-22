/**
 * Local persistence layer (localStorage today, Capacitor Preferences later).
 * Privacy by design: only contacts, risk summaries (risk_level + detected_patterns),
 * compact factual profile summaries (conversation_summary + claimed_facts),
 * emergency contacts and settings are stored. Raw chat text is NEVER stored.
 */
import { PLATFORM_KEYS, toPlatformKey } from "./platforms";

const PREFIX = "bigsis.";

export const KEYS = {
  contacts: "contacts",
  emergency: "emergencyContacts",
  settings: "settings",
  initialized: "initialized",
};

export function loadJSON(key, fallback) {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable: the app keeps working in memory */
  }
}

/** Removes every BigSis key from this device. */
export function clearAll() {
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

const LEVELS = ["none", "medium", "high"];

/**
 * monitored — permanent monitoring (chosen by her)
 * trial     — unknown sender who wrote first: monitored automatically for a few days
 * undecided — trial ended without a decision ("still waiting for you to decide")
 * ignored   — she chose not to monitor; kept only so the person is not auto-trialled again
 */
export const CONTACT_STATUSES = ["monitored", "trial", "undecided", "ignored"];
const SOURCES = ["manual", "phonebook", "auto"];
export const MAX_INCIDENTS = 25;

/** A detected pattern is a short label + severity. Older versions stored plain strings. */
export function sanitizePattern(p, fallbackSeverity = "medium") {
  if (typeof p === "string") return { text: p.trim(), severity: fallbackSeverity };
  return {
    text: String(p?.text || "").trim(),
    severity: LEVELS.includes(p?.severity) ? p.severity : fallbackSeverity,
  };
}

const str = (v, max) => String(v ?? "").trim().slice(0, max);
const strList = (v, max, count) =>
  (Array.isArray(v) ? v : []).map((x) => str(x, max)).filter(Boolean).slice(0, count);

/**
 * One flagged message: when, how serious, the alert title and why it was flagged.
 * The quoted message itself is NOT stored (privacy by design) — it lives in RAM only.
 */
export function sanitizeIncident(i) {
  const at = new Date(i?.at || Date.now());
  return {
    at: Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString(),
    level: LEVELS.includes(i?.level) && i.level !== "none" ? i.level : "medium",
    title: str(i?.title, 120),
    why: str(i?.why, 600),
    patterns: strList(i?.patterns, 120, 6),
    platform: toPlatformKey(i?.platform) || "",
  };
}

/** Keeps only the fields allowed by the privacy policy before a contact is saved. */
export function sanitizeContact(c) {
  const risk = LEVELS.includes(c.risk_level) ? c.risk_level : "none";
  const fallbackSeverity = risk === "none" ? "medium" : risk;
  const seen = new Set();
  const patterns = (Array.isArray(c.detected_patterns) ? c.detected_patterns : [])
    .map((p) => sanitizePattern(p, fallbackSeverity))
    .filter((p) => p.text && !seen.has(p.text) && seen.add(p.text))
    .slice(0, 12);
  const platforms = [...new Set((Array.isArray(c.platforms) ? c.platforms : []).map(toPlatformKey).filter(Boolean))]
    .sort((a, b) => PLATFORM_KEYS.indexOf(a) - PLATFORM_KEYS.indexOf(b));
  const handles = {};
  Object.entries(c.handles && typeof c.handles === "object" ? c.handles : {}).forEach(([k, v]) => {
    const key = toPlatformKey(k);
    const value = str(v, 60);
    if (key && value) handles[key] = value;
  });
  const status = CONTACT_STATUSES.includes(c.status) ? c.status : "monitored";
  return {
    id: String(c.id),
    name: str(c.name, 60),
    aliases: strList(c.aliases, 60, 6),
    phone: str(c.phone, 24),
    platforms,
    handles,
    status,
    source: SOURCES.includes(c.source) ? c.source : "manual",
    trialEndsAt: status === "trial" && c.trialEndsAt ? new Date(c.trialEndsAt).toISOString() : null,
    paused: Boolean(c.paused),
    risk_level: risk,
    detected_patterns: patterns,
    incidents: (Array.isArray(c.incidents) ? c.incidents : [])
      .map(sanitizeIncident)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, MAX_INCIDENTS),
    conversation_summary: str(c.conversation_summary, 300),
    claimed_facts: strList(c.claimed_facts, 90, 6),
    summaryUpdatedAt:
      c.summaryUpdatedAt && !Number.isNaN(new Date(c.summaryUpdatedAt).getTime())
        ? new Date(c.summaryUpdatedAt).toISOString()
        : null,
    createdAt: c.createdAt || c.updatedAt || new Date().toISOString(),
    updatedAt: c.updatedAt || new Date().toISOString(),
  };
}

/** Trial is over → "undecided" (a promoted contact is already "monitored"). */
export function expireTrial(c, now = Date.now()) {
  if (c.status !== "trial" || !c.trialEndsAt) return c;
  return new Date(c.trialEndsAt).getTime() <= now ? { ...c, status: "undecided", trialEndsAt: null } : c;
}

export const daysLeft = (iso, now = Date.now()) =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - now) / (24 * 60 * 60 * 1000)));

/** 4.5: a contact goes back to green after this long without new alerts. */
export const RISK_RESET_DAYS = 30;

export function decayRisk(c, now = Date.now()) {
  if (c.risk_level === "none") return c;
  const age = now - new Date(c.updatedAt).getTime();
  if (!(age > RISK_RESET_DAYS * 24 * 60 * 60 * 1000)) return c;
  return { ...c, risk_level: "none", detected_patterns: [] };
}

export function sanitizeEmergencyContact(e) {
  return {
    id: String(e.id),
    name: String(e.name || "").trim().slice(0, 40),
    phone: String(e.phone || "").trim().slice(0, 20),
    relation: String(e.relation || "חברה טובה").slice(0, 20),
  };
}

/** Builds a compact, privacy-safe sender profile string to pass to POST /analyze. */
export function buildContactSummaryContext(contact) {
  if (!contact) return "";
  const summary = str(contact.conversation_summary, 280);
  const facts = strList(contact.claimed_facts, 80, 6);
  if (!summary && !facts.length) return "";
  if (summary && facts.length) {
    const missingFacts = facts.filter((f) => !summary.includes(f));
    return missingFacts.length ? `${summary} (${missingFacts.join(" · ")})`.slice(0, 340) : summary;
  }
  return summary || facts.join(" · ").slice(0, 340);
}
