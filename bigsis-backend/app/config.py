"""
הגדרות סביבה, מפתחות API, שמות מודלים וקבועי מערכת עבור BigSis AI Backend.
ריכוז כל הקונפיגורציה בקובץ אחד מאפשר להחליף מודל או לכייל זמני Timeout דרך משתני סביבה בלי לשנות קוד.
"""

import os
from typing import List

# טעינת משתני סביבה מקובץ .env בפיתוח מקומי (ב-Render המשתנים נטענים ישירות מ-Environment Variables)
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

# פרטי גרסת השרת
APP_VERSION = "3.0.0"
APP_TITLE = "BigSis AI Backend"
APP_DESCRIPTION = (
    "Stateless AI backend for real-time online safety analysis, "
    "manual screenshot checks, and 105 evidence reports."
)

# מפתח OpenAI (נשמר אך ורק במשתנה סביבה, לעולם לא בקוד)
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()

# רשימת מודלים בסדר עדיפות (Failover) — ניתנת לעדכון גם דרך משתנה הסביבה OPENAI_MODELS
_raw_models = os.environ.get("OPENAI_MODELS", "gpt-4o-mini")
OPENAI_MODELS: List[str] = [m.strip() for m in _raw_models.split(",") if m.strip()] or ["gpt-4o-mini"]

# מגבלות זמן (Timeouts) בשניות — מרווח נשימה סביר שלא חותך קריאות תקינות בזמן עומס רגעי
REQUEST_TIMEOUT_SECONDS = float(os.environ.get("REQUEST_TIMEOUT_SECONDS", "8.0"))
IMAGE_TIMEOUT_SECONDS = float(os.environ.get("IMAGE_TIMEOUT_SECONDS", "15.0"))
REPORT_TIMEOUT_SECONDS = float(os.environ.get("REPORT_TIMEOUT_SECONDS", "12.0"))
SUMMARY_TIMEOUT_SECONDS = float(os.environ.get("SUMMARY_TIMEOUT_SECONDS", "6.0"))

# מגבלת גודל תמונה בהעלאה ידנית: 8MB להגנה על זיכרון השרת (RAM)
MAX_IMAGE_BYTES = 8 * 1024 * 1024

# תגובות גיבוי רגועות להשלמה במקרה שהמודל החזיר פחות מ-3 תגובות מוצעות
DEFAULT_SAFE_REPLIES: List[str] = [
    "אני מעדיפה להמשיך לדבר כאן ובנושא אחר.",
    "פחות מרגישה בנוח עם הכיוון הזה, נשארת כאן.",
    "אני צריכה לזוז עכשיו, נדבר.",
]

# צעדי גיבוי להשלמה בדוח 105 כדי שתמיד יחזרו 3 צעדים פרקטיים נפרדים
DEFAULT_REPORT_STEPS: List[str] = [
    "צלמי מסך של פרופיל השולח (כולל שם משתמש או קישור) לפני חסימה.",
    "אל תמחקי את ההתכתבות המקורית עד להשלמת הדיווח.",
    "פני למוקד 105 (בטלפון 105 או באתר) או שתפי את הדוח עם הורה או מבוגר אחראי.",
]