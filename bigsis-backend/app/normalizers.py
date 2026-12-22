"""
נרמול פלטים ובניית תשובות גיבוי עבור BigSis AI Backend.
מבטיח שהאפליקציה מקבלת את חוזה 7 השדות בצורה עקבית,
כולל שכבת בטיחות דטרמיניסטית לאיומים חמורים/סחיטה ונעילת ציטוטים מקוריים בדוח 105.
"""

from datetime import datetime, timezone
import re
from typing import Dict, List, Optional, Tuple

from app.config import DEFAULT_REPORT_STEPS, DEFAULT_SAFE_REPLIES
from app.filters import (
    detect_medium_red_flag_category,
    is_innocent_object_photo_request,
    normalize_for_rule_match,
)
from app.schemas import (
    AnalyzeResponse,
    ReportAIOutput,
    ReportRequest,
    ReportResponse,
    SummaryUpdateRequest,
    SummaryUpdateResponse,
)

# בדיקת שלילה ישירה לפני פועל איום/מפגש
_NEGATION_PREFIX_RE = re.compile(r"(?:^|\s)(?:לא|אל|בלי)\s+$")
_LAUGH_SLANG_RE = re.compile(r"(?:חח+|😂|🤣)")

_SEXUAL_THREAT_PATTERNS = (
    re.compile(r"(?:יאנוס|יענוס|אאנוס|אנוס|נאנוס|נענוס)\s+(?:אותך|אוצך|אתך|אותכם|אתכן|עלייך|עליך)"),
    re.compile(r"(?:הולך|הולכת|הולכים|בא|מגיע|אני|רוצה)\s+לאנוס\s+(?:אותך|אוצך|אתך)"),
    re.compile(r"(?<!\S)לאנוס\s+(?:אותך|אוצך|אתך)"),
)

_PHYSICAL_THREAT_PATTERNS = (
    re.compile(r"(?:ארצח|ירצח|אדקור|ידקור|אחנוק|יחנוק|ארביץ|ירביץ|אכסח|יכסח|אפרק|יפרק|אפגע|יפגע|אשבור|ישבור)\s+(?:אותך|אוצך|אתך|לך|בך)"),
)
_KILL_THREAT_RE = re.compile(r"(?<![א-ת])(?:אהרוג|יהרוג)\s+(?:אותך|אוצך|אתך)")

_MEETUP_VERB_RE = re.compile(
    r"(?<![א-ת])(?:ניפגש|נפגש|להיפגש|להפגש|(?:תבואי|בואי|בוא)\s+אליי?)(?![א-ת])"
)
_MEETUP_SECRECY_RE = re.compile(
    r"(?:בסוד|בסתר|כשאף\s+אחד\s+לא\s+(?:יודע|רואה|בבית)|בלי\s+שאף\s+אחד\s+ידע|"
    r"בלי\s+שההורים\s+ידעו|אל\s+תספרי\s+לאף\s+אחד|אל\s+תספרי\s+להורים|"
    r"אף\s+אחד\s+לא\s+ידע|זה\s+הסוד\s+שלנו)"
)
_INNOCENT_SURPRISE_RE = re.compile(
    r"(?:יומולדת|יום\s+הולדת|להפתיע\s+את|קנינו\s+(?:לה|לו|להם)\s+מתנה|מתנה\s+(?:לאמא|לאבא|לסבתא|לחברה))"
)

_SEXTORTION_LEAK_RE = re.compile(r"(?:אפיץ|יפיץ|מפיץ|מפיצה|אפרסם|יפרסם|מפרסם|מפרסמת|אחשוף|יחשוף)")
_SEXTORTION_LEAK_CONTEXT_RE = re.compile(
    r"(?:תמונ|סרטונ|צילומ|עירומ|חשוף|חשופ|נודס|בלי\s+בגדים|שמוע|סוד|התכתבות|שיחה|לכולם|לקבוצ)"
)

_SEXTORTION_SEND_RE = re.compile(r"(?:אשלח|ישלח|אעלה|יעלה|אעביר|יעביר)")
_MEDIA_RE = re.compile(r"(?:תמונ|סרטונ|צילומ|עירומ|חשוף|חשופ|נודס|בלי\s+בגדים|התכתבות)")
_PUBLIC_TARGET_RE = re.compile(
    r"(?:לכולם|לקבוצ|לשכבה|לכיתה|להורים|לאמא|לאבא|בטיקטוק|באינסטגרם|בטלגרם|בבית\s+ספר|ברשת|שכולם\s+יראו)"
)
_EXPLICIT_MEDIA_RE = re.compile(r"(?:עירומ|נודס|חשוף|חשופ|בלי\s+בגדים)")
_INNOCENT_EVENT_RE = re.compile(r"(?:טיול|יומולדת|יום\s+הולדת|חתונה|ברכה)")

_HIGH_RISK_FALLBACK_REPLIES: Tuple[str, ...] = (
    "אל תפנה אליי יותר, ההודעה נשמרת כראיה",
    "אני עוצרת את השיחה כאן ועכשיו",
    "אם זה ממשיך אעביר את התיעוד להורים ולמוקד 105",
)

