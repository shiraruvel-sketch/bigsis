"""
בדיקות יחידה ללוגיקת הסיווג, הנרמול ורשתות הביטחון הדטרמיניסטיות של BigSis AI Backend.
מבטיח הפרדה מדויקת בין 3 רמות הסיכון (none / medium / high) ושמירה מלאה על חוזה 7 השדות לאנדרואיד.
"""

from app.filters import (
    detect_behavioral_red_flag,
    detect_medium_red_flag_category,
    is_innocent_object_photo_request,
)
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
