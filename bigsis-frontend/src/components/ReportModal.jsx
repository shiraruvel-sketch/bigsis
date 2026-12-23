import { useLayoutEffect, useRef, useState } from "react";
import { Download, FileText, Phone, RefreshCw } from "lucide-react";
import { useUi } from "../context/UiContext";
import { downloadBlob } from "../services/fileDownload";
import { renderReportPdf } from "../services/reportPdf";
import ReportDocument, { PAGE_W } from "./ReportDocument";
import { reportFilename } from "./reportFormat";
import { Button, CloseButton, Modal } from "./ui";

/** Preview of the PDF report (real pages, scaled down) + save as PDF. */
export default function ReportModal() {
  const { report, closeReport, showToast, openAuthority } = useUi();
  const frameRef = useRef(null);
  const docRef = useRef(null);
  const [scale, setScale] = useState(0.4);
  const [docHeight, setDocHeight] = useState(0);
  const [saving, setSaving] = useState(false);

  useLayoutEffect(() => {
    if (!report) return undefined;
    const update = () => {
      if (frameRef.current) setScale(frameRef.current.clientWidth / PAGE_W);
      if (docRef.current) setDocHeight(docRef.current.offsetHeight);
    };
    update();
    const ro = new ResizeObserver(update);
    if (frameRef.current) ro.observe(frameRef.current);
    if (docRef.current) ro.observe(docRef.current);
    return () => ro.disconnect();
  }, [report]);

  if (!report) return null;

  const save = async () => {
    setSaving(true);
    try {
      const blob = await renderReportPdf(docRef.current);
      const saved = await downloadBlob(reportFilename(report), blob);
      if (!saved) {
        showToast("לא הצלחתי לשמור קובץ. אפשר לצלם מסך.");
        return;
      }
      showToast({
        message: "הדוח נשמר בהצלחה",
        subtitle: saved.location,
        actionLabel: "פתחי דוח",
        duration: 7500,
        onAction: async () => {
          const status = await saved.open?.();
          if (status === "no_app") {
            showToast("לא נמצאה אפליקציה לקריאת PDF במכשיר. התקיני קורא PDF או פתחי מתיקיית ההורדות.");
          } else if (status === "missing") {
            showToast("קובץ הדוח לא נמצא במכשיר.");
          }
        },
      });
    } catch {
      showToast("לא הצלחתי ליצור PDF כרגע. אפשר לצלם מסך.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="דוח תיעוד" onClose={closeReport} className="max-h-[90%] flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-[#EFEBF8]">
        <div>
          <h3 className="font-extrabold text-lg text-[#1E1B3A] flex items-center gap-1.5">
            <FileText className="w-5 h-5 text-[#5B3FD1]" />
            דוח תיעוד
          </h3>
          <p className="text-[11px] text-[#6B6584]">
            {report.subject} · {report.incidents.length} אירועים · תצוגה מקדימה של ה-PDF
          </p>
        </div>
        <CloseButton onClick={closeReport} />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin py-3">
        <div ref={frameRef} className="w-full rounded-xl overflow-hidden shadow-[0_6px_24px_rgba(30,27,58,0.14)] border border-[#EFEBF8]">
          <div style={{ height: docHeight * scale, position: "relative" }}>
            <div
              ref={docRef}
              data-report-scale
              style={{ width: PAGE_W, transform: `scale(${scale})`, transformOrigin: "top right", position: "absolute", top: 0, right: 0 }}
              className="bg-[#E9E5F2]"
            >
              <ReportDocument report={report} />
            </div>
          </div>
        </div>
        <p className="text-[11px] text-center text-[#7D7696] mt-2">
          הדוח לא כולל את התשובות המוצעות. הוא נשמר רק במכשיר שלך — את מחליטה אם ולמי להעביר.
        </p>
      </div>

      <div className="pt-3 border-t border-[#EFEBF8] grid grid-cols-2 gap-2">
        <Button variant="dark" size="sm" className="!py-3" onClick={save} disabled={saving}>
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          <span>{saving ? "מכינה PDF..." : "שמירה כ-PDF"}</span>
        </Button>
        <Button
          variant="danger"
          size="sm"
          className="!py-3 !shadow-none"
          onClick={() => {
            closeReport();
            openAuthority();
          }}
        >
          <Phone className="w-4 h-4" />
          <span>התקשרי לגורם מוסמך</span>
        </Button>
      </div>
    </Modal>
  );
}