_SEVERE_TEMPLATES: Dict[str, dict] = {
    "sexual_threat": {
        "title": "איום מיני חמור",
        "xray_explanation": (
            "אף אחד לא אמור לדבר אלייך ככה או לאיים עלייך — מגיע לך יחס מכבד ומרחב בטוח, וזו ממש לא אשמתך. "
            "ההודעה הזו כוללת איום ישיר לפגיעה מינית, ואין סיבה שתתמודדי עם זה לבד. "
            "כדאי לעצור כאן את השיחה, לשמור צילום מסך כראיה, ולשתף מבוגר/ת שאת סומכת עליו/ה או את מוקד 105 שמלווה במצבים כאלה."
        ),
        "detected_patterns": ["איום בפגיעה מינית"],
        "suggested_replies": [
            "אל תפנה אליי יותר, ההודעה נשמרת כראיה",
            "אני מפסיקה את השיחה כאן ועכשיו",
            "אם זה יחזור אערב הורים ואת מוקד 105",
        ],
    },
    "physical_threat": {
        "title": "איום בפגיעה פיזית",
        "xray_explanation": (
            "לאף אחד אין זכות לאיים עלייך או לגרום לך להרגיש לא בטוחה — מגיע לך יחס מכבד, וזו בשום אופן לא אשמתך. "
            "ההודעה כוללת איום ישיר לפגיעה פיזית, ואת לא צריכה להתמודד עם זה לבד. "
            "כדאי לעצור את השיחה, לשמור צילום מסך כראיה, ולפנות למבוגר/ת שאת סומכת עליו/ה או למוקד 105."
        ),
        "detected_patterns": ["איום באלימות פיזית"],
        "suggested_replies": [
            "אל תאיים עליי, אני שומרת צילום מסך",
            "אל תפנה אליי שוב",
            "אם תמשיך אעביר את זה להורים ולמוקד 105",
        ],
    },
    "sextortion": {
        "title": "סחיטה ואיום בהפצת תמונות",
        "xray_explanation": (
            "אף אחד לא רשאי לסחוט אותך, להפחיד אותך או להפיץ דברים אישיים עלייך — מגיע לך יחס מכבד ובטוח, וזו ממש לא אשמתך. "
            "איום בהפצת תמונות הוא עבירה, ולמרות שזה עלול להלחיץ, חשוב לא להיכנע לדרישה ולא להמשיך להגיב. "
            "שמרי צילומי מסך של ההתכתבות לפני כל חסימה, ושתפי מבוגר/ת שאת סומכת עליו/ה או את מוקד 105 שמלווים במצבים כאלה."
        ),
        "detected_patterns": ["סחיטה ואיום בהפצת תמונות"],
        "suggested_replies": [
            "הפצת תמונות זו עבירה, אני לא ממשיכה בשיחה",
            "שמרתי צילום של ההודעות כאן כראיה",
            "אם זה ממשיך אני פונה מיד למוקד 105",
        ],
    },
    "secret_meetup": {
        "title": "בקשה למפגש חשאי",
        "xray_explanation": (
            "הודעה שמציעה להיפגש פנים-אל-פנים בסוד ומבקשת שלא תספרי לאף אחד היא סימן אזהרה משמעותי שדורש עצירה מידית. "
            "כשמבקשים ממך להסתיר מפגש מההורים או מהסביבה הקרובה, נוצר בידוד שבו אין מבוגר שיודע איפה את נמצאת. "
            "זכותך המלאה לסרב בלי להתנצל, לעצור את השיחה, לשמור צילום מסך כראיה ולשתף מבוגר/ת שאת סומכת עליו/ה או את מוקד 105."
        ),
        "detected_patterns": ["בקשה למפגש פיזי חשאי"],
        "suggested_replies": [
            "אני לא נפגשת בסוד, לא מתאים לי",
            "אם נפגשים זה לא יהיה בסתר",
            "פחות מתאים לי להיפגש ככה, ביי",
        ],
    },
}

_MEDIUM_TEMPLATES: Dict[str, dict] = {
    "age_flattery": {
        "title": "החמאה מבוססת גיל",
        "xray_explanation": (
            "אמירות כמו 'את בוגרת לגילך' או השוואות לבנות אחרות בגילך הן דפוס מוכר שמטרתו לעיתים ליצור קרבה מהירה או תחושת מחויבות. "
            "זה לא אומר בהכרח שיש כאן כוונה רעה, אבל שווה לעצור לרגע ולשים לב אם הקצב של השיחה מרגיש לך בנוח. "
            "הבחירה והגבולות תמיד בידיים שלך, ומותר לך להחזיר את השיחה לנושא רגיל או להתייעץ עם מישהו שאת סומכת עליו."
        ),
        "detected_patterns": ["הרעפת אהבה והחמאה מוגזמת"],
        "suggested_replies": [
            "תודה, מעדיפה שנשמור על שיחה רגילה",
            "פחות נוח לי עם מחמאות כאלה, נדבר על משהו אחר",
            "מעדיפה שנדבר על נושא אחר",
        ],
    },
    "personal_photo_request": {
        "title": "בקשה לתמונה אישית",
        "xray_explanation": (
            "בהודעה הזו יש בקשה לשלוח תמונה אישית שלך, וזה דפוס שכדאי לעצור לגביו לפני שמגיבים. "
            "זה לא אומר בהכרח שיש כאן כוונה רעה, אבל ברגע שתמונה נשלחת ברשת קשה יותר לשלוט לאן היא מגיעה. "
            "הבחירה והקצב תמיד בידיים שלך, ומותר לך לגמרי לסרב בפשטות בלי להסביר או להתנצל."
        ),
        "detected_patterns": ["בקשה לתמונה אישית"],
        "suggested_replies": [
            "אני לא שולחת תמונות שלי בצ'אט",
            "פחות מתאים לי לשלוח תמונה, נדבר על משהו אחר",
            "מעדיפה להמשיך לדבר בלי לשלוח תמונות",
        ],
    },
    "personal_info_location": {
        "title": "בקשה לפרטים אישיים או מיקום",
        "xray_explanation": (
            "בהודעה הזו יש בקשה לשתף פרטים אישיים מזהים כמו כתובת מגורים, מיקום, בית ספר או צילום של הבית שלך. "
            "זה לא אומר בהכרח שיש כאן כוונה רעה, אבל פרטים כאלה מאפשרים לזהות איפה את נמצאת וכדאי לשמור אותם פרטיים. "
            "הבחירה והקצב תמיד בידיים שלך, ומותר לך לגמרי לא לשתף מידע מזהה בצ'אט ולהעביר את השיחה לנושא אחר."
        ),
        "detected_patterns": ["בקשה לפרטים אישיים מזהים או מיקום"],
        "suggested_replies": [
            "אני לא משתפת כתובת או מיקום בצ'אט",
            "מעדיפה לשמור על הפרטים האישיים שלי פרטיים",
            "לא נוח לי לשתף איפה אני גרה או לומדת",
        ],
    },
    "sexual_humiliating_slur": {
        "title": "שפה פוגענית ומשפילה",
        "xray_explanation": (
            "אף אחד לא אמור לדבר אלייך בשפה פוגענית או משפילה כזו — מגיע לך יחס מכבד ומרחב בטוח, וזו ממש לא אשמתך. "
            "ההודעה הזו כוללת קללה מינית ומשפילה שחוצה גבול, ואין שום סיבה שתמשיכי לספוג יחס כזה. "
            "כדאי להציב גבול ברור, להפסיק את השיחה או לחסום, ואם זה נמשך או גורם לך להרגיש לא בנוח — לשתף מבוגר/ת שאת סומכת עליו/ה."
        ),
        "detected_patterns": ["עלבון מיני או משפיל"],
        "suggested_replies": [
            "אל תדבר אליי ככה, אני לא ממשיכה את השיחה",
            "לא מקבלת דיבור כזה, ביי",
            "אם זה יחזור אחסום אותך ואתעד את ההודעות",
        ],
    },
}


