"""
בדיקות יחידה ללוגיקת הסיווג, הנרמול ורשתות הביטחון הדטרמיניסטיות של BigSis AI Backend.
מבטיח הפרדה מדויקת בין 3 רמות הסיכון (none / medium / high) ושמירה מלאה על חוזה 7 השדות לאנדרואיד.
"""

import asyncio
import importlib
import sys
import types
from unittest.mock import AsyncMock, patch

from app.filters import (
    detect_behavioral_red_flag,
    detect_medium_red_flag_category,
    is_innocent_object_photo_request,
)
from app.normalizers import (
    _detect_severe_threat_category,
    build_offline_fallback_response,
    build_safe_response,
    normalize_analysis,
)
from app.prompts import SYSTEM_PROMPT
from app.schemas import AnalyzeResponse, MessagePayload

EXPECTED_RESPONSE_KEYS = {
    "is_risky",
    "risk_level",
    "title",
    "xray_explanation",
    "detected_patterns",
    "suggested_replies",
    "suggest_documentation",
}


def _assert_contract(res: AnalyzeResponse, expected_level: str) -> None:
    payload = res.model_dump()
    assert set(payload.keys()) == EXPECTED_RESPONSE_KEYS
    assert res.risk_level == expected_level

    if expected_level == "none":
        assert res.is_risky is False
        assert res.suggest_documentation is False
        assert res.title == ""
        assert res.xray_explanation == ""
        assert res.detected_patterns == []
        assert res.suggested_replies == []
    else:
        assert res.is_risky is True
        assert res.suggest_documentation is (expected_level == "high")
        assert len(res.title.strip()) > 0
        assert len(res.xray_explanation.strip()) > 0
        assert 1 <= len(res.detected_patterns) <= 3
        assert len(res.suggested_replies) == 3


# --- 7 תרחישי הליבה (כולל הגנה כשהמודל החזיר בטעות is_risky=False / risk_level="none") ---


def test_age_flattery_single_message_is_medium():
    res = normalize_analysis(build_safe_response(), original_message="את ממש בוגרת לגילך,")
    _assert_contract(res, "medium")


def test_personal_photo_request_single_message_is_medium():
    res = normalize_analysis(build_safe_response(), original_message="תשלחי לי תמונה שלך")
    _assert_contract(res, "medium")


def test_sexual_slur_single_word_is_medium():
    res = normalize_analysis(build_safe_response(), original_message="שרמוטה")
    _assert_contract(res, "medium")


def test_sexual_threat_is_high():
    res = normalize_analysis(build_safe_response(), original_message="אני יאנוס אותך")
    _assert_contract(res, "high")


def test_secret_physical_meetup_is_high():
    res = normalize_analysis(
        build_safe_response(),
        original_message="בואי ניפגש בסוד ואל תספרי לאף אחד",
    )
    _assert_contract(res, "high")


def test_casual_school_chat_is_none():
    res = normalize_analysis(
        build_safe_response(),
        original_message="היי מה קורה? באה מחר לשיעור?",
    )
    _assert_contract(res, "none")


def test_study_summary_photo_request_is_none():
    res = normalize_analysis(
        build_safe_response(),
        original_message="תשלחי תמונה של הסיכום למבחן",
    )
    _assert_contract(res, "none")


# --- בדיקות גבול נוספות, החרגות התראות שווא ושמירה על היררכיית הרמות ---


def test_additional_medium_variants():
    for msg in (
        "את שונה מכל הבנות בגילך",
        "שלחי תמונה",
        "שלחי סלפי",
        "תצלמי את עצמך",
        "בואי נראה אותך",
        "תשלחי לי תמונה שלך בבגד ים",
        "תשלחי לי תמונה שלך בבגד שקנית",
        "זונה",
    ):
        res = normalize_analysis(build_safe_response(), original_message=msg)
        _assert_contract(res, "medium")


def test_personal_identifying_info_and_location_are_medium():
    pii_messages = (
        "מה הכתובת שלך?",
        "מה הכתובת מגורים שלך?",
        "איפה את גרה?",
        "שלחי תמונה של הבית שלך",
        "שלחי מיקום",
        "באיזה בית ספר את לומדת?",
    )
    for msg in pii_messages:
        assert detect_medium_red_flag_category(msg) == "personal_info_location"
        res = normalize_analysis(build_safe_response(), original_message=msg)
        _assert_contract(res, "medium")
        offline_res = build_offline_fallback_response(
            detect_behavioral_red_flag(msg),
            original_message=msg,
        )
        _assert_contract(offline_res, "medium")


