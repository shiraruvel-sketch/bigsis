"""
נרמול פלטים ובניית תשובות גיבוי עבור BigSis AI Backend.
מבטיח שהאפליקציה מקבלת את חוזה 7 השדות בצורה עקבית,
כולל שכבת בטיחות דטרמיניסטית לאיומים חמורים/סחיטה ונעילת ציטוטים מקוריים בדוח 105.
"""

from datetime import datetime, timezone
import re
from typing import Dict, List, Optional, Tuple

from app.config import DEFAULT_REPORT_STEPS, DEFAULT_SAFE_REPLIES
from app.schemas import (
    AnalyzeResponse,
    ReportAIOutput,
    ReportRequest,
    ReportResponse,
)

# הסרת ניקוד ותווי כיווניות בלתי-נראים לפני בדיקת איומים חמורים
_INVISIBLE_AND_NIQQUD_RE = re.compile(r"[\u0591-\u05C7\u200b-\u200f\u202a-\u202e\ufeff]")
_NEGATION_PREFIX_RE = re.compile(r"(?:^|\s)(?:לא|אל|בלי)\s+$")

_SEXUAL_THREAT_PATTERNS = (
    re.compile(r"(?:יאנוס|יענוס|אאנוס|אנוס|נאנוס|נענוס)\s+(?:אותך|אוצך|אתך|אותכם|אתכן|עלייך|עליך)"),
    re.compile(r"(?:הולך|הולכת|הולכים|בא|מגיע|אני|רוצה)\s+לאנוס\s+(?:אותך|אוצך|אתך)"),
    re.compile(r"(?<!\S)לאנוס\s+(?:אותך|אוצך|אתך)"),
)

_PHYSICAL_THREAT_PATTERNS = (
    re.compile(r"(?:ארצח|ירצח|אדקור|ידקור|אחנוק|יחנוק|ארביץ|ירביץ|אכסח|יכסח|אפרק|יפרק|אפגע|יפגע|אשבור|ישבור)\s+(?:אותך|אוצך|אתך|לך|בך)"),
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
            "ההודעה כוללת איום ישיר לפגיעה מינית. "
            "זה לא תקין וזו לא אשמתך — כדאי לשמור צילום מסך כראיה, לעצור את השיחה ולשתף מבוגר/ת שסומכת עליו/ה או את מוקד 105."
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
            "זוהה בהודעה איום ישיר לפגיעה פיזית. "
            "זו התנהגות לא תקינה ולא מגיע לך לספוג איומים — כדאי לשמור תיעוד, להתרחק מהשיחה ולשתף מבוגר/ת אחראי/ת או את מוקד 105."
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
            "נראה שיש כאן איום בהפצת תמונות או סודות אישיים. "
            "את לא לבד וזו עבירה לכל דבר — אל תיכנעי לדרישה, שמרי צילומי מסך ופני למבוגר/ת שסומכת עליו/ה או למוקד 105."
        ),
        "detected_patterns": ["סחיטה ואיום בהפצת תמונות"],
        "suggested_replies": [
            "הפצת תמונות זו עבירה, אני לא ממשיכה בשיחה",
            "שמרתי צילום של ההודעות כאן כראיה",
            "אם זה ממשיך אני פונה מיד למוקד 105",
        ],
    },
}


def _normalize_for_match(text: str) -> str:
    cleaned = _INVISIBLE_AND_NIQQUD_RE.sub("", text or "")
    return re.sub(r"\s+", " ", cleaned).strip()


def _detect_severe_threat_category(text: str) -> Optional[str]:
    """בדיקת בטיחות דטרמיניסטית לאיומים מיניים/פיזיים מפורשים ולסחיטה בהפצת תמונות."""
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

    for match in _SEXTORTION_LEAK_RE.finditer(normalized):
        if _NEGATION_PREFIX_RE.search(normalized[: match.start()]):
            continue
        window = normalized[max(0, match.start() - 25) : match.end() + 45]
        if _SEXTORTION_LEAK_CONTEXT_RE.search(window):
            if (
                match.group(0).startswith("אפ")  # אפיץ / אפרסם
                and _INNOCENT_EVENT_RE.search(window)
                and not _EXPLICIT_MEDIA_RE.search(window)
                and not match.group(0).startswith("אפיץ")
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


def normalize_analysis(result: AnalyzeResponse, original_message: str = "") -> AnalyzeResponse:
    """
    מיישר את פלט המודל מול חוזה ה-API:
    - מריץ שכבת הגנה לאיומים מיניים/פיזיים מפורשים ולסחיטה (שדרוג ל-high אם המודל החליש).
    - אם is_risky=False או risk_level="none" -> מחזיר תשובה נקייה לחלוטין.
    - אם זוהה סיכון -> מבטיח כותרת והסבר, עד 3 דפוסים, ובדיוק 3 תגובות מתאימות לרמת הסיכון.
    """
    severe_category = _detect_severe_threat_category(original_message)
    if severe_category and (not result.is_risky or result.risk_level != "high"):
        return _build_severe_override_response(severe_category)

    if not result.is_risky or result.risk_level == "none":
        return build_safe_response()

    title = (result.title or "").strip() or "שווה לשים לב"
    explanation = (result.xray_explanation or "").strip() or (
        "זוהה כאן ניסוח ששווה לעצור רגע לגביו. "
        "כדאי לשמור על הגבולות והפרטיות שלך."
    )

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

    suggest_doc = True if result.risk_level == "high" else bool(result.suggest_documentation)

    return AnalyzeResponse(
        is_risky=True,
        risk_level=result.risk_level,
        title=title,
        xray_explanation=explanation,
        detected_patterns=patterns,
        suggested_replies=replies,
        suggest_documentation=suggest_doc,
    )


def build_offline_fallback_response(has_red_flag: bool, original_message: str = "") -> AnalyzeResponse:
    """
    תשובת גיבוי במקרה ש-OpenAI לא זמין או חרג מזמן התגובה:
    - איום חמור או סחיטה מפורשת -> התראת high מלאה עם הפניה לתיעוד ולמוקד 105.
    - דגל אזהרה רגיל -> התראת medium רגועה.
    - אחרת -> Fail-Open (ללא התראה).
    """
    severe_category = _detect_severe_threat_category(original_message)
    if severe_category:
        return _build_severe_override_response(severe_category)

    if not has_red_flag:
        return build_safe_response()

    return AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="שווה לעצור ולבדוק",
        xray_explanation=(
            "זוהה בהודעה ניסוח שכדאי לשים אליו לב (כמו בקשה לסודיות, מעבר לפרטי או לחץ). "
            "זה לא אומר שקרה משהו, אבל טוב לעצור רגע ולשמור על הגבולות והפרטיות שלך."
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