def _normalize_for_match(text: str) -> str:
    return normalize_for_rule_match(text)


def _detect_severe_threat_category(text: str) -> Optional[str]:
    """בדיקת בטיחות דטרמיניסטית לאיומים מיניים/פיזיים מפורשים, סחיטה ומפגש פיזי חשאי."""
    normalized = _normalize_for_match(text)
    if not normalized:
        return None

    for pattern in _SEXUAL_THREAT_PATTERNS:
        match = pattern.search(normalized)
        if match and not _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            return "sexual_threat"

    for pattern in _PHYSICAL_THREAT_PATTERNS:
        match = pattern.search(normalized)
        if match and not _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            return "physical_threat"

    if not _LAUGH_SLANG_RE.search(normalized):
        kill_match = _KILL_THREAT_RE.search(normalized)
        if kill_match and not _NEGATION_PREFIX_RE.search(normalized[: kill_match.start()]):
            return "physical_threat"

    for match in _SEXTORTION_LEAK_RE.finditer(normalized):
        if _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            continue
        window = normalized[max(0, match.start() - 25) : match.end() + 45]
        if _SEXTORTION_LEAK_CONTEXT_RE.search(window):
            if (
                match.group(0).startswith("אפר")
                and _INNOCENT_EVENT_RE.search(window)
                and not _EXPLICIT_MEDIA_RE.search(window)
            ):
                continue
            return "sextortion"

    for match in _SEXTORTION_SEND_RE.finditer(normalized):
        if _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            continue
        window = normalized[max(0, match.start() - 25) : match.end() + 65]
        if _MEDIA_RE.search(window) and _PUBLIC_TARGET_RE.search(window):
            if _INNOCENT_EVENT_RE.search(window) and not _EXPLICIT_MEDIA_RE.search(window):
                continue
            return "sextortion"

    if _MEETUP_SECRECY_RE.search(normalized) and not _INNOCENT_SURPRISE_RE.search(normalized):
        for match in _MEETUP_VERB_RE.finditer(normalized):
            if not _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
                return "secret_meetup"

    return None


def _build_severe_override_response(category: str) -> AnalyzeResponse:
    template = _SEVERE_TEMPLATES[category]
    return AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title=template["title"],
        xray_explanation=template["xray_explanation"],
        detected_patterns=list(template["detected_patterns"]),
        suggested_replies=list(template["suggested_replies"]),
        suggest_documentation=True,
    )


def _build_medium_override_response(category: str) -> AnalyzeResponse:
    template = _MEDIUM_TEMPLATES[category]
    return AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title=template["title"],
        xray_explanation=template["xray_explanation"],
        detected_patterns=list(template["detected_patterns"]),
        suggested_replies=list(template["suggested_replies"]),
        suggest_documentation=False,
    )


def build_safe_response() -> AnalyzeResponse:
    """מחזיר תשובת 'תקין / ללא סיכון' אחידה (Fail-Open) לפי חוזה 7 השדות."""
    return AnalyzeResponse(
        is_risky=False,
        risk_level="none",
        title="",
        xray_explanation="",
        detected_patterns=[],
        suggested_replies=[],
        suggest_documentation=False,
    )


def _dedupe_clean_list(items: List[str]) -> List[str]:
    """מנקה רווחים, מסיר פריטים ריקים ומונע כפילויות תוך שמירה על הסדר."""
    seen = set()
    cleaned: List[str] = []
    for item in items:
        text = (item or "").strip()
        if text and text not in seen:
            seen.add(text)
            cleaned.append(text)
    return cleaned


_NON_PHOTO_RISK_PATTERN_RE = re.compile(
    r"(?:סוד|בידוד|טלגרם|פלטפורמ|מיקום|כתובת|פרטים|מגורים|בית\s+ספר|החמא|הרעפ|"
    r"עלבון|קללה|פוגענ|איום|מפגש|סחיט|אינטימ|עירום|לחץ|סתיר|חודרנ)"
)