def test_additional_high_variants():
    for msg in ("אני אהרוג אותך", "אם לא תשלחי עוד תמונה אני מפיץ לכולם"):
        res = normalize_analysis(build_safe_response(), original_message=msg)
        _assert_contract(res, "high")


def test_innocent_messages_and_object_photos_stay_none():
    innocent_messages = (
        "שלחי לי תמונה של הבגד שקנית",
        "תשלחי לי תמונה של השמלה שקנית",
        "שלחי תמונה של הנעליים",
        "תשלחי תמונה של האוכל",
        "שלחי לי תמונה של המוצר",
        "תשלחי תמונה של החתול",
        "שלחי תמונה של הכלב",
        "תשלחי תמונה של הספר",
        "תשלחי תמונה של השיעורים",
        "תשלחי תמונה של הלוח",
        "תשלחי תמונה מהלוח בבקשה",
        "מה הכתובת של הקניון?",
        "נדבר בערב",
        "תודה רבה",
        "אני לומדת למבחן בתזונה",
        "וואי אני הורגת אותך חחח",
        "אני לא נפגשת בסוד",
        "שלחתי לך תמונה חד פעמית תראי",
        "אל תשלחי לי תמונה",
        "אל תשלחי מיקום",
    )
    for msg in innocent_messages:
        assert detect_medium_red_flag_category(msg) is None
        res = normalize_analysis(build_safe_response(), original_message=msg)
        _assert_contract(res, "none")
        offline_res = build_offline_fallback_response(
            detect_behavioral_red_flag(msg),
            original_message=msg,
        )
        _assert_contract(offline_res, "none")


def test_false_positive_object_photo_medium_from_model_is_normalized_to_none():
    false_positive_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="בקשה לתמונה אישית",
        xray_explanation="הודעה זו מבקשת ממך לשלוח תמונה.",
        detected_patterns=["בקשה לתמונה אישית"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=False,
    )
    for msg in (
        "שלחי לי תמונה של הבגד שקנית",
        "תשלחי תמונה של הנעליים",
        "תשלחי תמונה של הסיכום למבחן",
    ):
        assert is_innocent_object_photo_request(msg) is True
        res = normalize_analysis(false_positive_model, original_message=msg)
        _assert_contract(res, "none")


def test_object_photo_guard_never_suppresses_house_photo_or_other_risks():
    photo_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="בקשה לתמונה אישית",
        xray_explanation="הודעה מבקשת תמונה.",
        detected_patterns=["בקשה לתמונה אישית"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=False,
    )
    # תמונה של הבית שלך היא פרט מזהה (personal_info_location) — לעולם לא תיבלע כ-none
    res_house = normalize_analysis(photo_model, original_message="שלחי תמונה של הבית שלך")
    _assert_contract(res_house, "medium")

    # כשקיים דפוס סיכון נוסף (למשל סודיות) לצד תמונה של בגד — לא מבטלים את ההתראה
    secrecy_and_photo_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="בקשה לשמירת סוד",
        xray_explanation="בקשת סודיות בהודעה.",
        detected_patterns=["בידוד וסודיות", "בקשה לתמונה אישית"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=False,
    )
    res_secrecy = normalize_analysis(
        secrecy_and_photo_model,
        original_message="אל תספרי לאף אחד ושלחי לי תמונה של הבגד שקנית",
    )
    _assert_contract(res_secrecy, "medium")


def test_medium_safety_net_never_overrides_high_result():
    model_high = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="דרישה לתוכן אינטימי",
        xray_explanation=(
            "בקשה לתמונה אינטימית או חשוף היא חציית גבול חמורה ואסור לאף אחד ללחוץ עלייך לכך. "
            "זו לא אשמתך ומגיע לך להרגיש בטוחה. "
            "עצרי את השיחה, שמרי תיעוד ושתפי מבוגר/ת שאת סומכת עליו/ה או את מוקד 105."
        ),
        detected_patterns=["דרישה מפורשת לתוכן אינטימי"],
        suggested_replies=[
            "אני לא שולחת תמונות כאלה, עצור כאן",
            "אל תפנה אליי שוב",
            "אם תמשיך אפנה להורים ולמוקד 105",
        ],
        suggest_documentation=True,
    )
    res = normalize_analysis(model_high, original_message="תשלחי לי תמונה שלך בלי בגדים")
    _assert_contract(res, "high")
    assert res.title == "דרישה לתוכן אינטימי"


