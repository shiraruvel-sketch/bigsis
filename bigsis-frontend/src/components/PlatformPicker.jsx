import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { PLATFORMS, VISIBLE_PLATFORMS } from "../services/platforms";
import { INPUT_CLASS, ToggleSwitch } from "./ui";

export const APP_TOGGLE = {
  trackClassName: "w-12 h-7",
  checkedClassName: "bg-[#C84B6E] justify-start",
  uncheckedClassName: "bg-[#E2CFD5] justify-end",
  knobClassName: "w-5 h-5 shadow",
};

/** The app's small letter badge (a neutral accent, not the app's logo). */
export function AppBadge({ platform, size = 32 }) {
  return (
    <span
      aria-hidden="true"
      className="rounded-xl text-white font-extrabold flex items-center justify-center flex-shrink-0"
      style={{ width: size, height: size, background: platform.color, fontSize: size * 0.42 }}
    >
      {platform.label.replace(/[^\p{L}]/gu, "").charAt(0)}
    </span>
  );
}

/**
 * One toggle per app (all OFF by default). Turning an app ON reveals a field for the person's
 * name / username on that app. Apps are sorted by popularity; only the first 4 show until "show more".
 * value: { platforms: string[], handles: { [key]: string } }
 */
export default function PlatformPicker({ value, onChange, nameHint = "" }) {
  const hasHiddenSelected = PLATFORMS.slice(VISIBLE_PLATFORMS).some((p) => value.platforms.includes(p.key));
  const [showAll, setShowAll] = useState(hasHiddenSelected);
  const list = showAll ? PLATFORMS : PLATFORMS.slice(0, VISIBLE_PLATFORMS);
  const hiddenCount = PLATFORMS.length - VISIBLE_PLATFORMS;

  const toggle = (key) => {
    const on = value.platforms.includes(key);
    onChange({
      platforms: on ? value.platforms.filter((k) => k !== key) : [...value.platforms, key],
      handles: value.handles,
    });
  };
  const setHandle = (key, text) => onChange({ platforms: value.platforms, handles: { ...value.handles, [key]: text } });

  return (
    <div className="space-y-2">
      {list.map((p) => {
        const on = value.platforms.includes(p.key);
        return (
          <div
            key={p.key}
            className={`rounded-2xl border transition ${on ? "border-[#E5B3C2] bg-[#FFF8FA]" : "border-[#F1E2E6] bg-white"}`}
          >
            <div className="flex items-center gap-3 p-2.5 pr-3">
              <AppBadge platform={p} />
              <span className="flex-1 text-sm font-bold text-[#2A1821]">{p.label}</span>
              <ToggleSwitch checked={on} onToggle={() => toggle(p.key)} label={`ניטור ב${p.label}`} {...APP_TOGGLE} />
            </div>
            {on && (
              <div className="px-3 pb-3 animate-fade-in">
                <label htmlFor={`handle-${p.key}`} className="block text-[11px] font-bold text-[#6D5863] mb-1">
                  {p.handleLabel}
                </label>
                <input
                  id={`handle-${p.key}`}
                  type="text"
                  dir="auto"
                  value={value.handles[p.key] || ""}
                  maxLength={60}
                  onChange={(e) => setHandle(p.key, e.target.value)}
                  placeholder={nameHint || p.placeholder}
                  className={INPUT_CLASS}
                />
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        aria-expanded={showAll}
        className="w-full py-2.5 rounded-2xl bg-[#FCEEF2] hover:bg-[#F7DCE4] text-[#8C2645] text-xs font-bold flex items-center justify-center gap-1 transition"
      >
        {showAll ? "הצגת פחות" : `הצגת עוד ${hiddenCount} אפליקציות`}
        {showAll ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

/** Drops empty per-app names (the display name is used for those apps instead). */
export function cleanHandles({ platforms, handles }) {
  return Object.fromEntries(
    platforms.map((k) => [k, String(handles[k] || "").trim()]).filter(([, v]) => v)
  );
}
