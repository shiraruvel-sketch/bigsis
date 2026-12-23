/**
 * Builds the incident report shown in ReportModal and exported as PDF (components/ReportDocument.jsx).
 * Order per incident: quoted message → alert type & risk level → why it was flagged → coping.
 * Incidents are ordered newest-first. Suggested replies are intentionally NOT part of the report.
 */
import { platformLabel } from "../services/platforms";
import { quoteFor } from "../services/quotes";
import { copingFor } from "./coping";
import { RANK } from "./riskMeta";

const pad = (n) => String(n).padStart(2, "0");

/** 17.12.2026 */
export function formatDay(iso) {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}
/** 14:32:05 */
export function formatTime(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const WEEKDAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
/** יום שלישי, 17.12.2026 · 14:32:05 */
export function formatStamp(iso) {
  return `יום ${WEEKDAYS[new Date(iso).getDay()]}, ${formatDay(iso)} · ${formatTime(iso)}`;
}
/** Short local date + time (used in toasts / small labels). */
export function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso || "";
  }
}

export const LEVEL_LABEL = { high: "סיכון גבוה", medium: "לשים לב" };

/**
 * request: { contact } — every stored incident of a monitored person, or
 *          { sender, platform, incidents: [{ at, level, title, why, patterns, quote }] } — a one-off check.
 */
export function buildReport(request) {
  const contact = request.contact || null;
  const now = new Date();
  const source = contact ? contact.incidents : request.incidents || [];
  const incidents = source
    .map((i) => {
      const storedQuote = typeof i?.quote === "string" ? i.quote.trim() : "";
      const ramQuote = contact ? String(quoteFor(contact.id, i.at) || "").trim() : "";
      return {
        at: i.at,
        level: i.level === "high" ? "high" : "medium",
        title: i.title || "התראה",
        quote: storedQuote || ramQuote,
        why: i.why || "",
        patterns: Array.isArray(i.patterns) ? i.patterns : [],
        platform: platformLabel(i.platform || request.platform || ""),
        coping: copingFor(i.patterns, i.level),
      };
    })
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()); // newest first

  const top = incidents.reduce((lvl, i) => (RANK[i.level] > RANK[lvl] ? i.level : lvl), "none");
  const accounts = contact
    ? contact.platforms.map((p) => ({ app: platformLabel(p), handle: contact.handles[p] || contact.name }))
    : [{ app: platformLabel(request.platform || ""), handle: request.sender || "לא צוין" }];

  return {
    id: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`,
    generatedAt: now.toISOString(),
    subject: contact?.name || request.sender || "לא צוין",
    phone: contact?.phone || "",
    accounts: accounts.filter((a) => a.app),
    level: top,
    incidents,
    period: incidents.length ? [incidents[incidents.length - 1].at, incidents[0].at] : null,
  };
}

export function reportFilename(report, ext = "pdf") {
  const d = new Date(report.generatedAt);
  return `report-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.${ext}`;
}