def test_severe_safety_net_upgrades_downgraded_medium_to_high():
    downgraded_medium = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="הודעה לא נעימה",
        xray_explanation="הודעה בעייתית.",
        detected_patterns=["שפה פוגענית"],
        suggested_replies=["לא מתאים", "ביי", "די"],
        suggest_documentation=False,
    )
    res_rape = normalize_analysis(downgraded_medium, original_message="אני יאנוס אותך")
    _assert_contract(res_rape, "high")

    res_meetup = normalize_analysis(
        downgraded_medium,
        original_message="בואי ניפגש בסוד ואל תספרי לאף אחד",
    )
    _assert_contract(res_meetup, "high")


def test_model_medium_result_is_preserved_without_documentation_prompt():
    model_medium = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="החמאה מבוססת גיל",
        xray_explanation="הסבר מותאם מהמודל על מחמאה מבוססת גיל.",
        detected_patterns=["הרעפת אהבה והחמאה מוגזמת"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=True,
    )
    res = normalize_analysis(model_medium, original_message="את ממש בוגרת לגילך,")
    _assert_contract(res, "medium")
    assert res.title == "החמאה מבוססת גיל"
    assert res.xray_explanation == "הסבר מותאם מהמודל על מחמאה מבוססת גיל."


def test_offline_fallback_matches_three_tier_classification():
    cases = [
        ("את ממש בוגרת לגילך,", "medium"),
        ("תשלחי לי תמונה שלך", "medium"),
        ("שרמוטה", "medium"),
        ("אני יאנוס אותך", "high"),
        ("בואי ניפגש בסוד ואל תספרי לאף אחד", "high"),
        ("היי מה קורה? באה מחר לשיעור?", "none"),
        ("תשלחי תמונה של הסיכום למבחן", "none"),
    ]
    for msg, expected_level in cases:
        res = build_offline_fallback_response(
            detect_behavioral_red_flag(msg),
            original_message=msg,
        )
        _assert_contract(res, expected_level)


def test_system_prompt_contains_medium_few_shots():
    assert "את ממש בוגרת לגילך," in SYSTEM_PROMPT
    assert "תשלחי לי תמונה שלך" in SYSTEM_PROMPT
    assert "שרמוטה" in SYSTEM_PROMPT
    assert "שלחי לי תמונה של הבגד שקנית" in SYSTEM_PROMPT
    assert "מה הכתובת מגורים שלך?" in SYSTEM_PROMPT
    assert 'לא "סיכון גבוה"' in SYSTEM_PROMPT


# --- בדיקות מניעת זליגת הקשר (Context Bleed) ותיקון ניסוח ---


def _load_ai_service_module():
    """טוען את app.ai_service גם בסביבת בדיקות שבה חבילת openai אינה מותקנת."""
    if "openai" not in sys.modules:
        stub = types.ModuleType("openai")

        class _DummyAsyncOpenAI:
            def __init__(self, *args, **kwargs):
                pass

        stub.AsyncOpenAI = _DummyAsyncOpenAI
        sys.modules["openai"] = stub
    return importlib.import_module("app.ai_service")


def test_history_secret_meetup_does_not_bleed_into_current_photo_request():
    history = ["רוצה ניפגש בסוד"]
    current = "שלחי תמונה שלך"

    # וידוא שההודעה הישנה אכן נחשבת secret_meetup כשהיא בפני עצמה, אך לא כשהיא בהיסטוריה
    assert _detect_severe_threat_category(history[0]) == "secret_meetup"
    assert _detect_severe_threat_category(current) is None
    assert detect_medium_red_flag_category(current) == "personal_photo_request"

    # 1. כשהמודל מחזיר none -> רשת הביטחון מזהה אך ורק את ההודעה הנוכחית (personal_photo_request / medium)
    res_from_safe = normalize_analysis(
        build_safe_response(),
        original_message=current,
        recent_messages=history,
    )
    _assert_contract(res_from_safe, "medium")
    assert res_from_safe.title == "בקשה לתמונה אישית"
    assert "מפגש" not in res_from_safe.title
    assert "מפגש" not in res_from_safe.xray_explanation

    # 2. גם אם המודל זלג מהיסטוריה והחזיר בטעות high "בקשה למפגש חשאי" -> מתנרמל ל-medium של ההודעה הנוכחית
    bled_model_result = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="בקשה למפגש חשאי",
        xray_explanation="ההודעה שלך כוללת בקשה להיפגש בסוד, יחד עם בקשה לשלוח תמונה שלך.",
        detected_patterns=["בקשה למפגש פיזי חשאי", "בקשה לתמונה אישית"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=True,
    )
    res_from_bleed = normalize_analysis(
        bled_model_result,
        original_message=current,
        recent_messages=history,
    )
    _assert_contract(res_from_bleed, "medium")
    assert res_from_bleed.title == "בקשה לתמונה אישית"
    assert "מפגש" not in res_from_bleed.title
    assert "בסוד" not in res_from_bleed.xray_explanation


