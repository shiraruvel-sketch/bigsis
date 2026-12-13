"""
סכמות קלט ופלט (Pydantic Models) עבור BigSis AI Backend.
מיישמות את חוזה ה-API בן 7 השדות ומשמשות ישירות גם עבור Structured Outputs מול OpenAI.
"""

from typing import List, Literal, Optional
from pydantic import BaseModel, Field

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
        description="כותרת קצרה, רגועה ועניינית (2-4 מילים) לבועה הצפה; מחרוזת ריקה אם אין סיכון.",
    )
    xray_explanation: str = Field(
        ...,
        description="הסבר קצר, רגוע ולא שיפוטי בגובה העיניים (עד 2 משפטים); מחרוזת ריקה אם אין סיכון.",
    )
    detected_patterns: List[str] = Field(
        ...,
        description="רשימת דפוסי הסיכון שזוהו (1-3 פריטים); רשימה ריקה אם אין סיכון.",
    )
    suggested_replies: List[str] = Field(
        ...,
        description="בדיוק 3 תגובות קצרות וטבעיות להצבת גבול/יציאה; רשימה ריקה אם אין סיכון.",
    )
    suggest_documentation: bool = Field(
        ...,
        description="האם להציע למשתמשת לתעד את ההתכתבות (למשל ברמת סיכון גבוהה).",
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
        ...,
        min_length=1,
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