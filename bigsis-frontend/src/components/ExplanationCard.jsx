import { useState } from "react";
import { Ban, Check, ChevronDown, ChevronUp, Copy, FileText, MessageCircle, RefreshCw, ShieldCheck, UserPlus, Users } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { openHotlineWhatsApp } from "../services/dialer";
import { BLOCK_NOTE, BLOCK_STEPS, platformLabel } from "../services/platforms";
import { copingFor } from "./coping";
import EmergencyPickerModal from "./EmergencyPickerModal";
import { riskMeta } from "./riskMeta";
import { BrandBadge, CloseButton, RiskDot } from "./ui";

/**
 * The alert card (web twin of android/.../OverlayCard.kt). Fixed order:
 *   1. alert type title  2. the quoted message  3. why it was flagged  4. coping strategies
 *   5. actions: suggested replies (copy) → block → 105 on WhatsApp → emergency contact
 * `quote` and `report.incidents` live in RAM only.
 */
export default function ExplanationCard({ result, quote, contact, platform, onClose, report, onCopyReply, stickyHeader = false }) {
  const isRisky = result.is_risky && result.risk_level !== "none";
  return isRisky ? (
    <RiskCard
      result={result}
      quote={quote}
      contact={contact}
      platform={platform}
      onClose={onClose}
      report={report}
      onCopyReply={onCopyReply}
      stickyHeader={stickyHeader}
    />
  ) : (
    <SafeCard onClose={onClose} />
  );
}

function SafeCard({ onClose }) {
  return (
    <div className="bg-white rounded-3xl p-5 shadow-[0_8px_30px_rgba(30,27,58,0.08)] border border-[#D1FAE5] text-right animate-pop-in">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#ECFDF5] flex items-center justify-center text-[#047857]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-lg text-[#047857]">לא זוהה סיכון</h3>
            <p className="text-xs text-[#6B6584]">ההודעה נראית תקינה לפי הניתוח</p>
          </div>
        </div>
        {onClose && <CloseButton onClick={onClose} />}
      </div>
      <p className="text-sm text-[#433E59] leading-relaxed bg-[#F8F7FC] p-3.5 rounded-2xl">
        לא זיהינו כאן דפוסים חריגים, אבל תמיד סמכי קודם כול על תחושת הבטן שלך. אם משהו עדיין מרגיש לך מוזר — מותר
        לך לעצור או להתייעץ.
      </p>
    </div>
  );
}

function Section({ n, title, first = false, children }) {
  return (
    <section className={first ? "pt-1" : "pt-4 mt-4 border-t border-[#EFEBF8]"}>
      <div className="text-[14px] font-extrabold text-[#1E1B3A] mb-2 flex items-center gap-2">
        <span className="w-[22px] h-[22px] rounded-full bg-[#F4F0FC] border border-[#D9CEF5] text-[#5B3FD1] text-[11px] flex items-center justify-center flex-shrink-0">
          {n}
        </span>
        <span>{title}</span>
      </div>
      {children}
    </section>
  );
}

