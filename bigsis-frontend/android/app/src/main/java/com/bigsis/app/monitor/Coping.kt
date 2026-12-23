package com.bigsis.app.monitor

/**
 * "How to handle it" tips and per-app blocking steps for the bubble card.
 * Same table as src/components/coping.js and BLOCK_STEPS in src/services/platforms.js.
 */
object Coping {
    private val rules: List<Pair<Regex, List<String>>> = listOf(
        Regex("סוד|בידוד|להסתיר|למחוק") to listOf(
            "סוד שמישהו מבקש ממך לשמור מהמבוגרים שלך הוא סימן אזהרה — מותר לך לספר.",
            "לא צריך למחוק כלום. עדיף לשמור את השיחה (צילום מסך או תיעוד) לפני שמחליטים מה לעשות.",
        ),
        Regex("פלטפורמה|לעבור|טלגרם|סנאפ") to listOf(
            "אין שום סיבה לעבור לאפליקציה אחרת. אפשר להישאר כאן, או לסיים את השיחה.",
        ),
        Regex("מפגש|להיפגש|פגישה") to listOf(
            "לא נפגשים לבד עם מי שהכרת ברשת. אם בכל זאת — רק במקום ציבורי ועם מבוגר שיודע.",
            "ספרי למישהו שאת סומכת עליו על ההזמנה, עוד לפני שאת עונה.",
        ),
        Regex("תמונ|פרטים|מיקום|כתובת|בית ספר") to listOf(
            "לא שולחים תמונות אישיות, מיקום, כתובת או שם בית ספר למי שלא מכירים באמת.",
            "תמונה שנשלחה כבר לא בשליטה שלך — גם אם מבטיחים למחוק.",
        ),
        Regex("אהבה|החמאה|מחמא") to listOf(
            "הרבה מחמאות בזמן קצר יכולות להיות דרך לבנות אמון מהר מדי. שווה להאט ולשים לב למה הוא מבקש אחר כך.",
        ),
        Regex("גבולות|לחץ רגשי|אשמה|לבד") to listOf(
            "\"לא\" הוא תשובה מלאה. לא צריך להסביר או להתנצל.",
            "אם אחרי סירוב הוא נעלב או לוחץ — זה בדיוק הרגע לעצור את השיחה.",
        ),
        Regex("זהות|גיל|סתיר") to listOf(
            "כשהפרטים שלו משתנים (גיל, עיר, בית ספר) — יכול להיות שהוא לא מי שהוא אומר. אל תמסרי עלייך עוד פרטים.",
        ),
        Regex("איומ|סחיט|השפל|אלימות|ביוש|בריונ") to listOf(
            "את לא אשמה. לא עונים לאיום ולא שולחים שום דבר נוסף.",
            "שמרי צילומי מסך ופני למוקד 105 או למבוגר שאת סומכת עליו — הם יודעים לעזור במצבים כאלה.",
        ),
    )

    private val generic = listOf(
        "מותר לך לעצור את השיחה בכל רגע, בלי להסביר.",
        "אם משהו מרגיש לא נכון — סמכי על התחושה שלך ודברי עם מישהו שאת סומכת עליו.",
    )
    private const val HIGH_EXTRA = "במצב כזה כדאי לתעד את השיחה ולפנות לגורם מוסמך (מוקד 105) — זה דיסקרטי ומכבד."

    fun tipsFor(patterns: List<String>, level: String, max: Int = 3): List<String> {
        val text = patterns.joinToString(" | ")
        val tips = mutableListOf<String>()
        rules.forEach { (re, list) -> if (re.containsMatchIn(text)) list.forEach { if (it !in tips) tips += it } }
        generic.forEach { if (tips.size < 2 && it !in tips) tips += it }
        return if (level == "high") tips.take(max - 1) + HIGH_EXTRA else tips.take(max)
    }

    private val blockSteps = mapOf(
        "whatsapp" to "בצ׳אט: לחיצה על השם למעלה ← גלילה למטה ← ״חסימה״",
        "instagram" to "בצ׳אט: לחיצה על השם למעלה ← ״חסימה״",
        "tiktok" to "בפרופיל שלו: ⋯ למעלה ← ״חסימה״",
        "snapchat" to "לחיצה ארוכה על השם ← ״ניהול חברות״ ← ״חסימה״",
        "telegram" to "בצ׳אט: ⋮ למעלה ← ״חסימת משתמש״",
        "discord" to "בפרופיל שלו: ⋯ ← ״חסימה״",
        "roblox" to "בפרופיל שלו: ⋯ ← ״חסימת משתמש״",
        "x" to "בפרופיל שלו: ⋯ ← ״חסימה״",
        "messenger" to "בצ׳אט: לחיצה על השם ← ״חסימה״",
    )

    fun blockSteps(platform: ChatPlatform?): String =
        blockSteps[platform?.key] ?: "בצ׳אט: לחיצה על השם למעלה ← ״חסימה״"

    const val BLOCK_NOTE = "אחרי חסימה הוא לא יוכל לשלוח לך הודעות. כדאי לתעד (צילום מסך) לפני."
}
