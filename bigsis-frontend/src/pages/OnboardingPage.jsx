import { useEffect, useMemo, useState } from "react";
import { Bell, Check, EyeOff, HeartHandshake, Layers, Lock, Search, ShieldCheck, Sparkles, UserPlus, Users, Zap } from "lucide-react";
import { Button, Card, INPUT_CLASS } from "../components/ui";
import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { PERMISSIONS, listPhoneContacts, openAppDetails, requestPermission } from "../services/native";

const ICONS = { notificationAccess: Bell, overlay: Layers, postNotifications: Bell, batteryUnrestricted: Zap };

/**
 * 4.1 Welcome + permissions: one screen at a time, short teen-language text,
 * a "later" button always available, a green check per granted permission, and a final "protection is on".
 */
export default function OnboardingPage() {
  const { native, nativeStatus, refreshNativeStatus, updateSettings } = useAppData();
  const { navigate, params } = useRouter();
  const steps = ["intro", ...(native ? PERMISSIONS.map((p) => p.key) : []), "contact", "done"];
  const [index, setIndex] = useState(() => Math.max(0, steps.indexOf(params.step || "intro")));
  const step = steps[index];

  useEffect(() => {
    refreshNativeStatus();
  }, [step, refreshNativeStatus]);

  const next = () => setIndex((i) => Math.min(i + 1, steps.length - 1));
  const finish = () => {
    updateSettings({ onboarded: true });
    navigate("/", { replace: true });
  };

  return (
    <div className="pt-4 pb-2 min-h-full flex flex-col">
      <Progress count={steps.length} index={index} />
      <div key={step} className="flex-1 flex flex-col animate-page-in">
        {step === "intro" && <Intro onNext={next} />}
        {PERMISSIONS.some((p) => p.key === step) && (
          <PermissionStep
            perm={PERMISSIONS.find((p) => p.key === step)}
            granted={Boolean(nativeStatus?.[step])}
            sdk={nativeStatus?.sdk || 0}
            onNext={next}
          />
        )}
        {step === "contact" && <ContactsStep native={native} onNext={next} />}
        {step === "done" && <Done status={nativeStatus} native={native} onFinish={finish} />}
      </div>
    </div>
  );
}

function Progress({ count, index }) {
  return (
    <div className="flex gap-1.5 mb-6" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`h-1.5 flex-1 rounded-full transition ${i <= index ? "bg-[#C84B6E]" : "bg-[#F0DCE2]"}`} />
      ))}
    </div>
  );
}

function Intro({ onNext }) {
  const points = [
    { icon: HeartHandshake, title: "אני מלווה, לא חוסמת", text: "את ממשיכה לדבר עם מי שבא לך. אני רק מסמנת כשמשהו נראה לא בסדר." },
    { icon: EyeOff, title: "אין הלשנה להורים", text: "שום דבר לא נשלח לאף אחד. את מחליטה אם ולמי לספר." },
    { icon: Lock, title: "תוכן השיחות לא נשמר", text: "ההודעה נבדקת ונמחקת מיד. בטלפון נשאר רק סיכום קצר, אצלך." },
  ];
  return (
    <>
      <img src="/icons/bigsis-logo.png" alt="BigSis" className="w-20 h-auto mb-3 object-contain" />
      <h1 className="text-[28px] font-extrabold text-[#2A1821] leading-tight">
        היי, אני <span className="text-[#C24366]">BigSis</span>
      </h1>
      <p className="text-sm text-[#6D5863] mt-1 mb-5">רגע לפני שמתחילות — שלושה דברים חשובים:</p>
      <div className="space-y-3 flex-1">
        {points.map(({ icon: Icon, title, text }) => (
          <Card key={title} className="p-4 flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FCEEF2] text-[#B83B5E] flex items-center justify-center flex-shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-[15px] text-[#2A1821]">{title}</div>
              <p className="text-xs text-[#6D5863] mt-0.5 leading-relaxed">{text}</p>
            </div>
          </Card>
        ))}
      </div>
      <Button size="lg" className="mt-6" onClick={onNext}>בואי נתחיל</Button>
    </>
  );
}

