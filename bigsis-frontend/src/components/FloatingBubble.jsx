import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { riskMeta } from "./riskMeta";
import { BrandBadge } from "./ui";

const MARGIN = 10;
const DRAG_THRESHOLD = 6;
const LONG_PRESS_MS = 380;
const TARGET_SIZE = 62;
const TARGET_BOTTOM = 34;
const MAGNET_RADIUS = 78;

/**
 * Floating alert "chat head" (the web twin of android/.../OverlayController.kt).
 * Tap → onOpen(originPoint).
 * Long-press or drag → a round ✕ target appears at the bottom-center; drop the bubble on it to
 * dismiss (the target grows and turns red while the bubble is over it). Dropped anywhere else,
 * the bubble snaps back to the nearest side edge.
 */
export default function FloatingBubble({ result, onOpen, onDismiss }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const longPress = useRef(null);
  const [pos, setPos] = useState(null);
  const [armed, setArmed] = useState(false); // ✕ target visible
  const [overTarget, setOverTarget] = useState(false);
  const [animating, setAnimating] = useState(false); // snap / dismiss transition
  const [gone, setGone] = useState(false);
  const risk = riskMeta(result.risk_level);

  const box = () => {
    const el = ref.current;
    const parent = el?.offsetParent;
    return el && parent ? { el, w: el.offsetWidth, h: el.offsetHeight, pw: parent.clientWidth, ph: parent.clientHeight } : null;
  };

  useLayoutEffect(() => {
    const b = box();
    if (!b || pos) return;
    setPos({ x: b.pw - b.w - MARGIN, y: 120 });
  }, [pos]);

  const clamp = ({ x, y }) => {
    const b = box();
    if (!b) return { x, y };
    return {
      x: Math.min(Math.max(MARGIN, x), b.pw - b.w - MARGIN),
      y: Math.min(Math.max(MARGIN, y), b.ph - b.h - MARGIN),
    };
  };

  useEffect(() => {
    const onResize = () => setPos((p) => (p ? clamp(p) : p));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });
  useEffect(() => () => clearTimeout(longPress.current), []);

  /** Center of the ✕ target, in the parent's coordinates. */
  const targetCenter = () => {
    const b = box();
    return b ? { x: b.pw / 2, y: b.ph - TARGET_BOTTOM - TARGET_SIZE / 2 } : { x: 0, y: 0 };
  };

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    ref.current.setPointerCapture(e.pointerId);
    setAnimating(false);
    drag.current = { sx: e.clientX, sy: e.clientY, origin: pos, moved: false, long: false };
    clearTimeout(longPress.current);
    longPress.current = setTimeout(() => {
      if (!drag.current) return;
      drag.current.long = true;
      setArmed(true);
      navigator.vibrate?.(20);
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!d.moved) {
      d.moved = true;
      clearTimeout(longPress.current);
      setArmed(true);
    }
    const b = box();
    const next = clamp({ x: d.origin.x + dx, y: d.origin.y + dy });
    const t = targetCenter();
    const over = b && Math.hypot(next.x + b.w / 2 - t.x, next.y + b.h / 2 - t.y) < MAGNET_RADIUS;
    if (over !== overTarget) {
      setOverTarget(over);
      if (over) navigator.vibrate?.(15);
    }
    // Magnet: while over the target the bubble sits right on it.
    setPos(over && b ? { x: t.x - b.w / 2, y: t.y - b.h / 2 } : next);
  };

  const open = () => {
    const el = ref.current;
    onOpen?.({ x: pos.x + el.offsetWidth / 2, y: pos.y + el.offsetHeight / 2 });
  };

  const finish = (cancelled) => {
    const d = drag.current;
    drag.current = null;
    clearTimeout(longPress.current);
    if (!d) return;
    if (overTarget && !cancelled) {
      setAnimating(true);
      setGone(true);
      setArmed(false);
      setTimeout(() => onDismiss?.(), 220);
      return;
    }
    setArmed(false);
    setOverTarget(false);
    if (d.moved || d.long) {
      // Snap back to the nearest side edge.
      const b = box();
      if (b) {
        setAnimating(true);
        setPos((p) => clamp({ x: p.x + b.w / 2 > b.pw / 2 ? b.pw - b.w - MARGIN : MARGIN, y: p.y }));
      }
      return;
    }
    if (!cancelled) open();
  };

  return (
    <>
      <div
        aria-hidden="true"
        className={`absolute z-30 left-1/2 pointer-events-none transition-all duration-200 ${armed ? "opacity-100" : "opacity-0 translate-y-6"}`}
        style={{ bottom: TARGET_BOTTOM, width: TARGET_SIZE, height: TARGET_SIZE, marginLeft: -TARGET_SIZE / 2 }}
      >
        <div
          className={`w-full h-full rounded-full flex items-center justify-center transition-all duration-150 border-2 ${
            overTarget
              ? "scale-125 bg-[#E11D48] border-white text-white shadow-[0_10px_30px_rgba(225,29,72,0.45)]"
              : "bg-[#1E1B3A]/75 border-white/70 text-white shadow-lg"
          }`}
        >
          <X className="w-7 h-7" strokeWidth={2.5} />
        </div>
        <div className={`absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/90 text-[#1E1B3A] shadow transition-opacity ${armed ? "opacity-100" : "opacity-0"}`}>
          {overTarget ? "שחררי כדי להסתיר" : "גררי לכאן כדי להסתיר"}
        </div>
      </div>
      {armed && <div className="absolute inset-x-0 bottom-0 h-40 z-20 pointer-events-none bg-gradient-to-t from-[#1E1B3A]/25 to-transparent animate-fade-in" />}

      <div
        ref={ref}
        role="button"
        tabIndex={0}
        aria-label={`התראה: ${result.title}. לחצי לפרטים, או גררי לאיקס למטה כדי להסתיר`}
        style={
          pos
            ? {
                left: pos.x,
                top: pos.y,
                transition: animating ? "left 220ms ease-out, top 220ms ease-out, transform 200ms ease-in, opacity 200ms" : "none",
                transform: gone ? "scale(0.2)" : overTarget ? "scale(0.85)" : "none",
                opacity: gone ? 0 : 1,
              }
            : { visibility: "hidden" }
        }
        className="absolute z-30 flex items-center gap-2.5 w-[290px] max-w-[calc(100%-20px)] cursor-grab active:cursor-grabbing touch-none select-none animate-bubble-pop"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => finish(false)}
        onPointerCancel={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") open();
          if (e.key === "Delete" || e.key === "Escape") onDismiss?.();
        }}
      >
        <div className="rounded-2xl shadow-xl">
          <BrandBadge dotClass={`${risk.dotBg} ${result.risk_level === "high" ? "animate-dot-pulse" : ""}`} />
        </div>
        <div className="bg-white/95 backdrop-blur rounded-2xl px-3.5 py-2.5 shadow-lg text-right flex-1 border border-[#EFEBF8] min-w-0">
          <span className={`font-extrabold text-xs ${risk.badgeText}`}>
            {result.risk_level === "high" ? "סיכון גבוה" : "לשים לב"}
          </span>
          {result.title && result.title.trim() !== (result.risk_level === "high" ? "סיכון גבוה" : "לשים לב") && (
            <span className="text-xs text-[#1E1B3A] font-medium"> · {result.title}</span>
          )}
          <div className="text-[10px] text-[#6B6584] mt-0.5">לחצי לפרטים · גררי למטה כדי להסתיר</div>
        </div>
      </div>
    </>
  );
}
