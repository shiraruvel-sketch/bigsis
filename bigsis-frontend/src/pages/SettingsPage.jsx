import { useState } from "react";
import { Bell, Check, Info, Lock, RefreshCw, RotateCcw, ShieldCheck, Trash2, Wifi, WifiOff } from "lucide-react";
import { BackButton, Button, Card, Chip, INPUT_CLASS, Modal, ScreenHeader, ToggleSwitch } from "../components/ui";
import { TRIAL_DAY_OPTIONS, useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { getApiUrl, getDefaultApiUrl } from "../services/apiConfig";
import { notificationsSupported, requestNotificationPermission } from "../services/notifications";
import { PERMISSIONS, requestPermission, showTestAlert } from "../services/native";

const SMALL_TOGGLE = {
  trackClassName: "w-12 h-7",
  checkedClassName: "bg-[#4F3FA3] justify-start",
  uncheckedClassName: "bg-[#D9D3E8] justify-end",
  knobClassName: "w-5 h-5 shadow",
};

export default function SettingsPage() {
  const { settings, updateSettings, resetAllData, restoreDemoContacts, native } = useAppData();
  const { navigate } = useRouter();
  const { showToast } = useUi();
  const [confirmReset, setConfirmReset] = useState(false);

  const reset = () => {
    resetAllData();
    setConfirmReset(false);
    navigate("/", { replace: true });
    showToast("כל הנתונים נמחקו מהמכשיר");
  };

  const toggleNotifications = async () => {
    if (settings.notifications) return updateSettings({ notifications: false });
    const perm = await requestNotificationPermission();
    updateSettings({ notifications: perm === "granted" });
    if (perm !== "granted") showToast("הדפדפן לא אישר התראות");
  };

  return (
    <div className="space-y-4 pt-2">
      <BackButton />
      <ScreenHeader title="הגדרות וחיבור לשרת" />

      {native && <BackgroundProtectionCard />}

      <Card className="p-4 space-y-2.5">
        <div className="font-extrabold text-sm text-[#1E1B3A] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#5B3FD1]" />
          <span>ליווי אוטומטי לאנשי קשר חדשים</span>
        </div>
        <p className="text-xs text-[#6B6584]">
          מי שלא שמור אצלך וכותב לך לראשונה מלווה אוטומטית לתקופה קצרה. אם לא זוהה כלום — הוא עובר לרשימת
          ״טרם הוחלט״ במסך הראשי.
        </p>
        <div className="flex gap-2" role="radiogroup" aria-label="משך הליווי האוטומטי">
          {TRIAL_DAY_OPTIONS.map((d) => (
            <Chip key={d} active={settings.trialDays === d} onClick={() => updateSettings({ trialDays: d })}>
              {d} ימים
            </Chip>
          ))}
        </div>
      </Card>

      <ServerCard />

      {!native && notificationsSupported() && (
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="font-extrabold text-sm text-[#1E1B3A] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#5B3FD1]" />
              <span>התראות מערכת</span>
            </div>
            <p className="text-[11px] text-[#6B6584] mt-0.5">התראה כשהאפליקציה ברקע וזוהה משהו מדאיג</p>
          </div>
          <ToggleSwitch checked={Boolean(settings.notifications)} onToggle={toggleNotifications} label="התראות מערכת" {...SMALL_TOGGLE} />
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <div className="font-extrabold text-sm text-[#1E1B3A] flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#5B3FD1]" />
          <span>פרטיות ומחיקת נתונים</span>
        </div>
        <p className="text-xs text-[#6B6584]">
          {native && "ההודעות נקראות מההתראות רק משיחות עם מי שברשימה, ורק כשההגנה פעילה. "}
          השרת לא שומר שיחות. במכשיר שלך בלבד נשמרים: שמות השיחות במעקב, תיעוד התראות שזוהו (כולל ציטוט ההודעה להפקת דוח PDF), אנשי החירום וההגדרות.
        </p>
        {!native && (
          <Button variant="soft" size="sm" onClick={() => { restoreDemoContacts(); showToast("שיחות הדוגמה הוחזרו"); }}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>החזרת שיחות הדוגמה</span>
          </Button>
        )}
        <Button variant="dangerSoft" size="sm" onClick={() => setConfirmReset(true)}>
          <Trash2 className="w-3.5 h-3.5" />
          <span>מחיקת כל הנתונים מהמכשיר</span>
        </Button>
      </Card>

      {confirmReset && (
        <Modal title="אישור מחיקת נתונים" onClose={() => setConfirmReset(false)} className="space-y-4">
          <h3 className="font-extrabold text-lg text-[#BE123C]">למחוק את כל הנתונים?</h3>
          <p className="text-sm text-[#433E59]">הפעולה תמחק את רשימת השיחות במעקב, הפרופילים, אנשי החירום וההגדרות מהמכשיר הזה.</p>
          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="soft" size="sm" className="!text-sm" onClick={() => setConfirmReset(false)}>ביטול</Button>
            <Button variant="danger" size="sm" className="!text-sm !shadow-none" onClick={reset}>כן, למחוק הכול</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** 4.1 / 4.14: permission status with a fix button for each, plus a sample bubble. */
function BackgroundProtectionCard() {
  const { nativeStatus, refreshNativeStatus } = useAppData();
  const { navigate } = useRouter();
  const { showToast } = useUi();

  const fix = async (perm) => {
    await requestPermission(perm.action);
    refreshNativeStatus();
  };

  const test = async () => {
    const res = await showTestAlert("high");
    showToast(res?.overlay ? "בועת דוגמה הופיעה. אפשר לעבור לאפליקציה אחרת ולראות אותה שם" : "אין הרשאה לבועה — תופיע התראה רגילה במקום");
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="font-extrabold text-sm text-[#1E1B3A] flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-[#5B3FD1]" />
        <span>הרשאות והגנה ברקע</span>
      </div>
      <ul className="space-y-2">
        {PERMISSIONS.map((p) => {
          const ok = Boolean(nativeStatus?.[p.key]);
          return (
            <li key={p.key} className="flex items-center justify-between gap-2 bg-[#F8F6FD] rounded-2xl px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1E1B3A]">{p.title}</div>
                {!p.required && <div className="text-[10px] text-[#7D7696]">מומלץ</div>}
              </div>
              {ok ? (
                <span className="flex items-center gap-1 text-xs font-bold text-[#047857]">
                  <Check className="w-4 h-4" strokeWidth={3} /> מאושר
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => fix(p)}
                  className="px-3 py-1.5 rounded-full bg-[#4F3FA3] text-white text-xs font-bold"
                >
                  תיקון
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-[#6B6584]">
        נתמכות עכשיו: וואטסאפ, טלגרם ואינסטגרם (הודעות ישירות). אם השם בהתראה שונה מהשם ששמרת — הוסיפי כינוי בפרופיל איש הקשר.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="soft" size="sm" onClick={test}>הצגת בועת דוגמה</Button>
        <Button variant="soft" size="sm" onClick={() => navigate("/welcome")}>
          <Info className="w-3.5 h-3.5" />
          <span>מסך ההיכרות</span>
        </Button>
      </div>
    </Card>
  );
}

function ServerCard() {
  const { settings, updateSettings } = useAppData();
  const { connection, checkHealth, showToast } = useUi();

  const test = async () => {
    if (await checkHealth()) showToast("החיבור לשרת תקין!");
  };

  return (
    <Card className="p-4 space-y-3.5">
      <div className="font-extrabold text-sm text-[#1E1B3A] flex items-center gap-2">
        {settings.demoMode ? <WifiOff className="w-4 h-4 text-[#F59E0B]" /> : <Wifi className="w-4 h-4 text-[#10B981]" />}
        <span>חיבור לצד השרת (FastAPI)</span>
      </div>

      <div className="flex items-center justify-between bg-[#F8F6FD] p-3 rounded-2xl gap-3">
        <div>
          <div className="text-xs font-bold text-[#1E1B3A]">מצב דמו מקומי</div>
          <div className="text-[11px] text-[#6B6584]">ניתוח לפי כללים במכשיר, בלי שרת. כבי כדי לשלוח בקשות אמיתיות לשרת</div>
        </div>
        <ToggleSwitch
          checked={settings.demoMode}
          onToggle={() => updateSettings({ demoMode: !settings.demoMode })}
          label="מצב דמו מקומי"
          trackClassName="w-12 h-7"
          checkedClassName="bg-[#F59E0B] justify-start"
          uncheckedClassName="bg-[#4F3FA3] justify-end"
          knobClassName="w-5 h-5 shadow"
        />
      </div>

      <div>
        <label htmlFor="api-base-url" className="block text-xs font-bold text-[#1E1B3A] mb-1">
          כתובת השרת (לבדיקה מטלפון ברשת הביתית)
        </label>
        <input
          id="api-base-url"
          dir="ltr"
          type="url"
          inputMode="url"
          value={settings.apiUrl}
          onChange={(e) => updateSettings({ apiUrl: e.target.value.trim() })}
          placeholder={getDefaultApiUrl()}
          className={`${INPUT_CLASS} text-xs font-mono text-left`}
        />
        <p className="text-[11px] text-[#7D7696] mt-1">השאירי ריק לברירת המחדל. מטלפון ברשת הביתית:</p>
        <p className="text-[11px] text-[#7D7696] text-left font-mono" dir="ltr">http://&lt;PC-IP&gt;:8000</p>
      </div>

      <Button variant="soft" size="sm" onClick={test} disabled={connection.state === "checking"}>
        <RefreshCw className={`w-3.5 h-3.5 ${connection.state === "checking" ? "animate-spin" : ""}`} />
        <span>בדיקת חיבור לשרת (GET /health)</span>
      </Button>

      {connection.state === "online" && (
        <div className="bg-[#ECFDF5] text-[#047857] rounded-2xl p-3 text-xs space-y-1">
          <div className="font-bold">השרת זמין ותקין!</div>
          <div>כתובת: <span dir="ltr">{getApiUrl()}</span></div>
          {connection.health.version && <div>גרסה: {connection.health.version}</div>}
          <div>
            AI מוגדר:{" "}
            {connection.health.ai_configured ? `כן (${connection.health.ai_provider || "AI"})` : "לא (גיבוי מקומי בשרת)"}
          </div>
          {connection.health.models?.length > 0 && <div>מודלים: <span dir="ltr">{connection.health.models.join(", ")}</span></div>}
        </div>
      )}

      {connection.state === "offline" && (
        <div role="alert" className="bg-[#FFF1F3] text-[#BE123C] rounded-2xl p-3 text-xs">
          {connection.error} <span dir="ltr">({getApiUrl()})</span>
        </div>
      )}
    </Card>
  );
}