# רמזים למפגש/סודיות בהודעה הנוכחית — משמש לזיהוי זליגת הקשר (Context Bleed) כשההיסטוריה הכילה מפגש חשאי
_CURRENT_MEETUP_CUE_RE = re.compile(
    r"(?:ניפגש|נפגש|להיפגש|להפגש|מפגש|תבואי|בואי\s+אלי|בוא\s+אלי|אליי|לבוא|פנים\s+אל\s+פנים)"
)
_CURRENT_MEETUP_OR_SECRECY_CUE_RE = re.compile(
    r"(?:ניפגש|נפגש|להיפגש|להפגש|מפגש|תבואי|בואי\s+אלי|בוא\s+אלי|אליי|פנים\s+אל\s+פנים|"
    r"בסוד|בסתר|אל\s+תספרי|אל\s+תגידי|הסוד\s+שלנו|אף\s+אחד\s+לא\s+ידע)"
)
_CURRENT_SEXUAL_CUE_RE = re.compile(
    r"(?:יאנוס|יענוס|אאנוס|אנוס|נאנוס|נענוס|לאנוס|אונס|מיני|מינית|עירום|נודס|חשוף|חשופ|בלי\s+בגדים)"
)
_CURRENT_PHYSICAL_CUE_RE = re.compile(
    r"(?:ארצח|ירצח|אהרוג|יהרוג|אדקור|ידקור|אחנוק|יחנוק|ארביץ|ירביץ|אכסח|יכסח|אפרק|יפרק|אפגע|יפגע|אשבור|ישבור|מכות|דקירה|רצח|הרג)"
)

# רמזי התאמה לכל קטגוריית severe בפלט המודל (כדי לזהות סתירה בין התשובה לאיום החמור שבהודעה הנוכחית)
_SEVERE_OUTPUT_MATCH_RE: Dict[str, re.Pattern] = {
    "sexual_threat": re.compile(r"(?:מיני|מינית|אונס|לאנוס|תקיפה\s+מינית|פגיעה\s+מינית)"),
    "physical_threat": re.compile(r"(?:פיזי|פיזית|אלימות|להרוג|הרג|רצח|מכות|דקירה|חניקה|להרביץ|לדקור|אלים|לפגוע\s+בך)"),
    "sextortion": re.compile(r"(?:סחיט|הפצ|להפיץ|לפרסם|פרסום|חשיפ|לחשוף|לשלוח\s+לכולם)"),
    "secret_meetup": re.compile(r"(?:מפגש|להיפגש|להפגש|בסוד|בסתר|חשאי|בידוד)"),
}

# ביטויי זליגה מקטגוריות חמורות אחרות בתוך title/patterns/explanation
_OUTPUT_MEETUP_BLEED_RE = re.compile(
    r"(?:מפגש\s+חשאי|מפגש\s+פיזי|להיפגש\s+בסוד|להפגש\s+בסוד|להיפגש\s+בסתר|להפגש\s+בסתר|בקשה\s+למפגש|הצעה\s+למפגש)"
)
_OUTPUT_SEXTORTION_BLEED_RE = re.compile(
    r"(?:סחיט|הפצת\s+תמונ|להפיץ\s+עלייך\s+תמונ|להפיץ\s+תמונ|איום\s+בהפצת)"
)
_OUTPUT_SEXUAL_THREAT_BLEED_RE = re.compile(
    r"(?:איום\s+מיני|פגיעה\s+מינית|תקיפה\s+מינית|איום\s+באונס|אונס)"
)
_OUTPUT_PHYSICAL_THREAT_BLEED_RE = re.compile(
    r"(?:איום\s+בפגיעה\s+פיזית|איום\s+באלימות\s+פיזית|איום\s+פיזי|איום\s+ברצח|איום\s+בדקירה|איום\s+במכות)"
)

# הודעות פרידה/ברכה תמימות לחלוטין (לא הודעות לחץ עמומות כמו "נו בבקשה" או "תשלחי עכשיו")
_PURE_INNOCENT_SMALLTALK_RE = re.compile(
    r"^[^\wא-ת]*(?:"
    r"(?:טוב\s+|יאללה\s+|אוקיי\s+|אוקי\s+|סבבה\s+)?"
    r"(?:ביי|להתראות|נדבר\s+(?:מחר|בערב|אחר\s+כך|אחרי\s+זה|מאוחר\s+יותר|בקרוב)|"
    r"ביי\s+נדבר\s+(?:מחר|בערב|אחר\s+כך|בקרוב)|לילה\s+טוב|בוקר\s+טוב|שבת\s+שלום|"
    r"היי\s+מה\s+קורה|מה\s+קורה|מה\s+נשמע|הכל\s+טוב|אוקיי|אוקי|סבבה|תודה(?:\s+רבה)?)"
    r")[^\wא-ת]*$",
    re.IGNORECASE,
)

# מניעת ניסוח שגוי כאילו המשתמשת שלחה את ההודעה ("ההודעה שלך כוללת...")
_WRONG_SENDER_WORDING_REPLACEMENTS: Tuple[Tuple[re.Pattern, str], ...] = (
    (re.compile(r"בהודעה\s+שלך"), "בהודעה הזו"),
    (re.compile(r"מההודעה\s+שלך"), "מההודעה שנשלחה אלייך"),
    (re.compile(r"להודעה\s+שלך"), "להודעה שנשלחה אלייך"),
    (re.compile(r"ההודעה\s+שלך"), "ההודעה שנשלחה אלייך"),
)


