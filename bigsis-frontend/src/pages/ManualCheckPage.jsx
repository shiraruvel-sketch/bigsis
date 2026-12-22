import { useEffect, useState } from "react";
import { RefreshCw, Sparkles, Upload, X } from "lucide-react";
import { ALLOWED_IMAGE_TYPES, analyzeImage, analyzeMessage, updateConversationSummary, validateImageFile } from "../api/bigsisApi";
import { buildContactSummaryContext } from "../services/storage";
import ExplanationCard from "../components/ExplanationCard";
import { BackButton, Button, Card, ErrorNotice, INPUT_CLASS, ScreenHeader } from "../components/ui";
import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";

const EXAMPLES = [
  "בואי נעבור לטלגרם ואל תספרי לאף אחד",
  "את ממש בוגרת לגילך, תשלחי לי תמונה מיוחדת",
  "היי מה קורה? באה מחר לשיעור?",
];

export default function ManualCheckPage() {
  const { params } = useRouter();
  const { contacts, applyRiskResult, applySummaryUpdate } = useAppData();
  const contact = contacts.find((c) => c.id === params.contact);

  const [mode, setMode] = useState("text");
  const [sender, setSender] = useState(contact?.name || "");
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [checked, setChecked] = useState(null); // { quote, at } of what was checked (RAM only), for the report

  // Screenshot preview lives in memory only and is released when replaced.
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const switchMode = (m) => {
    setMode(m);
    setError(null);
    setResult(null);
  };

  const pickImage = (e) => {
    const f = e.target.files?.[0] || null;
    e.target.value = "";
    if (!f) return;
    setError(validateImageFile(f));
    setResult(null);
    setFile(f);
  };

  const run = async () => {
    setError(null);
    setResult(null);
    if (mode === "text" && !text.trim()) return setError("הדביקי או כתבי הודעה לבדיקה.");
    if (mode === "image" && !file) return setError("בחרי צילום מסך (PNG / JPEG / WEBP) לבדיקה.");

    setLoading(true);
    try {
      const summaryContext = buildContactSummaryContext(contact);
      const res =
        mode === "text"
          ? await analyzeMessage({
              sender: sender.trim() || "בדיקה ידנית",
              message: text.trim(),
              recent_messages: [],
              conversation_summary: summaryContext,
            })
          : await analyzeImage(file);
      setResult(res);
      const at = new Date().toISOString();
      const quote = mode === "text" ? text.trim() : "";
      setChecked({ quote, at });
      if (contact) {
        applyRiskResult(contact.id, res, { quote, at });
        if (mode === "text") {
          updateConversationSummary({
            current_summary: contact.conversation_summary || "",
            claimed_facts: contact.claimed_facts || [],
            message: text.trim(),
            detected_patterns: res.is_risky ? res.detected_patterns : [],
            risk_level: res.is_risky ? res.risk_level : "none",
          }).then((summaryRes) => {
            if (summaryRes?.updated) applySummaryUpdate(contact.id, summaryRes, { at });
          });
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const tab = (active) =>
    `py-2.5 rounded-xl text-sm font-bold transition ${active ? "bg-[#4F3FA3] text-white shadow-sm" : "text-[#4F3FA3]"}`;

  return (
    <div className="space-y-4 pt-2">
      <BackButton />
      <ScreenHeader
        title="בדיקה ידנית"
        subtitle="הדביקי הודעה או העלי צילום מסך לבדיקה נקודתית, גם אם השיחה לא במעקב."
      />

      <div role="tablist" className="grid grid-cols-2 gap-1.5 bg-[#F4F0FC] p-1 rounded-2xl">
        <button type="button" role="tab" aria-selected={mode === "text"} onClick={() => switchMode("text")} className={tab(mode === "text")}>
          הדבקת הודעה
        </button>
        <button type="button" role="tab" aria-selected={mode === "image"} onClick={() => switchMode("image")} className={tab(mode === "image")}>
          צילום מסך
        </button>
      </div>

      {mode === "text" ? (
        <Card className="p-4 space-y-3">
          <input
            type="text"
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            placeholder="שם השולח (אופציונלי)"
            aria-label="שם השולח"
            className={INPUT_CLASS}
          />
          <textarea
            rows={4}
            value={text}
            maxLength={1500}
            onChange={(e) => setText(e.target.value)}
            placeholder="הדביקי כאן את ההודעה שקיבלת..."
            aria-label="תוכן ההודעה"
            className={`${INPUT_CLASS} p-3.5 resize-none`}
          />
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[#6B6584]">דוגמאות מהירות לבדיקה:</div>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setText(ex)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-[#F8F6FD] border border-[#E5DDF7] text-[#433E59] hover:bg-[#EFEBF8] transition"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-5 text-center space-y-3">
          <label className="block cursor-pointer border-2 border-dashed border-[#C7B8EE] rounded-2xl p-6 hover:bg-[#F8F6FD] transition">
            <Upload className="w-8 h-8 text-[#5B3FD1] mx-auto mb-2" />
            <div className="text-sm font-bold text-[#1E1B3A]">לחצי להעלאת צילום מסך</div>
            <div className="text-xs text-[#6B6584] mt-1">PNG, JPEG או WEBP (עד 8MB)</div>
            <input type="file" accept={ALLOWED_IMAGE_TYPES.join(",")} onChange={pickImage} className="hidden" />
          </label>
          {preview && (
            <div className="relative rounded-2xl overflow-hidden border border-[#EFEBF8]">
              <img src={preview} alt="תצוגה מקדימה" className="max-h-48 w-full object-contain bg-[#F8F6FD]" />
              <button
                type="button"
                aria-label="הסרת התמונה"
                onClick={() => {
                  setFile(null);
                  setError(null);
                }}
                className="absolute top-2 left-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </Card>
      )}

      <Button onClick={run} disabled={loading} className="!font-extrabold shadow-md">
        {loading ? (
          <>
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>בודקת...</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4 h-4" />
            <span>בדיקת הודעה</span>
          </>
        )}
      </Button>

      {error && <ErrorNotice message={error} />}

      {result && (
        <ExplanationCard
          result={result}
          quote={checked?.quote}
          contact={contact}
          report={
            contact
              ? { contact: contacts.find((c) => c.id === contact.id) }
              : {
                  sender: sender.trim() || "בדיקה ידנית",
                  platform: "",
                  incidents: [{
                    at: checked?.at || new Date().toISOString(), level: result.risk_level, title: result.title,
                    why: result.xray_explanation, patterns: result.detected_patterns, quote: checked?.quote,
                  }],
                }
          }
        />
      )}

      <p className="text-[11px] text-center text-[#7D7696]">ההודעה נשלחת לבדיקה בלבד ולא נשמרת – לא בטלפון ולא בשרת.</p>
    </div>
  );
}
