package com.bigsis.app.monitor

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.bigsis.app.R
import com.bigsis.app.monitor.OverlayController.dp
import com.bigsis.app.monitor.OverlayController.rounded
import java.util.concurrent.Executors

/**
 * The floating alert card, built only from the server response — no extra network call.
 *
 * Layout:
 *  - Sticky/Fixed Header (outside ScrollView) with a 48dp×48dp ✕ close button that cleanly
 *    dismisses the overlay at any scroll position.
 *  - Scrollable 4-step body with clean hairline dividers and breathing room:
 *      1. מה נכתב (prominent quote bubble)
 *      2. למה זה סומן
 *      3. איך להתמודד
 *      4. מה אפשר לעשות עכשיו (replies, block, 105 WhatsApp, emergency contact, PDF report)
 *  - Sticky bottom Chrome-style download banner shown immediately after saving a PDF report,
 *    allowing one-tap open via FileProvider without leaving the overlay flow.
 */
class OverlayCard(
    private val ctx: Context,
    private val alert: RiskAlert,
    private val host: OverlayController.CardHost,
) {
    private val ink = Color.parseColor("#2A1821")
    private val body = Color.parseColor("#4A3640")
    private val muted = Color.parseColor("#6D5863")
    private val brand = Color.parseColor("#C84B6E")
    private val brandDark = Color.parseColor("#8C2645")
    private val accent = Color.parseColor("#B83B5E")
    private val soft = Color.parseColor("#FCEEF2")
    private val softAlt = Color.parseColor("#F5ECEF")
    private val dividerColor = Color.parseColor("#F1E2E6")
    private val quoteBg = Color.parseColor("#FFF6F8")
    private val quoteBorder = Color.parseColor("#F0D3DC")
    private val redText = Color.parseColor("#9D1C3D")
    private val amberText = Color.parseColor("#9A5536")
    private val greenCheck = Color.parseColor("#349477")

    private val r = alert.result
    private val high = r.riskLevel == "high"
    private val main = Handler(Looper.getMainLooper())

    private var bannerSlot: FrameLayout? = null
    private var hideBannerRunnable: Runnable? = null

    fun build(): View {
        val bodyColumn = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(ctx, 20), dp(ctx, 14), dp(ctx, 20), dp(ctx, 18))
        }

        if (alert.onTrial) {
            bodyColumn.addView(promoteRow(), lp(bottom = 14))
        }

        // 1. What was written (prominent, distinct quote bubble)
        bodyColumn.addView(sectionTitle(1, "מה נכתב"))
        bodyColumn.addView(quoteBlock(alert.quote), lp(top = 8))

        // 2. Why it was flagged
        bodyColumn.addView(hairlineDivider())
        bodyColumn.addView(sectionTitle(2, "למה זה סומן"))
        if (r.explanation.isNotEmpty()) {
            bodyColumn.addView(text(r.explanation, 14f, body), lp(top = 8))
        }
        if (r.patterns.isNotEmpty()) {
            bodyColumn.addView(patternsSection(), lp(top = 6))
        }

        // 3. How to handle it
        bodyColumn.addView(hairlineDivider())
        bodyColumn.addView(sectionTitle(3, "איך להתמודד"))
        Coping.tipsFor(r.patterns, r.riskLevel).forEach { tip ->
            bodyColumn.addView(tipRow(tip), lp(top = 7))
        }

        // 4. What can be done now
        bodyColumn.addView(hairlineDivider())
        bodyColumn.addView(sectionTitle(4, "מה אפשר לעשות עכשיו"))
        if (r.replies.isNotEmpty()) {
            bodyColumn.addView(text("תשובות מוכנות — העתקה בלחיצה:", 11.5f, muted, bold = true), lp(top = 8))
            r.replies.forEach { bodyColumn.addView(replyRow(it), lp(top = 6)) }
        }
        bodyColumn.addView(blockSection(), lp(top = 10))
        bodyColumn.addView(button("פנייה למוקד 105 בוואטסאפ", Color.parseColor("#F9E2EA"), Color.parseColor("#7A1F3C")) {
            host.leave()
            DeviceActions.openHotlineWhatsApp(ctx)
        }, lp(top = 8))
        bodyColumn.addView(emergencySection(), lp(top = 8))

        val docBtn = outlinedButton("לתעד את השיחה ולשמור כ-PDF") {}
        docBtn.setOnClickListener { generatePdfFromOverlay(docBtn) }
        bodyColumn.addView(docBtn, lp(top = 10))

        bodyColumn.addView(
            text("את לא חייבת להחליט עכשיו. אפשר לצאת מהשיחה בכל רגע.", 11.5f, muted).apply { gravity = Gravity.CENTER },
            lp(top = 12),
        )
        if (alert.contactId != "demo") {
            val footer = LinearLayout(ctx).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER
            }
            footer.addView(link("לפרופיל באפליקציה") {
                host.leave()
                DeviceActions.openApp(ctx, "/contact/${alert.contactId}")
            })
            bodyColumn.addView(footer, lp(top = 4))
        }

        // Scrollable area sits strictly BELOW the sticky header and ABOVE the sticky download banner.
        val maxScrollPx = (ctx.resources.displayMetrics.heightPixels * 0.58).toInt()
        val scroll = MaxHeightScrollView(ctx, maxScrollPx).apply {
            isVerticalScrollBarEnabled = true
            addView(bodyColumn)
        }

        val banner = FrameLayout(ctx).apply {
            visibility = View.GONE
            setPadding(dp(ctx, 12), dp(ctx, 6), dp(ctx, 12), dp(ctx, 12))
        }
        bannerSlot = banner

        return LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            background = rounded(Color.WHITE, 28f, ctx, stroke = dividerColor)
            elevation = dp(ctx, 14).toFloat()
            clipToOutline = true

            // Sticky/Fixed Header (never scrolls away)
            addView(stickyHeader())
            addView(View(ctx).apply { setBackgroundColor(dividerColor) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(ctx, 1)))
            addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            addView(banner, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

            addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
                override fun onViewAttachedToWindow(v: View) = Unit
                override fun onViewDetachedFromWindow(v: View) {
                    hideBannerRunnable?.let { main.removeCallbacks(it) }
                    hideBannerRunnable = null
                }
            })
        }
    }

    // ---------------------------------------------------------------- sticky header & dividers

    private fun stickyHeader(): View {
        val row = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(ctx, 18), dp(ctx, 14), dp(ctx, 12), dp(ctx, 12))
        }
        val badge = FrameLayout(ctx).apply {
            val box = ImageView(ctx).apply {
                setImageResource(R.drawable.ic_bigsis_b)
                scaleType = ImageView.ScaleType.FIT_CENTER
                setPadding(dp(ctx, 5), dp(ctx, 5), dp(ctx, 5), dp(ctx, 5))
                background = rounded(Color.WHITE, 14f, ctx, stroke = dividerColor)
            }
            addView(box, FrameLayout.LayoutParams(dp(ctx, 44), dp(ctx, 44)).apply { setMargins(dp(ctx, 4), dp(ctx, 4), 0, 0) })
            addView(View(ctx).apply {
                background = OverlayController.circleBg(OverlayController.riskColor(r.riskLevel), Color.WHITE, 2)
            }, FrameLayout.LayoutParams(dp(ctx, 14), dp(ctx, 14), Gravity.TOP or Gravity.END))
        }
        row.addView(badge)

        val severityLabel = if (high) "סיכון גבוה" else "לשים לב"
        val severityView = text("● $severityLabel", 11.5f, if (high) redText else amberText, bold = true).apply {
            if (!high) {
                text = SpannableString("● $severityLabel").apply {
                    setSpan(
                        ForegroundColorSpan(OverlayController.riskColor(r.riskLevel)),
                        0,
                        1,
                        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
                    )
                }
            }
        }
        val resolvedTitle = r.title.trim().ifEmpty { if (high) "הודעה חריגה" else "שווה לשים לב" }
        val titles = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(ctx, 12), 0, dp(ctx, 6), 0)
            addView(severityView)
            addView(text(resolvedTitle, 17.5f, ink, bold = true))
            val where = alert.platform?.let { " · ${it.label}" } ?: ""
            addView(text("${alert.contactName}$where", 12f, muted))
        }
        row.addView(titles, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))

        // 48dp x 48dp touch target close button, pinned in sticky header; cleanly removes overlay.
        val closeButton = FrameLayout(ctx).apply {
            contentDescription = "סגירת ההתראה"
            isClickable = true
            isFocusable = true
            val visual = TextView(ctx).apply {
                text = "✕"
                setTextColor(brandDark)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                background = OverlayController.circleBg(soft, stroke = quoteBorder, strokeDp = 1)
            }
            addView(visual, FrameLayout.LayoutParams(dp(ctx, 40), dp(ctx, 40), Gravity.CENTER))
            setOnClickListener { host.closeAll() }
        }
        row.addView(closeButton, LinearLayout.LayoutParams(dp(ctx, 48), dp(ctx, 48)))
        return row
    }

    private fun hairlineDivider(): View = View(ctx).apply {
        setBackgroundColor(dividerColor)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(ctx, 1)).apply {
            topMargin = dp(ctx, 16)
            bottomMargin = dp(ctx, 14)
        }
    }

    // ---------------------------------------------------------------- sections

    /** A first-time sender on trial: one tap to keep monitoring them permanently. */
    private fun promoteRow(): View {
        val row = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 10), dp(ctx, 10))
            background = rounded(soft, 16f, ctx)
        }
        row.addView(
            text("זה איש קשר חדש שנמצא בליווי זמני.", 12f, brandDark),
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        val btn = smallButton("להוסיף למעקב קבוע") {}
        btn.setOnClickListener {
            BigSisStore.promote(ctx, alert.contactId)
            com.bigsis.app.BigSisPlugin.notifyRiskEventsAvailable()
            btn.text = "נוסף למעקב ✓"
            btn.isEnabled = false
        }
        row.addView(btn)
        return row
    }

    private fun sectionTitle(n: Int, title: String): View = LinearLayout(ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(TextView(ctx).apply {
            text = n.toString()
            setTextColor(accent)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = OverlayController.circleBg(soft, stroke = quoteBorder, strokeDp = 1)
        }, LinearLayout.LayoutParams(dp(ctx, 22), dp(ctx, 22)).apply { marginEnd = dp(ctx, 8) })
        addView(text(title, 14.5f, ink, bold = true))
    }

    /** Prominent, visually distinct quote bubble for step 1 ("מה נכתב"). */
    private fun quoteBlock(rawQuote: String): View {
        val clean = rawQuote.trim()
        return FrameLayout(ctx).apply {
            background = rounded(quoteBg, 16f, ctx, stroke = quoteBorder)
            val bar = View(ctx).apply {
                background = rounded(accent, 4f, ctx)
            }
            addView(
                bar,
                FrameLayout.LayoutParams(dp(ctx, 4), ViewGroup.LayoutParams.MATCH_PARENT, Gravity.START).apply {
                    topMargin = dp(ctx, 6)
                    bottomMargin = dp(ctx, 6)
                },
            )
            val content = if (clean.isNotEmpty()) {
                text("״${clean.take(600)}״", 14.5f, ink, bold = false)
            } else {
                text("ציטוט ההודעה אינו זמין להצגה.", 12.5f, muted).apply {
                    setTypeface(null, Typeface.ITALIC)
                }
            }
            content.setPadding(dp(ctx, 16), dp(ctx, 12), dp(ctx, 14), dp(ctx, 12))
            addView(content)
        }
    }

    private fun tipRow(tip: String): View = LinearLayout(ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.TOP
        addView(TextView(ctx).apply {
            text = "✓"
            setTextColor(greenCheck)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, 0)
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginEnd = dp(ctx, 8)
        })
        addView(text(tip, 13.5f, body), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    }

    /** No app can block inside another app: open the exact chat + show the steps for this app. */
    private fun blockSection(): View {
        val wrap = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val steps = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 12), dp(ctx, 10))
            background = rounded(Color.parseColor("#FDF9FA"), 16f, ctx, stroke = dividerColor)
            val app = alert.platform?.label
            addView(text(if (app != null) "איך חוסמים ב$app:" else "איך חוסמים:", 12.5f, ink, bold = true))
            addView(text(Coping.blockSteps(alert.platform), 12.5f, body), lp(top = 4))
            addView(text(Coping.BLOCK_NOTE, 11.5f, muted), lp(top = 4))
            addView(button("פתיחת הצ׳אט כדי לחסום", brand, Color.WHITE) {
                host.leave()
                DeviceActions.openChat(ctx, alert)
                Toast.makeText(ctx, Coping.blockSteps(alert.platform), Toast.LENGTH_LONG).show()
            }, lp(top = 8))
        }
        wrap.addView(button("לחסום את ${alert.contactName}", soft, brandDark) {
            steps.visibility = if (steps.visibility == View.VISIBLE) View.GONE else View.VISIBLE
        })
        wrap.addView(steps, lp(top = 6))
        return wrap
    }

    private fun patternsSection(): View {
        val wrap = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val list = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 12), dp(ctx, 10))
            background = rounded(Color.parseColor("#FDF9FA"), 16f, ctx, stroke = dividerColor)
            addView(text("הדפוסים שזוהו:", 12f, ink, bold = true))
            r.patterns.forEach { addView(text("•  $it", 12f, body), lp(top = 4)) }
        }
        val toggle = link("להרחבה ▾") {}
        toggle.setOnClickListener {
            val open = list.visibility != View.VISIBLE
            list.visibility = if (open) View.VISIBLE else View.GONE
            toggle.text = if (open) "פחות פרטים ▴" else "להרחבה ▾"
        }
        toggle.gravity = Gravity.START
        wrap.addView(toggle)
        wrap.addView(list, lp(top = 6))
        return wrap
    }

    /** 4.12: dial or prepared SMS to a chosen emergency contact; if none, offer to add one now. */
    private fun emergencySection(): View {
        val contacts = BigSisStore.state(ctx).emergency
        if (contacts.isEmpty()) {
            return button("להוספת איש חירום עכשיו", softAlt, brandDark) {
                host.leave()
                DeviceActions.openApp(ctx, "/emergency")
            }
        }
        val wrap = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val list = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
        }
        contacts.forEach { c ->
            val row = LinearLayout(ctx).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(ctx, 10), dp(ctx, 8), dp(ctx, 10), dp(ctx, 8))
                background = rounded(Color.parseColor("#FDF9FA"), 16f, ctx, stroke = dividerColor)
            }
            row.addView(TextView(ctx).apply {
                text = c.name.take(1)
                setTextColor(accent)
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                background = rounded(soft, 12f, ctx)
            }, LinearLayout.LayoutParams(dp(ctx, 34), dp(ctx, 34)))
            row.addView(text("${c.name} · ${c.relation}", 13f, ink, bold = true).apply {
                setPadding(dp(ctx, 10), 0, dp(ctx, 6), 0)
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            row.addView(smallButton("חיוג") { host.leave(); DeviceActions.dial(ctx, c.phone) })
            row.addView(
                smallButton("הודעה") { host.leave(); DeviceActions.sms(ctx, c.phone) },
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    marginStart = dp(ctx, 6)
                },
            )
            list.addView(row, lp(top = 6))
        }
        list.addView(text("ההודעה: ״${DeviceActions.HELP_MESSAGE}״ — בלי שום תוכן מהשיחה.", 11f, muted), lp(top = 4))
        wrap.addView(button("לפנות לאיש החירום שבחרת", softAlt, brandDark) {
            list.visibility = if (list.visibility == View.VISIBLE) View.GONE else View.VISIBLE
        })
        wrap.addView(list)
        return wrap
    }

    /** 4.8: copy to clipboard only — no auto-paste. */
    private fun replyRow(reply: String): View {
        val row = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(ctx, 14), dp(ctx, 6), dp(ctx, 6), dp(ctx, 6))
            background = rounded(Color.parseColor("#FDF9FA"), 22f, ctx, stroke = dividerColor)
        }
        row.addView(text(reply, 12.5f, body), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val copy = smallButton("העתקה") {}
        copy.setOnClickListener {
            DeviceActions.copy(ctx, reply)
            copy.text = "הועתק ✓"
            copy.postDelayed({ copy.text = "העתקה" }, 1800)
        }
        row.addView(copy)
        return row
    }

    // ---------------------------------------------------------------- overlay PDF + instant open banner

    /** Generates the PDF directly inside the overlay (preserving alert.quote) and shows an instant-open banner. */
    private fun generatePdfFromOverlay(triggerBtn: TextView) {
        triggerBtn.isEnabled = false
        triggerBtn.text = "מכינה דוח PDF..."
        pdfExecutor.execute {
            val saved = OverlayReportPdf.generateAndSave(ctx, alert)
            main.post {
                triggerBtn.isEnabled = true
                triggerBtn.text = "לתעד את השיחה ולשמור כ-PDF"
                if (saved != null) {
                    showSavedBanner(saved)
                } else {
                    Toast.makeText(ctx, "לא הצלחתי לשמור את הדוח כרגע. אפשר לצלם מסך.", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun showSavedBanner(saved: DeviceActions.SavedFile) {
        val slot = bannerSlot ?: return
        hideBannerRunnable?.let { main.removeCallbacks(it) }

        val bar = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setPadding(dp(ctx, 14), dp(ctx, 10), dp(ctx, 10), dp(ctx, 10))
            background = rounded(Color.parseColor("#3E1828"), 18f, ctx)
            elevation = dp(ctx, 4).toFloat()
        }
        val labels = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            addView(text("✓ הדוח נשמר בהצלחה", 13f, Color.WHITE, bold = true))
            addView(text(saved.location, 11f, Color.parseColor("#E9CDD6")))
        }
        bar.addView(labels, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginEnd = dp(ctx, 8)
        })

        val openBtn = TextView(ctx).apply {
            text = "פתחי דוח"
            setTextColor(brandDark)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            minHeight = dp(ctx, 40)
            setPadding(dp(ctx, 14), dp(ctx, 8), dp(ctx, 14), dp(ctx, 8))
            background = rounded(Color.WHITE, 12f, ctx)
            setOnClickListener {
                hideBannerRunnable?.let { main.removeCallbacks(it) }
                slot.visibility = View.GONE
                host.closeAll()
                DeviceActions.openSavedFile(ctx, saved.filePath, saved.mime)
            }
        }
        bar.addView(openBtn)

        slot.removeAllViews()
        slot.addView(bar, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        slot.visibility = View.VISIBLE

        val hide = Runnable { slot.visibility = View.GONE }
        hideBannerRunnable = hide
        main.postDelayed(hide, BANNER_MS)
    }

    // ---------------------------------------------------------------- view helpers

    private fun lp(top: Int = 0, bottom: Int = 0) = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
    ).apply {
        topMargin = dp(ctx, top)
        bottomMargin = dp(ctx, bottom)
    }

    private fun text(s: String, sp: Float, color: Int, bold: Boolean = false) = TextView(ctx).apply {
        text = s
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.START
        textDirection = View.TEXT_DIRECTION_RTL
        setLineSpacing(0f, 1.2f)
    }

    private fun button(label: String, bg: Int, fg: Int, onClick: () -> Unit) = TextView(ctx).apply {
        text = label
        setTextColor(fg)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        minHeight = dp(ctx, 44)
        setPadding(dp(ctx, 14), dp(ctx, 11), dp(ctx, 14), dp(ctx, 11))
        background = rounded(bg, 16f, ctx)
        setOnClickListener { onClick() }
    }

    private fun outlinedButton(label: String, onClick: () -> Unit) = TextView(ctx).apply {
        text = label
        setTextColor(brandDark)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        minHeight = dp(ctx, 44)
        setPadding(dp(ctx, 14), dp(ctx, 11), dp(ctx, 14), dp(ctx, 11))
        background = rounded(Color.WHITE, 16f, ctx, stroke = quoteBorder)
        setOnClickListener { onClick() }
    }

    private fun smallButton(label: String, onClick: () -> Unit) = TextView(ctx).apply {
        text = label
        setTextColor(Color.WHITE)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        setPadding(dp(ctx, 14), dp(ctx, 7), dp(ctx, 14), dp(ctx, 7))
        background = rounded(brand, 18f, ctx)
        setOnClickListener { onClick() }
    }

    private fun link(label: String, onClick: () -> Unit) = TextView(ctx).apply {
        text = label
        setTextColor(accent)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(dp(ctx, 8), dp(ctx, 8), dp(ctx, 8), dp(ctx, 8))
        setOnClickListener { onClick() }
    }

    companion object {
        private const val BANNER_MS = 7_500L
        private val pdfExecutor = Executors.newSingleThreadExecutor()
    }
}
