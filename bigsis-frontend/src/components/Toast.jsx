import { CheckCircle2, ExternalLink, X } from "lucide-react";
import { useUi } from "../context/UiContext";

export default function Toast() {
  const { toast, dismissToast } = useUi();
  if (!toast) return null;

  if (typeof toast === "string") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[70] bg-[#3E1828] text-white text-xs font-semibold px-4 py-2.5 rounded-full shadow-md max-w-[calc(100%-24px)] text-center animate-pop-in"
      >
        {toast}
      </div>
    );
  }

  const handleAction = async () => {
    const fn = toast.onAction;
    dismissToast();
    if (fn) await fn();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-x-3 bottom-4 z-[70] bg-[#3E1828] text-white rounded-2xl p-3 shadow-lg border border-white/10 flex items-center gap-2.5 animate-pop-in"
    >
      <CheckCircle2 className="w-5 h-5 text-[#F4A7B9] flex-shrink-0" />
      <div className="min-w-0 flex-1 text-right">
        <div className="text-xs font-extrabold leading-snug">{toast.message}</div>
        {toast.subtitle && <div className="text-[11px] text-[#E9CDD6] truncate mt-0.5">{toast.subtitle}</div>}
      </div>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={handleAction}
          className="flex-shrink-0 min-h-[38px] px-3.5 py-2 rounded-xl bg-white text-[#8C2645] hover:bg-[#FCEEF2] text-xs font-extrabold flex items-center gap-1.5 transition active:scale-[0.98]"
        >
          <span>{toast.actionLabel}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={dismissToast}
        aria-label="סגירת הודעה"
        className="flex-shrink-0 w-8 h-8 rounded-full text-white/75 hover:text-white hover:bg-white/10 flex items-center justify-center transition"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
