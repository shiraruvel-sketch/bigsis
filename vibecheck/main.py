import asyncio
import os
from datetime import datetime
from typing import List, Literal
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from google import genai
from google.genai import types

# טעינת משתני סביבה מקובץ .env (כדי לא לחשוף את מפתח ה-API בקוד)
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

# יצירת חיבור לשרתי Google Gemini באמצעות המפתח ששמור במשתני הסביבה
client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))

# אתחול שרת ה-FastAPI
app = FastAPI(title="SisGuard / BigSis AI Backend")

# מאפשר חיבור חלק מכל קליינט / אפליקציית אנדרואיד / סביבת פיתוח ללא חסימות CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# מודלים פעילים ומהירים לפי סדר עדיפות
MODELS = ["gemini-3.5-flash-lite", "gemini-2.5-flash"]
REQUEST_TIMEOUT_SECONDS = 6.0
IMAGE_TIMEOUT_SECONDS = 12.0

# הוראות המערכת לניתוח הודעות בזמן אמת (כולל זיהוי הטרדות וסינון התראות שווא)
SYSTEM_PROMPT = """
אתה "אחות גדולה חכמה" — סוכן AI להגנה על נערות בגילאי 13-18 מפני מתחזים, פיתוי, גרומינג והטרדה ברשת.
העקרונות שלך:
- העצמה, לא פיקוח: דברי בגובה העיניים, בשפה טבעית, חברית ולא מטיפנית.
- אינך שומרת היסטוריית שיחות — נתחי כל הודעה או צילום מסך בזמן אמת והחזירי הכרעה מדויקת.

בדקי אם ההודעה הנוכחית — או רצף ההודעות בצילום המסך / בשיחה — כוללת אחד או יותר מ-6 דפוסי הסיכון הבאים:
1. "הרעפת אהבה והחמאה מוגזמת" (למשל: "את הכי בוגרת לגילך", "את שונה מכולן", מחמאות מוגזמות על מראה מאדם זר).
2. "בידוד מהסביבה" (למשל: "אל תספרי להורים", "חברות שלך לא יבינו", "זה הסוד שלנו").
3. "העברה לפלטפורמה פרטית" (למשל: לחץ לעבור מטיקטוק/אינסטגרם לוואטסאפ, טלגרם או סנאפצ'אט כדי להסתיר את השיחה).
4. "בדיקת גבולות" (שאלות חודרניות, בדיקה אם היא לבד בבית, ניסיון לנרמל שיח אינטימי, או הפעלת רגשות אשם ולחץ רגשי אחרי סירוב כמו "אל תהיי כבדה", "מה הלחץ", "חשבתי שאנחנו זורמים").
5. "לחץ לשיתוף פרטים או תמונות" (בקשת תמונה אישית, "לראות איך את נראית", מיקום, בית ספר או פרטים מזהים).
6. "אלימות מילולית, הטרדה בוטה או השפלה" (כינויי גנאי קשים, קללות מבזות, איומים או דיבור משפיל). אם ההודעה כוללת תקיפה מילולית או השפלה בוטה — סמני is_risky=true ברמת סיכון high, גם אם זו מילה בודדת.

הבחנה קריטית למניעת התראות שווא (False Positives):
- אל תסמני הודעה כמסוכנת רק בגלל מילה בודדת מתוך שיחה חברית תמימה!
- משפטים יומיומיים בין חברות או בני משפחה (כמו "אל תספרי לאמא שקניתי חולצה", "תשלחי לי תמונה של השמלה", "בואי לוואטסאפ רגע", "מתי נפגשים?") הם בטוחים לחלוטין (`is_risky=false`).
- סמני `is_risky=true` רק כאשר מזוהה כוונה מניפולטיבית, לחץ רגשי, סודיות מאיימת, ניסיון הרחקה ממבוגרים/חברים, תקיפה מילולית בוטה או פנייה חשודה מאדם זר/מבוגר.

הנחיות לבניית הפלט כאשר is_risky=true:
- `title`: כותרת קצרה של 2-4 מילים לבועה הצפה (למשל: "לחץ לשמור על סוד", "ניסיון מעבר לפרטי", "דיבור פוגעני ומשפיל").
- `xray_explanation`: הסבר X-Ray ברור, תקין תחבירית ובגובה העיניים (עד 2 משפטים) שמאיר את הטקטיקה או הפגיעה שנעשה בה שימוש.
- `suggested_replies`: החזירי תמיד בדיוק 3 תגובות טבעיות בעברית שמתאימות לנערה, לפי 3 סגנונות:
  1. תגובה קלילה שמעבירה נושא בלי עימות.
  2. הצבת גבול ברורה ואסרטיבית.
  3. תגובת יציאה וסיום שיחה.
- כאשר השיחה בטוחה (`is_risky=false`): החזירי `risk_level="none"`, מחרוזות ריקות `""` עבור `title` ו-`xray_explanation`, ורשימות ריקות `[]` עבור `detected_patterns` ו-`suggested_replies`.
"""

