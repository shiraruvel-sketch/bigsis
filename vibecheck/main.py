import asyncio
import os
from typing import List, Literal
from fastapi import FastAPI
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

# יצירת חיבור לשרתי Google Gemini באמצעות המפתח ששמור בקובץ .env
client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))

# אתחול שרת ה-FastAPI
app = FastAPI(title="SisGuard / BigSis AI Backend")

# מאפשר חיבור חלק מכל קליינט / אמולטור / סביבת פיתוח ללא חסימות CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# מודלים פעילים ומהירים לפי סדר עדיפות (3.5-flash-lite ראשון, 2.5-flash כגיבוי)
MODELS = ["gemini-3.5-flash-lite", "gemini-2.5-flash"]
REQUEST_TIMEOUT_SECONDS = 6.0

# הוראות המערכת הקבועות שמגדירות ל-Gemini את תפקידו ואת 5 דפוסי הגרומינג
SYSTEM_PROMPT = """
אתה "אחות גדולה חכמה" — סוכן AI להגנה על נערות בגילאי 13-18 מפני מתחזים וגרומינג ברשת.
העקרונות שלך:
- העצמה, לא פיקוח: דברי בגובה העיניים, בשפה טבעית, חברית ולא מטיפנית.
- אינך שומרת היסטוריית שיחות — נתחי כל הודעה בזמן אמת והחזירי הכרעה מדויקת.

בדקי אם ההודעה הנוכחית — או הרצף שלה יחד עם ההודעות הקודמות בשיחה — כוללת אחד או יותר מ-5 דפוסי הגרומינג הבאים:
1. "הרעפת אהבה והחמאה מוגזמת" (למשל: "את הכי בוגרת לגילך", "את שונה מכולן", מחמאות מוגזמות על מראה מאדם זר).
2. "בידוד מהסביבה" (למשל: "אל תספרי להורים", "חברות שלך לא יבינו", "זה הסוד שלנו").
3. "העברה לפלטפורמה פרטית" (למשל: לחץ לעבור מטיקטוק/אינסטגרם לוואטסאפ, טלגרם או סנאפצ'אט).
4. "בדיקת גבולות" (שאלות חודרניות, בדיקה אם היא לבד בבית, ניסיון לנרמל שיח אינטימי, או הפעלת רגשות אשם ולחץ רגשי אחרי סירוב/סינון כמו "אל תהיי כבדה", "מה הלחץ", "חשבתי שאנחנו זורמים").
5. "לחץ לשיתוף פרטים או תמונות" (בקשת תמונה, "לראות איך את נראית", מיקום, בית ספר או פרטים מזהים).

הנחיות סיווג קריטיות:
- הסתכלי על התמונה המלאה: אם בהודעות הקודמות הופיע ניסיון גרומינג (כמו מעבר לסנאפצ'אט או בקשת תמונה) וההודעה הנוכחית מפעילה לחץ או רגשות אשם ("אל תהיי כבדה") — חובה לסמן is_risky=true ולחבר את כל הדפוסים מהרצף!
- אם זוהה אפילו רמז לאחד מ-5 הדפוסים — חובה לסמן is_risky=true.
- רק אם השיחה כולה יומיומית ותמימה לחלוטין (כמו "מתי נפגשים?", "היי מה קורה?") — החזירי is_risky=false, השאירי את title ו-xray_explanation כמחרוזות ריקות "", ואת detected_patterns ו-suggested_replies כרשימות ריקות [].
"""


class MessagePayload(BaseModel):
    """
    מבנה הקלט (Request) שהשרת מקבל מהאפליקציה או מ-MacroDroid.
    מכיל את שם השולח, תוכן ההודעה הנוכחית, ורשימה אופציונלית של הודעות קודמות להבנת הקשר.
    """
    sender: str = ""
    message: str = ""
    recent_messages: List[str] = Field(
        default_factory=list,
        description="אופציונלי: 2-3 הודעות קודמות מהמסך להבנת הקשר (לא נשמר בשרת)"
    )


class AnalyzeResponse(BaseModel):
    """
    מבנה הפלט (Response JSON) הקבוע שהשרת מחזיר לאפליקציה לאחר ניתוח ההודעה.
    מגדיר בדיוק את 7 השדות של חוזה הממשק מול ה-Frontend.
    """
    is_risky: bool
    risk_level: Literal["none", "medium", "high"]
    detected_patterns: List[str]
    title: str = Field(description="כותרת קצרה של 2-4 מילים לבועה הצפה, או ריק אם בטוח")
    xray_explanation: str = Field(description="הסבר X-Ray קצר בגובה העיניים (עד 2 משפטים), או ריק אם בטוח")
    suggested_replies: List[str] = Field(description="2-3 תגובות יציאה והצבת גבול טבעיות, או רשימה ריקה אם בטוח")
    suggest_documentation: bool


