import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  KEYS, clearAll, decayRisk, expireTrial, loadJSON, sanitizeContact, sanitizeEmergencyContact, sanitizeIncident, saveJSON,
} from "../services/storage";
import { getApiUrl } from "../services/apiConfig";
import {
  clearNativeData, consumeContactEvents, consumeRiskEvents, getNativeStatus, isNativeApp, onNativeEvent, syncNativeState,
} from "../services/native";
import { PHONE_BOOK_PLATFORMS, toPlatformKey } from "../services/platforms";
import { clearQuotes, rememberQuote } from "../services/quotes";
import { RANK } from "../components/riskMeta";

const AppDataContext = createContext(null);

export const EMERGENCY_RELATIONS = ["חברה טובה", "אחות", "הורה", "מורה/יועצת"];
export const MAX_EMERGENCY_CONTACTS = 3;
/** How long an unknown sender who wrote first is monitored automatically (configurable 3–7). */
export const TRIAL_DAY_OPTIONS = [3, 5, 7];
export const DEFAULT_TRIAL_DAYS = 5;
const DAY = 24 * 60 * 60 * 1000;
const PHONE_RE = /^\+?[\d\s\-()]{7,20}$/;

const daysFromNow = (d) => new Date(Date.now() + d * DAY).toISOString();
const hoursAgo = (h) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString();

/** Web demo only (the installed Android app starts empty). */
function demoContacts() {
  const c1Incidents = [
    {
      at: hoursAgo(2),
      level: "high",
      title: "בקשה לסוד ולמעבר לטלגרם",
      why: "הוא מבקש לעבור לאפליקציה אחרת ולשמור את הקשר בסוד. זה לא אומר שקרה משהו רע, אבל סודיות היא סימן שכדאי לעצור.",
      patterns: ["בידוד וסודיות", "מעבר לפלטפורמה פרטית"],
      platform: "instagram",
      quote: "בואי נעבור לטלגרם. ואל תספרי לאף אחד, זה יהיה הסוד שלנו",
    },
    {
      at: hoursAgo(26),
      level: "medium",
      title: "מחמאות מוגזמות ובקשה לתמונה",
      why: "הרבה מחמאות בזמן קצר ואז בקשה לתמונה אישית — דפוס מוכר של בניית אמון מהר מדי.",
      patterns: ["הרעפת אהבה והחמאה מוגזמת", "לחץ לשיתוף פרטים או תמונות"],
      platform: "instagram",
      quote: "את נראית בוגרת לגילך, באמת. תשלחי לי תמונה שלך, רק לי",
    },
  ];
  c1Incidents.forEach((i) => rememberQuote("c1", i.at, i.quote));
  return [
    {
      id: "c1",
      name: "דניאל_15",
      platforms: ["instagram", "telegram"],
      handles: { instagram: "daniel_15", telegram: "Daniel" },
      risk_level: "high",
      detected_patterns: [
        { text: "ביקש להעביר את השיחה לטלגרם ולשמור הכול בסוד", severity: "high" },
        { text: "הרבה מחמאות בזמן קצר, ואז בקשה לתמונה אישית", severity: "high" },
      ],
      conversation_summary: "טוען שהוא בן 15. החמיא מהר, ביקש לעבור לטלגרם ולשמור את הקשר בסוד.",
      claimed_facts: ["טוען שהוא בן 15", "ביקש לעבור לטלגרם", "ביקש לשמור את הקשר בסוד"],
      summaryUpdatedAt: hoursAgo(2),
      incidents: c1Incidents,
    },
    {
      id: "c2",
      name: "יואב_gamer",
      platforms: ["roblox", "discord"],
      handles: { roblox: "YoavPlays", discord: "yoav_gamer" },
      risk_level: "medium",
      detected_patterns: [{ text: "שאל באיזה בית ספר את לומדת ומתי את לבד בבית", severity: "medium" }],
      incidents: [{
        at: hoursAgo(50), level: "medium", title: "שאלות על בית הספר ועל להיות לבד",
        why: "שאלות על המקום שבו את לומדת ומתי את לבד בבית הן פרטים שעדיף לשמור לעצמך.",
        patterns: ["בדיקת גבולות ולחץ רגשי"], platform: "roblox",
      }],
    },
    { id: "c3", name: "אור", platforms: ["whatsapp"], phone: "050-1234567", source: "phonebook" },
    {
      id: "t1", name: "shira.k_22", platforms: ["tiktok"], handles: { tiktok: "shira.k_22" },
      status: "trial", source: "auto", trialEndsAt: daysFromNow(4),
    },
    { id: "u1", name: "054-7771234", platforms: ["whatsapp"], phone: "054-7771234", status: "undecided", source: "auto" },
    { id: "u2", name: "maya_dance", platforms: ["instagram"], handles: { instagram: "maya_dance" }, status: "undecided", source: "auto" },
  ].map(sanitizeContact);
}

