import { useEffect } from "react";
import { AlertTriangle, ChevronRight, X } from "lucide-react";
import { useRouter } from "../context/RouterContext";
import { riskMeta } from "./riskMeta";

/* ---------------- Buttons ---------------- */

const VARIANTS = {
  primary: "bg-gradient-to-l from-[#4F3FA3] to-[#6348C9] hover:opacity-95 text-white shadow-sm",
  danger:
    "bg-gradient-to-l from-[#E11D48] to-[#F43F5E] hover:opacity-95 text-white shadow-[0_10px_24px_-6px_rgba(225,29,72,0.45)]",
  soft: "bg-[#F4F0FC] hover:bg-[#EAE3FA] text-[#3B2F7E]",
  dangerSoft: "bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#BE123C]",
  muted: "bg-[#F8F6FD] hover:bg-[#EFEBF8] text-[#6B6584]",
  dark: "bg-[#4F3FA3] hover:bg-[#3B2F7E] text-white",
};

const SIZES = {
  sm: "py-2.5 px-4 text-xs font-bold",
  md: "py-3.5 px-4 text-sm font-bold",
  lg: "py-4 px-4 text-base font-extrabold",
};

export function buttonClasses(variant = "primary", size = "md", extra = "") {
  return [
    "w-full rounded-2xl transition flex items-center justify-center gap-2",
    "disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.99]",
    VARIANTS[variant],
    SIZES[size],
    extra,
  ].join(" ");
}

export function Button({ variant = "primary", size = "md", className = "", type = "button", ...rest }) {
  return <button type={type} className={buttonClasses(variant, size, className)} {...rest} />;
}

export function LinkButton({ variant = "primary", size = "md", className = "", ...rest }) {
  return <a className={buttonClasses(variant, size, className)} {...rest} />;
}

/* ---------------- Layout ---------------- */

export function Card({ children, className = "" }) {
  return <div className={`bg-white rounded-3xl shadow-sm border border-[#EFEBF8] ${className}`}>{children}</div>;
}

export function BackButton({ onClick }) {
  const { back } = useRouter();
  return (
    <button
      type="button"
      onClick={onClick || back}
      className="flex items-center gap-1 text-sm font-semibold text-[#6B6584] hover:text-[#1E1B3A] transition"
    >
      <ChevronRight className="w-4 h-4" />
      <span>חזרה</span>
    </button>
  );
}

export function ScreenHeader({ title, subtitle }) {
  return (
    <div>
      <h2 className="text-2xl font-extrabold text-[#1E1B3A]">{title}</h2>
      {subtitle && <p className="text-xs text-[#6B6584] mt-1">{subtitle}</p>}
    </div>
  );
}

export function CloseButton({ onClick, label = "סגירה" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="w-8 h-8 rounded-full bg-[#F4F0FC] flex items-center justify-center text-[#3B2F7E] hover:bg-[#EAE3FA] transition flex-shrink-0"
    >
      <X className="w-4 h-4" />
    </button>
  );
}

/* ---------------- Inputs ---------------- */

export const INPUT_CLASS =
  "w-full rounded-2xl border border-[#E5DDF7] bg-[#F8F6FD] px-3.5 py-2.5 text-sm text-[#1E1B3A] placeholder:text-[#A39DB8] focus:outline-none focus:border-[#5B3FD1]";

export function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`px-4 py-2 rounded-full text-xs font-bold transition ${
        active ? "bg-[#4F3FA3] text-white shadow-sm" : "bg-[#F4F0FC] text-[#3B2F7E] hover:bg-[#EAE3FA]"
      }`}
    >
      {children}
    </button>
  );
}

export function ToggleSwitch({ checked, onToggle, label, trackClassName, checkedClassName, uncheckedClassName, knobClassName }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`rounded-full p-1 transition-colors flex items-center flex-shrink-0 ${trackClassName} ${
        checked ? checkedClassName : uncheckedClassName
      }`}
    >
      <span className={`rounded-full bg-white block transition-transform ${knobClassName}`} />
    </button>
  );
}

/* ---------------- Feedback ---------------- */

export function ErrorNotice({ message }) {
  return (
    <div
      role="alert"
      className="bg-[#FFF1F3] border border-[#FDA4AF] text-[#BE123C] rounded-2xl p-3.5 text-xs font-medium flex items-start gap-2"
    >
      <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  );
}

export function RiskDot({ className }) {
  return <span aria-hidden="true" className={`rounded-full flex-shrink-0 ${className}`} />;
}

export function RiskBadge({ level, className = "" }) {
  const risk = riskMeta(level);
  return (
    <span
      className={`px-3 py-1 rounded-full text-xs font-bold flex-shrink-0 flex items-center gap-1.5 ${risk.badgeBg} ${risk.badgeText} ${className}`}
    >
      <RiskDot className={`w-1.5 h-1.5 ${risk.dotBg}`} />
      {risk.label}
    </span>
  );
}

export function ContactAvatar({ name, level, size = "md" }) {
  const sizeClass = size === "lg" ? "w-16 h-16 text-2xl" : "w-11 h-11 text-base";
  return (
    <div
      className={`${sizeClass} rounded-2xl font-extrabold flex items-center justify-center flex-shrink-0 ${
        riskMeta(level).avatarBg
      }`}
    >
      {(name || "?").charAt(0)}
    </div>
  );
}

/** The app's mark: purple tile with a check and a risk-colored dot. */
export function BrandBadge({ dotClass, size = "md" }) {
  const box = size === "sm" ? "w-10 h-10" : "w-12 h-12";
  return (
    <div className="relative flex-shrink-0">
      <div
        className={`${box} rounded-2xl bg-gradient-to-br from-[#3B2F7E] to-[#6348C9] flex items-center justify-center text-white shadow-md`}
      >
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 6L9 17l-5-5" />
        </svg>
      </div>
      <span className={`absolute -top-1 -left-1 w-4 h-4 rounded-full border-2 border-white ${dotClass}`} />
    </div>
  );
}

/* ---------------- Modal ---------------- */

export function Modal({ title, onClose, children, className = "", placement = "center" }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className={`absolute inset-0 z-50 bg-[#1E1B3A]/45 backdrop-blur-[3px] flex justify-center p-4 animate-fade-in ${
        placement === "sheet" ? "items-end sm:items-center" : "items-center"
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-white w-full rounded-[28px] p-5 shadow-2xl text-right animate-pop-in ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
