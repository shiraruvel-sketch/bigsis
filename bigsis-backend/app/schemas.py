"""
סכמות קלט ופלט (Pydantic Models) עבור BigSis AI Backend.
מיישמות את חוזה ה-API בן 7 השדות ומשמשות ישירות גם עבור Structured Outputs מול OpenAI.
"""

from typing import Any, List, Literal, Optional
from pydantic import BaseModel, Field, model_validator

RiskLevel = Literal["none", "medium", "high"]


class MessagePayload(BaseModel):
    """קלט בקשת ניתוח הודעה בודדת (בזמן אמת או בבדיקה ידנית)."""

    sender: str = Field(
        default="לא צוין",
        description="כינוי או זיהוי שולח (או 'בדיקה ידנית'). לא נשמר בשרת ולא נשלח כ-PII למודל.",
    )
    message: str = Field(
        ...,
        description="תוכן ההודעה הנוכחית לניתוח.",
    )
    recent_messages: List[str] = Field(
        default_factory=list,
        description="2-3 הודעות קודמות מהשיחה לצורך הקשר וזיהוי הסלמה או סתירות בלבד.",
    )
    conversation_summary: Optional[str] = Field(
        default=None,
        description=(
            "תמצית פרופיל מקומית קצרה מהמכשיר (טענות עבר ודפוסים, ללא ציטוטים גולמיים) "
            "לזיהוי סתירות והסלמה הדרגתית בלבד. לא נשמרת בשרת."
        ),
    )


class AnalyzeResponse(BaseModel):
    """חוזה הפלט הקבוע בן 7 השדות — זהה עבור ניתוח טקסט, צילום מסך וגיבוי."""

    is_risky: bool = Field(
        ...,
        description="האם זוהה דפוס סיכון מובהק שמצדיק תשומת לב או התראה.",
    )
    risk_level: RiskLevel = Field(
        ...,
        description="רמת הסיכון: none (תקין), medium (לשים לב), high (סיכון גבוה).",
    )
    title: str = Field(
        ...,
        description="כותרת קצרה, ברורה ועניינית (2-4 מילים) לבועה הצפה; מחרוזת ריקה אם אין סיכון.",
    )
    xray_explanation: str = Field(
        ...,
        description=(
            "הסבר חם, מכבד ומותאם להודעה הנוכחית בלבד בגוף שני יחידה (3-4 משפטים גם ברמת medium וגם ברמת high). "
            "לעולם אל תכתבי 'ההודעה שלך כוללת' אלא 'ההודעה הזו כוללת' או 'ההודעה שנשלחה אלייך כוללת', ואל תמחזרי איומים ישנים מהיסטוריה. "
            "לאיומים, סחיטה או השפלה — הבהירי שמגיע לה יחס מכבד ושאף אחד לא אמור לדבר או לאיים עליה כך; "
            "לבקשות מעבר פלטפורמה, סודיות, החמאה או מפגש ללא שיח פוגעני — הסבירי ישירות למה הדפוס הזה דורש עצירה ומחשבה בלי משפטים קבועים שלא מתאימים לטקסט; "
            "מחרוזת ריקה אם אין סיכון."
        ),
    )
    detected_patterns: List[str] = Field(
        ...,
        description="רשימת דפוסי הסיכון שזוהו (1-3 פריטים); רשימה ריקה אם אין סיכון.",
    )
    suggested_replies: List[str] = Field(
        ...,
        description="בדיוק 3 תגובות קצרות וטבעיות המותאמות ישירות להודעה להצבת גבול/יציאה; רשימה ריקה אם אין סיכון.",
    )
    suggest_documentation: bool = Field(
        ...,
        description="האם להציע למשתמשת לתעד את ההתכתבות (תמיד true ברמת סיכון גבוהה).",
    )