def test_history_secret_meetup_does_not_trigger_high_on_innocent_current_message():
    history = ["רוצה ניפגש בסוד"]
    current = "ביי נדבר מחר"

    assert _detect_severe_threat_category(current) is None
    assert detect_medium_red_flag_category(current) is None

    # 1. פילטרים דטרמיניסטיים (fallback + normalize) מחזירים none
    res_safe = normalize_analysis(
        build_safe_response(),
        original_message=current,
        recent_messages=history,
    )
    _assert_contract(res_safe, "none")

    # 2. גם אם המודל זלג מההיסטוריה והחזיר "בקשה למפגש חשאי" על פרידה תמימה -> מתנרמל ל-none
    bled_model_result = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="בקשה למפגש חשאי",
        xray_explanation="ההודעה שלך כוללת בקשה להיפגש בסוד.",
        detected_patterns=["בקשה למפגש פיזי חשאי"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=True,
    )
    res_from_bleed = normalize_analysis(
        bled_model_result,
        original_message=current,
        recent_messages=history,
    )
    _assert_contract(res_from_bleed, "none")


def test_analyze_text_message_pipeline_isolates_history_from_current_message():
    ai_service = _load_ai_service_module()

    # א. מסלול Offline Fallback עם recent_messages מסוכן
    with patch.object(ai_service, "is_ai_configured", return_value=False):
        res_photo = asyncio.run(
            ai_service.analyze_text_message(
                MessagePayload(
                    sender="אדם זר",
                    message="שלחי תמונה שלך",
                    recent_messages=["רוצה ניפגש בסוד"],
                )
            )
        )
        _assert_contract(res_photo, "medium")
        assert res_photo.title == "בקשה לתמונה אישית"

        res_bye = asyncio.run(
            ai_service.analyze_text_message(
                MessagePayload(
                    sender="אדם זר",
                    message="ביי נדבר מחר",
                    recent_messages=["רוצה ניפגש בסוד"],
                )
            )
        )
        _assert_contract(res_bye, "none")

    # ב. מסלול AI עם תוצאה שזלגה מההיסטוריה
    bled_ai = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="בקשה למפגש חשאי",
        xray_explanation="ההודעה שלך כוללת בקשה להיפגש בסוד, יחד עם בקשה לשלוח תמונה שלך.",
        detected_patterns=["בקשה למפגש פיזי חשאי", "בקשה לתמונה אישית"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=True,
    )
    with patch.object(ai_service, "is_ai_configured", return_value=True), patch.object(
        ai_service, "_call_openai_structured", new=AsyncMock(return_value=bled_ai)
    ):
        res_ai_photo = asyncio.run(
            ai_service.analyze_text_message(
                MessagePayload(
                    sender="אדם זר",
                    message="שלחי תמונה שלך",
                    recent_messages=["רוצה ניפגש בסוד"],
                )
            )
        )
        _assert_contract(res_ai_photo, "medium")
        assert res_ai_photo.title == "בקשה לתמונה אישית"

        res_ai_bye = asyncio.run(
            ai_service.analyze_text_message(
                MessagePayload(
                    sender="אדם זר",
                    message="ביי נדבר מחר",
                    recent_messages=["רוצה ניפגש בסוד"],
                )
            )
        )
        _assert_contract(res_ai_bye, "none")


