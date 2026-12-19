"""
סינון רעש מוקדם, אימות קובצי תמונה (Magic Bytes) וזיהוי גיבוי מקומי.
קובץ עצמאי ללא תלות במודלים של AI או בסכמות פלט, כדי לשמור על הפרדת אחריות נקייה.
"""

import re
from typing import Optional

# תווי כיווניות נסתרים שאנדרואיד ווואטסאפ מצרפים להתראות בעברית
_BIDI_CHARS_RE = re.compile(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]")

# בדיקה אם קיימת לפחות אות עברית/אנגלית או ספרה (לסינון הודעות אימוג'י/פיסוק בלבד)
_HAS_MEANINGFUL_CHAR_RE = re.compile(r"[א-תA-Za-z0-9]")

# תבניות של הודעות מערכת ומדיה מווילון ההתראות (WhatsApp / Telegram / Instagram)
# התאמה מלאה בלבד (^...$) — כדי שמשפט אמיתי כמו "תשלחי תמונה חד פעמית" לא יסונן בטעות
_SYSTEM_MEDIA_PATTERNS = [
    # תגיות טכניות מ-MacroDroid / אנדרואיד
    r"[\{\[]\s*(?:not_text|notification)\s*[\}\]]",
    # עברית — מדיה וצפייה חד-פעמית (עם או בלי אימוג'י/אורך הקלטה)
    r"תמונה(?:\s+לצפייה)?(?:\s+חד[\-\s]?פעמית)?",
    r"סרטון(?:\s+לצפייה)?(?:\s+חד[\-\s]?פעמי)?",
    r"(?:הודעה\s+קולית|הודעת\s+שמע)(?:\s*\(\d{1,2}:\d{2}\))?",
    r"(?:סטיקר|מדבקה|מסמך|קובץ|קובץ\s+gif|gif|איש\s+קשר|מיקום(?:\s+בזמן\s+אמת)?|סקר)",
    r"(?:הודעה\s+זו\s+נמחקה|הודעה\s+נמחקה|מחקת\s+הודעה\s+זו)",
    r"שיח(?:ה|ת\s+וידאו|ה\s+קולית)\s+(?:שלא\s+נענתה|נכנסת)",
    r"שלח(?:ה|/ה)?\s+(?:תמונה|סרטון|הודעה\s+קולית|קובץ|סטיקר|מיקום|פוסט|רילס)",
    # אנגלית — מדיה והודעות מערכת
    r"(?:view[\-\s]?once\s+)?(?:photo|image|video)",
    r"(?:voice\s+message|audio)(?:\s*\(\d{1,2}:\d{2}\))?",
    r"(?:sticker|gif|document|contact|location|live\s+location|poll)",
    r"(?:this\s+message\s+was\s+deleted|you\s+deleted\s+this\s+message)",
    r"missed\s+(?:voice\s+|video\s+)?call",
    r"sent\s+a(?:n)?\s+(?:photo|image|video|voice\s+message|reel|post|attachment)",
    r"(?:liked|loved|reacted\s+to)\s+(?:a|your)\s+message",
]

_SYSTEM_MEDIA_RE = re.compile(
    r"^[^\wא-ת]*(?:" + "|".join(_SYSTEM_MEDIA_PATTERNS) + r")[^\wא-ת]*$",
    re.IGNORECASE,
)

# ביטויי גיבוי מקומי (Offline Fallback) — מופעלים אך ורק אם OpenAI לא זמין.
# כוללים רק ביטויים מניפולטיביים/מסוכנים חד-משמעיים כדי למנוע התראות שווא.
_HIGH_PRECISION_RED_FLAGS = (
    # סודיות ובידוד מובהקים
    "אל תספרי להורים",
    "אל תספרי לאף אחד",
    "אל תגידי לאף אחד",
    "זה הסוד שלנו",
    "אף אחד לא ידע",
    "תמחקי את ההודעות",
    "תמחקי את הצ'אט",
    "חברות שלך לא יבינו",
    "don't tell your parents",
    "don't tell anyone",
    "our secret",
    "delete this chat",
    # גרומינג ולחץ מובהק לתמונות אישיות
    "בוגרת לגילך",
    "תשלחי לי תמונה שלך",
    "שלחי תמונה שלך",
    "תמונה מיוחדת שלך",
    "תמונה סודית",
    "לראות איך את נראית",
    "mature for your age",
    "send me a private pic",
    # מעבר לטלגרם / פלטפורמה נסתרת
    "בואי לטלגרם",
    "נעבור לטלגרם",
    "בואי לסנאפצ'אט",
    "move to telegram",
    "switch to telegram",
    # איומים והפחדה ישירה
    "אני אפיץ",
    "אפרסם עלייך",
    "אפגע בך",
    "אם תספרי למישהו",
)


def clean_notification_text(text: str) -> str:
    """מסיר תווי כיווניות נסתרים ורווחים מיותרים מהתראות אנדרואיד."""
    without_bidi = _BIDI_CHARS_RE.sub("", text or "")
    return " ".join(without_bidi.split()).strip()


def is_ignorable_message(message: str) -> bool:
    """
    מחזיר True אם ההודעה היא רעש טכני/מערכתי שאין צורך לשלוח ל-AI:
    - הודעה ריקה או קצרה מ-3 תווים
    - הודעה שמכילה אימוג'ים/סימני פיסוק בלבד
    - התראת מערכת על מדיה ("תמונה לצפייה חד-פעמית", "הודעה קולית", "הודעה זו נמחקה" וכו')
    """
    cleaned = clean_notification_text(message)
    if len(cleaned) < 3:
        return True
    if not _HAS_MEANINGFUL_CHAR_RE.search(cleaned):
        return True
    if _SYSTEM_MEDIA_RE.match(cleaned):
        return True
    return False


def detect_behavioral_red_flag(message: str) -> bool:
    """
    בדיקת גיבוי מקומית (רצה רק כששירות ה-AI בענן לא זמין).
    סורקת את ההודעה הנוכחית בלבד מול ביטויים חד-משמעיים כדי לא למחזר התראות ישנות.
    """
    cleaned_lower = clean_notification_text(message).lower()
    return any(flag in cleaned_lower for flag in _HIGH_PRECISION_RED_FLAGS)


def detect_image_mime(
    image_bytes: bytes,
    content_type: Optional[str],
    filename: Optional[str],
) -> Optional[str]:
    """
    מזהה את פורמט התמונה האמיתי (PNG / JPEG / WEBP) לפי חתימת הבתים הראשונים (Magic Bytes).
    מונע דחיות שווא כשהאפליקציה שולחת application/octet-stream, ומונע העלאת קבצים שאינם תמונה.
    """
    if image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if image_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(image_bytes) >= 12 and image_bytes[:4] == b"RIFF" and image_bytes[8:12] == b"WEBP":
        return "image/webp"

    allowed_map = {
        "image/png": "image/png",
        "image/jpeg": "image/jpeg",
        "image/jpg": "image/jpeg",
        "image/webp": "image/webp",
    }
    if content_type and content_type.lower() in allowed_map:
        return allowed_map[content_type.lower()]

    if filename:
        lower_name = filename.lower()
        if lower_name.endswith(".png"):
            return "image/png"
        if lower_name.endswith((".jpg", ".jpeg")):
            return "image/jpeg"
        if lower_name.endswith(".webp"):
            return "image/webp"

    return None