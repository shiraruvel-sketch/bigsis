package com.bigsis.app.monitor

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Generates an on-device RTL Hebrew A4 PDF report directly from one or more RiskAlerts
 * (newest first), branded strictly as "אחות גדולה חכמה" with the quoted message presented first
 * in every incident.
 */
object OverlayReportPdf {
    private const val PAGE_W = 595
    private const val PAGE_H = 842
    private const val PAD_X = 40f
    private const val PAD_TOP = 34f
    private const val FOOTER_H = 44f
    private const val CONTENT_W = (PAGE_W - 80)

    private val ink = Color.parseColor("#1E1B3A")
    private val body = Color.parseColor("#35304D")
    private val muted = Color.parseColor("#6B6584")
    private val line = Color.parseColor("#E7E2F3")
    private val soft = Color.parseColor("#F7F5FC")
    private val quoteBg = Color.parseColor("#F4F0FC")
    private val quoteBorder = Color.parseColor("#D9CEF5")
    private val brand = Color.parseColor("#4F3FA3")
    private val brandDark = Color.parseColor("#2E2468")
    private val highColor = Color.parseColor("#BE123C")
    private val highBg = Color.parseColor("#FFF1F3")
    private val medColor = Color.parseColor("#B45309")
    private val medBg = Color.parseColor("#FFFBEB")

    fun generateAndSave(ctx: Context, alert: RiskAlert): DeviceActions.SavedFile? =
        generateAndSave(ctx, listOf(alert))

    fun generateAndSave(ctx: Context, alerts: List<RiskAlert>): DeviceActions.SavedFile? {
        if (alerts.isEmpty()) return null
        val now = Date()
        val idFmt = SimpleDateFormat("yyyyMMdd-HHmm", Locale.US)
        val fileFmt = SimpleDateFormat("yyyy-MM-dd_HHmm", Locale.US)
        val reportId = idFmt.format(now)
        val filename = "report-${fileFmt.format(now)}.pdf"

        val ordered = alerts.sortedByDescending { it.at } // newest first
        val bytes = runCatching { buildPdfBytes(ordered, reportId, now) }.getOrNull() ?: return null
        return DeviceActions.saveFileDetailed(ctx, filename, bytes, "application/pdf")
    }

    private fun buildPdfBytes(orderedAlerts: List<RiskAlert>, reportId: String, generatedAt: Date): ByteArray {
        val pdf = PdfDocument()
        val primary = orderedAlerts.first()
        val topHigh = orderedAlerts.any { it.result.riskLevel == "high" }
        val topLevelLabel = if (topHigh) "סיכון גבוה" else "לשים לב"

        val dateFmt = SimpleDateFormat("dd.MM.yyyy", Locale.US)
        val timeFmt = SimpleDateFormat("HH:mm", Locale.US)
        val stampFmt = SimpleDateFormat("dd.MM.yyyy · HH:mm", Locale.US)
        val subjectName = primary.contactName.trim().ifEmpty { "לא צוין" }
        val platformsLabel = orderedAlerts.mapNotNull { it.platform?.label }.distinct().joinToString(" · ").ifEmpty { "לא צוינה" }

        val cursor = PageCursor(pdf, reportId)
        try {
            // Header — Hebrew branding only ("אחות גדולה חכמה")
            cursor.drawRtlText("דוח תיעוד אירוע · אחות גדולה חכמה", textPaint(19.5f, ink, bold = true))
            cursor.y += 4f
            cursor.drawRtlText("מסמך לתיעוד ולהעברה לגורם מוסמך (מוקד 105) או למבוגר אחראי", textPaint(10.5f, muted))
            cursor.y += 6f
            cursor.drawRtlText(
                "מספר דוח: $reportId  ·  תאריך הפקה: ${dateFmt.format(generatedAt)}  ·  שעה: ${timeFmt.format(generatedAt)}",
                textPaint(10f, body, bold = true),
            )
            cursor.y += 10f
            cursor.drawLine(ink, 1.5f)
            cursor.y += 14f

            // Subject details box
            cursor.drawSectionHeading("פרטי הפנייה")
            val subjectLines = mutableListOf(
                "שם / כינוי: $subjectName",
                "אפליקציה: $platformsLabel",
                "מספר אירועים: ${orderedAlerts.size}",
                "רמת סיכון כוללת: $topLevelLabel",
            )
            if (orderedAlerts.size == 1) {
                subjectLines.add("מועד ההתראה: ${stampFmt.format(Date(primary.at))}")
            }
            cursor.drawBox(soft, line, rightBarColor = null, lines = subjectLines, paint = textPaint(11f, ink))
            cursor.y += 16f

            // Incidents (newest first)
            orderedAlerts.forEachIndexed { idx, alert ->
                drawIncident(cursor, alert, idx + 1, stampFmt)
            }

            // Closing box — Hotline 105 & privacy notice
            cursor.drawBox(
                fillColor = soft,
                strokeColor = line,
                rightBarColor = null,
                lines = listOf(
                    "לפנייה לגורם מוסמך",
                    "מוקד 105 – המטה הלאומי להגנה על ילדים ברשת · טלפון: 105 · וואטסאפ: 052-1210105",
                    "הניתוח בדוח נעשה באופן אוטומטי ואינו קביעה משפטית. הדוח נשמר רק במכשיר שלך ולא נשלח לאף גורם באופן אוטומטי.",
                ),
                paint = textPaint(10f, body),
                firstLineBold = true,
            )

            cursor.finishCurrentPage()
            val out = ByteArrayOutputStream()
            pdf.writeTo(out)
            return out.toByteArray()
        } finally {
            pdf.close()
        }
    }

