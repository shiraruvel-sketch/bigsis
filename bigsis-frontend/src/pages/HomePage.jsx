import { useState } from "react";
import { AlertTriangle, BookOpen, ChevronDown, ChevronLeft, ChevronUp, FileSearch, MessageCircle, Phone, Plus, Settings, Sparkles, Users } from "lucide-react";
import { Button, Card, ContactAvatar, RiskBadge, RiskDot, ToggleSwitch } from "../components/ui";
import { isActive, useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { missingPermissions } from "../services/native";
import { platformLabels } from "../services/platforms";
import { daysLeft } from "../services/storage";

export default function HomePage() {
  const { contacts, native, settings } = useAppData();
  const { navigate } = useRouter();
  const { openAuthority } = useUi();
  const monitored = contacts.filter((c) => c.status === "monitored" || c.status === "trial");
  const undecided = contacts.filter((c) => c.status === "undecided");

  return (
    <div className="space-y-5 pt-2">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[28px] font-extrabold text-[#1E1B3A] tracking-tight leading-tight">האחות הגדולה</h1>
          <p className="text-sm text-[#6B6584] mt-0.5">איתך בשיחות, לא מעל הראש שלך</p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/settings")}
          aria-label="הגדרות"
          className="w-11 h-11 rounded-2xl bg-white shadow-[0_4px_14px_rgba(30,27,58,0.06)] border border-[#EFEBF8] flex items-center justify-center text-[#4F3FA3] hover:bg-[#F4F0FC] transition"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>

      <ProtectionCard />
      <PartialProtectionBanner />

      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[17px] font-extrabold text-[#1E1B3A]">שיחות במעקב</h2>
          <button
            type="button"
            onClick={() => navigate("/add")}
            className="px-3.5 py-1.5 rounded-full bg-[#F4F0FC] hover:bg-[#EAE3FA] text-[#4F3FA3] text-xs font-bold transition flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>הוספה</span>
          </button>
        </div>

        {monitored.length === 0 ? (
          <Card className="p-5 text-center">
            <p className="text-sm text-[#6B6584] mb-2">עדיין אין שיחות במעקב.</p>
            <button type="button" onClick={() => navigate("/add")} className="text-xs font-bold text-[#5B3FD1] underline">
              הוסיפי איש קשר ראשון
            </button>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {monitored.map((c) => <ContactRow key={c.id} contact={c} onOpen={() => navigate(`/contact/${c.id}`)} />)}
          </div>
        )}
        <p className="text-[11px] text-[#7D7696] mt-2 flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-[#5B3FD1] flex-shrink-0" />
          מי שכותב לך לראשונה ולא שמור אצלך — מלווה אוטומטית ל-{settings.trialDays} ימים.
        </p>
      </section>

      {undecided.length > 0 && <UndecidedSection contacts={undecided} onOpen={(c) => navigate(`/contact/${c.id}`)} />}

      {!native && (
        <Button onClick={() => navigate(`/simulator${monitored[0] ? `?contact=${monitored[0].id}` : ""}`)}>
          <MessageCircle className="w-4 h-4" />
          <span>בדיקת התראה חיה בצ׳אט</span>
        </Button>
      )}

      <Button variant="danger" size="lg" onClick={() => openAuthority()}>
        <Phone className="w-4 h-4" />
        <span>התקשרי לגורם מוסמך</span>
      </Button>

      <div className="grid grid-cols-2 gap-3.5">
        <QuickTile
          label="בדיקה ידנית"
          icon={<FileSearch className="w-5 h-5" />}
          iconClass="text-[#5B3FD1]"
          className="bg-gradient-to-br from-[#F4F0FC] to-[#EAE3FA] hover:from-[#ECE6FA] hover:to-[#E2D8F8] border-[#E5DDF7]"
          onClick={() => navigate("/check")}
        />
        <QuickTile
          label="אנשי חירום"
          icon={<Users className="w-5 h-5" />}
          iconClass="text-[#E11D48]"
          className="bg-gradient-to-br from-[#FFF4F1] to-[#FDE7E2] hover:from-[#FDECE7] hover:to-[#FCDCD5] border-[#FADBD4]"
          onClick={() => navigate("/emergency")}
        />
      </div>

      <button
        type="button"
        onClick={() => navigate("/guide")}
        className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#F8F6FD] hover:bg-[#EFEAFD] border border-[#D9CEF5] text-[#4F3FA3] text-sm font-bold flex items-center justify-between gap-2 transition active:scale-[0.99] shadow-[0_2px_10px_rgba(79,63,163,0.06)]"
      >
        <span className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-white border border-[#E5DDF7] flex items-center justify-center text-[#5B3FD1] flex-shrink-0">
            <BookOpen className="w-4 h-4" />
          </span>
          <span className="underline underline-offset-4 decoration-[#C4B5FD]">מדריך: מה מסוכן ולמה</span>
        </span>
        <ChevronLeft className="w-4 h-4 text-[#5B3FD1] flex-shrink-0" />
      </button>
    </div>
  );
}

function ContactRow({ contact: c, onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full bg-white rounded-[22px] p-3.5 shadow-[0_4px_18px_-4px_rgba(30,27,58,0.06)] border border-[#F2EEF9] hover:border-[#DED5F6] hover:shadow-md transition flex items-center justify-between gap-2 text-right"
    >
      <div className="flex items-center gap-3 min-w-0">
        <ContactAvatar name={c.name} level={c.risk_level} />
        <div className="min-w-0">
          <div className="font-bold text-[#1E1B3A] text-[15px] truncate" dir="auto">{c.name}</div>
          <div className="text-xs text-[#6B6584] truncate">
            {platformLabels(c.platforms)}
            {c.status === "trial" && <span className="text-[#5B3FD1] font-bold"> · ליווי זמני, עוד {daysLeft(c.trialEndsAt)} ימים</span>}
          </div>
        </div>
      </div>
      {c.paused ? (
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#F1EFF6] text-[#6B6584] flex-shrink-0">מושהה</span>
      ) : (
        <RiskBadge level={c.risk_level} />
      )}
    </button>
  );
}

/** Trial ended without a decision: a gentle, collapsible reminder below the monitored list. */
function UndecidedSection({ contacts, onOpen }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="bg-[#FBFAFF] border border-dashed border-[#D6CBF3] rounded-[24px] p-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-right px-1"
      >
        <div className="min-w-0">
          <div className="font-extrabold text-[14px] text-[#3B2F7E]">נוספו אנשי קשר חדשים – האם תרצי לנטר אותם?</div>
          <div className="text-[11px] text-[#6B6584] mt-0.5">רק להזכיר שטרם הוחלט לגביהם · {contacts.length}</div>
        </div>
        <span className="w-8 h-8 rounded-full bg-white border border-[#EFEBF8] flex items-center justify-center text-[#5B3FD1] flex-shrink-0">
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>
      {open && (
        <div className="space-y-2 mt-3 animate-fade-in">
          {contacts.map((c) => <ContactRow key={c.id} contact={c} onOpen={() => onOpen(c)} />)}
        </div>
      )}
    </section>
  );
}

/** 4.1: permission check on every open — a revoked permission shows "partly off" with a fix button. */
function PartialProtectionBanner() {
  const { settings, nativeStatus } = useAppData();
  const { navigate } = useRouter();
  const missing = missingPermissions(nativeStatus);
  if (!settings.protectionOn || missing.length === 0) return null;
  return (
    <div role="alert" className="bg-[#FFFBEB] border border-[#FCD34D] rounded-[22px] p-4 flex items-center gap-3">
      <AlertTriangle className="w-5 h-5 text-[#B45309] flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="font-extrabold text-sm text-[#78350F]">ההגנה מושבתת חלקית</div>
        <div className="text-xs text-[#92400E] truncate">חסר: {missing.map((p) => p.title).join(", ")}</div>
      </div>
      <button
        type="button"
        onClick={() => navigate(`/welcome?step=${missing[0].key}`)}
        className="px-3.5 py-2 rounded-full bg-[#B45309] text-white text-xs font-bold flex-shrink-0"
      >
        תיקון
      </button>
    </div>
  );
}

function ProtectionCard() {
  const { contacts, settings, updateSettings, refreshNativeStatus } = useAppData();
  const { showToast } = useUi();
  const on = settings.protectionOn;
  const active = contacts.filter(isActive).length;

  const toggle = async () => {
    updateSettings({ protectionOn: !on });
    if (on) return showToast("ההגנה כבויה. הבועה וההתראה הקבועה הוסרו");
    // Turning back on re-checks permissions (4.14).
    const status = await refreshNativeStatus();
    const missing = missingPermissions(status);
    showToast(missing.length ? "ההגנה הופעלה, אבל חסרות הרשאות" : "ההגנה הופעלה ברקע");
  };

  return (
    <div
      className={`relative overflow-hidden rounded-[28px] p-6 transition-all duration-300 flex items-center justify-between text-white ${
        on
          ? "bg-gradient-to-br from-[#372B7A] via-[#4F3FA3] to-[#6E52D4] shadow-[0_14px_32px_-10px_rgba(79,63,163,0.45)]"
          : "bg-gradient-to-br from-[#59536E] to-[#454059] text-white/90"
      }`}
    >
      <div className="pointer-events-none absolute -top-10 -left-10 w-36 h-36 rounded-full bg-white/10 blur-2xl" />
      <div className="relative z-10">
        <div className="flex items-center gap-2">
          <RiskDot className={`w-2.5 h-2.5 ${on ? "bg-[#6EE7B7] shadow-[0_0_10px_#6EE7B7]" : "bg-white/40"}`} />
          <div className="text-xl font-extrabold">{on ? "ההגנה פעילה" : "ההגנה כבויה"}</div>
        </div>
        <div className="text-xs text-[#E4DDFC] mt-1.5 font-medium">
          {on ? `מלווה ${active} שיחות בשקט ברקע` : "לחצי על המתג כדי להפעיל מחדש"}
        </div>
      </div>
      <div className="relative z-10">
        <ToggleSwitch
          checked={on}
          onToggle={toggle}
          label="הפעלה או השהיה של ההגנה"
          trackClassName="w-[70px] h-[38px]"
          checkedClassName="bg-[#FFAD96] justify-start"
          uncheckedClassName="bg-white/25 justify-end"
          knobClassName="w-[30px] h-[30px] shadow-md"
        />
      </div>
    </div>
  );
}

function QuickTile({ label, icon, iconClass, className, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`border rounded-[24px] p-4 text-right flex flex-col justify-between h-28 transition ${className}`}
    >
      <div className={`w-10 h-10 rounded-xl bg-white/90 shadow-sm flex items-center justify-center ${iconClass}`}>{icon}</div>
      <span className="font-extrabold text-[#1E1B3A] text-[15px]">{label}</span>
    </button>
  );
}