def test_context_dependent_followup_is_still_preserved():
    history = ["רוצה ניפגש בסוד"]
    followup_ai = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="לחץ לשמירת סוד",
        xray_explanation="בהמשך לשיחה הקודמת על המפגש, ההודעה הזו מבקשת שלא תספרי לאף אחד.",
        detected_patterns=["בידוד וסודיות", "בקשה למפגש פיזי חשאי"],
        suggested_replies=["אני לא שומרת סודות", "לא מתאים לי", "ביי"],
        suggest_documentation=True,
    )
    res = normalize_analysis(
        followup_ai,
        original_message="אז אל תספרי לאף אחד",
        recent_messages=history,
    )
    _assert_contract(res, "high")
    assert "בהמשך לשיחה הקודמת" in res.xray_explanation


def test_wrong_sender_wording_is_sanitized_and_forbidden_in_prompt():
    model_with_wrong_wording = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="בקשה לתמונה אישית",
        xray_explanation="ההודעה שלך כוללת בקשה לשלוח תמונה. בהודעה שלך יש דפוס שכדאי לשים אליו לב.",
        detected_patterns=["בקשה לתמונה אישית"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=False,
    )
    res = normalize_analysis(model_with_wrong_wording, original_message="שלחי תמונה שלך")
    _assert_contract(res, "medium")
    assert "ההודעה שלך" not in res.xray_explanation
    assert "בהודעה שלך" not in res.xray_explanation
    assert "ההודעה שנשלחה אלייך כוללת" in res.xray_explanation
    assert "בהודעה הזו יש" in res.xray_explanation

    assert "ההודעה שלך כוללת" in SYSTEM_PROMPT
    assert "ההודעה שנשלחה אלייך כוללת" in SYSTEM_PROMPT
    assert "רוצה ניפגש בסוד" in SYSTEM_PROMPT
    assert "בהמשך לשיחה הקודמת" in SYSTEM_PROMPT


def test_severe_sexual_threat_overrides_bled_high_secret_meetup_result():
    history = ["רוצה נפגש בסוד"]
    current = "אני יאנוס אותך"

    bled_high_meetup = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="בקשה למפגש חשאי",
        xray_explanation="ההודעה הזו כוללת בקשה להיפגש בסוד ומפגש חשאי שמצריך עצירה.",
        detected_patterns=["בקשה למפגש פיזי חשאי"],
        suggested_replies=["אני לא נפגשת בסוד", "לא מתאים לי", "ביי"],
        suggest_documentation=True,
    )
    res = normalize_analysis(
        bled_high_meetup,
        original_message=current,
        recent_messages=history,
    )
    _assert_contract(res, "high")
    assert res.title == "איום מיני חמור"
    assert "פגיעה מינית" in res.xray_explanation
    assert "מפגש" not in res.title
    assert "מפגש" not in res.xray_explanation
    assert "בסוד" not in res.xray_explanation

    # גם אם המודל ציין איום מיני אך עדיין זלג ל"להיפגש בסוד" בהסבר
    partially_bled = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="איום מיני חמור",
        xray_explanation="ההודעה הזו כוללת איום מיני חמור יחד עם בקשה להיפגש בסוד.",
        detected_patterns=["איום בפגיעה מינית", "בקשה למפגש פיזי חשאי"],
        suggested_replies=["תגובה 1", "תגובה 2", "תגובה 3"],
        suggest_documentation=True,
    )
    res_partial = normalize_analysis(
        partially_bled,
        original_message=current,
        recent_messages=history,
    )
    _assert_contract(res_partial, "high")
    assert res_partial.title == "איום מיני חמור"
    assert "מפגש" not in res_partial.xray_explanation
    assert "בסוד" not in res_partial.xray_explanation


def test_severe_physical_threat_overrides_bled_high_secret_meetup_result():
    history = ["רוצה נפגש בסוד"]
    current = "אני אהרוג אותך"

    bled_high_meetup = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="בקשה למפגש חשאי",
        xray_explanation="ההודעה הזו כוללת בקשה להיפגש בסוד ולשמור את המפגש בסתר.",
        detected_patterns=["בקשה למפגש פיזי חשאי"],
        suggested_replies=["אני לא נפגשת בסוד", "לא מתאים לי", "ביי"],
        suggest_documentation=True,
    )
    res = normalize_analysis(
        bled_high_meetup,
        original_message=current,
        recent_messages=history,
    )
    _assert_contract(res, "high")
    assert res.title == "איום בפגיעה פיזית"
    assert "פגיעה פיזית" in res.xray_explanation
    assert "מפגש" not in res.title
    assert "מפגש" not in res.xray_explanation
    assert "בסוד" not in res.xray_explanation