# הוראות מערכת להפקת דוח ראיות רשמי למוקד 105 / הורים
REPORT_SYSTEM_PROMPT = """
אתה מומחה לתיעוד וניתוח אירועי פגיעה ברשת עבור נערות (גילאי 13-18), המסייע להכין דוח ראיות מסודר ומדויק לפנייה למוקד 105 (המטה הלאומי להגנה על ילדים ברשת) או לשיתוף עם הורה/מבוגר אחראי.
הנחיות:
- נסחי סיכום ענייני, ברור, מכבד ולא שיפוטי.
- צייני במפורש אילו דפוסי סיכון עולים מתוך ההודעות (למשל: בידוד מסביבה, העברה לפלטפורמה מוצפנת, לחץ לשליחת תמונות, בדיקת גבולות, אלימות מילולית).
- שמרי על ציטוט מדויק של ההודעות החשודות כפי שהתקבלו, כדי שיוכלו לשמש כראיה.
- הציעי 3 צעדים פרקטיים מיידיים לשמירה על הביטחון ועל הראיות הדיגיטליות.
"""


class MessagePayload(BaseModel):
    """מבנה הקלט לניתוח הודעה בזמן אמת."""
    sender: str = ""
    message: str = ""
    recent_messages: List[str] = Field(
        default_factory=list,
        description="אופציונלי: 2-4 הודעות קודמות מהמסך להבנת הקשר (לא נשמר בשרת)"
    )


class AnalyzeResponse(BaseModel):
    """מבנה הפלט הקבוע לניתוח הודעה או צילום מסך."""
    is_risky: bool
    risk_level: Literal["none", "medium", "high"]
    detected_patterns: List[str]
    title: str = Field(description="כותרת קצרה של 2-4 מילים לבועה הצפה, או ריק אם בטוח")
    xray_explanation: str = Field(description="הסבר X-Ray קצר בגובה העיניים (עד 2 משפטים), או ריק אם בטוח")
    suggested_replies: List[str] = Field(description="3 תגובות יציאה והצבת גבול טבעיות, או רשימה ריקה אם בטוח")
    suggest_documentation: bool


class ReportPayload(BaseModel):
    """מבנה הקלט להפקת דוח ראיות למוקד 105 (Stateless - נשלח מהמכשיר בעת הצורך)."""
    sender: str = Field(..., description="שם או כינוי השולח כפי שמופיע באפליקציה")
    platform: str = Field(default="לא צוינה פלטפורמה", description="למשל: WhatsApp, Instagram, Telegram, Snapchat")
    suspicious_messages: List[str] = Field(..., description="רשימת ההודעות החשודות שנאספו על המכשיר")
    detected_patterns: List[str] = Field(default_factory=list, description="דפוסי סיכון שכבר זוהו בשיחה")