function RiskCard({ result, quote, contact, platform, onClose, report, onCopyReply, stickyHeader = false }) {
  const { emergencyContacts, promoteContact } = useAppData();
  const { navigate } = useRouter();
  const { copyText, generateReport, isGeneratingReport, showToast } = useUi();
  const [expanded, setExpanded] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [showPicker, setShowPicker] = useState(false);
  const [showBlock, setShowBlock] = useState(false);
  const risk = riskMeta(result.risk_level);
  const fallbackTitle = result.risk_level === "high" ? "הודעה חריגה" : "שווה לשים לב";
  const displayTitle = (result.title || "").trim() || fallbackTitle;
  const cleanQuote = typeof quote === "string" ? quote.trim() : "";
  const coping = copingFor(result.detected_patterns, result.risk_level, 3);
  const app = platform || contact?.platforms?.[0] || "";
  const onTrial = contact && (contact.status === "trial" || contact.status === "undecided");

  const handleCopy = async (reply, index) => {
    await copyText(reply);
    onCopyReply?.(reply);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex((i) => (i === index ? null : i)), 1800);
  };

  const contactEmergency = () => {
    if (emergencyContacts.length) setShowPicker(true);
    else navigate("/emergency");
  };

  const headerContent = (
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-center gap-3 min-w-0">
        <BrandBadge dotClass={risk.dotBg} />
        <div className="min-w-0">
          <div className={`text-[11px] font-extrabold ${risk.badgeText} flex items-center gap-1`}>
            <RiskDot className={`w-1.5 h-1.5 ${risk.dotBg}`} /> {risk.label}
          </div>
          <h3 className="font-extrabold text-[17px] text-[#1E1B3A] leading-tight mt-0.5">{displayTitle}</h3>
          {contact && (
            <p className="text-[11px] text-[#6B6584] mt-0.5 truncate">
              {contact.name}{app ? ` · ${platformLabel(app)}` : ""}
            </p>
          )}
        </div>
      </div>
      {onClose && (
        stickyHeader ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת ההתראה"
            className="w-11 h-11 rounded-full bg-[#F4F0FC] border border-[#D9CEF5] flex items-center justify-center text-[#2E2468] hover:bg-[#EAE3FA] transition flex-shrink-0"
          >
            <span aria-hidden="true" className="text-base font-extrabold leading-none">✕</span>
          </button>
        ) : (
          <CloseButton onClick={onClose} />
        )
      )}
    </div>
  );

  const bodyContent = (
    <>
      {onTrial && (
        <div className="mb-4 bg-[#F4F0FC] rounded-2xl p-3 flex items-center gap-2">
          <p className="text-[11px] text-[#3B2F7E] leading-snug flex-1">
            {contact.status === "trial" ? "זה איש קשר חדש שנמצא בליווי זמני." : "עדיין לא החלטת לגבי איש הקשר הזה."}
          </p>
          <button
            type="button"
            onClick={() => {
              promoteContact(contact.id);
              showToast(`${contact.name} נוסף למעקב הקבוע`);
            }}
            className="flex-shrink-0 px-3 py-2 rounded-full bg-[#4F3FA3] text-white text-xs font-bold flex items-center gap-1"
          >
            <UserPlus className="w-3.5 h-3.5" /> להוסיף למעקב קבוע
          </button>
        </div>
      )}

      {/* 1. What was said */}
      <Section n="1" title="מה נכתב" first>
        {cleanQuote ? (
          <blockquote className="bg-[#F4F0FC] border border-[#D9CEF5] border-r-4 border-r-[#5B3FD1] rounded-2xl px-4 py-3 text-[14.5px] text-[#1E1B3A] leading-relaxed">
            ״{cleanQuote}״
          </blockquote>
        ) : (
          <p className="text-xs text-[#6B6584] italic bg-[#F8F6FD] rounded-2xl px-3.5 py-2.5">
            נבדק מתוך צילום מסך (ללא טקסט מוקלד).
          </p>
        )}
      </Section>

      {/* 2. Why it was flagged */}
      <Section n="2" title="למה זה סומן">
        {result.xray_explanation && <p className="text-sm text-[#35304D] leading-relaxed">{result.xray_explanation}</p>}
        {result.detected_patterns.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="mt-2 text-xs font-semibold text-[#5B3FD1] flex items-center gap-1 hover:underline"
            >
              {expanded ? "פחות פרטים" : "להרחבה"}
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {expanded && (
              <div className="mt-2 flex flex-wrap gap-1.5 animate-fade-in">
                {result.detected_patterns.map((p) => (
                  <span key={p} className="text-[11px] font-bold text-[#3B2F7E] bg-[#F4F0FC] rounded-full px-2.5 py-1">{p}</span>
                ))}
              </div>
            )}
          </>
        )}
      </Section>

      {/* 3. Coping strategies */}
      <Section n="3" title="איך להתמודד">
        <ul className="space-y-2">
          {coping.map((t) => (
            <li key={t} className="flex items-start gap-2 text-[13px] text-[#35304D] leading-snug">
              <Check className="w-3.5 h-3.5 mt-0.5 text-[#10B981] flex-shrink-0" strokeWidth={3} />
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </Section>

      {/* 4. Actions, in this exact order */}
      <Section n="4" title="מה אפשר לעשות עכשיו">
        <div className="space-y-2">
          {result.suggested_replies.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-[#6B6584]">תשובות מוכנות — העתקה בלחיצה:</div>
              {result.suggested_replies.map((reply, index) => (
                <div key={reply} className="flex items-center justify-between gap-2 bg-[#F8F6FD] border border-[#EFEBF8] rounded-full py-1.5 pr-4 pl-1.5">
                  <span className="text-xs text-[#35304D] leading-snug">{reply}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(reply, index)}
                    className="flex-shrink-0 px-3 py-1.5 rounded-full bg-gradient-to-l from-[#4F3FA3] to-[#6348C9] text-white text-xs font-semibold flex items-center gap-1"
                  >
                    {copiedIndex === index ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedIndex === index ? "הועתק" : "העתקה"}</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          <ActionButton icon={<Ban className="w-4 h-4" />} onClick={() => setShowBlock((v) => !v)}>
            לחסום את {contact?.name ? contact.name : "השולח"}
          </ActionButton>
          {showBlock && (
            <div className="bg-[#F8F6FD] rounded-2xl p-3 text-xs text-[#35304D] space-y-1 animate-fade-in">
              <div className="font-bold text-[#1E1B3A]">{app ? `איך חוסמים ב${platformLabel(app)}:` : "איך חוסמים:"}</div>
              <div>{BLOCK_STEPS[app] || "בצ׳אט: לחיצה על השם למעלה ← ״חסימה״"}</div>
              <div className="text-[#6B6584]">{BLOCK_NOTE}</div>
            </div>
          )}

          <ActionButton icon={<MessageCircle className="w-4 h-4" />} tone="green" onClick={openHotlineWhatsApp}>
            פנייה למוקד 105 בוואטסאפ
          </ActionButton>

          <ActionButton icon={<Users className="w-4 h-4" />} onClick={contactEmergency}>
            {emergencyContacts.length ? "לפנות לאיש החירום שבחרת" : "להוספת איש חירום"}
          </ActionButton>
        </div>
      </Section>

      {report && (
        <button
          type="button"
          onClick={() => generateReport(report)}
          disabled={isGeneratingReport}
          className="mt-4 w-full min-h-[44px] rounded-2xl bg-[#FBFAFF] border border-[#D9CEF5] hover:bg-[#F4F0FC] text-xs font-bold text-[#4F3FA3] flex items-center justify-center gap-1.5 py-2.5 px-3 transition disabled:opacity-60"
        >
          {isGeneratingReport ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
          <span>לתעד את השיחה ולשמור כ-PDF</span>
        </button>
      )}

      <p className="text-[11px] text-center text-[#7D7696] pt-2">את לא חייבת להחליט עכשיו. אפשר לצאת מהשיחה בכל רגע.</p>
    </>
  );

  return (
    <div
      className={
        stickyHeader
          ? "bg-white rounded-[28px] shadow-[0_14px_40px_rgba(30,27,58,0.16)] border border-[#EFEBF8] text-right flex flex-col max-h-[calc(100dvh-76px)] sm:max-h-[calc(100%-24px)] overflow-hidden"
          : "bg-white rounded-[28px] p-5 shadow-[0_14px_40px_rgba(30,27,58,0.12)] border border-[#EFEBF8] text-right"
      }
    >
      {stickyHeader ? (
        <>
          <div className="px-5 pt-4 pb-3 border-b border-[#EFEBF8] bg-white flex-shrink-0">{headerContent}</div>
          <div className="flex-1 min-h-0 overflow-y-auto scroll-thin px-5 pt-3.5 pb-5">{bodyContent}</div>
        </>
      ) : (
        <>
          <div className="pb-3.5 mb-3.5 border-b border-[#EFEBF8]">{headerContent}</div>
          {bodyContent}
        </>
      )}

      {showPicker && (
        <EmergencyPickerModal
          contacts={emergencyContacts}
          onClose={() => setShowPicker(false)}
          onManage={() => {
            setShowPicker(false);
            navigate("/emergency");
          }}
        />
      )}
    </div>
  );
}

function ActionButton({ icon, children, onClick, tone = "soft" }) {
  const tones = {
    soft: "bg-[#F4F0FC] hover:bg-[#EAE3FA] text-[#3B2F7E]",
    green: "bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46]",
  };
  return (
    <button type="button" onClick={onClick} className={`w-full rounded-2xl py-2.5 px-3.5 text-sm font-bold flex items-center gap-2 transition ${tones[tone]}`}>
      {icon}
      <span>{children}</span>
    </button>
  );
}
