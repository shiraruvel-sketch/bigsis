"""
שכבת התקשורת מול OpenAI (AsyncOpenAI) עבור BigSis AI Backend.
מנהלת ניתוח טקסט בזמן אמת, ניתוח צילומי מסך והפקת דוחות 105 — כולל סינון מקדים,
הגנה מ-Prompt Injection, שמירה על פרטיות (ללא הדפסת תוכן הודעות בלוגים) ומנגנון Fallback.
"""

import asyncio
import base64
import logging
from typing import Any, List, Optional, Type, TypeVar

from openai import AsyncOpenAI
from pydantic import BaseModel

from app.config import (
    IMAGE_TIMEOUT_SECONDS,
    OPENAI_API_KEY,
    OPENAI_MODELS,
    REPORT_TIMEOUT_SECONDS,
    REQUEST_TIMEOUT_SECONDS,
)
from app.filters import (
    clean_notification_text,
    detect_behavioral_red_flag,
    is_ignorable_message,
)
from app.normalizers import (
    build_fallback_report,
    build_offline_fallback_response,
    build_safe_response,
    normalize_analysis,
    normalize_report_response,
)
from app.prompts import (
    IMAGE_ANALYSIS_PROMPT,
    REPORT_SYSTEM_PROMPT,
    SYSTEM_PROMPT,
)
from app.schemas import (
    AnalyzeResponse,
    MessagePayload,
    ReportAIOutput,
    ReportRequest,
    ReportResponse,
)

logger = logging.getLogger("bigsis.ai_service")

TModel = TypeVar("TModel", bound=BaseModel)

# אתחול קליינט אסינכרוני יחיד לשימוש חוזר (max_retries=0 כי אנו מנהלים Timeout ו-Failover בעצמנו)
_client: Optional[AsyncOpenAI] = (
    AsyncOpenAI(api_key=OPENAI_API_KEY, max_retries=0)
    if OPENAI_API_KEY
    else None
)


def is_ai_configured() -> bool:
    """מחזיר True אם מפתח OpenAI מוגדר ומוכן לעבודה."""
    return _client is not None


def _sanitize_for_xml_tag(text: str, max_len: int) -> str:
    """מנקה תווי כיווניות, מגביל אורך ומונע שבירת תגיות XML (Anti-Prompt Injection)."""
    cleaned = clean_notification_text(text)[:max_len]
    return cleaned.replace("<", "‹").replace(">", "›")


def _build_text_user_prompt(cleaned_message: str, recent_messages: List[str]) -> str:
    """בונה את הודעת המשתמש למודל עם הפרדה ברורה בין ההקשר להודעה הנוכחית (ללא שליחת שם שולח)."""
    safe_recent = [
        _sanitize_for_xml_tag(msg, max_len=400)
        for msg in recent_messages[-3:]
        if msg and clean_notification_text(msg)
    ]
    safe_current = _sanitize_for_xml_tag(cleaned_message, max_len=1500)

    context_block = "\n".join(f"- {m}" for m in safe_recent) if safe_recent else "(אין הודעות קודמות)"

    return (
        "היסטוריית שיחה קודמת (לרקע בלבד — כבר טופלה, אין לסווג או למחזר ממנה איומים, בקשות או תגובות מוצעות):\n"
        f"<recent_context>\n{context_block}\n</recent_context>\n\n"
        "ההודעה הנוכחית בלבד לניתוח, לסיווג ולניסוח התגובות המוצעות (הודעה שהמשתמשת קיבלה):\n"
        f"<chat_message>\n{safe_current}\n</chat_message>"
    )


async def _call_openai_structured(
    messages: List[dict[str, Any]],
    response_schema: Type[TModel],
    timeout_seconds: float,
    temperature: float = 0.1,
) -> Optional[TModel]:
    """
    קריאה מובנית (Structured Outputs) ל-OpenAI עם תמיכה במעבר בין מודלים ומגבלת זמן קשיחה.
    לא מדפיסה תוכן הודעות ללוגים (Zero-PII Logging).
    """
    if _client is None:
        return None

    # תאימות מלאה בין גרסאות SDK (chat.completions.parse מול beta.chat.completions.parse)
    parse_fn = getattr(_client.chat.completions, "parse", None) or _client.beta.chat.completions.parse

    for model_name in OPENAI_MODELS:
        try:
            completion = await asyncio.wait_for(
                parse_fn(
                    model=model_name,
                    messages=messages,
                    response_format=response_schema,
                    temperature=temperature,
                    timeout=timeout_seconds,
                ),
                timeout=timeout_seconds + 0.5,
            )

            choice = completion.choices[0].message if completion.choices else None
            parsed = getattr(choice, "parsed", None) if choice else None
            if parsed is not None:
                return parsed

            logger.warning("OpenAI model %s returned empty/refused parsed payload.", model_name)

        except asyncio.TimeoutError:
            logger.warning("OpenAI call timed out on model %s after %.1fs.", model_name, timeout_seconds)
        except Exception as exc:
            logger.warning("OpenAI call failed on model %s (%s).", model_name, type(exc).__name__)

    return None


