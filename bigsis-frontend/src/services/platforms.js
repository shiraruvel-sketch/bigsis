/**
 * Supported chat / social apps, sorted by how common they are among Israeli teens
 * (WhatsApp and Instagram first, then TikTok and Snapchat; gaming / niche apps last).
 * The UI shows the first VISIBLE_PLATFORMS and hides the rest behind "show more".
 *
 * `key` is what is stored and synced to the native layer (android ChatPlatform.key).
 * `color` is a neutral accent for the small letter badge — not the app's logo.
 */
export const PLATFORMS = [
  { key: "whatsapp", label: "וואטסאפ", color: "#16A34A", handleLabel: "השם ששמור אצלך או מספר הטלפון", placeholder: "למשל: עומר או 050-0000000" },
  { key: "instagram", label: "אינסטגרם", color: "#DB2777", handleLabel: "שם המשתמש באינסטגרם", placeholder: "למשל: daniel_15" },
  { key: "tiktok", label: "טיקטוק", color: "#111827", handleLabel: "שם המשתמש בטיקטוק", placeholder: "למשל: @daniel.tt" },
  { key: "snapchat", label: "סנאפצ׳ט", color: "#CA8A04", handleLabel: "השם בסנאפצ׳ט", placeholder: "למשל: dani.snap" },
  { key: "telegram", label: "טלגרם", color: "#0284C7", handleLabel: "השם או שם המשתמש בטלגרם", placeholder: "למשל: Daniel" },
  { key: "discord", label: "דיסקורד", color: "#4F46E5", handleLabel: "שם המשתמש בדיסקורד", placeholder: "למשל: dani#2024" },
  { key: "roblox", label: "רובלוקס", color: "#DC2626", handleLabel: "שם המשתמש ברובלוקס", placeholder: "למשל: DaniPlays" },
  { key: "x", label: "X (טוויטר)", color: "#334155", handleLabel: "שם המשתמש ב-X", placeholder: "למשל: @dani" },
  { key: "messenger", label: "מסנג׳ר", color: "#2563EB", handleLabel: "השם בפייסבוק / מסנג׳ר", placeholder: "למשל: Daniel Levi" },
];

export const VISIBLE_PLATFORMS = 4;

/** How to block someone inside each app (no app lets another app block for you). */
export const BLOCK_STEPS = {
  whatsapp: "בצ׳אט: לחיצה על השם למעלה ← גלילה למטה ← ״חסימה״",
  instagram: "בצ׳אט: לחיצה על השם למעלה ← ״חסימה״",
  tiktok: "בפרופיל שלו: ⋯ למעלה ← ״חסימה״",
  snapchat: "לחיצה ארוכה על השם ← ״ניהול חברות״ ← ״חסימה״",
  telegram: "בצ׳אט: ⋮ למעלה ← ״חסימת משתמש״",
  discord: "בפרופיל שלו: ⋯ ← ״חסימה״",
  roblox: "בפרופיל שלו: ⋯ ← ״חסימת משתמש״",
  x: "בפרופיל שלו: ⋯ ← ״חסימה״",
  messenger: "בצ׳אט: לחיצה על השם ← ״חסימה״",
};
export const BLOCK_NOTE = "אחרי חסימה הוא לא יוכל לשלוח לך הודעות. כדאי לתעד (צילום מסך) לפני.";
export const PLATFORM_KEYS = PLATFORMS.map((p) => p.key);

const BY_KEY = Object.fromEntries(PLATFORMS.map((p) => [p.key, p]));
/** Older versions stored Hebrew / English labels instead of keys. */
const LEGACY = {
  "וואטסאפ": "whatsapp", "אינסטגרם": "instagram", "טלגרם": "telegram", "טיקטוק": "tiktok",
  WhatsApp: "whatsapp", Instagram: "instagram", Telegram: "telegram", TikTok: "tiktok",
};

export const platformMeta = (key) => BY_KEY[key] || null;
export const platformLabel = (key) => BY_KEY[key]?.label || String(key || "");
export const toPlatformKey = (value) => (BY_KEY[value] ? value : LEGACY[value] || null);
export const platformLabels = (keys) => (keys || []).map(platformLabel).join(", ");

/** Apps where a phone-book name / phone number identifies the person. */
export const PHONE_BOOK_PLATFORMS = ["whatsapp", "telegram"];
