import { useUi } from "../context/UiContext";

export default function Toast() {
  const { toast } = useUi();
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[70] bg-[#1E1B3A] text-white text-xs font-semibold px-4 py-2.5 rounded-full shadow-lg whitespace-nowrap animate-pop-in"
    >
      {toast}
    </div>
  );
}