async def analyze_text_message(payload: MessagePayload) -> AnalyzeResponse:
    """
    מנתח הודעת צ'אט בודדת:
    1. סינון מקדים של רעש/מדיה (0 קריאות API).
    2. ניתוח מול OpenAI עם Structured Outputs.
    3. שכבת בטיחות דטרמיניסטית לאיומים חמורים/סחיטה וגיבוי מקומי.
    """
    cleaned_message = clean_notification_text(payload.message)
    if is_ignorable_message(cleaned_message):
        return build_safe_response()

    if not is_ai_configured():
        return build_offline_fallback_response(
            detect_behavioral_red_flag(cleaned_message),
            original_message=cleaned_message,
        )

    user_prompt = _build_text_user_prompt(cleaned_message, payload.recent_messages)
    ai_result = await _call_openai_structured(
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        response_schema=AnalyzeResponse,
        timeout_seconds=REQUEST_TIMEOUT_SECONDS,
        temperature=0.1,
    )

    if ai_result is None:
        return build_offline_fallback_response(
            detect_behavioral_red_flag(cleaned_message),
            original_message=cleaned_message,
        )

    return normalize_analysis(
        ai_result,
        original_message=cleaned_message,
        recent_messages=payload.recent_messages,
    )


async def analyze_image_bytes(image_bytes: bytes, mime_type: str) -> AnalyzeResponse:
    """מנתח צילום מסך שהועלה ידנית באמצעות יכולת Vision של OpenAI."""
    if not is_ai_configured():
        return build_safe_response()

    encoded = base64.b64encode(image_bytes).decode("ascii")
    data_url = f"data:{mime_type};base64,{encoded}"

    ai_result = await _call_openai_structured(
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": IMAGE_ANALYSIS_PROMPT},
                    {"type": "image_url", "image_url": {"url": data_url, "detail": "auto"}},
                ],
            },
        ],
        response_schema=AnalyzeResponse,
        timeout_seconds=IMAGE_TIMEOUT_SECONDS,
        temperature=0.1,
    )

    if ai_result is None:
        return build_safe_response()

    return normalize_analysis(ai_result)


async def generate_105_report(request: ReportRequest) -> ReportResponse:
    """מפיק דוח ראיות מסודר למוקד 105 או לשיתוף עם הורה/מבוגר אחראי."""
    if not is_ai_configured():
        return build_fallback_report(request)

    clean_messages = [
        _sanitize_for_xml_tag(m, max_len=1000)
        for m in request.messages
        if m and clean_notification_text(m)
    ]
    if not clean_messages:
        return build_fallback_report(request)

    is_placeholder = any("תיעוד מתוך צילום מסך" in m for m in clean_messages)
    logger.info(
        "generate_105_report | msg_count=%d | has_placeholder=%s | patterns_count=%d | has_notes=%s",
        len(clean_messages),
        is_placeholder,
        len(request.detected_patterns),
        bool(request.notes),
    )

    patterns_text = ", ".join(request.detected_patterns) if request.detected_patterns else "לא צוינו"
    notes_text = _sanitize_for_xml_tag(request.notes, max_len=800) if request.notes else "אין"
    platform_text = _sanitize_for_xml_tag(request.platform or "לא צוינה", max_len=100)
    messages_block = "\n".join(f"{idx}. {msg}" for idx, msg in enumerate(clean_messages, start=1))

    user_prompt = (
        f"פלטפורמה: {platform_text}\n"
        f"דפוסים שזוהו קודם: {patterns_text}\n"
        f"הערות המשתמשת: {notes_text}\n\n"
        f"<reported_messages>\n{messages_block}\n</reported_messages>"
    )

    ai_output = await _call_openai_structured(
        messages=[
            {"role": "system", "content": REPORT_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        response_schema=ReportAIOutput,
        timeout_seconds=REPORT_TIMEOUT_SECONDS,
        temperature=0.1,
    )

    if ai_output is None:
        return build_fallback_report(request)

    return normalize_report_response(ai_output, request)
