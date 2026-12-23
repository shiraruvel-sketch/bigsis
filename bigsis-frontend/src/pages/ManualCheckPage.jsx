import { useEffect, useState } from "react";
import { RefreshCw, Sparkles, Upload, X } from "lucide-react";
import { ALLOWED_IMAGE_TYPES, analyzeImage, analyzeMessage, validateImageFile } from "../api/bigsisApi";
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
  const { contacts, applyRiskResult } = useAppData();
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
      const res =
        mode === "text"
          ? await analyzeMessage({ sender: sender.trim() || "בדיקה ידנית", message: text.trim(), recent_messages: [] })
          : await analyzeImage(file);
      setResult(res);
      const at = new Date().toISOString();
      const quote = mode === "text" ? text.trim() : "";
      setChecked({ quote, at });
      if (contact) applyRiskResult(contact.id, res, { quote, at });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const tab = (active) =>
    `py-2.5 rounded-xl text-sm font-bold transition ${active ? "bg-[#C84B6E] text-white shadow-sm" : "text-[#8C2645]"}`;

  return (
    <div className="space-y-4 pt-2">
      <BackButton />
      <ScreenHeader
        title="בדיקה ידנית"
        subtitle="הדביקי הודעה או העלי צילום מסך לבדיקה נקודתית, גם אם השיחה לא במעקב."
      />

      <div role="tablist" className="grid grid-cols-2 gap-1.5 bg-[#FCEEF2] p-1 rounded-2xl">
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
            <div className="text-[11px] font-semibold text-[#6D5863]">דוגמאות מהירות לבדיקה:</div>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setText(ex)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-[#FDF9FA] border border-[#ECD8DE] text-[#4A3640] hover:bg-[#FCEEF2] transition"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-5 text-center space-y-3">
          <label className="block cursor-pointer border-2 border-dashed border-[#E5B3C2] rounded-2xl p-6 hover:bg-[#FFF6F8] transition">
            <Upload className="w-8 h-8 text-[#C84B6E] mx-auto mb-2" />
            <div className="text-sm font-bold text-[#2A1821]">לחצי להעלאת צילום מסך</div>
            <div className="text-xs text-[#6D5863] mt-1">PNG, JPEG או WEBP (עד 8MB)</div>
            <input type="file" accept={ALLOWED_IMAGE_TYPES.join(",")} onChange={pickImage} className="hidden" />
          </label>
          {preview && (
            <div className="relative rounded-2xl overflow-hidden border border-[#F1E2E6]">
              <img src={preview} alt="תצוגה מקדימה" className="max-h-48 w-full object-contain bg-[#FDF9FA]" />
              <button
                type="button"
                aria-label="הסרת התמונה"
                onClick={() => {
                  setFile(null);
                  setError(null);
                }}
                className="absolute top-2 left-2 w-7 h-7 rounded-full bg-[#2A1821]/70 text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </Card>
      )}

      <Button onClick={run} disabled={loading} className="!font-extrabold">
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

      <p className="text-[11px] text-center text-[#947E89]">ההודעה נשלחת לבדיקה בלבד ולא נשמרת – לא בטלפון ולא בשרת.</p>
    </div>
  );
}
