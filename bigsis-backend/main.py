"""
נקודת הכניסה הראשית של BigSis AI Backend (FastAPI).
קובץ רזה שמחבר את הגדרות ה-CORS ואת נתיבי ה-API אל שכבת השירות בתיקיית app/.
"""

import logging

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.ai_service import (
    analyze_image_bytes,
    analyze_text_message,
    generate_105_report,
    is_ai_configured,
    update_conversation_summary,
)
from app.config import (
    APP_DESCRIPTION,
    APP_TITLE,
    APP_VERSION,
    MAX_IMAGE_BYTES,
    OPENAI_MODELS,
)
from app.filters import detect_image_mime
from app.schemas import (
    AnalyzeResponse,
    HealthResponse,
    MessagePayload,
    ReportRequest,
    ReportResponse,
    SummaryUpdateRequest,
    SummaryUpdateResponse,
)

# הגדרת לוגים בסיסית לשרת (ללא תיעוד תוכן הודעות — Zero-PII)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)

app = FastAPI(
    title=APP_TITLE,
    description=APP_DESCRIPTION,
    version=APP_VERSION,
)

# מאפשר לאפליקציה (מובייל / Web) לפנות לשרת בלי חסימות דפדפן
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    """בדיקת זמינות בסיסית של השרת."""
    return {
        "service": APP_TITLE,
        "version": APP_VERSION,
        "status": "running",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """בדיקת תקינות עבור Render והאפליקציה (ללא חשיפת מפתחות API)."""
    return HealthResponse(
        status="ok",
        version=APP_VERSION,
        ai_provider="openai",
        ai_configured=is_ai_configured(),
        models=OPENAI_MODELS,
    )


@app.post("/analyze", response_model=AnalyzeResponse)
@app.post("/analyze-message", response_model=AnalyzeResponse, include_in_schema=False)
@app.post("/analyze-app", response_model=AnalyzeResponse, include_in_schema=False)
async def analyze_message(payload: MessagePayload) -> AnalyzeResponse:
    """
    מנתח הודעת צ'אט בזמן אמת (או בבדיקה ידנית) ומחזיר תשובה קבועה בת 7 שדות.
    תומך גם בנתיב /analyze-message לתאימות לאחור.
    """
    return await analyze_text_message(payload)


@app.post("/analyze-image", response_model=AnalyzeResponse)
async def analyze_image(file: UploadFile = File(...)) -> AnalyzeResponse:
    """
    מנתח צילום מסך שהועלה ידנית (PNG / JPEG / WEBP, עד 8MB).
    מאמת את סוג הקובץ לפי Magic Bytes לפני שליחה למודל.
    """
    image_bytes = await file.read(MAX_IMAGE_BYTES + 1)
    if not image_bytes:
        raise HTTPException(status_code=400, detail="הקובץ שהועלה ריק.")

    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="התמונה גדולה מדי. הגודל המרבי המותר הוא 8MB.",
        )

    mime_type = detect_image_mime(image_bytes, file.content_type, file.filename)
    if not mime_type:
        raise HTTPException(
            status_code=400,
            detail="פורמט קובץ לא נתמך. יש להעלות תמונה מסוג PNG, JPEG או WEBP.",
        )

    return await analyze_image_bytes(image_bytes, mime_type)


@app.post("/generate-report", response_model=ReportResponse)
async def generate_report(request: ReportRequest) -> ReportResponse:
    """מפיק דוח ראיות מסודר לפנייה למוקד 105 או לשיתוף עם מבוגר אחראי."""
    return await generate_105_report(request)


@app.post("/update-summary", response_model=SummaryUpdateResponse)
async def update_summary(request: SummaryUpdateRequest) -> SummaryUpdateResponse:
    """מעדכן תמצית פרופיל קצרה ולא-מזהה לשיחה לשמירה בארגז החול המקומי במכשיר בלבד (Stateless)."""
    return await update_conversation_summary(request)
