import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HOTLINE_105_WHATSAPP_DISPLAY } from "../services/dialer";
import { formatDay, formatStamp, formatTime, LEVEL_LABEL } from "./reportFormat";

/**
 * The official-looking A4 report (RTL Hebrew). Rendered as real DOM pages so the browser lays out
 * the Hebrew text; services/reportPdf.js captures each `[data-report-page]` into a PDF page.
 * Blocks are measured first and then packed into pages, so an incident is never cut in half.
 */
export const PAGE_W = 794; // A4 @ 96 dpi
export const PAGE_H = 1123;
const PAD_X = 56;
const PAD_TOP = 48;
const FOOTER_H = 70;
const CONTENT_W = PAGE_W - PAD_X * 2;
const CONTENT_H = PAGE_H - PAD_TOP - FOOTER_H - 16;
const GAP = 18;

const C = {
  ink: "#2A1821", body: "#4A3640", muted: "#6D5863", line: "#F1E2E6", soft: "#FDF9FA",
  brand: "#B83B5E", brandDark: "#7A2441", high: "#9D1C3D", highBg: "#FCE8EE", med: "#9A5536", medBg: "#FDF2EC",
};
const FONT = "'Heebo Variable', 'Heebo', 'Segoe UI', Arial, sans-serif";
const levelColor = (l) => (l === "high" ? C.high : C.med);
const levelBg = (l) => (l === "high" ? C.highBg : C.medBg);

export default function ReportDocument({ report }) {
  const blocks = buildBlocks(report);
  const measureRef = useRef(null);
  const [pages, setPages] = useState(null);
  const [fontsReady, setFontsReady] = useState(false);

  // Measure only after the Hebrew web font is loaded, or line breaks would differ from the final pages.
  useEffect(() => {
    let alive = true;
    (document.fonts?.ready || Promise.resolve()).then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, []);

  useLayoutEffect(() => {
    setPages(null);
  }, [report]);

  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el || !fontsReady || pages) return;
    // offsetHeight = layout size (the preview is CSS-scaled, so getBoundingClientRect would be too small)
    const heights = [...el.children].map((c) => c.offsetHeight);
    const out = [[]];
    let used = 0;
    heights.forEach((h, i) => {
      const need = (out[out.length - 1].length ? GAP : 0) + h;
      if (used + need > CONTENT_H && out[out.length - 1].length) {
        out.push([i]);
        used = h;
      } else {
        out[out.length - 1].push(i);
        used += need;
      }
    });
    setPages(out);
  }, [report, fontsReady, pages]);

  return (
    <div dir="rtl" style={{ fontFamily: FONT, display: "flex", flexDirection: "column", gap: 12 }}>
      {!pages && (
        <div ref={measureRef} aria-hidden="true" style={{ position: "absolute", visibility: "hidden", width: CONTENT_W, left: -10000, top: 0 }}>
          {blocks.map((b, i) => <div key={i}>{b}</div>)}
        </div>
      )}
      {pages?.map((idx, p) => (
        <div
          key={p}
          data-report-page={p}
          style={{
            width: PAGE_W, height: PAGE_H, background: "#fff", position: "relative", overflow: "hidden",
            boxSizing: "border-box", padding: `${PAD_TOP}px ${PAD_X}px 0`, color: C.ink, fontFamily: FONT,
          }}
        >
          <div style={{ position: "absolute", top: 0, right: 0, left: 0, height: 7, background: C.brand }} />
          <div style={{ display: "flex", flexDirection: "column", gap: GAP }}>
            {idx.map((i) => <div key={i}>{blocks[i]}</div>)}
          </div>
          <Footer report={report} page={p + 1} total={pages.length} />
        </div>
      ))}
    </div>
  );
}

function buildBlocks(report) {
  const blocks = [<Header key="h" report={report} />, <Subject key="s" report={report} />];
  if (report.incidents.length > 1) blocks.push(<Summary key="t" report={report} />);
  if (report.incidents.length === 0) {
    blocks.push(
      <Box key="e">
        <p style={{ margin: 0, fontSize: 13, color: C.body }}>לא נרשמו אירועים מסומנים עבור איש קשר זה.</p>
      </Box>
    );
  }
  report.incidents.forEach((inc, i) => blocks.push(<Incident key={`i${i}`} inc={inc} n={i + 1} />));
  blocks.push(<Closing key="c" />);
  return blocks;
}