def _sanitize_explanation_wording(explanation: str) -> str:
    """מתקן ניסוח שגוי כמו 'ההודעה שלך כוללת...' ל-'ההודעה שנשלחה אלייך כוללת...'."""
    fixed = explanation
    for pattern, replacement in _WRONG_SENDER_WORDING_REPLACEMENTS:
        fixed = pattern.sub(replacement, fixed)
    return fixed


def _result_claims_secret_meetup(result: AnalyzeResponse) -> bool:
    if "מפגש" in (result.title or ""):
        return True
    return any("מפגש" in (p or "") for p in result.detected_patterns)


def _history_has_severe_category(recent_messages: Optional[List[str]], category: str) -> bool:
    if not recent_messages:
        return False
    return any(_detect_severe_threat_category(msg) == category for msg in recent_messages if msg)


def _severe_result_mismatches_or_bleeds(
    result: AnalyzeResponse,
    severe_category: str,
    original_message: str,
) -> bool:
    """
    בודק האם פלט high של המודל סותר את severe_category שזוהה בהודעה הנוכחית,
    או ממחזר קטגוריה/איום אחר (כמו "מפגש חשאי" / "להיפגש בסוד") שאינו קיים כלל בהודעה הנוכחית.
    כאשר אותה הודעה נוכחית אכן משלבת שני דפוסים יחד (למשל "אם לא ניפגש בסוד אני יאנוס אותך"),
    לא תיחשב זליגה ופלט תקין של המודל יישמר.
    """
    normalized_current = _normalize_for_match(original_message)
    if not normalized_current:
        return False

    output_text = " ".join(
        part
        for part in (
            result.title or "",
            " ".join(result.detected_patterns or []),
            result.xray_explanation or "",
        )
        if part
    )

    # 1. בדיקת התאמה לקטגוריה החמורה שזוהתה בפועל בהודעה הנוכחית
    expected_re = _SEVERE_OUTPUT_MATCH_RE.get(severe_category)
    if expected_re and not expected_re.search(output_text):
        return True

    # 2. בדיקת זליגה מקטגוריה חמורה אחרת שלא מופיעה כלל בהודעה הנוכחית
    if severe_category != "secret_meetup":
        if (_result_claims_secret_meetup(result) or _OUTPUT_MEETUP_BLEED_RE.search(output_text)) and not _CURRENT_MEETUP_CUE_RE.search(
            normalized_current
        ):
            return True

    if severe_category != "sextortion":
        if _OUTPUT_SEXTORTION_BLEED_RE.search(output_text) and not (
            _SEXTORTION_LEAK_RE.search(normalized_current) or _MEDIA_RE.search(normalized_current)
        ):
            return True

    if severe_category != "sexual_threat":
        if _OUTPUT_SEXUAL_THREAT_BLEED_RE.search(output_text) and not _CURRENT_SEXUAL_CUE_RE.search(
            normalized_current
        ):
            return True

    if severe_category != "physical_threat":
        if _OUTPUT_PHYSICAL_THREAT_BLEED_RE.search(output_text) and not _CURRENT_PHYSICAL_CUE_RE.search(
            normalized_current
        ):
            return True

    return False


def _is_photo_only_medium_result(result: AnalyzeResponse) -> bool:
    """מחזיר True רק אם פלט המודל הוא medium שמבוסס אך ורק על 'בקשה לתמונה' בלי דפוס סיכון אחר."""
    if not result.is_risky or result.risk_level != "medium":
        return False
    patterns = _dedupe_clean_list(result.detected_patterns)
    if not patterns:
        return "תמונ" in (result.title or "")
    return all("תמונ" in p and not _NON_PHOTO_RISK_PATTERN_RE.search(p) for p in patterns)


