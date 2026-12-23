import { AlertTriangle, BookOpen, ChevronLeft, FileSearch, Phone, Plus, Settings, Sparkles, Users } from "lucide-react";
import { Button, Card, ContactAvatar, RiskBadge, RiskDot, ToggleSwitch } from "../components/ui";
import { isActive, useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { missingPermissions } from "../services/native";
import { platformLabels } from "../services/platforms";
import { daysLeft } from "../services/storage";

export default function HomePage() {
  const { contacts, settings } = useAppData();
  const { navigate } = useRouter();
  const { openAuthority } = useUi();
  const monitored = contacts.filter((c) => c.status === "monitored" || c.status === "trial");

  return (
    <div className="space-y-5 pt-2">
      <div className="flex items-start justify-between">
        <div>
          <h1
            dir="ltr"
            aria-label="BigSis"
            className="inline-flex items-baseline text-[32px] font-extrabold text-[#C24366] tracking-tight leading-none"
          >
            <img
              src="/icons/bigsis-b.png"
              alt="B"
              className="inline-block h-[0.84em] w-auto object-contain mr-[1px] translate-y-[1px]"
            />
            <span>igSis</span>
          </h1>
          <p className="text-sm text-[#6D5863] mt-1">איתך בשיחות, לא מעל הראש שלך</p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/settings")}
          aria-label="הגדרות"
          className="w-11 h-11 rounded-2xl bg-white shadow-[0_2px_8px_rgba(94,25,48,0.04)] border border-[#F1E2E6] flex items-center justify-center text-[#A63456] hover:bg-[#FCEEF2] transition"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>

      <ProtectionCard />
      <PartialProtectionBanner />

      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[17px] font-extrabold text-[#2A1821]">שיחות במעקב</h2>
          <button
            type="button"
            onClick={() => navigate("/add")}
            className="px-3.5 py-1.5 rounded-full bg-[#FCEEF2] hover:bg-[#F7DCE4] text-[#8C2645] text-xs font-bold transition flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>הוספה</span>
          </button>
        </div>

        {monitored.length === 0 ? (
          <Card className="p-5 text-center">
            <p className="text-sm text-[#6D5863] mb-2">עדיין אין שיחות במעקב.</p>
            <button type="button" onClick={() => navigate("/add")} className="text-xs font-bold text-[#B83B5E] underline">
              הוסיפי איש קשר ראשון
            </button>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {monitored.map((c) => <ContactRow key={c.id} contact={c} onOpen={() => navigate(`/contact/${c.id}`)} />)}
          </div>
        )}
        <p className="text-[11px] text-[#947E89] mt-2 flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-[#C84B6E] flex-shrink-0" />
          מי שכותב לך לראשונה ולא שמור אצלך — מלווה אוטומטית ל-{settings.trialDays} ימים.
        </p>
      </section>

      <Button variant="danger" size="lg" onClick={() => openAuthority()}>
        <Phone className="w-4 h-4" />
        <span>התקשרי לגורם מוסמך</span>
      </Button>

      <div className="grid grid-cols-2 gap-3.5">
        <QuickTile
          label="בדיקה ידנית"
          icon={<FileSearch className="w-5 h-5" />}
          iconClass="text-[#B83B5E] bg-[#FCE6EC]"
          className="bg-[#FFF5F7] hover:bg-[#FDEBEF] border-[#F3D8DF]"
          onClick={() => navigate("/check")}
        />
        <QuickTile
          label="אנשי חירום"
          icon={<Users className="w-5 h-5" />}
          iconClass="text-[#8C2645] bg-[#F5DCE4]"
          className="bg-[#FAF0F3] hover:bg-[#F5E3E9] border-[#ECD0D9]"
          onClick={() => navigate("/emergency")}
        />
      </div>

      <button
        type="button"
        onClick={() => navigate("/guide")}
        className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-white hover:bg-[#FFF5F7] border border-[#F1E2E6] text-[#8C2645] text-sm font-bold flex items-center justify-between gap-2 transition active:scale-[0.99] shadow-[0_2px_8px_rgba(94,25,48,0.04)]"
      >
        <span className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-[#FCEEF2] border border-[#F0D3DC] flex items-center justify-center text-[#B83B5E] flex-shrink-0">
            <BookOpen className="w-4 h-4" />
          </span>
          <span className="underline underline-offset-4 decoration-[#E8B8C6]">מדריך: מה מסוכן ולמה</span>
        </span>
        <ChevronLeft className="w-4 h-4 text-[#B83B5E] flex-shrink-0" />
      </button>
    </div>
  );
}

function ContactRow({ contact: c, onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full bg-white rounded-[22px] p-3.5 shadow-[0_2px_10px_rgba(94,25,48,0.04)] border border-[#F1E2E6] hover:border-[#E5C5CF] transition flex items-center justify-between gap-2 text-right"
    >
      <div className="flex items-center gap-3 min-w-0">
        <ContactAvatar name={c.name} level={c.risk_level} />
        <div className="min-w-0">
          <div className="font-bold text-[#2A1821] text-[15px] truncate" dir="auto">{c.name}</div>
          <div className="text-xs text-[#6D5863] truncate">
            {platformLabels(c.platforms)}
            {c.status === "trial" && <span className="text-[#B83B5E] font-bold"> · ליווי זמני, עוד {daysLeft(c.trialEndsAt)} ימים</span>}
          </div>
        </div>
      </div>
      {c.paused ? (
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#F5ECEF] text-[#6D5863] flex-shrink-0">מושהה</span>
      ) : (
        <RiskBadge level={c.risk_level} />
      )}
    </button>
  );
}

/** 4.1: permission check on every open — a revoked permission shows "partly off" with a fix button. */
function PartialProtectionBanner() {
  const { settings, nativeStatus } = useAppData();
  const { navigate } = useRouter();
  const missing = missingPermissions(nativeStatus);
  if (!settings.protectionOn || missing.length === 0) return null;
  return (
    <div role="alert" className="bg-[#FDF2EC] border border-[#ECC9B8] rounded-[22px] p-4 flex items-center gap-3">
      <AlertTriangle className="w-5 h-5 text-[#9A5536] flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="font-extrabold text-sm text-[#743C23]">ההגנה מושבתת חלקית</div>
        <div className="text-xs text-[#9A5536] truncate">חסר: {missing.map((p) => p.title).join(", ")}</div>
      </div>
      <button
        type="button"
        onClick={() => navigate(`/welcome?step=${missing[0].key}`)}
        className="px-3.5 py-2 rounded-full bg-[#9A5536] text-white text-xs font-bold flex-shrink-0"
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
      className={`rounded-[28px] p-6 transition-all duration-300 flex items-center justify-between border ${
        on
          ? "bg-[#8C2645] border-[#781E39] text-white shadow-[0_6px_20px_-8px_rgba(140,38,69,0.34)]"
          : "bg-[#F3E9EC] border-[#E7D6DC] text-[#2A1821]"
      }`}
    >
      <div>
        <div className="flex items-center gap-2">
          <RiskDot className={`w-2.5 h-2.5 ${on ? "bg-[#F9B9C8]" : "bg-[#B89FA8]"}`} />
          <div className="text-xl font-extrabold">{on ? "ההגנה פעילה" : "ההגנה כבויה"}</div>
        </div>
        <div className={`text-xs mt-1.5 font-medium ${on ? "text-[#F8DCE4]" : "text-[#6D5863]"}`}>
          {on ? `מלווה ${active} שיחות בשקט ברקע` : "לחצי על המתג כדי להפעיל מחדש"}
        </div>
      </div>
      <div>
        <ToggleSwitch
          checked={on}
          onToggle={toggle}
          label="הפעלה או השהיה של ההגנה"
          trackClassName="w-[70px] h-[38px]"
          checkedClassName="bg-[#E88CA5] justify-start"
          uncheckedClassName="bg-[#D8C4CB] justify-end"
          knobClassName="w-[30px] h-[30px] shadow-sm"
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
      className={`border rounded-[24px] p-4 text-right flex flex-col justify-between h-28 shadow-[0_2px_10px_rgba(94,25,48,0.04)] transition ${className}`}
    >
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${iconClass}`}>{icon}</div>
      <span className="font-extrabold text-[#2A1821] text-[15px]">{label}</span>
    </button>
  );
}
