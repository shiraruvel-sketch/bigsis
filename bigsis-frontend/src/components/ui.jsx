import { useEffect } from "react";
import { AlertTriangle, ChevronRight, X } from "lucide-react";
import { useRouter } from "../context/RouterContext";
import { riskMeta } from "./riskMeta";

/* ---------------- Buttons (each role in a distinct, modern shade of rose/pink) ---------------- */

const VARIANTS = {
  primary: "bg-[#C84B6E] hover:bg-[#B23D5E] text-white shadow-[0_2px_10px_rgba(200,75,110,0.18)]",
  danger: "bg-[#FCEAF0] hover:bg-[#F8DBE5] text-[#8C2242] border-[1.5px] border-[#E4A5B7]",
  soft: "bg-[#FCEEF2] hover:bg-[#F7DCE4] text-[#8C2645]",
  dangerSoft: "bg-[#FDF2F5] hover:bg-[#F9E1E8] text-[#9D1C3D] border border-[#ECC0CC]",
  muted: "bg-[#F5ECEF] hover:bg-[#ECE0E4] text-[#6D5863]",
  dark: "bg-[#7A2441] hover:bg-[#631B33] text-white",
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
  return (
    <div className={`bg-white rounded-3xl shadow-[0_2px_10px_rgba(94,25,48,0.04)] border border-[#F1E2E6] ${className}`}>
      {children}
    </div>
  );
}

export function BackButton({ onClick }) {
  const { back } = useRouter();
  return (
    <button
      type="button"
      onClick={onClick || back}
      className="flex items-center gap-1 text-sm font-semibold text-[#6D5863] hover:text-[#2A1821] transition"
    >
      <ChevronRight className="w-4 h-4" />
      <span>חזרה</span>
    </button>
  );
}

export function ScreenHeader({ title, subtitle }) {
  return (
    <div>
      <h2 className="text-2xl font-extrabold text-[#2A1821]">{title}</h2>
      {subtitle && <p className="text-xs text-[#6D5863] mt-1">{subtitle}</p>}
    </div>
  );
}

export function CloseButton({ onClick, label = "סגירה" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="w-8 h-8 rounded-full bg-[#FCEEF2] flex items-center justify-center text-[#8C2645] hover:bg-[#F7DCE4] transition flex-shrink-0"
    >
      <X className="w-4 h-4" />
    </button>
  );
}

/* ---------------- Inputs ---------------- */

export const INPUT_CLASS =
  "w-full rounded-2xl border border-[#ECD8DE] bg-[#FDF9FA] px-3.5 py-2.5 text-sm text-[#2A1821] placeholder:text-[#A58F99] focus:outline-none focus:bg-white focus:border-[#C84B6E]";

export function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`px-4 py-2 rounded-full text-xs font-bold transition ${
        active ? "bg-[#C84B6E] text-white shadow-sm" : "bg-[#FCEEF2] text-[#8C2645] hover:bg-[#F7DCE4]"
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
      className="bg-[#FCE8EE] border border-[#E8A9BA] text-[#9D1C3D] rounded-2xl p-3.5 text-xs font-medium flex items-start gap-2"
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

/** The BigSis floating badge: ONLY the pink "B" emblem on a clean tile/circle with a risk dot. */
export function BrandBadge({ dotClass, size = "md", shape = "tile" }) {
  const box = size === "sm" ? "w-10 h-10" : "w-12 h-12";
  const radius = shape === "circle" ? "rounded-full" : "rounded-2xl";
  return (
    <div className="relative flex-shrink-0">
      <div
        className={`${box} ${radius} bg-white border border-[#F1E2E6] flex items-center justify-center p-1.5 shadow-[0_3px_10px_rgba(94,25,48,0.09)]`}
      >
        <img src="/icons/bigsis-b.png" alt="BigSis" className="w-full h-full object-contain" />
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
      className={`absolute inset-0 z-50 bg-[#2A1821]/40 backdrop-blur-[2px] flex justify-center p-4 animate-fade-in ${
        placement === "sheet" ? "items-end sm:items-center" : "items-center"
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-white w-full rounded-[28px] p-5 border border-[#F1E2E6] shadow-xl text-right animate-pop-in ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
