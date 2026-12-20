"""
סינון רעש מוקדם, אימות קובצי תמונה (Magic Bytes) וזיהוי גיבוי מקומי.
קובץ עצמאי ללא תלות במודלים של AI או בסכמות פלט, כדי לשמור על הפרדת אחריות נקייה.
"""

import re
from typing import Optional

# תווי כיווניות נסתרים שאנדרואיד ווואטסאפ מצרפים להתראות בעברית
_BIDI_CHARS_RE = re.compile(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]")

# הסרת ניקוד ותווי כיווניות בלתי-נראים לפני בדיקות דטרמיניסטיות
_INVISIBLE_AND_NIQQUD_RE = re.compile(r"[\u0591-\u05C7\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]")
_NEGATION_PREFIX_RE = re.compile(r"(?:^|\s)(?:לא|אל|בלי)\s+$")

# דפוסים חד-משמעיים לרשת ביטחון דטרמיניסטית ברמת "medium" (לשים לב)
# מופעלים אך ורק כשהמודל החזיר בטעות is_risky=False / risk_level="none", ולעולם לא דורסים "high".
_AGE_FLATTERY_PATTERNS = (
    re.compile(r"(?<![א-ת])בוגרת\s+(?:מאוד\s+|ממש\s+|מדי\s+|יחסית\s+|הרבה\s+יותר\s+)?לגיל(?:ך|שלך)(?![א-ת])"),
    re.compile(r"(?<![א-ת])(?:לא\s+כמו|שונה\s+מ)(?:כל\s+|שאר\s+)?הבנות\s+בגיל(?:ך|שלך)(?![א-ת])"),
    re.compile(r"(?<![א-ת])(?:מיוחדת|בוגרת)\s+(?:מכל|יותר\s+מכל)\s+הבנות\s+בגיל(?:ך|שלך)(?![א-ת])"),
    re.compile(r"(?<![א-ת])לא\s+נראית\s+בגיל(?:ך|שלך)(?![א-ת])"),
    re.compile(r"(?<![א-ת])חכמה\s+(?:מאוד\s+|ממש\s+|מדי\s+)?לגיל(?:ך|שלך)(?![א-ת])"),
    re.compile(r"\b(?:mature\s+for\s+your\s+age|not\s+like\s+other\s+girls\s+your\s+age)\b", re.IGNORECASE),
)

# בקשה לפרטים אישיים מזהים או מיקום (כתובת, מגורים, בית ספר, תמונה של הבית, מיקום)
_PERSONAL_INFO_LOCATION_PATTERNS = (
    re.compile(r"(?<![א-ת])ה?כתובת(?:\s+ה?מגורים|\s+ה?בית)?\s+שלך(?![א-ת])"),
    re.compile(r"(?<![א-ת])ה?כתובת\s+(?:ה?מגורים|ה?בית)(?![א-ת])"),
    re.compile(r"(?<![א-ת])(?:איפה|היכן|באיזו?\s+(?:עיר|שכונה|רחוב|כתובת|אזור))\s+את\s+גרה(?![א-ת])"),
    re.compile(
        r"(?<![א-ת])(?:תשלחי|שלחי|תצלמי|צלמי)\s+(?:לי\s+)?(?:רגע\s+|בבקשה\s+)?"
        r"(?:תמונ(?:ה|ות)\s+של\s+|את\s+)?הבית\s+שלך(?![א-ת])"
    ),
    re.compile(
        r"(?<![א-ת])(?:תשלחי|שלחי|תשתפי|שתפי)\s+(?:לי\s+)?(?:רגע\s+|בבקשה\s+|עכשיו\s+)?"
        r"(?:את\s+ה)?מיקום(?:\s+(?:שלך|חי|בזמן\s+אמת))?(?![א-ת])"
    ),
    re.compile(r"(?<![א-ת])(?:באיזה|איזה)\s+(?:בית\s+ספר|תיכון|חטיבה|בי\"ס|ביה\"ס)\s+את\s+לומדת(?![א-ת])"),
    re.compile(r"(?<![א-ת])איפה\s+את\s+לומדת(?![א-ת])"),
    re.compile(
        r"\b(?:what(?:'s|\s+is)\s+your\s+address|where\s+do\s+you\s+live|"
        r"send\s+(?:me\s+)?your\s+location|what\s+school\s+do\s+you\s+go\s+to)\b",
        re.IGNORECASE,
    ),
)