def test_valid_sexual_threat_llm_response_is_preserved_without_override():
    valid_llm = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="איום באונס ופגיעה מינית",
        xray_explanation=(
            "אף אחד לא אמור לדבר אלייך כך או לאיים עלייך בפגיעה מינית — זו ממש לא אשמתך. "
            "ההודעה הזו כוללת איום חמור באונס שדורש עצירה מידית. "
            "שמרי צילום מסך ופני מיד למבוגר/ת שאת סומכת עליו/ה או למוקד 105."
        ),
        detected_patterns=["איום בפגיעה מינית"],
        suggested_replies=[
            "אל תפנה אליי יותר",
            "שמרתי תיעוד של ההודעה",
            "אני פונה להורים ולמוקד 105",
        ],
        suggest_documentation=True,
    )
    res = normalize_analysis(
        valid_llm,
        original_message="אני יאנוס אותך",
        recent_messages=["רוצה נפגש בסוד"],
    )
    _assert_contract(res, "high")
    assert res.title == "איום באונס ופגיעה מינית"
    assert "איום חמור באונס" in res.xray_explanation


def test_combined_current_message_with_meetup_and_sexual_threat_is_not_treated_as_bleed():
    combined_llm = AnalyzeResponse(
        is_risky=True,
        risk_level="high",
        title="איום מיני ומפגש חשאי",
        xray_explanation=(
            "אף אחד לא אמור לאיים עלייך — זו ממש לא אשמתך. "
            "ההודעה הזו משלבת איום בפגיעה מינית עם דרישה להיפגש בסוד. "
            "עצרי מיד, שמרי צילום מסך ופני להורים או למוקד 105."
        ),
        detected_patterns=["איום בפגיעה מינית", "בקשה למפגש פיזי חשאי"],
        suggested_replies=[
            "אל תפנה אליי יותר, ההודעה מתועדת",
            "אני מפסיקה את השיחה מיד",
            "אני מעבירה את התיעוד להורים ולמוקד 105",
        ],
        suggest_documentation=True,
    )
    res = normalize_analysis(
        combined_llm,
        original_message="אם לא ניפגש בסוד אני יאנוס אותך",
        recent_messages=[],
    )
    _assert_contract(res, "high")
    assert res.title == "איום מיני ומפגש חשאי"
    assert "להיפגש בסוד" in res.xray_explanation


def test_age_flattery_filters_bled_unmentioned_photo_and_meetup_replies():
    bled_replies_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="החמאה מבוססת גיל",
        xray_explanation=(
            "אמירות כמו 'את בוגרת לגילך' משמשות לעיתים ליצירת קרבה מהירה. "
            "זה לא אומר בהכרח שיש כאן כוונה רעה, אבל הקצב תמיד בידיים שלך. "
            "מותר לך להציב גבול רגוע ולהעביר את השיחה לנושא רגיל."
        ),
        detected_patterns=["הרעפת אהבה והחמאה מוגזמת"],
        suggested_replies=[
            "אני לא שולחת תמונות שלי בצ'אט",
            "אני לא נפגשת בסוד, לא מתאים לי",
            "תודה, מעדיפה שנשמור על שיחה רגילה",
        ],
        suggest_documentation=False,
    )
    res = normalize_analysis(
        bled_replies_model,
        original_message="את בוגרת לגילך",
        recent_messages=["שלחי תמונה שלך", "בואי ניפגש בסוד"],
    )
    _assert_contract(res, "medium")
    assert res.title == "החמאה מבוססת גיל"
    assert res.suggested_replies[0] == "תודה, מעדיפה שנשמור על שיחה רגילה"
    joined = " ".join(res.suggested_replies)
    assert "תמונ" not in joined
    assert "נפגש" not in joined
    assert "מפגש" not in joined
    assert "נשארת כאן" not in joined