function PermissionStep({ perm, granted, sdk, onNext }) {
  const Icon = ICONS[perm.key] || ShieldCheck;
  const { refreshNativeStatus } = useAppData();
  const [asked, setAsked] = useState(false);
  const ask = async () => {
    setAsked(true);
    await requestPermission(perm.action);
    refreshNativeStatus();
  };
  const needsRestrictedHint = perm.key === "notificationAccess" && sdk >= 33;

  return (
    <>
      <div className="flex-1 flex flex-col items-center text-center pt-6">
        <div
          className={`w-24 h-24 rounded-[32px] flex items-center justify-center mb-6 transition ${
            granted ? "bg-[#EDF7F3] text-[#28755E]" : "bg-[#FCEEF2] text-[#B83B5E]"
          }`}
        >
          {granted ? <Check className="w-12 h-12" strokeWidth={3} /> : <Icon className="w-11 h-11" />}
        </div>
        <h2 className="text-2xl font-extrabold text-[#2A1821]">{perm.title}</h2>
        <p className="text-sm text-[#4A3640] mt-3 leading-relaxed max-w-[300px]">{perm.why}</p>
        {granted && <p className="mt-4 text-sm font-bold text-[#28755E]">אושר ✓</p>}

        {!granted && asked && needsRestrictedHint && (
          <div className="mt-5 bg-[#FDF2EC] border border-[#ECC9B8] rounded-2xl p-3 text-xs text-[#743C23] text-right leading-relaxed">
            כתוב ״הגדרה מוגבלת״? זה קורה באפליקציות שהותקנו לא מהחנות. פתחי את ״פרטי האפליקציה״ ← ⋮ למעלה ←
            ״התרת הגדרות מוגבלות״, ואז חזרי לכאן.
            <button type="button" onClick={openAppDetails} className="block mt-2 font-bold text-[#B83B5E] underline">
              פתיחת פרטי האפליקציה
            </button>
          </div>
        )}
      </div>

      <div className="space-y-2.5 mt-6">
        {granted ? (
          <Button size="lg" onClick={onNext}>המשיכי</Button>
        ) : (
          <Button size="lg" onClick={ask}>לאישור</Button>
        )}
        {!granted && (
          <Button variant="muted" onClick={onNext}>מאוחר יותר</Button>
        )}
      </div>
    </>
  );
}

/** Shown in the web demo, where the phone book is not available. */
const SAMPLE_PHONE_BOOK = [
  { name: "אמא", phone: "050-1111111" },
  { name: "אבא", phone: "050-2222222" },
  { name: "נועה מהכיתה", phone: "052-3333333" },
  { name: "יעל", phone: "054-4444444" },
  { name: "עומר מהחוג", phone: "053-5555555" },
  { name: "רון מהמשחק", phone: "058-6666666" },
  { name: "סבתא", phone: "02-7777777" },
];

/**
 * Opt-out model, step 1: choose which saved contacts to monitor (none pre-selected —
 * family and close friends usually don't need it). Unknown senders are handled automatically.
 */