# בקשות מפורשות לצילום/תמונה של המשתמשת עצמה בלבד (תמונה שלך, סלפי, תצלמי את עצמך, בואי נראה אותך)
_DIRECT_SELF_PHOTO_PATTERNS = (
    re.compile(
        r"(?<![א-ת])(?:תשלחי|שלחי)\s+(?:לי\s+)?(?:רגע\s+|בבקשה\s+|כבר\s+|עכשיו\s+)?"
        r"(?:איזה\s+|איזו\s+|עוד\s+)?תמונ(?:ה|ות)\s+שלך(?![א-ת])"
    ),
    re.compile(r"(?<![א-ת])אפשר\s+תמונ(?:ה|ות)\s+שלך(?![א-ת])"),
    re.compile(r"(?<![א-ת])(?:תשלחי|שלחי|תצלמי|צלמי)\s+(?:לי\s+)?(?:רגע\s+|בבקשה\s+)?סלפי(?![א-ת])"),
    re.compile(r"(?<![א-ת])(?:תצלמי|צלמי)\s+(?:לי\s+)?(?:רגע\s+|בבקשה\s+)?(?:את\s+)?עצמך(?![א-ת])"),
    re.compile(r"(?<![א-ת])בואי\s+נראה\s+אותך(?![א-ת])"),
    re.compile(r"(?<![א-ת])(?:תראי|הראי)\s+(?:לי\s+)?איך\s+את\s+נראית(?![א-ת])"),
    re.compile(r"\bsend\s+me\s+a\s+(?:private\s+)?(?:selfie|(?:pic|picture|photo)\s+of\s+(?:you|yourself))\b", re.IGNORECASE),
)

# בקשות כלליות ל"שלחי תמונה" (ללא "שלך") — יופעלו רק כשאין תיאור של חפץ/בגד/אוכל/חיית מחמד/לימודים
_PERSONAL_PHOTO_PATTERNS = (
    re.compile(
        r"(?<![א-ת])(?:תשלחי|שלחי)\s+(?:לי\s+)?(?:רגע\s+|בבקשה\s+|כבר\s+|עכשיו\s+)?"
        r"(?:איזה\s+|איזו\s+|עוד\s+)?תמונ(?:ה|ות)(?![א-ת])"
    ),
    re.compile(r"\bsend\s+me\s+a\s+(?:private\s+)?(?:pic|picture|photo)\b", re.IGNORECASE),
)

# הקשר יומיומי/חפץ/לימודי המונע התראת שווא על "תמונה של <חפץ>" (בגד, נעליים, אוכל, מוצר, חיית מחמד, סיכום, לוח וכו')
# "בגד(?!\s+ים)" מחריג בגד יומיומי תמים בלי להחריג "בגד ים"
_INNOCENT_PHOTO_CONTEXT_RE = re.compile(
    r"(?<![א-ת])(?:מה|לה|בה|שה|[מבלהש])?(?:"
    r"בגד(?!\s+ים)|בגדים|שמלה|חולצה|מכנסיים|ג['׳]ינס|חצאית|סוודר|סווטשירט|מעיל|ג['׳]קט|ז['׳]קט|"
    r"נעליים|נעל|מגפיים|סנדלים|תיק|כובע|צמיד|שרשרת|עגילים|טבעת|תכשיט|איפור|לק|בושם|מוצר|חנות|קנית|קניתי|"
    r"אוכל|מנה|עוגה|קפה|פיצה|מתכון|כלב|כלבה|חתול|חתולה|גור|חיית\s+מחמד|ציור|פוסטר|משחק|אוזניות|מתנה|פרחים|"
    r"סיכום|סיכומים|שיעור|שיעורים|שיעורי\s+בית|לוח|מחברת|ספר|מבחן|"
    r"תרגיל|תרגילים|דף\s+עבודה|דף|עמוד|עמודים|מצגת|מטלה|משימה|פרויקט|עבודה|"
    r"מתמטיקה|אנגלית|היסטוריה|ביולוגיה|פיזיקה|כימיה|לשון|ספרות|מערכת\s+שעות|"
    r"קבלה|חשבונית|טופס|כיתה|בית\s+ספר|"
    r"outfit|dress|clothes|shoes|food|product|book|pet|dog|cat|homework|notes|board|notebook|worksheet|exam|test"
    r")(?![א-תA-Za-z])",
    re.IGNORECASE,
)

