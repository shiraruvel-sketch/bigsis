/**
 * Turns the rendered report pages (components/ReportDocument.jsx) into an A4 PDF.
 * The browser lays out the Hebrew RTL text; each page is captured as an image (html2canvas, which
 * draws every text run at the position the browser laid it out) and placed on a PDF page.
 * Loaded on demand so the PDF libraries don't slow down app start.
 */
import { PAGE_H, PAGE_W } from "../components/ReportDocument";

export async function renderReportPdf(container) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  await (document.fonts?.ready || Promise.resolve());
  const pages = [...container.querySelectorAll("[data-report-page]")];
  if (!pages.length) throw new Error("report not rendered");

  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4", compress: true });
  const w = pdf.internal.pageSize.getWidth();
  const h = pdf.internal.pageSize.getHeight();
  pdf.setProperties({ title: "דוח תיעוד אירועים – האחות הגדולה", creator: "BigSis", subject: "Incident report" });

  // Each page is copied into a fixed, untransformed box at (0,0) for the capture: the preview is
  // scaled and scrolled, and the foreignObject renderer captures relative to the element's position.
  const stage = document.createElement("div");
  stage.id = "__bigsis_report_stage";
  Object.assign(stage.style, {
    position: "fixed", left: "0", top: "0", width: `${PAGE_W}px`, height: `${PAGE_H}px`,
    zIndex: "-1", pointerEvents: "none", direction: "rtl", background: "#fff",
  });
  // html2canvas draws text a few px low in small fixed-height badges (circle numbers, chips).
  const nudge = document.createElement("style");
  nudge.textContent = `#${"__bigsis_report_stage"} [data-nudge] { position: relative; top: -4px; }`;
  document.body.appendChild(stage);
  document.head.appendChild(nudge);
  try {
    for (let i = 0; i < pages.length; i++) {
      stage.replaceChildren(pages[i].cloneNode(true));
      const canvas = await html2canvas(stage, {
        scale: 2,
        backgroundColor: "#ffffff",
        width: PAGE_W,
        height: PAGE_H,
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0,
        windowWidth: PAGE_W,
        windowHeight: PAGE_H,
        logging: false,
      });
      if (i > 0) pdf.addPage();
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, w, h, undefined, "FAST");
    }
  } finally {
    stage.remove();
    nudge.remove();
  }
  return pdf.output("blob");
}
