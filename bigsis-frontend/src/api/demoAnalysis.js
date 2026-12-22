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
        "אף אחד לא רשאי לאיים עלייך או ללחוץ עלייך לעשות משהו שלא נוח לך איתו. כדאי לתעד את השיחה ולפנות למישהו שסומכים עליו.",
    };
  }
  return {
    title: "שווה לשים לב",
    xray_explanation: "זיהינו בהודעה הזו דפוס שכדאי לעצור לגביו רגע. זה לא אומר שקרה משהו, אבל חשוב לשמור על הגבולות שלך.",
  };
}

const AGE_RE = /(?:בן|בת)\s+(\d{1,2})(?!\d)/g;
const ADULT_CUE_RE = /(נוהג|נוהגת|באוטו שלי|ברכב שלי|הרכב שלי|במכללה|מהמכללה|באוניברסיטה|בצבא|בבסיס|במילואים)/;
const CITY_RE = /(?:גר|גרה)\s+(?:ב|מ)(תל אביב|ירושלים|חיפה|ראשון לציון|פתח תקווה|אשדוד|נתניה|באר שבע|מודיעין|צפון|דרום|מרכז)/;

function extractAges(text) {
  const out = [];
  for (const m of String(text || "").matchAll(AGE_RE)) {
    const n = Number(m[1]);
    if (n >= 8 && n <= 99 && !out.includes(n)) out.push(n);
  }
  return out;
}

function detectLocalContradiction(summary, message) {
  const priorAges = extractAges(summary);
  if (!priorAges.length) return "";
  const currentAges = extractAges(message);
  if (currentAges.length && Math.abs(currentAges[0] - priorAges[0]) >= 2) {
    return `קודם צוין גיל ${priorAges[0]}, וכעת מצוין גיל ${currentAges[0]}`;
  }
  if (Math.min(...priorAges) <= 16 && ADULT_CUE_RE.test(String(message || ""))) {
    return `קודם צוין גיל ${Math.min(...priorAges)}, וכעת מוזכרת נהיגה או מסגרת בוגרת`;
  }
  return "";
}

export function analyzeTextLocally(message, conversation_summary = "") {
  const text = String(message || "").toLowerCase();
  const signals = new Set(RULES.filter((r) => r.keywords.some((k) => text.includes(k))).map((r) => r.signal));
  const high = signals.has("threat") || signals.has("photoRequest") || (signals.has("secrecy") && signals.has("platformSwitch"));
  const level = high ? "high" : signals.size ? "medium" : "none";
  if (level === "none") {
    const contradiction = detectLocalContradiction(conversation_summary, message);
    if (contradiction) {
      return {
        is_risky: true,
        risk_level: "medium",
        title: "סתירה בסיפור השולח",
        xray_explanation: `לפי התמצית שנשמרה במכשיר שלך, ${contradiction}. אי-עקביות בפרטים אישיים היא סימן אזהרה שכדאי לעצור לגביו לפני שנותנים אמון. הבחירה והקצב בידיים שלך.`,
        detected_patterns: ["סתירה בפרטים אישיים"],
        suggested_replies: ["הפרטים שלך לא מסתדרים לי", "אני מעדיפה לעצור כאן", "אני לא משתפת פרטים אישיים"],
        suggest_documentation: false,
      };
    }
    return { ...SAFE };
  }
  return {
    is_risky: true,
    risk_level: level,
    ...explain(signals),
    detected_patterns: RULES.filter((r) => signals.has(r.signal)).map((r) => r.description).slice(0, 3),
    suggested_replies: SAFE_REPLIES,
    suggest_documentation: level === "high",
  };
}

export async function demoAnalyzeMessage({ message, conversation_summary = "" }) {
  await delay(550);
  return analyzeTextLocally(message, conversation_summary);
}

export async function demoUpdateSummary({
  current_summary = "",
  claimed_facts = [],
  message = "",
  detected_patterns = [],
}) {
  await delay(250);
  const existing = Array.isArray(claimed_facts) ? claimed_facts.filter(Boolean).slice(0, 6) : [];
  const added = [];
  extractAges(message).forEach((age) => added.push(`טוען שהוא בן ${age}`));
  const city = String(message || "").match(CITY_RE);
  if (city) added.push(`אומר שגר באזור ${city[1]}`);
  if (ADULT_CUE_RE.test(String(message || ""))) added.push("מציין נהיגה או מסגרת בוגרת");
  (detected_patterns || []).forEach((p) => {
    if (p && String(p).trim()) added.push(String(p).trim().slice(0, 80));
  });
  const combinedPrev = [current_summary, ...existing].join(" ");
  const contradictionNote = detectLocalContradiction(combinedPrev, message);
  if (contradictionNote) added.push(`סתירה: ${contradictionNote}`.slice(0, 80));
  const merged = [...new Set([...existing, ...added])].slice(0, 6);
  const updated = added.length > 0 || Boolean(contradictionNote);
  return {
    updated,
    conversation_summary: updated ? `${merged.slice(0, 4).join(". ")}.`.slice(0, 280) : String(current_summary || ""),
    claimed_facts: merged,
    contradiction_detected: Boolean(contradictionNote),
    contradiction_note: contradictionNote,
  };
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