export const DEFAULT_SETTINGS = {
  protectionOn: true,
  apiUrl: "",
  notifications: false,
  demoMode: false,
  onboarded: false,
  trialDays: DEFAULT_TRIAL_DAYS,
};

const refresh = (list) => list.map((c) => expireTrial(decayRisk(c)));

function initialContacts() {
  if (!loadJSON(KEYS.initialized, false)) {
    saveJSON(KEYS.initialized, true);
    const start = isNativeApp() ? [] : demoContacts();
    saveJSON(KEYS.contacts, start);
    return start;
  }
  return refresh(loadJSON(KEYS.contacts, []).map(sanitizeContact));
}

const newId = (prefix) =>
  `${prefix}_${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;

export const normalizeName = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const phoneKey = (s) => {
  let d = String(s || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = `972${d.slice(1)}`;
  return d.length >= 9 ? d : "";
};

/** Same person? (name, any per-app name, or phone) */
function samePerson(c, { name, phone, handles = {} }) {
  const names = new Set([c.name, ...c.aliases, ...Object.values(c.handles)].map(normalizeName).filter(Boolean));
  const wanted = [name, ...Object.values(handles)].map(normalizeName).filter(Boolean);
  if (wanted.some((n) => names.has(n))) return true;
  const p = phoneKey(phone);
  return Boolean(p) && p === phoneKey(c.phone);
}

export function AppDataProvider({ children }) {
  const [contacts, setContacts] = useState(initialContacts);
  const [emergencyContacts, setEmergencyContacts] = useState(() =>
    loadJSON(KEYS.emergency, []).map(sanitizeEmergencyContact)
  );
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...loadJSON(KEYS.settings, {}) }));
  const contactsRef = useRef(contacts);
  contactsRef.current = contacts;
  /** Background trial ids that were merged into an existing person → that person's id. */
  const mergedIds = useRef({});

  useEffect(() => saveJSON(KEYS.contacts, contacts.map(sanitizeContact)), [contacts]);
  useEffect(() => saveJSON(KEYS.emergency, emergencyContacts.map(sanitizeEmergencyContact)), [emergencyContacts]);
  useEffect(() => saveJSON(KEYS.settings, settings), [settings]);

  // Trials end on time even while the app stays open.
  useEffect(() => {
    const tick = () =>
      setContacts((prev) => (prev.some((c) => expireTrial(c) !== c) ? prev.map((c) => expireTrial(c)) : prev));
    const t = setInterval(tick, 60 * 1000);
    return () => clearInterval(t);
  }, []);

  /**
   * Adds a permanently monitored contact.
   * `platforms` are app keys; `handles` holds the person's name/username per app.
   * Returns { ok, contact } or { ok: false, error } with a Hebrew message.
   */
  const addContact = useCallback(
    (name, platforms, { handles = {}, phone = "", source = "manual" } = {}) => {
      const trimmed = String(name || "").trim();
      if (!trimmed) return { ok: false, error: "יש להזין שם או שם משתמש" };
      if (!platforms.length) return { ok: false, error: "יש להפעיל לפחות אפליקציה אחת" };
      const existing = contactsRef.current.find((c) => normalizeName(c.name) === normalizeName(trimmed));
      if (existing && ["monitored", "trial"].includes(existing.status)) {
        return { ok: false, error: "איש הקשר הזה כבר נמצא במעקב" };
      }
      const keep = Object.fromEntries(Object.entries(handles).filter(([k]) => platforms.includes(k)));
      if (existing) {
        // Someone undecided / ignored is brought back as monitored.
        const contact = sanitizeContact({
          ...existing, name: trimmed, platforms, handles: keep, phone: phone || existing.phone,
          status: "monitored", trialEndsAt: null, paused: false,
        });
        setContacts((prev) => [contact, ...prev.filter((c) => c.id !== existing.id)]);
        return { ok: true, contact };
      }
      const contact = sanitizeContact({
        id: newId("c"), name: trimmed, phone, platforms, handles: keep, source, status: "monitored",
        risk_level: "none", detected_patterns: [],
      });
      setContacts((prev) => [contact, ...prev]);
      return { ok: true, contact };
    },
    []
  );

  /** Onboarding: monitor several phone-book contacts at once (WhatsApp + Telegram show the saved name). */
  const addPhoneBookContacts = useCallback((list) => {
    const added = [];
    setContacts((prev) => {
      const next = [...prev];
      list.forEach(({ name, phone }) => {
        const trimmed = String(name || "").trim();
        if (!trimmed) return;
        const idx = next.findIndex((c) => samePerson(c, { name: trimmed, phone }));
        if (idx >= 0) {
          next[idx] = sanitizeContact({ ...next[idx], status: "monitored", trialEndsAt: null });
          return;
        }
        const contact = sanitizeContact({
          id: newId("c"), name: trimmed, phone, platforms: PHONE_BOOK_PLATFORMS, source: "phonebook", status: "monitored",
        });
        added.push(contact);
        next.unshift(contact);
      });
      return next;
    });
    return added.length;
  }, []);

  /** Edits name / apps / per-app names / pause. Only privacy-safe fields go through sanitizeContact. */
  const updateContact = useCallback(
    (id, patch) =>
      setContacts((prev) => prev.map((c) => (c.id === id ? sanitizeContact({ ...c, ...patch, updatedAt: c.updatedAt }) : c))),
    []
  );

  /** From trial / undecided → permanent monitoring. */
  const promoteContact = useCallback(
    (id) => updateContact(id, { status: "monitored", trialEndsAt: null, paused: false }),
    [updateContact]
  );

  /**
   * "Stop monitoring": the person stays only as a hidden "ignored" entry so the background
   * service won't put them on trial again. "Delete all data" removes everything.
   */
  const removeContact = useCallback(
    (id) => updateContact(id, { status: "ignored", trialEndsAt: null, paused: false }),
    [updateContact]
  );

  /** 4.5: "everything is fine" — back to green. */
  const markContactSafe = useCallback(
    (id) =>
      setContacts((prev) =>
        prev.map((c) =>
          c.id === id
            ? sanitizeContact({ ...c, risk_level: "none", detected_patterns: [], updatedAt: new Date().toISOString() })
            : c
        )
      ),
    []
  );

  /**
   * Merges an analysis result into a contact's local risk summary and incident log.
   * Stored: level (never downgraded), pattern labels, title, explanation and time — never the message text.
   * The quote goes to the RAM-only quote memory.
   */
  /** Updates the compact local profile summary (sandbox-only, never raw chat text). */
  const applySummaryUpdate = useCallback((id, summaryResult, { at } = {}) => {
    if (!summaryResult || !id) return;
    const when = new Date(at || Date.now()).toISOString();
    setContacts((prev) => {
      const target = mergedIds.current[id] || id;
      return prev.map((c) => {
        if (c.id !== target) return c;
        return sanitizeContact({
          ...c,
          conversation_summary: summaryResult.conversation_summary ?? c.conversation_summary,
          claimed_facts: Array.isArray(summaryResult.claimed_facts) ? summaryResult.claimed_facts : c.claimed_facts,
          summaryUpdatedAt: when,
        });
      });
    });
  }, []);

  /** Clears a contact's local profile memory on this device. */
  const clearContactSummary = useCallback((id) => {
    const when = new Date().toISOString();
    setContacts((prev) =>
      prev.map((c) =>
        c.id === id
          ? sanitizeContact({ ...c, conversation_summary: "", claimed_facts: [], summaryUpdatedAt: when })
          : c
      )
    );
  }, []);

  const applyRiskResult = useCallback((id, result, { quote = "", platform = "", at } = {}) => {
    if (!result?.is_risky || result.risk_level === "none") return;
    const when = new Date(at || result.at || Date.now()).toISOString();
    setContacts((prev) => {
      const target = mergedIds.current[id] || id;
      if (quote) rememberQuote(target, when, quote);
      return prev.map((c) => {
        if (c.id !== target) return c;
        const level = RANK[result.risk_level] > RANK[c.risk_level] ? result.risk_level : c.risk_level;
        const added = (result.detected_patterns || []).map((text) => ({ text, severity: result.risk_level }));
        const incident = sanitizeIncident({
          at: when, level: result.risk_level, title: result.title, why: result.xray_explanation,
          patterns: result.detected_patterns, platform: toPlatformKey(platform) || c.platforms[0],
        });
        const incidents = c.incidents.some((i) => i.at === incident.at) ? c.incidents : [incident, ...c.incidents];
        return sanitizeContact({
          ...c,
          risk_level: level,
          detected_patterns: [...added, ...c.detected_patterns],
          incidents,
          updatedAt: when,
        });
      });
    });
  }, []);

  /** An unknown sender wrote first → monitored automatically for `trialDays` (opt-out model). */
  const addTrialContact = useCallback(
    ({ id, name, platform, handle = "", phone = "", trialEndsAt }) => {
      const key = toPlatformKey(platform);
      if (!key || !String(name || "").trim()) return null;
      const ends = trialEndsAt || daysFromNow(settings.trialDays || DEFAULT_TRIAL_DAYS);
      setContacts((prev) => {
        if (prev.some((c) => c.id === id)) return prev;
        const idx = prev.findIndex((c) => samePerson(c, { name, phone, handles: handle ? { [key]: handle } : {} }));
        if (idx >= 0) {
          // Known person on a new app: add the app, keep her decision about them.
          const c = prev[idx];
          if (id) mergedIds.current[id] = c.id;
          if (c.platforms.includes(key)) return prev;
          const next = [...prev];
          next[idx] = sanitizeContact({ ...c, platforms: [...c.platforms, key], handles: { ...c.handles, [key]: handle || name } });
          return next;
        }
        return [
          sanitizeContact({
            id: id || newId("t"), name, phone, platforms: [key], handles: { [key]: handle || name },
            status: "trial", source: "auto", trialEndsAt: ends,
          }),
          ...prev,
        ];
      });
    },
    [settings.trialDays]
  );

  const updateSettings = useCallback((patch) => setSettings((prev) => ({ ...prev, ...patch })), []);

  const addEmergencyContact = useCallback(
    ({ name, phone, relation }) => {
      if (emergencyContacts.length >= MAX_EMERGENCY_CONTACTS) {
        return { ok: false, error: `ניתן להגדיר עד ${MAX_EMERGENCY_CONTACTS} אנשי חירום` };
      }
      if (!String(name).trim() || !String(phone).trim()) return { ok: false, error: "יש למלא שם ומספר טלפון" };
      if (!PHONE_RE.test(String(phone).trim())) return { ok: false, error: "מספר הטלפון לא תקין" };
      const contact = sanitizeEmergencyContact({ id: newId("e"), name, phone, relation });
      setEmergencyContacts((prev) => [...prev, contact]);
      return { ok: true, contact };
    },
    [emergencyContacts]
  );

  const removeEmergencyContact = useCallback(
    (id) => setEmergencyContacts((prev) => prev.filter((e) => e.id !== id)),
    []
  );

  const resetAllData = useCallback(() => {
    clearAll();
    clearQuotes();
    clearNativeData();
    saveJSON(KEYS.initialized, true);
    setContacts([]);
    setEmergencyContacts([]);
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const restoreDemoContacts = useCallback(() => {
    setContacts((prev) => {
      const ids = new Set(prev.map((c) => c.id));
      return [...prev, ...demoContacts().filter((d) => !ids.has(d.id))];
    });
  }, []);

  // ---------------- Native Android layer ----------------
  const native = isNativeApp();
  const [nativeStatus, setNativeStatus] = useState(null);
  const [nativeReady, setNativeReady] = useState(!native);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  /** Pulls trials / promotions / risk events found in the background + reconciles the master switch. */
  const pullFromNative = useCallback(async () => {
    const [status, contactEvents, events] = await Promise.all([getNativeStatus(), consumeContactEvents(), consumeRiskEvents()]);
    if (status) {
      setNativeStatus(status);
      // Protection was turned off from the persistent notification.
      if (status.synced && status.protectionOn === false && settingsRef.current.protectionOn) {
        setSettings((prev) => ({ ...prev, protectionOn: false }));
      }
    }
    (contactEvents || []).forEach((e) => {
      if (e.type === "trial") addTrialContact(e);
      else if (e.type === "promote") promoteContact(e.id);
      else if (e.type === "summary") {
        applySummaryUpdate(
          e.contactId || e.id,
          {
            conversation_summary: e.conversation_summary || "",
            claimed_facts: Array.isArray(e.claimed_facts) ? e.claimed_facts : [],
          },
          { at: e.at }
        );
      }
    });
    (events || []).forEach((e) =>
      applyRiskResult(
        e.contactId,
        {
          is_risky: true, risk_level: e.risk_level, detected_patterns: e.detected_patterns,
          title: e.title, xray_explanation: e.explanation,
        },
        { platform: e.platform, at: e.at }
      )
    );
    setContacts((prev) => refresh(prev));
    return status;
  }, [applyRiskResult, applySummaryUpdate, addTrialContact, promoteContact]);

  const refreshNativeStatus = useCallback(async () => {
    const status = await getNativeStatus();
    if (status) setNativeStatus(status);
    return status;
  }, []);

  useEffect(() => {
    if (!native) return undefined;
    pullFromNative().finally(() => setNativeReady(true));
    const offs = [
      onNativeEvent("appResumed", pullFromNative),
      onNativeEvent("riskEventsAvailable", pullFromNative),
      onNativeEvent("stateChanged", pullFromNative),
    ];
    return () => offs.forEach((off) => off());
  }, [native, pullFromNative]);

  // Push the mirror the background service needs (no message text, no risk history).
  // Undecided / ignored people are sent too, so they are recognised and not put on trial again.
  useEffect(() => {
    if (!native || !nativeReady) return;
    syncNativeState({
      protectionOn: Boolean(settings.protectionOn),
      apiUrl: getApiUrl(),
      trialDays: settings.trialDays || DEFAULT_TRIAL_DAYS,
      contacts: contacts.map((c) => ({
        id: c.id,
        name: c.name,
        aliases: c.aliases,
        phone: c.phone,
        handles: c.handles,
        paused: c.paused,
        status: c.status,
        trialEndsAt: c.trialEndsAt ? new Date(c.trialEndsAt).getTime() : 0,
        platforms: c.platforms,
        conversation_summary: c.conversation_summary || "",
        claimed_facts: c.claimed_facts || [],
        summaryUpdatedAt: c.summaryUpdatedAt ? new Date(c.summaryUpdatedAt).getTime() : 0,
      })),
      emergency: emergencyContacts.map((e) => ({ name: e.name, phone: e.phone, relation: e.relation })),
    }).then(refreshNativeStatus);
  }, [native, nativeReady, contacts, emergencyContacts, settings.protectionOn, settings.apiUrl, settings.trialDays, refreshNativeStatus]);

  const value = useMemo(
    () => ({
      contacts, emergencyContacts, settings,
      addContact, addPhoneBookContacts, addTrialContact, removeContact, updateContact, promoteContact, markContactSafe,
      applyRiskResult, applySummaryUpdate, clearContactSummary, updateSettings,
      addEmergencyContact, removeEmergencyContact, resetAllData, restoreDemoContacts,
      native, nativeStatus, refreshNativeStatus,
    }),
    [contacts, emergencyContacts, settings, addContact, addPhoneBookContacts, addTrialContact, removeContact, updateContact,
      promoteContact, markContactSafe, applyRiskResult, applySummaryUpdate, clearContactSummary, updateSettings, addEmergencyContact, removeEmergencyContact,
      resetAllData, restoreDemoContacts, native, nativeStatus, refreshNativeStatus]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used inside AppDataProvider");
  return ctx;
}

/** Contacts that are actively monitored right now (permanent + trial), excluding paused ones. */
export const isActive = (c) => (c.status === "monitored" || c.status === "trial") && !c.paused;
