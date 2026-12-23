import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { RiskDot } from "./ui";

export default function StatusBar() {
  const { settings } = useAppData();
  const { connection } = useUi();
  const { navigate } = useRouter();

  const { dot, label } = settings.demoMode
    ? { dot: "bg-[#D47A53]", label: "מצב דמו מקומי" }
    : connection.state === "online"
    ? { dot: "bg-[#349477]", label: "מחוברת לשרת" }
    : connection.state === "offline"
    ? { dot: "bg-[#C82850]", label: "השרת לא זמין" }
    : { dot: "bg-[#C84B6E] animate-pulse", label: "בודקת חיבור..." };

  return (
    <div className="bg-[#FDF9FA] px-5 pt-3 pb-1.5 flex items-center justify-between text-[11px] text-[#6D5863] pt-[max(0.75rem,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={() => navigate("/settings")}
        className="flex items-center gap-1.5 hover:text-[#2A1821] transition"
        title="הגדרות חיבור שרת"
      >
        <RiskDot className={`w-2 h-2 ${dot}`} />
        <span>{label}</span>
      </button>
    </div>
  );
}