function Header({ report }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", paddingBottom: 18, borderBottom: `2px solid ${C.ink}` }}>
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <div style={{
          width: 52, height: 52, borderRadius: 14, background: "#fff", border: `1px solid ${C.line}`,
          display: "flex", alignItems: "center", justifyContent: "center", padding: 6, boxSizing: "border-box",
        }}>
          <img src="/icons/bigsis-b.png" alt="BigSis" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        </div>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.25 }}>דוח תיעוד אירוע · BigSis</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>מסמך לתיעוד ולהעברה לגורם מוסמך (מוקד 105) או למבוגר אחראי</div>
        </div>
      </div>
      <table style={{ fontSize: 11, color: C.body, borderCollapse: "collapse" }}>
        <tbody>
          <MetaRow k="מספר דוח" v={<span dir="ltr">{report.id}</span>} />
          <MetaRow k="תאריך הפקה" v={formatDay(report.generatedAt)} />
          <MetaRow k="שעת הפקה" v={formatTime(report.generatedAt)} />
        </tbody>
      </table>
    </div>
  );
}

function MetaRow({ k, v }) {
  return (
    <tr>
      <td style={{ padding: "2px 0 2px 10px", color: C.muted, whiteSpace: "nowrap" }}>{k}</td>
      <td style={{ padding: "2px 0", fontWeight: 700, color: C.ink, whiteSpace: "nowrap" }}>{v}</td>
    </tr>
  );
}

function SectionTitle({ n, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800, color: C.brandDark, marginBottom: 6 }}>
      {n && (
        <span style={{
          width: 20, height: 20, borderRadius: 10, background: C.brand, color: "#fff", fontSize: 11,
          display: "inline-block", textAlign: "center", lineHeight: "20px",
        }}><span data-nudge="">{n}</span></span>
      )}
      <span>{children}</span>
    </div>
  );
}

function Box({ children, style }) {
  return <div style={{ border: `1px solid ${C.line}`, borderRadius: 12, padding: "14px 18px", ...style }}>{children}</div>;
}

function Subject({ report }) {
  const cells = [
    ["שם / כינוי", report.subject],
    ["חשבונות", report.accounts.map((a) => `${a.app}: ${a.handle}`).join(" · ") || "—"],
    ...(report.phone ? [["טלפון", <span key="p" dir="ltr">{report.phone}</span>]] : []),
    ["מספר אירועים", String(report.incidents.length)],
    ["תקופה", report.period ? `${formatDay(report.period[0])} – ${formatDay(report.period[1])}` : "—"],
    ["רמת סיכון כוללת", report.level === "none" ? "לא זוהה סיכון" : LEVEL_LABEL[report.level]],
  ];
  return (
    <div>
      <SectionTitle>פרטי הפנייה</SectionTitle>
      <Box style={{ background: C.soft, display: "grid", gridTemplateColumns: "1fr 1fr", rowGap: 8, columnGap: 24 }}>
        {cells.map(([k, v]) => (
          <div key={k} style={{ fontSize: 12.5 }}>
            <span style={{ color: C.muted }}>{k}: </span>
            <span style={{ fontWeight: 700, color: k === "רמת סיכון כוללת" && report.level !== "none" ? levelColor(report.level) : C.ink }}>{v}</span>
          </div>
        ))}
      </Box>
    </div>
  );
}