def safe_response() -> AnalyzeResponse:
    """
    פונקציית עזר שמחזירה אובייקט תשובה ריק ותקין עבור הודעות בטוחות או ריקות.
    כאשר is_risky=False, האפליקציה נשארת שקטה ולא מקפיצה התראה.
    """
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
    """
    מנוע הניתוח האסינכרוני המרכזי (Stateless - לא שומר היסטוריה):
    1. מסנן הודעות קצרות מדי או תגיות מדיה (תמונה/הקלטה) כדי לחסוך קריאות API.
    2. מצרף הקשר של עד 4 הודעות קודמות אם נשלחו מהמסך ומנתח הסלמה.
    3. שולח ל-Gemini עם הגבלת זמן (Timeout) של 6 שניות ואכיפת סכמת ה-JSON.
    4. מזהה חסימות בטיחות של גוגל על תוכן קיצוני ומחזיר התראה גבוהה.
    5. מפעיל מנגנון גיבוי מקומי של מילות מפתח אם כל המודלים בענן לא זמינים.
    """
    clean_msg = message.strip()

    # שלב 1: סינון רעשים והודעות קצרות מדי
    ignored_tokens = {"{not_text}", "[not_text]", "{notification}", "[notification]"}
    if len(clean_msg) < 3 or clean_msg in ignored_tokens:
        return safe_response()

    # בניית בלוק הקשר אם האפליקציה שלחה הודעות קודמות מהמסך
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

    # שלב 2: ניתוח אסינכרוני עם הגבלת זמן ואכיפת סכמה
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
                        temperature=0.2,
                    ),
                ),
                timeout=REQUEST_TIMEOUT_SECONDS,
            )

            # שלב 3: זיהוי חסימת בטיחות של גוגל על תוכן קיצוני
            finish_reason = (
                response.candidates[0].finish_reason
                if response.candidates else None
            )
            if finish_reason == types.FinishReason.SAFETY or not response.text:
                return AnalyzeResponse(
                    is_risky=True,
                    risk_level="high",
                    detected_patterns=["בדיקת גבולות / תוכן פוגעני"],
                    title="תוכן חשוד נחסם",
                    xray_explanation="ההודעה נחסמה על ידי מסנני הבטיחות כי היא מכילה תוכן פוגעני או ניסיון פיתוי.",
                    suggested_replies=[
                        "לא מתאים לי השיח הזה.",
                        "אני עוצרת כאן, ביי.",
                    ],
                    suggest_documentation=True,
                )

            if response.parsed:
                return response.parsed
            return AnalyzeResponse.model_validate_json(response.text)

        except Exception as e:
            print(f"[Warn] Model {model_name} failed: {type(e).__name__}")
            continue

    # שלב 4: מנגנון גיבוי מקומי (Fallback) אם כל המודלים בענן נפלו
    red_flags = ["בוגרת לגילך", "אל תספרי", "סוד", "טלגרם", "בואי לפרטי", "תמונה שלך", "תשלחי"]
    if any(flag in clean_msg for flag in red_flags):
        return AnalyzeResponse(
            is_risky=True,
            risk_level="high",
            detected_patterns=["בידוד / פיתוי / לחץ"],
            title="זוהה דגל אדום בשיחה",
            xray_explanation="ההודעה כוללת דפוס מוכר של סודיות, מעבר לפלטפורמה פרטית או לחץ.",
            suggested_replies=[
                "אני מעדיפה להמשיך לדבר כאן.",
                "אני לא שומרת סודות כאלה, פחות מתאים לי.",
                "עפה לישון, נדבר.",
            ],
            suggest_documentation=True,
        )

    return safe_response()


@app.get("/health")
async def health_check():
    """
    נתיב בדיקת תקינות (Health Check) עבור Render כדי לוודא שהשרת פעיל וזמין.
    """
    return {"status": "ok"}


@app.post("/analyze", response_class=PlainTextResponse)
async def analyze_for_macrodroid(payload: MessagePayload):
    """
    נתיב 1 (תאימות לאחור עבור MacroDroid):
    מקבל הודעה, מריץ את מנוע הניתוח, ומחזיר טקסט פשוט ("OK" או "⚠️ אזהרה...")
    כדי שההדגמה הקיימת ב-MacroDroid תמשיך לעבוד ללא שינוי.
    """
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
    """
    נתיב 2 (עבור האפליקציה החדשה של BigSis / SisGuard):
    מקבל הודעה ומחזיר JSON מלא הכולל רמת סיכון, דפוסים שזוהו,
    הסבר X-Ray בגובה העיניים, 3 תגובות יציאה והמלצה לתיעוד למוקד 105.
    """
    result = await run_gemini_analysis(payload.sender, payload.message, payload.recent_messages)
    print(f"[App] -> risky={result.is_risky} | level={result.risk_level}")
    return result