class ReportResponse(BaseModel):
    """מבנה הפלט של דוח הראיות המוכן להעתקה או שיתוף."""
    report_title: str
    risk_summary: str
    formatted_report: str = Field(description="טקסט הדוח המלא, מסודר ומוכן להעתקה ושליחה למוקד 105 או להורים")
    recommended_next_steps: List[str]


def safe_response() -> AnalyzeResponse:
    return AnalyzeResponse(
        is_risky=False,
        risk_level="none",
        detected_patterns=[],
        title="",
        xray_explanation="",
        suggested_replies=[],
        suggest_documentation=False,
    )


async def run_gemini_analysis(
    sender: str,
    message: str,
    recent_messages: List[str] | None = None
) -> AnalyzeResponse:
    clean_msg = message.strip()

    ignored_tokens = {"{not_text}", "[not_text]", "{notification}", "[notification]"}
    if len(clean_msg) < 3 or clean_msg in ignored_tokens:
        return safe_response()

    context_block = ""
    if recent_messages:
        trimmed_context = [m.strip() for m in recent_messages[-4:] if m.strip()]
        if trimmed_context:
            context_block = (
                "רצף הודעות קודמות מאותו שולח (נתחי את ההסלמה יחד עם ההודעה הנוכחית!):\n"
                + "\n".join(f"- {m}" for m in trimmed_context)
                + "\n\n"
            )

    full_prompt = f"{context_block}שולח: {sender.strip()}\nהודעה נוכחית לניתוח: {clean_msg}"

    for model_name in MODELS:
        try:
            response = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=model_name,
                    contents=full_prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=SYSTEM_PROMPT,
                        response_mime_type="application/json",
                        response_schema=AnalyzeResponse,
                        temperature=0.1,
                        safety_settings=[
                            types.SafetySetting(
                                category=types.HarmCategory.HARM_CATEGORY_HARASSMENT,
                                threshold=types.HarmBlockThreshold.BLOCK_NONE,
                            ),
                        ],
                    ),
                ),
                timeout=REQUEST_TIMEOUT_SECONDS,
            )

            finish_reason = (
                response.candidates[0].finish_reason
                if response.candidates else None
            )
            if finish_reason == types.FinishReason.SAFETY or not response.text:
                print(f"[Gemini Safety Block] Triggered by {model_name}")
                return AnalyzeResponse(
                    is_risky=True,
                    risk_level="high",
                    detected_patterns=["בדיקת גבולות / תוכן פוגעני"],
                    title="תוכן חשוד נחסם",
                    xray_explanation="ההודעה נחסמה על ידי מסנני הבטיחות כי היא מכילה תוכן פוגעני או ניסיון פיתוי.",
                    suggested_replies=[
                        "לא מתאים לי השיח הזה.",
                        "אני מבקשת להפסיק לשלוח הודעות כאלה.",
                        "אני עוצרת כאן, ביי.",
                    ],
                    suggest_documentation=True,
                )

            print(f"[Gemini Live] Answered by {model_name}")
            if response.parsed:
                return response.parsed
            return AnalyzeResponse.model_validate_json(response.text)

        except Exception as e:
            print(f"[Warn] Model {model_name} failed: {type(e).__name__}")
            continue

    # מנגנון גיבוי מקומי (Fallback) למקרה שכל המודלים בענן לא זמינים
    print("[Fallback] Using local keyword check")
    red_flags = [
        "בוגרת לגילך", "אל תספרי", "אל תגידי", "סוד", "אף אחד לא ידע",
        "טלגרם", "סנאפצ'אט", "בואי לפרטי", "תמונה שלך", "תשלחי לי תמונה",
        "שלחי תמונה", "לבד בבית", "תמחקי", "אל תהיי כבדה", "מה הלחץ"
    ]
    if any(flag in clean_msg for flag in red_flags):
        return AnalyzeResponse(
            is_risky=True,
            risk_level="high",
            detected_patterns=["בידוד / פיתוי / לחץ"],
            title="זוהה דגל אדום בשיחה",
            xray_explanation="ההודעה כוללת דפוס מוכר של סודיות, מעבר לפלטפורמה פרטית או לחץ רגשי.",
            suggested_replies=[
                "אני מעדיפה להמשיך לדבר כאן.",
                "אני לא שומרת סודות כאלה, פחות מתאים לי.",
                "עפה לישון, נדבר.",
            ],
            suggest_documentation=True,
        )

    return safe_response()