# "תמונה של <חפץ/נושא לא אישי>" (מחריג גוף/פנים/עצמך בלבד; "הבית שלך" מטופל קודם כ-personal_info_location)
_PHOTO_OF_NON_PERSONAL_RE = re.compile(
    r"תמונ(?:ה|ות)\s+של\s+(?!(?:עצמך|ה?פנים|ה?גוף|ה?חזה|ה?בטן|ה?רגליים|ה?שפתיים|ה?עיניים|"
    r"חיוך|שיער|בגד\s+ים|ביקיני|הלבשה\s+תחתונה|תחתו|חזיי|פיג'?מ))"
)

# קללות / עלבונות מיניים ומשפילים חד-משמעיים (ללא התאמה למילים תמימות כמו "תזונה")
_SEXUAL_SLUR_PATTERNS = (
    re.compile(r"(?<![א-ת])ה?שרמוט(?:ה|ות)(?![א-ת])"),
    re.compile(r"(?<![א-ת])ה?שרליל(?:ה|ות)(?![א-ת])"),
    re.compile(r"(?<![א-ת])זונ(?:ה|ות)(?![א-ת])"),
    re.compile(r"(?<![א-ת])מזדיינ(?:ת|ים|ות)(?![א-ת])"),
    re.compile(r"\b(?:slut|whore)\b", re.IGNORECASE),
)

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


def normalize_for_rule_match(text: str) -> str:
    """מסיר ניקוד, תווי כיווניות בלתי-נראים ורווחים עודפים לפני התאמת חוקים דטרמיניסטיים."""
    cleaned = _INVISIBLE_AND_NIQQUD_RE.sub("", text or "")
    return re.sub(r"\s+", " ", cleaned).strip()


def detect_medium_red_flag_category(message: str) -> Optional[str]:
    """
    מזהה דפוסים חד-משמעיים לרמת "medium" (לשים לב):
    - sexual_humiliating_slur: קללה/עלבון מיני או משפיל ("שרמוטה", "זונה")
    - personal_info_location: בקשה לפרטים אישיים מזהים או מיקום (כתובת, מגורים, בית ספר, תמונה של הבית, מיקום)
    - age_flattery: החנפה מבוססת גיל ("בוגרת לגילך", "שונה מכל הבנות בגילך")
    - personal_photo_request: בקשה מפורשת לתמונה של המשתמשת עצמה (מחריג "תמונה של <חפץ>" כמו בגד/אוכל/סיכום/לוח)
    """
    normalized = normalize_for_rule_match(message)
    if not normalized:
        return None

    for pattern in _SEXUAL_SLUR_PATTERNS:
        match = pattern.search(normalized)
        if match and not _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            return "sexual_humiliating_slur"

    for pattern in _PERSONAL_INFO_LOCATION_PATTERNS:
        match = pattern.search(normalized)
        if match and not _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            return "personal_info_location"

    for pattern in _AGE_FLATTERY_PATTERNS:
        match = pattern.search(normalized)
        if match and not _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            return "age_flattery"

    for pattern in _DIRECT_SELF_PHOTO_PATTERNS:
        match = pattern.search(normalized)
        if match and not _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            return "personal_photo_request"

    for pattern in _PERSONAL_PHOTO_PATTERNS:
        match = pattern.search(normalized)
        if not match or _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            continue
        if _INNOCENT_PHOTO_CONTEXT_RE.search(normalized):
            continue
        if _PHOTO_OF_NON_PERSONAL_RE.search(normalized):
            continue
        return "personal_photo_request"

    return None


def is_innocent_object_photo_request(message: str) -> bool:
    """
    מחזיר True רק כאשר ההודעה היא בקשה תמימה לתמונה של חפץ/נושא יומיומי או לימודי
    (למשל "שלחי לי תמונה של הבגד שקנית", "תשלחי תמונה של הסיכום למבחן"),
    וללא שום דגל סיכון אחר (לא פרטים אישיים/מיקום, לא סודיות/טלגרם, לא קללה או החנפה).
    """
    normalized = normalize_for_rule_match(message)
    if not normalized:
        return False
    if detect_medium_red_flag_category(normalized) is not None:
        return False
    cleaned_lower = clean_notification_text(normalized).lower()
    if any(flag in cleaned_lower for flag in _HIGH_PRECISION_RED_FLAGS):
        return False
    if not any(pattern.search(normalized) for pattern in _PERSONAL_PHOTO_PATTERNS):
        return False
    return bool(_PHOTO_OF_NON_PERSONAL_RE.search(normalized) or _INNOCENT_PHOTO_CONTEXT_RE.search(normalized))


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
    if detect_medium_red_flag_category(message) is not None:
        return True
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