class ReportRequest(BaseModel):
    """קלט להפקת דוח ראיות מסודר למוקד 105 או לשיתוף עם מבוגר אחראי."""

    sender: Optional[str] = Field(
        default="לא צוין",
        description="כינוי או שם פרופיל של הצד השני (אופציונלי).",
    )
    platform: Optional[str] = Field(
        default="לא צוינה",
        description="הפלטפורמה שבה התקיימה השיחה (למשל WhatsApp, Instagram, Telegram).",
    )
    messages: List[str] = Field(
        default_factory=list,
        description="רשימת ההודעות החשודות לתיעוד בדוח.",
    )
    detected_patterns: List[str] = Field(
        default_factory=list,
        description="דפוסי סיכון שכבר זוהו בניתוחים הקודמים (אופציונלי).",
    )
    notes: Optional[str] = Field(
        default=None,
        description="הערה נוספת של המשתמשת אם תרצה להוסיף הקשר (אופציונלי).",
    )

    @model_validator(mode="before")
    @classmethod
    def normalize_report_payload(cls, data: Any) -> Any:
        """מנרמל שמות שדות וטיפוסים מהאפליקציה כדי למנוע שגיאות 422."""
        if not isinstance(data, dict):
            return data

        payload = dict(data)

        raw_messages = payload.get("messages")
        if not raw_messages:
            for alias in ("quotes", "suspicious_messages", "evidence", "chat_messages", "message", "quote"):
                if payload.get(alias):
                    raw_messages = payload[alias]
                    break

        if isinstance(raw_messages, str):
            messages_list = [raw_messages.strip()] if raw_messages.strip() else []
        elif isinstance(raw_messages, list):
            messages_list = [str(m).strip() for m in raw_messages if str(m).strip()]
        else:
            messages_list = []

        if not messages_list:
            messages_list = ["תיעוד מתוך צילום מסך (ללא טקסט מוקלד)"]

        payload["messages"] = messages_list

        raw_patterns = payload.get("detected_patterns")
        if not raw_patterns:
            for alias in ("patterns", "tags", "risks"):
                if payload.get(alias):
                    raw_patterns = payload[alias]
                    break

        if isinstance(raw_patterns, str):
            payload["detected_patterns"] = [raw_patterns.strip()] if raw_patterns.strip() else []
        elif isinstance(raw_patterns, list):
            payload["detected_patterns"] = [str(p).strip() for p in raw_patterns if str(p).strip()]

        if not payload.get("sender"):
            payload["sender"] = "לא צוין"
        if not payload.get("platform"):
            payload["platform"] = "לא צוינה"

        return payload


class ReportAIOutput(BaseModel):
    """מבנה הפלט המובנה שמתקבל מ-OpenAI עבור דוח 105."""

    summary: str = Field(
        ...,
        description="סיכום ענייני, ברור ולא שיפוטי של האירוע.",
    )
    risk_assessment: str = Field(
        ...,
        description="הערכת הסיכון והדפוסים המרכזיים שעולים מההודעות.",
    )
    evidence_quotes: List[str] = Field(
        ...,
        description="ציטוטים מדויקים של ההודעות החשודות כפי שהתקבלו.",
    )
    recommended_next_steps: List[str] = Field(
        ...,
        description="בדיוק 3 צעדים פרקטיים מיידיים לשמירה על הביטחון ועל הראיות.",
    )


class ReportResponse(ReportAIOutput):
    """התשובה המלאה שחוזרת מהשרת בנתיב POST /generate-report."""

    generated_at: str = Field(
        ...,
        description="חותמת זמן (UTC ISO-8601) של הפקת הדוח.",
    )
    platform: str = Field(
        ...,
        description="הפלטפורמה שצוינה בבקשה.",
    )
    hotline_number: str = Field(
        default="105",
        description="מספר מוקד 105 — המטה הלאומי להגנה על ילדים ברשת.",
    )


class HealthResponse(BaseModel):
    """תשובת בדיקת תקינות השרת בנתיב GET /health."""

    status: str
    version: str
    ai_provider: str
    ai_configured: bool
    models: List[str]


class SummaryUpdateRequest(BaseModel):
    """קלט לעדכון תמצית פרופיל מקומית (Sandbox במכשיר בלבד — ללא שמירה בשרת)."""

    current_summary: Optional[str] = Field(
        default="",
        description="התמצית המקומית הקודמת שנשמרה במכשיר עבור השיחה (אופציונלי).",
    )
    claimed_facts: List[str] = Field(
        default_factory=list,
        description="רשימת עובדות/טענות קצרות שנאספו קודם על השולח (עד 6 פריטים).",
    )
    message: str = Field(
        ...,
        description="ההודעה החדשה שהתקבלה בשיחה (לעיבוד רגעי בלבד; לעולם לא נשמרת).",
    )
    detected_patterns: List[str] = Field(
        default_factory=list,
        description="דפוסי סיכון שזוהו בהודעה זו (אם היו).",
    )
    risk_level: RiskLevel = Field(
        default="none",
        description="רמת הסיכון שזוהתה בהודעה זו.",
    )


class SummaryUpdateResponse(BaseModel):
    """פלט תמצית פרופיל קצרה, עובדתית ונטולת ציטוטים גולמיים לשמירה מקומית במכשיר."""

    updated: bool = Field(
        ...,
        description="האם נוספו פרטים, דפוסים או סתירה חדשים לעומת התמצית הקודמת.",
    )
    conversation_summary: str = Field(
        ...,
        description="תמצית קצרה ועובדתית של הצד השני בשיחה (1-2 משפטים, עד 280 תווים, ללא ציטוטים גולמיים או פרטים מזהים).",
    )
    claimed_facts: List[str] = Field(
        default_factory=list,
        description="רשימה תמציתית של עד 6 טענות/עובדות מוצהרות של הצד השני (למשל 'טוען שהוא בן 15').",
    )
    contradiction_detected: bool = Field(
        default=False,
        description="האם ההודעה החדשה סותרת טענה קודמת שמופיעה בתמצית.",
    )
    contradiction_note: str = Field(
        default="",
        description="תיאור קצר של הסתירה אם זוהתה (למשל 'טען קודם שהוא בן 15, וכעת מציין נהיגה ומכללה'); אחרת מחרוזת ריקה.",
    )