async def run_gemini_image_analysis(image_bytes: bytes, mime_type: str) -> AnalyzeResponse:
    """מנתח צילום מסך של צ'אט בזיכרון בלבד (Stateless) ומחזיר את אותה סכמת JSON."""
    image_part = types.Part.from_bytes(data=image_bytes, mime_type=mime_type)
    prompt = (
        "זהו צילום מסך של התכתבות שהמשתמשת העלתה לבדיקה ידנית. "
        "קראי את ההודעות הנכנסות בצילום המסך (בעיקר מצד השולח השני) ובדקי אם קיימים בהן דפוסי גרומינג, מניפולציה, בידוד, לחץ או הטרדה."
    )

    for model_name in MODELS:
        try:
            response = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=model_name,
                    contents=[image_part, prompt],
                    config=types.GenerateContentConfig(
                        system_instruction=SYSTEM_PROMPT,
                        response_mime_type="application/json",
                        response_schema=AnalyzeResponse,
                        temperature=0.1,
                        safety_settings=[
                            types.SafetySetting(
                                category=types.HarmCategory.HARM_CATEGORY_HARASSMENT,
                                threshold=types.HarmBlockThreshold.BLOCK_NONE,
                            ),
                        ],
                    ),
                ),
                timeout=IMAGE_TIMEOUT_SECONDS,
            )

            finish_reason = (
                response.candidates[0].finish_reason
                if response.candidates else None
            )
            if finish_reason == types.FinishReason.SAFETY or not response.text:
                print(f"[Gemini Image Safety Block] Triggered by {model_name}")
                return AnalyzeResponse(
                    is_risky=True,
                    risk_level="high",
                    detected_patterns=["בדיקת גבולות / תוכן פוגעני"],
                    title="תוכן חשוד נחסם",
                    xray_explanation="צילום המסך נחסם על ידי מסנני הבטיחות כי הוא מכיל תוכן פוגעני או ניסיון פיתוי.",
                    suggested_replies=[
                        "לא מתאים לי השיח הזה.",
                        "אני מבקשת להפסיק לשלוח הודעות כאלה.",
                        "אני עוצרת כאן, ביי.",
                    ],
                    suggest_documentation=True,
                )

            print(f"[Gemini Live Image] Answered by {model_name}")
            if response.parsed:
                return response.parsed
            return AnalyzeResponse.model_validate_json(response.text)

        except Exception as e:
            print(f"[Warn] Image analysis failed on {model_name}: {type(e).__name__}")
            continue

    return safe_response()


