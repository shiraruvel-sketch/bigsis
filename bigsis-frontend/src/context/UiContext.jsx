import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getHealth } from "../api/bigsisApi";
import { buildReport } from "../components/reportFormat";
import { pullNativeQuotes } from "../services/quotes";
import { copyText as clipboardCopy } from "../services/clipboard";
import { useAppData } from "./AppDataContext";

/**
 * App-wide UI services: toasts, copy, the "contact an authority" sheet, evidence reports,
 * backend connection status and the (RAM-only) chat simulation.
 */
const UiContext = createContext(null);

const TOAST_MS = 2800;

const INITIAL_CHAT = () => [
  { id: "m1", from: "them", text: "היי, איך היה היום?" },
  { id: "m2", from: "me", text: "בסדר, היה משעמם" },
];
let msgSeq = 3;

export function UiProvider({ children }) {
  const { settings } = useAppData();

  // ---------- Toast / Chrome-style download banner ----------
  const [toast, setToast] = useState(null); // string | { message, subtitle?, actionLabel?, onAction?, duration? }
  const toastTimer = useRef();
  const dismissToast = useCallback(() => {
    clearTimeout(toastTimer.current);
    setToast(null);
  }, []);
  const showToast = useCallback((payload) => {
    clearTimeout(toastTimer.current);
    const isRich = payload && typeof payload === "object";
    const ms = isRich ? (payload.duration || 7000) : TOAST_MS;
    setToast(payload);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const copyText = useCallback(
    async (text) => {
      const ok = await clipboardCopy(text);
      showToast(ok ? "הטקסט הועתק ללוח" : "לא ניתן להעתיק אוטומטית בדפדפן זה");
      return ok;
    },
    [showToast]
  );

  // ---------- "Contact an authority" sheet + PDF report ----------
  const [authority, setAuthority] = useState(null); // { context } | null
  const openAuthority = useCallback((context) => setAuthority({ context: context || null }), []);
  const closeAuthority = useCallback(() => setAuthority(null), []);

  const [report, setReport] = useState(null); // built report (see components/reportFormat.js) | null
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  /** request: { contact } for a monitored person, or { sender, platform, incidents } for a one-off check. */
  const generateReport = useCallback(
    async (request) => {
      setIsGeneratingReport(true);
      try {
        await pullNativeQuotes();
        setReport(buildReport(request));
      } catch {
        showToast("לא ניתן היה להכין את הדוח כרגע. אפשר לצלם מסך.");
      } finally {
        setIsGeneratingReport(false);
      }
    },
    [showToast]
  );
  const closeReport = useCallback(() => setReport(null), []);

  // ---------- Backend connection ----------
  const [connection, setConnection] = useState({ state: "idle" });
  const healthSeq = useRef(0);
  const checkHealth = useCallback(async () => {
    const seq = ++healthSeq.current; // only the latest check may update the status
    setConnection({ state: "checking" });
    try {
      const health = await getHealth();
      if (seq === healthSeq.current) setConnection({ state: "online", health });
      return true;
    } catch (err) {
      if (seq === healthSeq.current) setConnection({ state: "offline", error: err.message });
      return false;
    }
  }, []);
  useEffect(() => {
    if (settings.demoMode) {
      healthSeq.current++;
      setConnection({ state: "idle" });
      return undefined;
    }
    const t = setTimeout(checkHealth, 500); // debounced while the API URL is being typed
    return () => clearTimeout(t);
  }, [settings.demoMode, settings.apiUrl, checkHealth]);

  // ---------- Chat simulation (RAM only — survives navigation, never stored) ----------
  const [chat, setChat] = useState(() => ({ contactId: null, messages: INITIAL_CHAT(), alert: null, expanded: false }));
  const chatApi = useMemo(
    () => ({
      ensureContact: (contactId) =>
        setChat((c) => (c.contactId === contactId ? c : { contactId, messages: INITIAL_CHAT(), alert: null, expanded: false })),
      append: (from, text, extra = {}) => {
        const id = `m${msgSeq++}`;
        setChat((c) => ({ ...c, messages: [...c.messages, { id, from, text, ...extra }] }));
        return id;
      },
      setStatus: (id, status) =>
        setChat((c) => ({ ...c, messages: c.messages.map((m) => (m.id === id ? { ...m, status } : m)) })),
      raiseAlert: (alert) => setChat((c) => ({ ...c, alert, expanded: false })),
      setExpanded: (expanded) => setChat((c) => ({ ...c, expanded })),
      dismissAlert: () => setChat((c) => ({ ...c, alert: null, expanded: false })),
      reset: () => setChat((c) => ({ ...c, messages: INITIAL_CHAT(), alert: null, expanded: false })),
    }),
    []
  );

  const value = useMemo(
    () => ({
      toast, showToast, dismissToast, copyText,
      authority, openAuthority, closeAuthority,
      report, generateReport, isGeneratingReport, closeReport,
      connection, checkHealth,
      chat, chatApi,
    }),
    [toast, showToast, dismissToast, copyText, authority, openAuthority, closeAuthority, report, generateReport,
      isGeneratingReport, closeReport, connection, checkHealth, chat, chatApi]
  );

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi() {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error("useUi must be used inside UiProvider");
  return ctx;
}
