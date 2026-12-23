import { useEffect, useRef, useState } from "react";
import { ChevronRight, RefreshCw, Send, Sparkles } from "lucide-react";
import { analyzeMessage } from "../api/bigsisApi";
import ExplanationCard from "../components/ExplanationCard";
import FloatingBubble from "../components/FloatingBubble";
import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { notifyRisk } from "../services/notifications";
import { platformLabel } from "../services/platforms";

const FALLBACK_SENDER = "דניאל_15";

/** Escalating demo script; each phrase is also caught by the backend's offline fallback. */
const SCRIPT = [
  "בואי נעבור לטלגרם. ואל תספרי לאף אחד, זה יהיה הסוד שלנו",
  "את נראית בוגרת לגילך, באמת. אף אחת לא מבינה אותי כמוך",
  "תשלחי לי תמונה שלך, רק לי. אני מבטיח למחוק מיד",
  "אם תספרי למישהו אני אהיה ממש עצוב... חשבתי שאת שונה",
];

export default function ChatSimulatorPage() {
  const { contacts, settings, applyRiskResult } = useAppData();
  const { params, back } = useRouter();
  const { chat, chatApi } = useUi();
  const contact =
    contacts.find((c) => c.id === params.contact) ||
    contacts.find((c) => c.status === "monitored" || c.status === "trial") ||
    null;
  const senderName = contact?.name || FALLBACK_SENDER;
  const platformKey = contact?.platforms?.[0] || "instagram";
  const platform = platformLabel(platformKey);
  const protectionOn = settings.protectionOn;

  const [incoming, setIncoming] = useState(SCRIPT[0]);
  const [scriptIdx, setScriptIdx] = useState(1);
  const [reply, setReply] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const endRef = useRef(null);
  const latest = useRef(0);

  // The chat lives in memory and is kept per contact while the app is open.
  useEffect(() => chatApi.ensureContact(contact?.id || null), [contact?.id, chatApi]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [chat.messages.length]);

  const receive = async () => {
    const text = incoming.trim();
    if (!text) return;
    const recent = chat.messages.slice(-3).map((m) => m.text);
    const id = chatApi.append("them", text);
    setIncoming("");
    if (!protectionOn) return;

    const reqId = ++latest.current;
    setAnalyzing(true);
    const res = await analyzeMessage({ sender: senderName, message: text, recent_messages: recent }, { mode: "live" });
    if (reqId === latest.current) setAnalyzing(false);
    if (res._failedOpen) chatApi.setStatus(id, "skipped"); // fail-open: chat continues, no alert
    if (!res.is_risky) return;

    const at = new Date().toISOString();
    if (contact) applyRiskResult(contact.id, res, { quote: text, platform: platformKey, at });
    if (reqId === latest.current) {
      chatApi.raiseAlert({ ...res, quote: text, at });
      if (settings.notifications) notifyRisk(`BigSis · ${res.title}`, "לחצי כדי לראות למה ומה אפשר לעשות");
    }
  };

  const sendReply = (preset) => {
    const text = (preset ?? reply).trim();
    if (!text) return;
    chatApi.append("me", text);
    if (preset === undefined) setReply("");
  };

  const nextExample = () => {
    setIncoming(SCRIPT[scriptIdx % SCRIPT.length]);
    setScriptIdx((i) => i + 1);
  };

  const report = (a) =>
    contact
      ? { contact: contacts.find((c) => c.id === contact.id) }
      : {
          sender: senderName,
          platform: platformKey,
          incidents: [{ at: a.at, level: a.risk_level, title: a.title, why: a.xray_explanation, patterns: a.detected_patterns, quote: a.quote }],
        };

  const { alert, expanded } = chat;

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 bg-[#8C2645] text-white flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              chatApi.setExpanded(false);
              back();
            }}
            aria-label="חזרה"
            className="p-1 hover:bg-white/10 rounded-full"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <div>
            <div className="font-bold text-base">{senderName}</div>
            <div className="text-[11px] text-white/80">
              {protectionOn ? `ניטור שקט פעיל ברקע · ${platform}` : "ההגנה כבויה (ללא ניטור)"}
            </div>
          </div>
        </div>
        {analyzing && (
          <span className="text-[11px] bg-white/15 px-2.5 py-1 rounded-full flex items-center gap-1">
            <RefreshCw className="w-3 h-3 animate-spin" />
            מנתחת...
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 bg-[#FAF2F5] px-4 py-4 overflow-y-auto scroll-thin space-y-2.5">
        <p className="text-center text-[10px] text-[#947E89]">ההודעות כאן נשמרות רק בזיכרון ונמחקות כשסוגרים את האפליקציה</p>
        {chat.messages.map((m) => {
          const mine = m.from === "me";
          return (
            <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"} animate-msg-in`}>
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm shadow-[0_1px_4px_rgba(94,25,48,0.05)] ${
                  mine
                    ? "bg-[#FCEEF2] text-[#7A2441] rounded-bl-sm border border-[#F0D3DC]"
                    : "bg-white text-[#2A1821] rounded-br-sm border border-[#F1E2E6]"
                }`}
              >
                {m.text}
              </div>
              {m.status === "skipped" && <span className="text-[10px] text-[#947E89] mt-0.5">לא נבדק (השרת לא הגיב בזמן)</span>}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {alert && alert.suggested_replies.length > 0 && (
        <div className="bg-[#FCEEF2] px-3 py-2 flex gap-2 overflow-x-auto scroll-none">
          {alert.suggested_replies.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => sendReply(r)}
              className="flex-shrink-0 bg-white hover:bg-[#FFF5F7] border border-[#F0D3DC] text-[#8C2645] text-xs font-bold px-3.5 py-2 rounded-full transition"
            >
              {r}
            </button>
          ))}
        </div>
      )}

      <div className="bg-white border-t border-[#F1E2E6] p-3 space-y-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="sim-incoming" className="block text-[11px] font-bold text-[#8C2645]">
              סימולציית הודעה נכנסת מ-{senderName} (נשלחת ל-/analyze):
            </label>
            <button type="button" onClick={nextExample} className="text-[11px] font-bold text-[#C84B6E] flex items-center gap-0.5 hover:underline">
              <Sparkles className="w-3 h-3" /> דוגמה
            </button>
          </div>
          <div className="flex gap-2">
            <input
              id="sim-incoming"
              type="text"
              value={incoming}
              maxLength={1500}
              onChange={(e) => setIncoming(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !analyzing && receive()}
              placeholder="כתבי הודעה נכנסת לבדיקה..."
              className="flex-1 min-w-0 rounded-full border border-[#ECD8DE] bg-[#FDF9FA] px-3.5 py-2 text-xs text-[#2A1821] focus:outline-none focus:bg-white focus:border-[#C84B6E]"
            />
            <button
              type="button"
              onClick={receive}
              disabled={analyzing || !incoming.trim()}
              className="px-4 py-2 rounded-full bg-[#C84B6E] text-white text-xs font-bold hover:bg-[#B23D5E] transition disabled:opacity-50"
            >
              קבלת הודעה
            </button>
          </div>
        </div>
        <div className="flex gap-2 items-center">
          <input
            type="text"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && sendReply()}
            placeholder="התשובה שלך בצ׳אט..."
            aria-label="התשובה שלך"
            className="flex-1 min-w-0 rounded-full border border-[#F1E2E6] bg-[#FDF9FA] px-3.5 py-1.5 text-xs text-[#2A1821] focus:outline-none focus:bg-white focus:border-[#C84B6E]"
          />
          <button
            type="button"
            onClick={() => sendReply()}
            aria-label="שליחה"
            className="w-8 h-8 rounded-full bg-[#FCEEF2] text-[#B83B5E] flex items-center justify-center hover:bg-[#F7DCE4]"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {alert && !expanded && (
        <FloatingBubble
          key={alert.at}
          result={alert}
          onOpen={(origin) => chatApi.setExpanded(origin)}
          onDismiss={chatApi.dismissAlert}
        />
      )}

      {alert && expanded && (
        <>
          <div className="absolute inset-0 z-40 bg-[#2A1821]/40 backdrop-blur-[2px] animate-fade-in" onClick={() => chatApi.setExpanded(false)} />
          <div
            className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none animate-expand p-3"
            style={{ transformOrigin: `${expanded.x}px ${expanded.y}px` }}
          >
            <div className="pointer-events-auto w-full">
              <ExplanationCard
                result={alert}
                quote={alert.quote}
                contact={contact}
                platform={platformKey}
                onClose={chatApi.dismissAlert}
                report={report(alert)}
                onCopyReply={setReply}
                stickyHeader
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
