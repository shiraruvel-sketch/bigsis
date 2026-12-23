import { useState } from "react";
import { Copy, Download, FileText, MessageCircle, Phone, RefreshCw, Share2, Users } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { HOTLINE_105, openWhatsApp, sendSms } from "../services/dialer";
import { platformLabels } from "../services/platforms";
import { downloadTextFile } from "../services/fileDownload";
import { canShare, shareText } from "../services/share";
import { riskMeta } from "./riskMeta";
import { Button, CloseButton, Modal, RiskDot } from "./ui";

/** Plain-text summary of a contact — only the stored summary, never message content. */
export function contactSummaryText(contact) {
  const risk = riskMeta(contact.risk_level);
  const date = new Date().toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" });
  const patterns = contact.detected_patterns.length
    ? contact.detected_patterns.map((p) => `• ${p.text} (${riskMeta(p.severity).label})`).join("\n")
    : "• עד כה לא זוהו דפוסים חריגים";
  return [
    "סיכום שיחה – BigSis",
    `תאריך: ${date}`,
    `שם / כינוי: ${contact.name}`,
    `איפה מדברים: ${platformLabels(contact.platforms)}`,
    `רמת סיכון: ${risk.label}`,
    "",
    "מה זוהה בשיחה:",
    patterns,
    "",
    "הסיכום הזה נשמר רק במכשיר שלך ולא נשלח לאף גורם בלי שתחליטי.",
    `מוקד 105 – המטה הלאומי להגנה על ילדים ברשת: ${HOTLINE_105}`,
  ].join("\n");
}

export default function ContactSummaryModal({ contact, onClose }) {
  const { emergencyContacts } = useAppData();
  const { navigate } = useRouter();
  const { copyText, showToast, generateReport, isGeneratingReport, openAuthority } = useUi();
  const [showTrusted, setShowTrusted] = useState(false);
  const risk = riskMeta(contact.risk_level);
  const text = contactSummaryText(contact);

  const share = async () => {
    if (!(await shareText(`סיכום שיחה – ${contact.name}`, text))) await copyText(text);
  };

  const download = async () => {
    const saved = await downloadTextFile(`bigsis-summary-${contact.name}.txt`, text);
    if (!saved) {
      showToast("לא הצלחתי לשמור קובץ. אפשר לצלם מסך.");
      return;
    }
    showToast({
      message: "קובץ הסיכום נשמר בהצלחה",
      subtitle: saved.location,
      actionLabel: "פתיחה",
      duration: 7000,
      onAction: async () => {
        const status = await saved.open?.();
        if (status === "no_app") showToast("לא נמצאה אפליקציה לפתיחת הקובץ. אפשר לפתוח אותו מתיקיית ההורדות.");
      },
    });
  };

  const formalReport = () => {
    onClose();
    generateReport({ contact });
  };

  return (
    <Modal title={`סיכום ותיעוד – ${contact.name}`} onClose={onClose} placement="sheet" className="max-h-[88%] flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-[#F1E2E6]">
        <div>
          <h3 className="font-extrabold text-lg text-[#2A1821]">סיכום ותיעוד</h3>
          <p className="text-[11px] text-[#6D5863]">אפשר לשלוח למבוגר שאת סומכת עליו — הורה, יועצת או מוקד 105</p>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      <div className="flex-1 overflow-y-auto scroll-thin py-3 space-y-3">
        <div className="bg-[#FDF9FA] border border-[#F1E2E6] rounded-2xl p-4 space-y-2.5 text-xs text-[#4A3640]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-extrabold text-sm text-[#2A1821]">{contact.name}</div>
              <div className="text-[#6D5863]">{platformLabels(contact.platforms)}</div>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${risk.badgeBg} ${risk.badgeText}`}>
              <RiskDot className={`w-1.5 h-1.5 ${risk.dotBg}`} />
              {risk.label}
            </span>
          </div>
          <div>
            <div className="font-bold text-[#2A1821] mb-1">מה זוהה בשיחה</div>
            {contact.detected_patterns.length ? (
              <ul className="space-y-1.5">
                {contact.detected_patterns.map((p) => (
                  <li key={p.text} className="flex items-start gap-2">
                    <RiskDot className={`w-2 h-2 mt-1.5 ${riskMeta(p.severity).dotBg}`} />
                    <span className="leading-snug">{p.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>עד כה לא זוהו דפוסים חריגים.</p>
            )}
          </div>
          <p className="text-[11px] text-[#947E89]">הסיכום נשמר רק במכשיר שלך ולא נשלח לאף גורם בלי שתחליטי.</p>
        </div>

        <div className="space-y-2">
          <div className="text-sm font-bold text-[#2A1821]">איך לשלוח?</div>
          <Button onClick={() => (emergencyContacts.length ? setShowTrusted((v) => !v) : navigate("/emergency"))}>
            <Users className="w-4 h-4" />
            <span>{emergencyContacts.length ? "שליחה לאיש החירום שלי" : "הוספת איש חירום כדי לשלוח"}</span>
          </Button>

          {showTrusted && (
            <div className="space-y-2 animate-fade-in">
              {emergencyContacts.map((ec) => (
                <div key={ec.id} className="flex items-center justify-between gap-2 bg-white border border-[#F1E2E6] rounded-2xl p-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#2A1821] truncate">{ec.name}</div>
                    <div className="text-[11px] text-[#6D5863]">{ec.relation}</div>
                  </div>
                  <div className="flex gap-1.5 flex-shrink-0">
                    <button type="button" onClick={() => openWhatsApp(ec.phone, text)}
                      className="px-3 py-1.5 rounded-full bg-[#C84B6E] hover:bg-[#B23D5E] text-white text-xs font-bold">וואטסאפ</button>
                    <button type="button" onClick={() => sendSms(ec.phone, text)}
                      className="px-3 py-1.5 rounded-full bg-[#FCEEF2] text-[#8C2645] text-xs font-bold flex items-center gap-1">
                      <MessageCircle className="w-3.5 h-3.5" /> SMS
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <Button variant="soft" size="sm" className="!rounded-xl !px-2" onClick={share}>
              {canShare() ? <Share2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{canShare() ? "שיתוף" : "העתקה"}</span>
            </Button>
            <Button variant="soft" size="sm" className="!rounded-xl !px-2" onClick={download}>
              <Download className="w-3.5 h-3.5" />
              <span>הורדה</span>
            </Button>
            <Button variant="dangerSoft" size="sm" className="!rounded-xl !px-2" onClick={() => {
                onClose();
                openAuthority();
              }}>
              <Phone className="w-3.5 h-3.5" />
              <span>גורם מוסמך</span>
            </Button>
          </div>

          <Button variant="muted" size="sm" onClick={formalReport} disabled={isGeneratingReport}>
            {isGeneratingReport ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            <span>הפקת דוח תיעוד (PDF)</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