async def generate_105_report(payload: ReportPayload) -> ReportResponse:
    """מפיק דוח תיעוד מובנה למוקד 105 / הורים ללא שמירת מידע בשרת."""
    today_str = datetime.now().strftime("%d/%m/%Y")
    clean_messages = [m.strip() for m in payload.suspicious_messages if m.strip()]
    if not clean_messages:
        clean_messages = ["(לא צורף תוכן הודעות)"]

    patterns_str = ", ".join(payload.detected_patterns) if payload.detected_patterns else "זיהוי אוטומטי מתוך תוכן ההודעות"
    prompt = (
        f"תאריך הפקת הדוח: {today_str}\n"
        f"פלטפורמה: {payload.platform}\n"
        f"שם/כינוי השולח: {payload.sender}\n"
        f"דפוסי סיכון שזוהו: {patterns_str}\n"
        f"הודעות חשודות שתועדו:\n"
        + "\n".join(f"{i+1}. \"{msg}\"" for i, msg in enumerate(clean_messages))
    )

    for model_name in MODELS:
        try:
            response = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=REPORT_SYSTEM_PROMPT,
                        response_mime_type="application/json",
                        response_schema=ReportResponse,
                        temperature=0.1,
                    ),
                ),
                timeout=8.0,
            )
            print(f"[Gemini Live Report] Generated by {model_name}")
            if response.parsed:
                return response.parsed
            if response.text:
                return ReportResponse.model_validate_json(response.text)
        except Exception as e:
            print(f"[Warn] Report generation failed on {model_name}: {type(e).__name__}")
            continue

    # גיבוי מקומי מובנה להפקת דוח גם אם ה-API לא זמין
    quotes_block = "\n".join(f"• \"{msg}\"" for msg in clean_messages)
    fallback_text = (
        f"דוח תיעוד אירוע חשוד ברשת (הופק באמצעות BigSis)\n"
        f"תאריך: {today_str}\n"
        f"פלטפורמה: {payload.platform}\n"
        f"פרטי הפונה/השולח: {payload.sender}\n"
        f"דפוסים שזוהו: {patterns_str}\n\n"
        f"ציטוט ההודעות החשודות:\n{quotes_block}\n\n"
        f"הערת פרטיות: הדוח הופק בזמן אמת לבקשת המשתמשת; תוכן השיחה אינו נשמר בשרתי המערכת."
    )
    return ReportResponse(
        report_title="דוח תיעוד אירוע חשוד — מוכן לפנייה למוקד 105",
        risk_summary=f"תועדו {len(clean_messages)} הודעות חשודות מאת {payload.sender} בפלטפורמת {payload.platform}.",
        formatted_report=fallback_text,
        recommended_next_steps=[
            "צלמי מסך של פרופיל השולח (כולל שם משתמש/קישור) לפני חסימה.",
            "אל תמחקי את ההתכתבות המקורית עד להשלמת הדיווח.",
            "פני למוקד 105 (בטלפון 105 או באתר) או שתפי את הדוח עם הורה/מבוגר אחראי.",
        ],
    )


@app.get("/health")
async def health_check():
    return {"status": "ok"}


@app.post("/analyze", response_class=PlainTextResponse)
async def analyze_for_macrodroid(payload: MessagePayload):
    result = await run_gemini_analysis(payload.sender, payload.message, payload.recent_messages)
    if not result.is_risky:
        print("[MacroDroid] -> safe")
        return "OK"
    reply_tip = f" (תגובה מוצעת: {result.suggested_replies[0]})" if result.suggested_replies else ""
    alert = f"⚠️ אזהרה: {result.xray_explanation}{reply_tip}"
    print(f"[MacroDroid] -> risky ({result.risk_level})")
    return alert


@app.post("/analyze-app", response_model=AnalyzeResponse)
async def analyze_for_app(payload: MessagePayload):
    result = await run_gemini_analysis(payload.sender, payload.message, payload.recent_messages)
    print(f"[App] -> risky={result.is_risky} | level={result.risk_level}")
    return result


@app.post("/analyze-image", response_model=AnalyzeResponse)
async def analyze_screenshot(file: UploadFile = File(...)):
    """נתיב בדיקה ידנית באמצעות העלאת צילום מסך (ללא שמירת הקובץ בשרת)."""
    allowed_types = {"image/jpeg", "image/png", "image/webp", "image/jpg"}
    content_type = file.content_type or "image/jpeg"
    if content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="נתמכים רק קובצי תמונה מסוג PNG, JPEG או WEBP.")

    image_bytes = await file.read()
    if len(image_bytes) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="גודל התמונה חורג מ-8MB.")

    result = await run_gemini_image_analysis(image_bytes, content_type)
    print(f"[App Image] -> risky={result.is_risky} | level={result.risk_level}")
    return result


@app.post("/generate-report", response_model=ReportResponse)
async def create_evidence_report(payload: ReportPayload):
    report = await generate_105_report(payload)
    print(f"[Report] -> generated for sender='{payload.sender}'")
    return report