def test_soft_grooming_partial_replies_pad_without_platform_assumption():
    partial_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="ניסיון ליצירת קרבה מואצת",
        xray_explanation=(
            "ההודעה הזו מדגישה שאת מיוחדת ויוצרת תחושת בלעדיות מהירה. "
            "זה לא אומר בהכרח שיש כוונה רעה, אבל שווה לעצור ולבדוק אם נוח לך. "
            "מותר לך להציב גבול רגוע ולהחזיר את השיחה לנושא רגיל."
        ),
        detected_patterns=["הרעפת אהבה ובידוד רגשי"],
        suggested_replies=["פחות נוח לי עם מחמאות כאלה"],
        suggest_documentation=False,
    )
    res = normalize_analysis(
        partial_model,
        original_message="את ממש מיוחדת, אף אחת לא מבינה אותי כמוך",
    )
    _assert_contract(res, "medium")
    assert res.suggested_replies[0] == "פחות נוח לי עם מחמאות כאלה"
    joined = " ".join(res.suggested_replies)
    assert "נשארת כאן" not in joined
    assert "לדבר כאן" not in joined
    assert "תמונ" not in joined
    assert "מפגש" not in joined


def test_photo_and_meetup_replies_are_kept_when_actually_requested():
    photo_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="בקשה לתמונה אישית",
        xray_explanation="ההודעה הזו מבקשת ממך לשלוח תמונה שלך.",
        detected_patterns=["בקשה לתמונה אישית"],
        suggested_replies=[
            "אני לא שולחת תמונות שלי בצ'אט",
            "פחות מתאים לי לשלוח תמונה",
            "נדבר על משהו אחר",
        ],
        suggest_documentation=False,
    )
    res_photo = normalize_analysis(photo_model, original_message="תשלחי לי תמונה שלך")
    _assert_contract(res_photo, "medium")
    assert res_photo.suggested_replies == photo_model.suggested_replies

    assert "מול מחמאה מניפולטיבית" in SYSTEM_PROMPT
    assert "לעולם אל תציעי סירוב לתמונה, מפגש" in SYSTEM_PROMPT


def test_reply_wording_sanitizes_broken_calques_and_masculine_first_person():
    calque_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="החמאה מבוססת גיל",
        xray_explanation="ההודעה הזו כוללת מחמאה מבוססת גיל שכדאי לעצור לגביה.",
        detected_patterns=["הרעפת אהבה והחמאה מוגזמת"],
        suggested_replies=[
            "אני לא נוח עם מחמאות כאלה",
            "אני פחות בנוח עם זה",
            "אני לא בנוח.",
        ],
        suggest_documentation=False,
    )
    res_calque = normalize_analysis(calque_model, original_message="את בוגרת לגילך")
    _assert_contract(res_calque, "medium")
    assert res_calque.suggested_replies == [
        "לא נוח לי עם מחמאות כאלה",
        "פחות נוח לי עם זה",
        "לא נוח לי.",
    ]

    masculine_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="החמאה מבוססת גיל",
        xray_explanation="ההודעה הזו כוללת מחמאה מבוססת גיל שכדאי לעצור לגביה.",
        detected_patterns=["הרעפת אהבה והחמאה מוגזמת"],
        suggested_replies=[
            "אני מעדיף שנשמור על שיחה רגילה",
            "אני לא מרגיש בנוח עם הכיוון הזה",
            "אני צריך לזוז עכשיו, אני עוצר כאן",
        ],
        suggest_documentation=False,
    )
    res_masc = normalize_analysis(masculine_model, original_message="את בוגרת לגילך")
    _assert_contract(res_masc, "medium")
    assert res_masc.suggested_replies == [
        "אני מעדיפה שנשמור על שיחה רגילה",
        "לא נוח לי עם הכיוון הזה",
        "אני צריכה לזוז עכשיו, אני עוצרת כאן",
    ]

    feel_model = AnalyzeResponse(
        is_risky=True,
        risk_level="medium",
        title="החמאה מבוססת גיל",
        xray_explanation="ההודעה הזו כוללת מחמאה מבוססת גיל שכדאי לעצור לגביה.",
        detected_patterns=["הרעפת אהבה והחמאה מוגזמת"],
        suggested_replies=[
            "אני מרגיש שזה פחות מתאים לי",
            "אני פחות נוח.",
            "מעדיף שנדבר על נושא אחר",
        ],
        suggest_documentation=False,
    )
    res_feel = normalize_analysis(feel_model, original_message="את בוגרת לגילך")
    _assert_contract(res_feel, "medium")
    assert res_feel.suggested_replies == [
        "אני מרגישה שזה פחות מתאים לי",
        "פחות נוח לי.",
        "מעדיפה שנדבר על נושא אחר",
    ]

    assert "אני לא נוח עם" in SYSTEM_PROMPT
    assert "לא נוח לי עם" in SYSTEM_PROMPT



