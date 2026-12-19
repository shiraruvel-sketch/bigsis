"""
נרמול פלטים ובניית תשובות גיבוי עבור BigSis AI Backend.
מבטיח שהאפליקציה מקבלת תמיד את חוזה 7 השדות בצורה עקבית, נקייה וללא התראות שווא טכניות.
"""

from datetime import datetime, timezone
from typing import List

from app.config import DEFAULT_REPORT_STEPS, DEFAULT_SAFE_REPLIES
from app.schemas import (
    AnalyzeResponse,
    ReportAIOutput,
    ReportRequest,
    ReportResponse,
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


def normalize_analysis(result: AnalyzeResponse) -> AnalyzeResponse:
    """
    מיישר את פלט המודל מול חוזה ה-API:
    - אם is_risky=False או risk_level="none" -> מחזיר תשובה נקייה לחלוטין (ללא שאריות טקסט).
    - אם זוהה סיכון -> מבטיח כותרת והסבר רגועים, עד 3 דפוסים, ובדיוק 3 תגובות מוצעות.
    - ברמת high -> תמיד מפעיל suggest_documentation=True.
    """
    if not result.is_risky or result.risk_level == "none":
        return build_safe_response()

    title = (result.title or "").strip() or "שווה לשים לב"
    explanation = (result.xray_explanation or "").strip() or (
        "זוהה כאן ניסוח ששווה לעצור רגע לגביו. "
        "זה לא אומר שקרה משהו, אבל כדאי לשמור על הגבולות והפרטיות שלך."
    )

    patterns = _dedupe_clean_list(result.detected_patterns)[:3]
    if not patterns:
        patterns = ["דפוס ששווה לשים אליו לב"]

    replies = _dedupe_clean_list(result.suggested_replies)
    for fallback_reply in DEFAULT_SAFE_REPLIES:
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


def build_offline_fallback_response(has_red_flag: bool) -> AnalyzeResponse:
    """
    תשובת גיבוי במקרה ש-OpenAI לא זמין או חרג מזמן התגובה:
    - אם לא זוהה ביטוי סיכון חד-משמעי -> Fail-Open (ללא התראה).
    - אם זוהה ביטוי סיכון חד-משמעי -> התראת 'לשים לב' רגועה ולא מלחיצה.
    """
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
    """מנרמל את פלט דוח 105 ומוסיף שדות מערכת (זמן הפקה, פלטפורמה ומספר מוקד)."""
    clean_input_messages = [m.strip() for m in request.messages if m and m.strip()]
    quotes = _dedupe_clean_list(ai_output.evidence_quotes) or clean_input_messages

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
    clean_messages = [m.strip() for m in request.messages if m and m.strip()]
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