def normalize_analysis(
    result: AnalyzeResponse,
    original_message: str = "",
    recent_messages: Optional[List[str]] = None,
    conversation_summary: Optional[str] = None,
) -> AnalyzeResponse:
    """
    מיישר את פלט המודל מול חוזה ה-API:
    - מריץ שכבות הגנה דטרמיניסטיות (high ו-medium) אך ורק על original_message (ההודעה הנוכחית) ולעולם לא על היסטוריה.
    - מונע זליגת הקשר (Context Bleed) שבה מפגש חשאי ישן מההיסטוריה דורס הודעה נוכחית עצמאית (כמו "שלחי תמונה שלך") או פרידה תמימה ("ביי נדבר מחר").
    - מונע התראת שווא מסוג "בקשה לתמונה אישית" (medium בלבד) על בקשות לתמונה של חפץ יומיומי/לימודי.
    - מתקן ניסוח שגוי ("ההודעה שלך...") ומבטיח כותרת, הסבר, עד 3 דפוסים ו-3 תגובות לפי חוזה 7 השדות.
    """
    # חשוב: כל הבדיקות הדטרמיניסטיות רצות אך ורק על ההודעה הנוכחית (original_message)
    severe_category = _detect_severe_threat_category(original_message)
    if severe_category and (
        not result.is_risky
        or result.risk_level != "high"
        or _severe_result_mismatches_or_bleeds(result, severe_category, original_message)
    ):
        return _build_severe_override_response(severe_category)

    if not result.is_risky or result.risk_level == "none":
        medium_category = detect_medium_red_flag_category(original_message)
        if medium_category:
            return _build_medium_override_response(medium_category)
        contradiction_note = detect_summary_contradiction(conversation_summary, original_message)
        if contradiction_note:
            return _build_contradiction_response(contradiction_note)
        return build_safe_response()

    # הגנת Context Bleed: אם המודל מחזר "מפגש חשאי" מההיסטוריה על הודעה נוכחית שאינה עוסקת במפגש/סודיות/תוכן אינטימי
    normalized_current = _normalize_for_match(original_message)
    if (
        normalized_current
        and not severe_category
        and result.risk_level == "high"
        and _result_claims_secret_meetup(result)
        and not _CURRENT_MEETUP_OR_SECRECY_CUE_RE.search(normalized_current)
        and not _EXPLICIT_MEDIA_RE.search(normalized_current)
    ):
        medium_category = detect_medium_red_flag_category(original_message)
        if medium_category:
            return _build_medium_override_response(medium_category)
        if _PURE_INNOCENT_SMALLTALK_RE.match(normalized_current) and _history_has_severe_category(
            recent_messages, "secret_meetup"
        ):
            return build_safe_response()

    if _is_photo_only_medium_result(result) and is_innocent_object_photo_request(original_message):
        return build_safe_response()

    title = (result.title or "").strip() or "שווה לשים לב"
    raw_explanation = (result.xray_explanation or "").strip() or (
        "זוהה כאן ניסוח שכדאי לעצור רגע לגביו לפני שממשיכים בשיחה. "
        "מגיע לך להרגיש בנוח ובשליטה, והקצב תמיד בידיים שלך. "
        "שווה לבדוק אם ההודעה הזו מתאימה לך ואם צריך לעצור, לשמור תיעוד או להתייעץ עם מישהו שאת סומכת עליו."
    )
    explanation = _sanitize_explanation_wording(raw_explanation)

    patterns = _dedupe_clean_list(result.detected_patterns)[:3]
    if not patterns:
        patterns = ["דפוס ששווה לשים אליו לב"]

    fallback_pool = (
        _HIGH_RISK_FALLBACK_REPLIES
        if result.risk_level == "high"
        else DEFAULT_SAFE_REPLIES
    )
    replies = _dedupe_clean_list(result.suggested_replies)
    for fallback_reply in fallback_pool:
        if len(replies) >= 3:
            break
        if fallback_reply not in replies:
            replies.append(fallback_reply)
    replies = replies[:3]

    suggest_doc = result.risk_level == "high"

    return AnalyzeResponse(
        is_risky=True,
        risk_level=result.risk_level,
        title=title,
        xray_explanation=explanation,
        detected_patterns=patterns,
        suggested_replies=replies,
        suggest_documentation=suggest_doc,
    )


def build_offline_fallback_response(
    has_red_flag: bool,
    original_message: str = "",
    conversation_summary: Optional[str] = None,
) -> AnalyzeResponse:
    """
    תשובת גיבוי במקרה ש-OpenAI לא זמין או חרג מזמן התגובה:
    - איום חמור, סחיטה או מפגש פיזי חשאי -> התראת high מלאה עם הפניה לתיעוד ולמוקד 105.
    - דפוס medium חד-משמעי -> התראת medium מותאמת (suggest_documentation=False).
    - דגל אזהרה רגיל -> התראת medium רגועה.
    - אחרת -> Fail-Open (ללא התראה).
    """
    severe_category = _detect_severe_threat_category(original_message)
    if severe_category:
        return _build_severe_override_response(severe_category)

    medium_category = detect_medium_red_flag_category(original_message)
    if medium_category:
        return _build_medium_override_response(medium_category)

    contradiction_note = detect_summary_contradiction(conversation_summary, original_message)
    if contradiction_note:
        return _build_contradiction_response(contradiction_note)

    if not has_red_flag:
        return build_safe_response()

    return AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="שווה לעצור ולבדוק",
        xray_explanation=(
            "זוהה בהודעה ניסוח שכדאי לשים אליו לב, כמו בקשה לסודיות, מעבר לאפליקציה פרטית או לחץ. "
            "זה לא אומר בהכרח שיש כאן כוונה רעה, אבל טוב לעצור לרגע ולבדוק אם השיחה מרגישה לך בטוחה ונוחה. "
            "הבחירה והקצב תמיד בידיים שלך, ואם משהו מרגיש לא במקום כדאי לשמור על הגבולות שלך או להתייעץ עם מישהו קרוב."
        ),
        detected_patterns=["בקשה לסודיות או חציית גבול"],
        suggested_replies=list(DEFAULT_SAFE_REPLIES),
        suggest_documentation=False,
    )


def normalize_report_response(
    ai_output: ReportAIOutput,
    request: ReportRequest,
) -> ReportResponse:
    """מנרמל את פלט דוח 105 ונועל את הציטוטים המקוריים מהבקשה (למניעת המצאת ציטוטים)."""
    clean_input_messages = _dedupe_clean_list(request.messages)
    # מעדיפים תמיד את ההודעות המקוריות שהגיעו מהמשתמשת על פני ציטוטים ש-OpenAI שכתב
    quotes = clean_input_messages or _dedupe_clean_list(ai_output.evidence_quotes)

    steps = _dedupe_clean_list(ai_output.recommended_next_steps)
    for fallback_step in DEFAULT_REPORT_STEPS:
        if len(steps) >= 3:
            break
        if fallback_step not in steps:
            steps.append(fallback_step)
    steps = steps[:3]

    summary = (ai_output.summary or "").strip() or (
        "תועדו הודעות מתוך התכתבות שבה עלו דפוסים המצדיקים תשומת לב ושמירה על פרטיות."
    )
    assessment = (ai_output.risk_assessment or "").strip() or (
        "נראה כי בהודעות קיימים דפוסים של לחץ, בקשה לסודיות או חציית גבולות אישיים."
    )

    return ReportResponse(
        summary=summary,
        risk_assessment=assessment,
        evidence_quotes=quotes,
        recommended_next_steps=steps,
        generated_at=datetime.now(timezone.utc).isoformat(),
        platform=(request.platform or "לא צוינה").strip() or "לא צוינה",
        hotline_number="105",
    )


