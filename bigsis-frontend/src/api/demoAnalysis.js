/**
 * Local demo engine: answers like the backend (same response shapes) using keyword rules,
 * so the app can be tried with no server. Enabled in Settings → "מצב דמו מקומי".
 */
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const RULES = [
  { signal: "secrecy", keywords: ["סוד", "אל תספרי", "אל תגידי", "תמחקי", "don't tell"], description: "בקשה לשמור סוד ולהסתיר מאחרים" },
  { signal: "platformSwitch", keywords: ["טלגרם", "סנאפ", "נעבור ל", "telegram"], description: "ניסיון להעביר את השיחה לפלטפורמה פרטית" },
  { signal: "photoRequest", keywords: ["תמונה", "תשלחי לי", "איך את נראית"], description: "בקשה לתמונה אישית" },
  { signal: "flattery", keywords: ["בוגרת לגילך", "מיוחדת", "הכי יפה"], description: "מחמאות מוגזמות לבניית אמון מהיר" },
  { signal: "threat", keywords: ["אפיץ", "אפרסם", "תצטערי"], description: "איום או הפעלת לחץ רגשי" },
];

const SAFE_REPLIES = [
  "אני לא מרגישה בנוח, ונשארת כאן",
  "אני מעדיפה להמשיך לדבר כאן ובנושא אחר",
  "אני צריכה ללכת עכשיו, ביי",
];

const SAFE = {
  is_risky: false, risk_level: "none", title: "", xray_explanation: "",
  detected_patterns: [], suggested_replies: [], suggest_documentation: false,
};

function explain(s) {
  if (s.has("secrecy") && s.has("platformSwitch")) {
    return {
      title: "מבקש סוד ולעבור לאפליקציה אחרת",
      xray_explanation:
        "אנשים שרוצים לפגוע לפעמים מבקשים לשמור סוד ולעבור לאפליקציה פרטית, כדי שאף אחד לא יראה את השיחה. זה לא אומר שקרה משהו, אבל כדאי לעצור לרגע.",
    };
  }
  if (s.has("photoRequest")) {
    return {
      title: "בקשה לתמונה אישית",
      xray_explanation: "בקשה לתמונה אישית או מיוחדת, במיוחד לצד מחמאות או לחץ, היא נורת אזהרה מוכרת. מותר לך לסרב מיד.",
    };
  }
  if (s.has("threat")) {
    return {
      title: "זוהה לחץ או איום",
      xray_explanation:
        "אף אחד לא רשאי לאיים עלייך או ללחוץ עלייך לעשות משהו שלא נוח לך איתו. כדאי לתעד את השיחה ולפנות למישהו שאת סומכת עליו.",
    };
  }
  return {
    title: "שווה לשים לב",
    xray_explanation: "זיהינו בהודעה הזו דפוס שכדאי לעצור לגביו רגע. זה לא אומר שקרה משהו, אבל חשוב לשמור על הגבולות שלך.",
  };
}

export function analyzeTextLocally(message) {
  const text = String(message || "").toLowerCase();
  const signals = new Set(RULES.filter((r) => r.keywords.some((k) => text.includes(k))).map((r) => r.signal));
  const high = signals.has("threat") || signals.has("photoRequest") || (signals.has("secrecy") && signals.has("platformSwitch"));
  const level = high ? "high" : signals.size ? "medium" : "none";
  if (level === "none") return { ...SAFE };
  return {
    is_risky: true,
    risk_level: level,
    ...explain(signals),
    detected_patterns: RULES.filter((r) => signals.has(r.signal)).map((r) => r.description).slice(0, 3),
    suggested_replies: SAFE_REPLIES,
    suggest_documentation: level === "high",
  };
}

export async function demoAnalyzeMessage({ message }) {
  await delay(550);
  return analyzeTextLocally(message);
}

export async function demoAnalyzeImage() {
  await delay(800);
  return {
    is_risky: true,
    risk_level: "medium",
    title: "זוהתה חנפנות ובקשת תמונה",
    xray_explanation:
      '(תוצאת מצב דמו) בצילום המסך מופיע שילוב של מחמאות מהירות ובקשה אישית. לניתוח אמיתי של תמונות דרך השרת, כבי את "מצב דמו" בהגדרות.',
    detected_patterns: ["מחמאות מוגזמות", "בקשה לתמונה אישית"],
    suggested_replies: ["פחות מרגישה בנוח לשלוח תמונות", "אני לא שולחת תמונות, נדבר על משהו אחר", "אני צריכה לזוז, ביי"],
    suggest_documentation: false,
  };
}

export async function demoGenerateReport({ sender, platform, messages }) {
  await delay(600);
  return {
    summary: `דוח תיעוד הודעות מתוך פלטפורמת ${platform || "צ׳אט"} מול המשתמש "${sender || "לא צוין"}".`,
    risk_assessment:
      "בהודעות שתועדו זוהו דפוסים המצדיקים תשומת לב ושמירה על פרטיות, כגון בקשה לסודיות או חציית גבולות.",
    evidence_quotes: messages?.length ? messages : ["(לא צורפו ציטוטים)"],
    recommended_next_steps: [
      "צלמי מסך של פרופיל השולח (כולל שם משתמש או קישור) לפני חסימה.",
      "אל תמחקי את ההתכתבות המקורית עד להשלמת הדיווח.",
      "פני למוקד 105 (בטלפון 105 או באתר) או שתפי את הדוח עם הורה או מבוגר אחראי.",
    ],
    generated_at: new Date().toISOString(),
    platform: platform || "לא צוינה",
    hotline_number: "105",
  };
}