    private fun drawIncident(cursor: PageCursor, alert: RiskAlert, number: Int, stampFmt: SimpleDateFormat) {
        val high = alert.result.riskLevel == "high"
        val levelLabel = if (high) "סיכון גבוה" else "לשים לב"
        val accent = if (high) highColor else medColor
        val accentBg = if (high) highBg else medBg
        val titleText = alert.result.title.trim().ifEmpty { if (high) "הודעה חריגה" else "שווה לשים לב" }
        val quoteText = alert.quote.trim()
        val explanationText = alert.result.explanation.trim()
        val patterns = alert.result.patterns.filter { it.isNotBlank() }
        val copingTips = Coping.tipsFor(patterns, alert.result.riskLevel)
        val platformText = alert.platform?.label?.let { "  ·  $it" } ?: ""

        // Incident header bar (date / time / platform)
        cursor.ensureSpace(46f)
        val bannerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = accentBg; style = Paint.Style.FILL }
        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = line; style = Paint.Style.STROKE; strokeWidth = 1f }
        val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = accent; style = Paint.Style.FILL }
        val bannerRect = RectF(PAD_X, cursor.y, PAGE_W - PAD_X, cursor.y + 34f)
        cursor.canvas.drawRoundRect(bannerRect, 8f, 8f, bannerPaint)
        cursor.canvas.drawRoundRect(bannerRect, 8f, 8f, borderPaint)
        cursor.canvas.drawRect(PAGE_W - PAD_X - 4f, cursor.y, PAGE_W - PAD_X, cursor.y + 34f, barPaint)
        val headerSl = layoutRtl(
            "אירוע $number  ·  ${stampFmt.format(Date(alert.at))}$platformText",
            textPaint(11.5f, accent, bold = true),
            CONTENT_W - 24,
        )
        cursor.canvas.save()
        cursor.canvas.translate(PAD_X + 10f, cursor.y + (34f - headerSl.height) / 2f)
        headerSl.draw(cursor.canvas)
        cursor.canvas.restore()
        cursor.y += 44f

        // 1. Quoted message FIRST (prominent and clear)
        cursor.drawSectionHeading("1. ציטוט ההודעה")
        if (quoteText.isNotEmpty()) {
            cursor.drawBox(
                fillColor = quoteBg,
                strokeColor = quoteBorder,
                rightBarColor = brand,
                lines = listOf("״$quoteText״"),
                paint = textPaint(13f, ink, bold = true),
            )
        } else {
            cursor.drawRtlText(
                "ציטוט ההודעה אינו זמין עבור התראה זו. מומלץ לצרף צילום מסך.",
                textPaint(10.5f, muted),
            )
        }
        cursor.y += 14f

        // 2. Alert type & risk level
        cursor.drawSectionHeading("2. סוג ההתראה")
        cursor.drawRtlText("$titleText  ·  ● $levelLabel", textPaint(13f, ink, bold = true))
        cursor.y += 14f

        // 3. Why it was flagged
        cursor.drawSectionHeading("3. למה זה סומן")
        if (explanationText.isNotEmpty()) {
            cursor.drawRtlText(explanationText, textPaint(11.5f, body))
            cursor.y += 6f
        }
        if (patterns.isNotEmpty()) {
            cursor.drawRtlText("דפוסים שזוהו: ${patterns.joinToString(" · ")}", textPaint(10.5f, brandDark, bold = true))
        }
        cursor.y += 14f

        // 4. Coping tips
        cursor.drawSectionHeading("4. דרכי התמודדות")
        copingTips.forEach { tip ->
            cursor.drawRtlText("•  $tip", textPaint(11f, body))
            cursor.y += 4f
        }
        cursor.y += 16f
    }

    private fun textPaint(sp: Float, color: Int, bold: Boolean = false): TextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color = color
        textSize = sp
        typeface = Typeface.create(Typeface.SANS_SERIF, if (bold) Typeface.BOLD else Typeface.NORMAL)
    }

    private fun layoutRtl(text: String, paint: TextPaint, width: Int, lineMult: Float = 1.32f): StaticLayout =
        StaticLayout.Builder.obtain(text, 0, text.length, paint, width.coerceAtLeast(40))
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setTextDirection(TextDirectionHeuristics.RTL)
            .setLineSpacing(0f, lineMult)
            .setIncludePad(false)
            .build()

    private class PageCursor(
        private val pdf: PdfDocument,
        private val reportId: String,
    ) {
        var pageNum = 0
        lateinit var page: PdfDocument.Page
        lateinit var canvas: Canvas
        var y = PAD_TOP

        init {
            startNewPage()
        }

        private fun startNewPage() {
            pageNum++
            page = pdf.startPage(PdfDocument.PageInfo.Builder(PAGE_W, PAGE_H, pageNum).create())
            canvas = page.canvas
            canvas.drawColor(Color.WHITE)
            // Top accent stripe
            val topBar = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = brand; style = Paint.Style.FILL }
            canvas.drawRect(0f, 0f, PAGE_W.toFloat(), 7f, topBar)
            y = PAD_TOP
        }

        fun ensureSpace(neededHeight: Float) {
            if (y + neededHeight > PAGE_H - FOOTER_H && y > PAD_TOP + 10f) {
                finishCurrentPage()
                startNewPage()
            }
        }

        fun finishCurrentPage() {
            val footerTop = PAGE_H - FOOTER_H + 8f
            val sep = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = line; strokeWidth = 1f }
            canvas.drawLine(PAD_X, footerTop, PAGE_W - PAD_X, footerTop, sep)
            val footerSl = layoutRtl(
                "אחות גדולה חכמה · דוח $reportId · מסמך אישי וחסוי · עמוד $pageNum",
                textPaint(9.5f, muted),
                CONTENT_W,
            )
            canvas.save()
            canvas.translate(PAD_X, footerTop + 10f)
            footerSl.draw(canvas)
            canvas.restore()
            pdf.finishPage(page)
        }

        fun drawLine(color: Int, thickness: Float) {
            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; strokeWidth = thickness }
            canvas.drawLine(PAD_X, y, PAGE_W - PAD_X, y, p)
        }

        fun drawSectionHeading(title: String) {
            ensureSpace(24f)
            drawRtlText(title, textPaint(11.5f, brandDark, bold = true))
            y += 5f
        }

        fun drawRtlText(text: String, paint: TextPaint, padLeft: Float = 0f, padRight: Float = 0f) {
            val w = (CONTENT_W - padLeft - padRight).toInt().coerceAtLeast(40)
            val sl = layoutRtl(text, paint, w)
            ensureSpace(sl.height.toFloat() + 4f)
            canvas.save()
            canvas.translate(PAD_X + padLeft, y)
            sl.draw(canvas)
            canvas.restore()
            y += sl.height.toFloat()
        }

        fun drawBox(
            fillColor: Int,
            strokeColor: Int,
            rightBarColor: Int?,
            lines: List<String>,
            paint: TextPaint,
            firstLineBold: Boolean = false,
        ) {
            val innerPadX = 14f
            val innerPadY = 10f
            val barWidth = if (rightBarColor != null) 4f else 0f
            val textWidth = (CONTENT_W - innerPadX * 2 - barWidth).toInt().coerceAtLeast(40)
            val layouts = lines.mapIndexed { idx, lineText ->
                val p = if (idx == 0 && firstLineBold) textPaint(paint.textSize + 1f, ink, bold = true) else paint
                layoutRtl(lineText, p, textWidth)
            }
            val totalTextHeight = layouts.sumOf { it.height } + (layouts.size - 1).coerceAtLeast(0) * 5
            val boxHeight = totalTextHeight + innerPadY * 2

            ensureSpace(boxHeight + 4f)
            val rect = RectF(PAD_X, y, PAGE_W - PAD_X, y + boxHeight)
            val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fillColor; style = Paint.Style.FILL }
            val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = strokeColor; style = Paint.Style.STROKE; strokeWidth = 1f }
            canvas.drawRoundRect(rect, 9f, 9f, fill)
            canvas.drawRoundRect(rect, 9f, 9f, stroke)
            if (rightBarColor != null) {
                val bar = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = rightBarColor; style = Paint.Style.FILL }
                canvas.drawRoundRect(RectF(PAGE_W - PAD_X - barWidth, y, PAGE_W - PAD_X, y + boxHeight), 3f, 3f, bar)
            }

            var curY = y + innerPadY
            layouts.forEach { sl ->
                canvas.save()
                canvas.translate(PAD_X + innerPadX, curY)
                sl.draw(canvas)
                canvas.restore()
                curY += sl.height + 5f
            }
            y += boxHeight
        }
    }
}