function Summary({ report }) {
  const th = { textAlign: "right", padding: "7px 10px", fontSize: 11, color: "#fff", background: C.brandDark, fontWeight: 700 };
  const td = { padding: "7px 10px", fontSize: 11.5, borderBottom: `1px solid ${C.line}`, color: C.body };
  return (
    <div>
      <SectionTitle>ריכוז אירועים (מהחדש לישן)</SectionTitle>
      <table style={{ width: "100%", borderCollapse: "collapse", borderRadius: 10, overflow: "hidden" }}>
        <thead>
          <tr>
            <th style={th}>#</th><th style={th}>תאריך</th><th style={th}>שעה</th><th style={th}>אפליקציה</th>
            <th style={th}>סוג ההתראה</th><th style={th}>רמה</th>
          </tr>
        </thead>
        <tbody>
          {report.incidents.map((i, n) => (
            <tr key={n} style={{ background: n % 2 ? C.soft : "#fff" }}>
              <td style={td}>{n + 1}</td>
              <td style={td}>{formatDay(i.at)}</td>
              <td style={td}>{formatTime(i.at)}</td>
              <td style={td}>{i.platform || "—"}</td>
              <td style={{ ...td, fontWeight: 700, color: C.ink }}>{i.title}</td>
              <td style={{ ...td, fontWeight: 700, color: levelColor(i.level) }}>{LEVEL_LABEL[i.level]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Incident({ inc, n }) {
  return (
    <div style={{ border: `1px solid ${C.line}`, borderRight: `5px solid ${levelColor(inc.level)}`, borderRadius: 12, overflow: "hidden" }}>
      <div style={{ background: levelBg(inc.level), padding: "10px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>
          אירוע {n}
          <span style={{ color: levelColor(inc.level), marginRight: 10, fontSize: 12 }}>
            <span style={inc.level === "medium" ? { color: "#EAB308" } : undefined}>●</span> {LEVEL_LABEL[inc.level]}
          </span>
        </div>
        <div style={{ fontSize: 11.5, color: C.body, fontWeight: 600 }}>
          {formatStamp(inc.at)}{inc.platform ? ` · ${inc.platform}` : ""}
        </div>
      </div>
      <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <SectionTitle n="1">ציטוט ההודעה</SectionTitle>
          {inc.quote ? (
            <div style={{ background: "#FFF6F8", border: "1px solid #F0D3DC", borderRight: `4px solid ${C.brand}`, borderRadius: 10, padding: "12px 16px", fontSize: 15, fontWeight: 700, color: C.ink, lineHeight: 1.6 }}>
              ״{inc.quote}״
            </div>
          ) : (
            <div style={{ fontSize: 12, color: C.muted, fontStyle: "italic" }}>
              ציטוט ההודעה אינו זמין עבור התראה זו (נשמרה ללא טקסט מצוטט או מבדיקת צילום מסך). מומלץ לצרף צילום מסך.
            </div>
          )}
        </div>
        <div>
          <SectionTitle n="2">סוג ההתראה</SectionTitle>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: C.ink }}>{inc.title}</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: levelColor(inc.level), background: levelBg(inc.level), borderRadius: 20, padding: "0 10px", lineHeight: "22px", height: 22, display: "inline-block" }}>
              <span data-nudge="">
                <span style={inc.level === "medium" ? { color: "#EAB308" } : undefined}>●</span> {LEVEL_LABEL[inc.level]}
              </span>
            </span>
          </div>
        </div>
        <div>
          <SectionTitle n="3">למה זה סומן</SectionTitle>
          {inc.why && <p style={{ margin: 0, fontSize: 13, color: C.body, lineHeight: 1.65 }}>{inc.why}</p>}
          {inc.patterns.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
              {inc.patterns.map((p) => (
                <span key={p} style={{ fontSize: 11, fontWeight: 700, color: C.brandDark, background: "#FCEEF2", borderRadius: 20, padding: "0 10px", lineHeight: "22px", height: 22, display: "inline-block" }}><span data-nudge="">{p}</span></span>
              ))}
            </div>
          )}
        </div>
        <div>
          <SectionTitle n="4">דרכי התמודדות</SectionTitle>
          <div style={{ fontSize: 12.5, color: C.body, lineHeight: 1.65 }}>
            {inc.coping.map((t) => (
              <div key={t} style={{ display: "flex", gap: 8 }}>
                <span style={{ color: C.brand, fontWeight: 800 }}>•</span>
                <span>{t}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Closing() {
  return (
    <Box style={{ background: C.soft }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: C.ink, marginBottom: 4 }}>לפנייה לגורם מוסמך</div>
      <div style={{ fontSize: 12, color: C.body, lineHeight: 1.7 }}>
        מוקד 105 – המטה הלאומי להגנה על ילדים ברשת · טלפון: 105 · וואטסאפ: <span dir="ltr">{HOTLINE_105_WHATSAPP_DISPLAY}</span>
        <br />
        הניתוח בדוח נעשה באופן אוטומטי ואינו קביעה משפטית. הדוח נשמר רק במכשיר שלך ולא נשלח לאף גורם באופן אוטומטי.
      </div>
    </Box>
  );
}

function Footer({ report, page, total }) {
  return (
    <div style={{
      position: "absolute", bottom: 0, right: PAD_X, left: PAD_X, height: FOOTER_H - 20, borderTop: `1px solid ${C.line}`,
      display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10.5, color: C.muted,
    }}>
      <span>BigSis · דוח <span dir="ltr">{report.id}</span> · מסמך אישי וחסוי</span>
      <span>עמוד {page} מתוך {total}</span>
    </div>
  );
}
