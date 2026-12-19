/**
 * RAM-only memory of the exact flagged messages ("what was actually said").
 * Never written to localStorage: after the app is closed, reports show the incident
 * (time, title, why) without the quote. On Android the quotes captured in the background
 * are pulled from the native RAM buffer (getIncidentQuotes) when a report is built.
 */
import { getIncidentQuotes } from "./native";

const quotes = new Map(); // `${contactId}|${isoTime}` → text

const keyOf = (contactId, at) => `${contactId}|${new Date(at).toISOString()}`;

export function rememberQuote(contactId, at, text) {
  if (!contactId || !text) return;
  quotes.set(keyOf(contactId, at), String(text).slice(0, 1500));
}

export function quoteFor(contactId, at) {
  return quotes.get(keyOf(contactId, at)) || "";
}

/** Copies the quotes the Android listener holds in RAM into this map. */
export async function pullNativeQuotes() {
  const list = await getIncidentQuotes();
  (list || []).forEach((q) => rememberQuote(q.contactId, q.at, q.quote));
}

export function clearQuotes() {
  quotes.clear();
}