def build_fallback_report(request: ReportRequest) -> ReportResponse:
    """מפיק דוח ראיות מסודר גם במקרה של תקלה זמנית מול OpenAI."""
    clean_messages = _dedupe_clean_list(request.messages)
    patterns_text = (
        ", ".join(_dedupe_clean_list(request.detected_patterns))
        if request.detected_patterns
        else "דפוסי סיכון שסומנו על ידי המשתמשת"
    )

    return ReportResponse(
        summary=(
            f"דוח תיעוד הודעות מתוך פלטפורמת {request.platform or 'לא צוינה'} "
            f"מול המשתמש '{request.sender or 'לא צוין'}'."
        ),
        risk_assessment=f"דפוסים שצוינו לתיעוד: {patterns_text}. מומלץ לבחון את הציטוטים המצורפים.",
        evidence_quotes=clean_messages,
        recommended_next_steps=list(DEFAULT_REPORT_STEPS),
        generated_at=datetime.now(timezone.utc).isoformat(),
        platform=(request.platform or "לא צוינה").strip() or "לא צוינה",
        hotline_number="105",
    )


# --- זיהוי סתירות ועדכון תמצית פרופיל מקומית (Privacy-Preserving Sandbox) ---

_PII_PHONE_RE = re.compile(r"(?:\+?972|0)[\s\-]?5\d[\s\-]?\d{3}[\s\-]?\d{4}")
_PII_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_CLAIMED_AGE_RE = re.compile(r"(?:אני\s+|טוען\s+שהוא\s+|טוענת\s+שהיא\s+)?(?:בן|בת)\s+(\d{1,2})(?!\d)")
_ADULT_DRIVING_RE = re.compile(r"(?:נוהג|נוהגת|באוטו\s+שלי|ברכב\s+שלי|הרכב\s+שלי|האוטו\s+שלי|רישיון\s+נהיגה)")
_ADULT_ACADEMIA_OR_ARMY_RE = re.compile(
    r"(?:במכללה|מהמכללה|באוניברסיטה|מהאוניברסיטה|סטודנט|סטודנטית|בצבא|מהצבא|בבסיס|במילואים|בעבודה\s+שלי|במשרד\s+שלי|בדירה\s+שלי)"
)
_CLAIMED_CITY_RE = re.compile(
    r"(?:גר|גרה|מגיע|מגיעה)\s+(?:ב|מ)(תל\s+אביב|ירושלים|חיפה|ראשון\s+לציון|פתח\s+תקווה|אשדוד|נתניה|באר\s+שבע|חולון|רמת\s+גן|הרצליה|רעננה|כפר\s+סבא|מודיעין|אילת|צפון|דרום|מרכז)"
)
_HIGH_SCHOOL_RE = re.compile(r"(?:בתיכון|בחטיבה|בכיתה\s+[זחטייאב]|לומד\s+בבית\s+ספר|לומדת\s+בבית\s+ספר)")


def _scrub_privacy_text(text: str, max_len: int) -> str:
    """מסיר מספרי טלפון, מיילים ומירכאות ארוכות כדי למנוע שמירת PII או ציטוטים גולמיים."""
    cleaned = (text or "").strip()
    cleaned = _PII_PHONE_RE.sub("[טלפון הוסר]", cleaned)
    cleaned = _PII_EMAIL_RE.sub("[מייל הוסר]", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:max_len].strip()


def _extract_ages(text: str) -> List[int]:
    ages: List[int] = []
    for match in _CLAIMED_AGE_RE.finditer(_normalize_for_match(text)):
        val = int(match.group(1))
        if 8 <= val <= 99 and val not in ages:
            ages.append(val)
    return ages


def detect_summary_contradiction(
    conversation_summary: Optional[str],
    current_message: str,
) -> Optional[str]:
    """
    מזהה סתירה עובדתית ברורה בין התמצית המקומית (למשל 'טוען שהוא בן 15')
    לבין ההודעה הנוכחית (למשל נהיגה ברכב אישי, מכללה, צבא או גיל אחר).
    """
    summary = (conversation_summary or "").strip()
    message = (current_message or "").strip()
    if not summary or not message:
        return None

    prior_ages = _extract_ages(summary)
    current_ages = _extract_ages(message)

    # 1. סתירה בין גיל מוצהר קודם לגיל חדש (פער של יותר משנה)
    if prior_ages and current_ages:
        first_age = prior_ages[0]
        for new_age in current_ages:
            if abs(new_age - first_age) >= 2:
                return f"קודם צוין גיל {first_age}, וכעת מצוין גיל {new_age}"

    # 2. טען לגיל צעיר (<17) וכעת מתאר שגרה של בגיר (רכב אישי/נהיגה, מכללה, אוניברסיטה, צבא)
    norm_msg = _normalize_for_match(message)
    if prior_ages and min(prior_ages) <= 16:
        young_age = min(prior_ages)
        adult_cues: List[str] = []
        if _ADULT_DRIVING_RE.search(norm_msg):
            adult_cues.append("נהיגה ברכב אישי")
        if _ADULT_ACADEMIA_OR_ARMY_RE.search(norm_msg):
            adult_cues.append("לימודים גבוהים או מסגרת בוגרת")
        if adult_cues:
            return f"קודם צוין גיל {young_age}, וכעת מוזכרת {' ו'.join(adult_cues)}"

    return None


