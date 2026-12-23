/**
 * "How to handle it" tips, matched to the 8 risk patterns the server names in detected_patterns
 * (see bigsis-backend/vibecheck/app/prompts.py). The server's 7-field contract has no coping field,
 * so the tips live here — the same table exists in android/.../monitor/Coping.kt.
 */
const RULES = [
  {
    match: /סוד|בידוד|להסתיר|למחוק/,
    tips: [
      "סוד שמישהו מבקש ממך לשמור מהמבוגרים שלך הוא סימן אזהרה — מותר לך לספר.",
      "לא צריך למחוק כלום. עדיף לשמור את השיחה (צילום מסך או תיעוד) לפני שמחליטים מה לעשות.",
    ],
  },
  {
    match: /פלטפורמה|לעבור|טלגרם|סנאפ/,
    tips: ["אין שום סיבה לעבור לאפליקציה אחרת. אפשר להישאר כאן, או לסיים את השיחה."],
  },
  {
    match: /מפגש|להיפגש|פגישה/,
    tips: [
      "לא נפגשים לבד עם מי שהכרת ברשת. אם בכל זאת — רק במקום ציבורי ועם מבוגר שיודע.",
      "ספרי למישהו שאת סומכת עליו על ההזמנה, עוד לפני שאת עונה.",
    ],
  },
  {
    match: /תמונ|פרטים|מיקום|כתובת|בית ספר/,
    tips: [
      "לא שולחים תמונות אישיות, מיקום, כתובת או שם בית ספר למי שלא מכירים באמת.",
      "תמונה שנשלחה כבר לא בשליטה שלך — גם אם מבטיחים למחוק.",
    ],
  },
  {
    match: /אהבה|החמאה|מחמא/,
    tips: ["הרבה מחמאות בזמן קצר יכולות להיות דרך לבנות אמון מהר מדי. שווה להאט ולשים לב למה הוא מבקש אחר כך."],
  },
  {
    match: /גבולות|לחץ רגשי|אשמה|לבד/,
    tips: [
      "\"לא\" הוא תשובה מלאה. לא צריך להסביר או להתנצל.",
      "אם אחרי סירוב הוא נעלב או לוחץ — זה בדיוק הרגע לעצור את השיחה.",
    ],
  },
  {
    match: /זהות|גיל|סתיר/,
    tips: ["כשהפרטים שלו משתנים (גיל, עיר, בית ספר) — יכול להיות שהוא לא מי שהוא אומר. אל תמסרי עלייך עוד פרטים."],
  },
  {
    match: /איומ|סחיט|השפל|אלימות|ביוש|בריונ/,
    tips: [
      "את לא אשמה. לא עונים לאיום ולא שולחים שום דבר נוסף.",
      "שמרי צילומי מסך ופני למוקד 105 או למבוגר שאת סומכת עליו — הם יודעים לעזור במצבים כאלה.",
    ],
  },
];

const GENERIC = [
  "מותר לך לעצור את השיחה בכל רגע, בלי להסביר.",
  "אם משהו מרגיש לא נכון — סמכי על התחושה שלך ודברי עם מישהו שאת סומכת עליו.",
];

const HIGH_EXTRA = "במצב כזה כדאי לתעד את השיחה ולפנות לגורם מוסמך (מוקד 105) — זה דיסקרטי ומכבד.";

/** Up to `max` short tips for the detected patterns (generic ones when nothing matched). */
export function copingFor(patterns = [], level = "medium", max = 4) {
  const text = (patterns || []).join(" | ");
  const tips = [];
  RULES.forEach((r) => {
    if (r.match.test(text)) r.tips.forEach((t) => !tips.includes(t) && tips.push(t));
  });
  GENERIC.forEach((t) => tips.length < 2 && !tips.includes(t) && tips.push(t));
  return level === "high" ? [...tips.slice(0, max - 1), HIGH_EXTRA] : tips.slice(0, max);
}