function ContactsStep({ native, onNext }) {
  const { addPhoneBookContacts, settings } = useAppData();
  const { showToast } = useUi();
  const [book, setBook] = useState(native ? null : SAMPLE_PHONE_BOOK);
  const [denied, setDenied] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [query, setQuery] = useState("");

  const load = async () => {
    const res = await listPhoneContacts();
    if (!res?.granted) {
      setDenied(true);
      return;
    }
    setDenied(false);
    setBook(res.contacts || []);
  };

  useEffect(() => {
    if (native) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [native]);

  const shown = useMemo(
    () => (book || []).filter((c) => !query.trim() || c.name.toLowerCase().includes(query.trim().toLowerCase())),
    [book, query]
  );
  const key = (c) => `${c.name}|${c.phone}`;
  const toggle = (c) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key(c)) ? next.delete(key(c)) : next.add(key(c));
      return next;
    });

  const confirm = () => {
    const chosen = (book || []).filter((c) => selected.has(key(c)));
    const count = addPhoneBookContacts(chosen);
    if (count) showToast(`${count} אנשי קשר נוספו למעקב`);
    onNext();
  };

  return (
    <>
      <div className="text-center">
        <div className="w-16 h-16 mx-auto rounded-[24px] bg-[#FCEEF2] text-[#B83B5E] flex items-center justify-center mb-3">
          <Users className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-extrabold text-[#2A1821]">את מי ללוות?</h2>
        <p className="text-sm text-[#4A3640] mt-2 leading-relaxed">
          בחרי מאנשי הקשר שלך את מי שכדאי ללוות. שיחות עם מי שלא תבחרי — לא נבדקות.
        </p>
      </div>

      <div className="mt-3 bg-[#FCEEF2] rounded-2xl p-3 text-xs text-[#8C2645] flex items-start gap-2 leading-relaxed">
        <Sparkles className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <span>
          ומי שלא שמור אצלך וכותב לך לראשונה (מספר לא מוכר או חשבון חדש)? אלווה אותו אוטומטית ל-{settings.trialDays} ימים,
          ואחר כך תחליטי אם להמשיך.
        </span>
      </div>

      <div className="flex-1 min-h-0 mt-3 flex flex-col">
        {denied ? (
          <Card className="p-4 text-center space-y-2">
            <p className="text-sm text-[#4A3640]">כדי להציג את אנשי הקשר צריך לאשר גישה אליהם. הם נשארים רק בטלפון שלך.</p>
            <Button size="sm" onClick={load}>לאישור גישה לאנשי הקשר</Button>
          </Card>
        ) : !book ? (
          <p className="text-center text-sm text-[#6D5863] py-6">טוענת את אנשי הקשר...</p>
        ) : (
          <>
            <div className="flex items-center gap-2 mb-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#A58F99]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="חיפוש איש קשר"
                  aria-label="חיפוש איש קשר"
                  className={`${INPUT_CLASS} pr-9`}
                />
              </div>
              <button
                type="button"
                onClick={() => setSelected(selected.size === shown.length ? new Set() : new Set(shown.map(key)))}
                className="text-xs font-bold text-[#B83B5E] flex-shrink-0 px-1"
              >
                {selected.size === shown.length && shown.length ? "ניקוי" : "בחירת הכול"}
              </button>
            </div>
            <ul className="space-y-1.5 overflow-y-auto scroll-thin max-h-[300px] pl-1">
              {shown.map((c) => {
                const on = selected.has(key(c));
                return (
                  <li key={key(c)}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggle(c)}
                      className={`w-full flex items-center gap-3 rounded-2xl px-3 py-2.5 border text-right transition ${
                        on ? "border-[#E5B3C2] bg-[#FFF8FA]" : "border-[#F1E2E6] bg-white"
                      }`}
                    >
                      <span className={`w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 ${on ? "bg-[#C84B6E] text-white" : "border-2 border-[#E2CFD5]"}`}>
                        {on && <Check className="w-4 h-4" strokeWidth={3} />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-[#2A1821] truncate">{c.name}</span>
                        <span className="block text-[11px] text-[#6D5863]" dir="ltr">{c.phone}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {shown.length === 0 && <li className="text-center text-xs text-[#6D5863] py-4">לא נמצאו אנשי קשר</li>}
            </ul>
            <p className="text-[11px] text-[#947E89] mt-2">
              מי שתבחרי ילווה בוואטסאפ ובטלגרם. אפשר להוסיף אפליקציות ושמות משתמש לכל אחד אחר כך.
            </p>
          </>
        )}
      </div>

      <div className="space-y-2.5 mt-4">
        <Button size="lg" onClick={confirm}>
          <UserPlus className="w-4 h-4" />
          <span>{selected.size ? `ללוות ${selected.size} אנשי קשר` : "המשיכי בלי לבחור"}</span>
        </Button>
      </div>
    </>
  );
}

function Done({ status, native, onFinish }) {
  const missing = native ? PERMISSIONS.filter((p) => !status?.[p.key]) : [];
  const full = missing.length === 0;
  return (
    <>
      <div className="flex-1 flex flex-col items-center text-center pt-6">
        <div
          className={`w-24 h-24 rounded-[32px] flex items-center justify-center mb-6 ${
            full ? "bg-[#EDF7F3] text-[#28755E]" : "bg-[#FDF2EC] text-[#9A5536]"
          }`}
        >
          <ShieldCheck className="w-12 h-12" />
        </div>
        <h2 className="text-2xl font-extrabold text-[#2A1821]">{full ? "ההגנה פעילה" : "ההגנה פעילה חלקית"}</h2>
        <p className="text-sm text-[#4A3640] mt-3 leading-relaxed max-w-[300px]">
          {full
            ? "מעכשיו אני מלווה בשקט את השיחות שבחרת. אפשר לכבות אותי בכל רגע מהמסך הראשי."
            : "אפשר להשלים את ההרשאות שחסרות בכל זמן מההגדרות."}
        </p>
        {native && (
          <ul className="mt-5 space-y-2 text-sm text-right w-full max-w-[300px]">
            {PERMISSIONS.map((p) => (
              <li key={p.key} className="flex items-center justify-between bg-white rounded-2xl px-4 py-2.5 border border-[#F1E2E6]">
                <span className="text-[#2A1821] font-semibold">{p.title}</span>
                {status?.[p.key] ? (
                  <Check className="w-5 h-5 text-[#349477]" strokeWidth={3} />
                ) : (
                  <span className="text-xs text-[#9A5536] font-bold">חסר</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Button size="lg" className="mt-6" onClick={onFinish}>למסך הראשי</Button>
    </>
  );
}
