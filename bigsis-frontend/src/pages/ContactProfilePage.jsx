import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Clock, FileSearch, FileText, Lock, Pause, Phone, Play, RefreshCw, Sparkles, ThumbsUp, Trash2, UserPlus, X } from "lucide-react";
import ContactSummaryModal from "../components/ContactSummaryModal";
import PlatformPicker, { AppBadge, cleanHandles } from "../components/PlatformPicker";
import { formatStamp } from "../components/reportFormat";
import { riskMeta } from "../components/riskMeta";
import { BackButton, Button, Card, ContactAvatar, RiskDot } from "../components/ui";
import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { platformLabel, platformLabels, platformMeta } from "../services/platforms";
import { daysLeft } from "../services/storage";

export default function ContactProfilePage({ id }) {
  const { contacts, removeContact, updateContact, promoteContact, markContactSafe, clearContactSummary } = useAppData();
  const { navigate, params } = useRouter();
  const { showToast, openAuthority, generateReport, isGeneratingReport } = useUi();
  const contact = contacts.find((c) => c.id === id && c.status !== "ignored");
  const [showSummary, setShowSummary] = useState(false);
  const [editApps, setEditApps] = useState(null);

  // Opened from the bubble's "document as PDF": open the report once the incident has arrived.
  const reportOpened = useRef(false);
  const incidentCount = contact?.incidents.length || 0;
  useEffect(() => {
    if (params.report !== "1" || reportOpened.current || !contact || incidentCount === 0) return;
    reportOpened.current = true;
    generateReport({ contact });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.report, incidentCount]);

  if (!contact) {
    return (
      <div className="space-y-4 pt-2">
        <BackButton />
        <Card className="p-5 text-center text-sm text-[#6B6584]">איש הקשר לא נמצא (ייתכן שהוסר).</Card>
      </div>
    );
  }

  const risk = riskMeta(contact.risk_level);
  const pending = contact.status === "trial" || contact.status === "undecided";

  const stopTracking = () => {
    removeContact(contact.id);
    navigate("/", { replace: true });
    showToast(pending ? "בסדר, לא ננטר את איש הקשר הזה" : "הופסק המעקב אחרי השיחה");
  };

  const saveApps = () => {
    if (!editApps.platforms.length) return showToast("יש להפעיל לפחות אפליקציה אחת");
    updateContact(contact.id, { platforms: editApps.platforms, handles: cleanHandles(editApps) });
    setEditApps(null);
    showToast("האפליקציות והשמות נשמרו");
  };

  return (
    <div className="space-y-4 pt-2">
      <BackButton />

      <div className="flex items-center gap-4 pt-1">
        <ContactAvatar name={contact.name} level={contact.risk_level} size="lg" />
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold text-[#1E1B3A] truncate">{contact.name}</h2>
          <p className="text-sm text-[#6B6584]">{platformLabels(contact.platforms)}</p>
          <StatusLine contact={contact} />
        </div>
      </div>

      {pending && (
        <div className="bg-gradient-to-br from-[#F4F0FC] to-[#FDF2F8] border border-[#E5DDF7] rounded-[24px] p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <Clock className="w-5 h-5 text-[#5B3FD1] flex-shrink-0 mt-0.5" />
            <p className="text-sm text-[#3B2F7E] leading-relaxed">
              {contact.status === "trial"
                ? `${contact.name} כתב/ה לך לראשונה, אז אני מלווה את השיחה אוטומטית עוד ${daysLeft(contact.trialEndsAt)} ימים. רוצה שאמשיך גם אחר כך?`
                : "הליווי הזמני הסתיים. רק להזכיר שטרם הוחלט לגביו/ה — להמשיך ללוות את השיחה?"}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              size="sm"
              onClick={() => {
                promoteContact(contact.id);
                showToast(`${contact.name} נוסף למעקב הקבוע`);
              }}
            >
              <UserPlus className="w-4 h-4" />
              <span>להוסיף למעקב קבוע</span>
            </Button>
            <Button variant="muted" size="sm" className="!bg-white" onClick={stopTracking}>
              <X className="w-4 h-4" />
              <span>לא לנטר</span>
            </Button>
          </div>
        </div>
      )}

      <div className={`bg-white rounded-[24px] p-4 border-2 ${risk.borderColor} shadow-sm flex items-start gap-3`}>
        <RiskDot className={`w-3.5 h-3.5 mt-1.5 ${risk.dotBg}`} />
        <div>
          <div className={`font-extrabold text-lg ${risk.badgeText}`}>{risk.label}</div>
          <div className="text-xs text-[#6B6584] mt-0.5">{risk.subtitle}</div>
        </div>
      </div>

      <Card className="rounded-[26px] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-base text-[#1E1B3A] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#5B3FD1]" />
            <span>תמצית פרופיל מקומית</span>
          </h3>
          {(contact.conversation_summary || (contact.claimed_facts?.length > 0)) && (
            <button
              type="button"
              onClick={() => {
                clearContactSummary(contact.id);
                showToast("התמצית המקומית אופסה");
              }}
              className="text-[11px] font-bold text-[#7D7696] hover:text-[#BE123C] flex items-center gap-1 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>איפוס</span>
            </button>
          )}
        </div>
        {contact.conversation_summary || (contact.claimed_facts?.length > 0) ? (
          <div className="space-y-2.5">
            {contact.conversation_summary && (
              <p className="text-sm text-[#35304D] leading-relaxed">{contact.conversation_summary}</p>
            )}
            {contact.claimed_facts?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {contact.claimed_facts.map((fact) => (
                  <span
                    key={fact}
                    className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                      fact.startsWith("סתירה")
                        ? "bg-[#FCE7F3] text-[#9D174D] border border-[#F9A8D4]"
                        : "bg-[#F4F0FC] text-[#3B2F7E] border border-[#E5DDF7]"
                    }`}
                  >
                    {fact}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#6B6584] leading-relaxed">
            עדיין לא נאספו פרטים מוצהרים בשיחה הזו. כשייאספו עובדות (כמו גיל או אזור), הן יופיעו כאן לזיהוי סתירות ודפוסים מתמשכים.
          </p>
        )}
        <p className="text-[11px] text-[#7D7696] flex items-center gap-1">
          <Lock className="w-3 h-3 flex-shrink-0" />
          <span>נשמר בארגז החול המקומי בלבד · ללא תוכן הודעות</span>
        </p>
      </Card>

      <Card className="rounded-[26px] p-5">
        <h3 className="font-extrabold text-base text-[#1E1B3A] mb-3">התראות אחרונות</h3>
        {contact.incidents.length === 0 ? (
          <p className="text-sm text-[#6B6584]">עד כה לא זוהו הודעות חריגות בשיחה הזו.</p>
        ) : (
          <ol className="space-y-3">
            {contact.incidents.slice(0, 6).map((i) => (
              <li key={i.at} className="flex items-start gap-2.5">
                <RiskDot className={`w-2.5 h-2.5 mt-1.5 ${riskMeta(i.level).dotBg}`} />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1E1B3A] leading-snug">{i.title || "התראה"}</div>
                  <div className="text-[11px] text-[#6B6584]">
                    {formatStamp(i.at)}{i.platform ? ` · ${platformLabel(i.platform)}` : ""}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
        {contact.incidents.length > 0 && (
          <Button variant="soft" size="sm" className="mt-4" onClick={() => generateReport({ contact })} disabled={isGeneratingReport}>
            {isGeneratingReport ? <RefreshCw className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            <span>הפקת דוח תיעוד (PDF)</span>
          </Button>
        )}
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-sm font-bold text-[#1E1B3A]">אפליקציות ושמות</div>
          {!editApps && (
            <button
              type="button"
              onClick={() => setEditApps({ platforms: contact.platforms, handles: contact.handles })}
              className="text-xs font-bold text-[#5B3FD1]"
            >
              עריכה
            </button>
          )}
        </div>
        {editApps ? (
          <>
            <PlatformPicker value={editApps} onChange={setEditApps} nameHint={contact.name} />
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" onClick={saveApps}>שמירה</Button>
              <Button variant="muted" size="sm" onClick={() => setEditApps(null)}>ביטול</Button>
            </div>
          </>
        ) : (
          <ul className="space-y-2">
            {contact.platforms.map((k) => (
              <li key={k} className="flex items-center gap-2.5">
                <AppBadge platform={platformMeta(k)} size={26} />
                <span className="text-xs font-bold text-[#1E1B3A]">{platformLabel(k)}</span>
                <span className="text-xs text-[#6B6584] truncate" dir="auto">{contact.handles[k] || contact.name}</span>
              </li>
            ))}
            {contact.phone && (
              <li className="text-xs text-[#6B6584]">
                טלפון: <span dir="ltr">{contact.phone}</span>
              </li>
            )}
          </ul>
        )}
      </Card>

      <button
        type="button"
        onClick={() => setShowSummary(true)}
        className="w-full text-right bg-[#F4F0FC] border border-[#E5DDF7] hover:bg-[#EDE6FB] hover:border-[#D6CBF3] rounded-[22px] p-4 flex items-center justify-between gap-3 transition active:scale-[0.99]"
      >
        <div>
          <div className="font-bold text-sm text-[#3B2F7E] flex items-center gap-1.5">
            <Lock className="w-4 h-4" />
            <span>התוכן של השיחות לא נשמר</span>
          </div>
          <p className="text-xs text-[#5E547A] mt-1">רק הסיכום הזה נשאר, ורק בטלפון שלך.</p>
          <p className="text-xs font-bold text-[#5B3FD1] mt-2">לפתיחת הסיכום ושליחה למבוגר שאת סומכת עליו</p>
        </div>
        <ChevronLeft className="w-5 h-5 text-[#5B3FD1] flex-shrink-0" />
      </button>

      <div className="space-y-2.5">
        <Button variant="soft" onClick={() => navigate(`/check?contact=${contact.id}`)}>
          <FileSearch className="w-4 h-4" />
          <span>בדיקה ידנית של הודעה ממנו</span>
        </Button>
        {contact.risk_level !== "none" && (
          <Button
            variant="soft"
            onClick={() => {
              markContactSafe(contact.id);
              showToast("סומן שהכול בסדר — חזר לירוק");
            }}
          >
            <ThumbsUp className="w-4 h-4" />
            <span>הכול בסדר עם השיחה הזו</span>
          </Button>
        )}
        {!pending && (
          <>
            <Button
              variant="muted"
              onClick={() => {
                updateContact(contact.id, { paused: !contact.paused });
                showToast(contact.paused ? "המעקב חזר לפעול" : "המעקב הושהה");
              }}
            >
              {contact.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              <span>{contact.paused ? "להמשיך ללוות את השיחה" : "להשהות את המעקב"}</span>
            </Button>
            <Button variant="muted" onClick={stopTracking}>
              להפסיק לעקוב אחרי השיחה הזו
            </Button>
          </>
        )}
      </div>

      <Button variant="danger" size="lg" onClick={() => openAuthority({ contactId: contact.id })}>
        <Phone className="w-4 h-4" />
        <span>התקשר לגורם מוסמך</span>
      </Button>

      {showSummary && <ContactSummaryModal contact={contact} onClose={() => setShowSummary(false)} />}
    </div>
  );
}

function StatusLine({ contact }) {
  if (contact.paused) return <p className="text-xs font-bold text-[#6B6584] mt-0.5">המעקב מושהה</p>;
  if (contact.status === "trial") {
    return <p className="text-xs font-bold text-[#5B3FD1] mt-0.5">ליווי זמני · עוד {daysLeft(contact.trialEndsAt)} ימים</p>;
  }
  if (contact.status === "undecided") return <p className="text-xs font-bold text-[#B45309] mt-0.5">טרם הוחלט · לא במעקב</p>;
  return null;
}