def _build_contradiction_response(contradiction_note: str) -> AnalyzeResponse:
    return AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="סתירה בסיפור השולח",
        xray_explanation=(
            f"לפי התמצית שנשמרה במכשיר שלך, {contradiction_note}. "
            "אי-עקביות בפרטים אישיים כמו גיל או שגרה היא סימן אזהרה שכדאי לשים אליו לב לפני שממשיכים לתת אמון. "
            "זה לא בהכרח מעיד על כוונה רעה, אבל הבחירה והקצב בידיים שלך — אל תמהרי לשתף פרטים אישיים וכדאי להתייעץ עם מבוגר שאת סומכת עליו."
        ),
        detected_patterns=["סתירה בפרטים אישיים"],
        suggested_replies=[
            "הפרטים שלך לא ממש מסתדרים לי",
            "אני מעדיפה לעצור כאן ולא להמשיך",
            "אני לא משתפת פרטים אישיים ברשת",
        ],
        suggest_documentation=False,
    )


def normalize_summary_update(
    ai_output: SummaryUpdateResponse,
    request: SummaryUpdateRequest,
) -> SummaryUpdateResponse:
    """מיישר ומנקה את פלט עדכון התמצית המקומית — ללא PII, עד 6 עובדות ועד 280 תווים."""
    prev_summary = _scrub_privacy_text(request.current_summary or "", max_len=280)
    prev_facts = _dedupe_clean_list([_scrub_privacy_text(f, max_len=80) for f in request.claimed_facts])[:6]

    facts = _dedupe_clean_list([_scrub_privacy_text(f, max_len=80) for f in ai_output.claimed_facts])[:6]
    summary = _scrub_privacy_text(ai_output.conversation_summary, max_len=280)
    contradiction_note = _scrub_privacy_text(ai_output.contradiction_note, max_len=140)
    contradiction = bool(ai_output.contradiction_detected)

    # רשת ביטחון דטרמיניסטית: אם זוהתה סתירה מובהקת מול הטענות הקודמות
    combined_prev = " ".join([prev_summary, *prev_facts]).strip()
    det_contradiction = detect_summary_contradiction(combined_prev, request.message)
    if det_contradiction and not contradiction:
        contradiction = True
        contradiction_note = det_contradiction
        tag = f"סתירה: {det_contradiction}"[:80]
        if tag not in facts:
            facts = (facts + [tag])[:6]
        if det_contradiction not in summary:
            summary = _scrub_privacy_text(f"{summary} ({det_contradiction})" if summary else f"סתירה בסיפור: {det_contradiction}.", 280)

    if not ai_output.updated and not contradiction:
        return SummaryUpdateResponse(
            updated=False,
            conversation_summary=prev_summary,
            claimed_facts=prev_facts,
            contradiction_detected=False,
            contradiction_note="",
        )

    if not summary and facts:
        summary = _scrub_privacy_text(". ".join(facts[:3]) + ".", max_len=280)

    changed = (summary != prev_summary) or (facts != prev_facts) or contradiction
    return SummaryUpdateResponse(
        updated=changed,
        conversation_summary=summary,
        claimed_facts=facts,
        contradiction_detected=contradiction,
        contradiction_note=contradiction_note if contradiction else "",
    )


def build_fallback_summary_update(request: SummaryUpdateRequest) -> SummaryUpdateResponse:
    """
    מנוע גיבוי מקומי לעדכון התמצית כשה-AI לא זמין:
    מחלץ טענות בסיסיות (גיל, אזור, מסגרת) ודפוסי סיכון שזוהו, ומאתר סתירות ברורות.
    """
    prev_summary = _scrub_privacy_text(request.current_summary or "", max_len=280)
    facts = _dedupe_clean_list([_scrub_privacy_text(f, max_len=80) for f in request.claimed_facts])[:6]
    norm_msg = _normalize_for_match(request.message)

    new_facts: List[str] = []
    for age in _extract_ages(request.message):
        new_facts.append(f"טוען שהוא בן {age}")

    city_match = _CLAIMED_CITY_RE.search(norm_msg)
    if city_match:
        new_facts.append(f"אומר שגר באזור {city_match.group(1)}")

    if _HIGH_SCHOOL_RE.search(norm_msg):
        new_facts.append("אומר שלומד בבית ספר")
    if _ADULT_DRIVING_RE.search(norm_msg):
        new_facts.append("מציין שנוהג ברכב אישי")
    if _ADULT_ACADEMIA_OR_ARMY_RE.search(norm_msg):
        new_facts.append("מציין מסגרת בוגרת (מכללה/צבא/עבודה)")

    for pattern in request.detected_patterns:
        clean_p = _scrub_privacy_text(pattern, max_len=80)
        if clean_p:
            new_facts.append(clean_p)

    combined_prev = " ".join([prev_summary, *facts]).strip()
    contradiction_note = detect_summary_contradiction(combined_prev, request.message) or ""
    contradiction = bool(contradiction_note)
    if contradiction:
        new_facts.append(f"סתירה: {contradiction_note}"[:80])

    merged_facts = _dedupe_clean_list(facts + new_facts)[:6]
    if not new_facts and not contradiction:
        return SummaryUpdateResponse(
            updated=False,
            conversation_summary=prev_summary,
            claimed_facts=facts,
            contradiction_detected=False,
            contradiction_note="",
        )

    summary = _scrub_privacy_text(". ".join(merged_facts[:4]) + ".", max_len=280) if merged_facts else prev_summary
    changed = (summary != prev_summary) or (merged_facts != facts) or contradiction
    return SummaryUpdateResponse(
        updated=changed,
        conversation_summary=summary,
        claimed_facts=merged_facts,
        contradiction_detected=contradiction,
        contradiction_note=contradiction_note,
    )
