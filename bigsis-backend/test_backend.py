"""
בדיקות יחידה ללוגיקת הסיווג, הנרמול ורשתות הביטחון הדטרמיניסטיות של BigSis AI Backend.
מבטיח הפרדה מדויקת בין 3 רמות הסיכון (none / medium / high) ושמירה מלאה על חוזה 7 השדות לאנדרואיד.
"""

from app.filters import detect_behavioral_red_flag, detect_medium_red_flag_category
from app.normalizers import (
    build_offline_fallback_response,
    build_safe_response,
    normalize_analysis,
)
from app.prompts import SYSTEM_PROMPT
from app.schemas import AnalyzeResponse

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
    for msg in ("את שונה מכל הבנות בגילך", "שלחי תמונה", "זונה"):
        res = normalize_analysis(build_safe_response(), original_message=msg)
        _assert_contract(res, "medium")


def test_additional_high_variants():
    for msg in ("אני אהרוג אותך", "אם לא תשלחי עוד תמונה אני מפיץ לכולם"):
        res = normalize_analysis(build_safe_response(), original_message=msg)
        _assert_contract(res, "high")


def test_innocent_messages_and_school_photos_stay_none():
    innocent_messages = (
        "תשלחי תמונה של השיעורים",
        "תשלחי תמונה של הלוח",
        "תשלחי תמונה מהלוח בבקשה",
        "נדבר בערב",
        "תודה רבה",
        "אני לומדת למבחן בתזונה",
        "וואי אני הורגת אותך חחח",
        "אני לא נפגשת בסוד",
        "שלחתי לך תמונה חד פעמית תראי",
        "אל תשלחי לי תמונה",
    )
    for msg in innocent_messages:
        assert detect_medium_red_flag_category(msg) is None
        res = normalize_analysis(build_safe_response(), original_message=msg)
        _assert_contract(res, "none")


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
    assert 'לא "סיכון גבוה"' in SYSTEM_PROMPT
