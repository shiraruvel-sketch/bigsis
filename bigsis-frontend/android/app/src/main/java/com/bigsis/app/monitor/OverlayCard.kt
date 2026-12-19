package com.bigsis.app.monitor

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.bigsis.app.monitor.OverlayController.dp
import com.bigsis.app.monitor.OverlayController.rounded

/**
 * The alert card, built only from the server response — no extra network call. Fixed order
 * (same as src/components/ExplanationCard.jsx):
 *   1. alert type title  2. the quoted message  3. why it was flagged  4. how to handle it
 *   5. actions: suggested replies (copy) → block → 105 on WhatsApp → emergency contact
 * A sender on trial also gets "add to permanent monitoring".
 */
class OverlayCard(
    private val ctx: Context,
    private val alert: RiskAlert,
    private val host: OverlayController.CardHost,
) {
    private val ink = Color.parseColor("#1E1B3A")
    private val body = Color.parseColor("#35304D")
    private val muted = Color.parseColor("#6B6584")
    private val purple = Color.parseColor("#4F3FA3")
    private val soft = Color.parseColor("#F4F0FC")
    private val redText = Color.parseColor("#BE123C")

    private val r = alert.result
    private val high = r.riskLevel == "high"

    fun build(): View {
        val column = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(ctx, 20), dp(ctx, 18), dp(ctx, 20), dp(ctx, 16))
        }
        // 1. Alert type
        column.addView(header())
        if (alert.onTrial) column.addView(promoteRow(), lp(top = 12))

        var n = 1
        // 2. What was said
        if (alert.quote.isNotEmpty()) {
            column.addView(sectionTitle(n++, "מה נכתב"), lp(top = 14))
            column.addView(quoteBlock(alert.quote), lp(top = 6))
        }
        // 3. Why it was flagged
        column.addView(sectionTitle(n++, "למה זה סומן"), lp(top = 14))
        if (r.explanation.isNotEmpty()) column.addView(text(r.explanation, 14f, body), lp(top = 6))
        if (r.patterns.isNotEmpty()) column.addView(patternsSection(), lp(top = 4))
        // 4. How to handle it
        column.addView(sectionTitle(n++, "איך להתמודד"), lp(top = 14))
        Coping.tipsFor(r.patterns, r.riskLevel).forEach { column.addView(text("✓  $it", 13f, body), lp(top = 6)) }

        // 5. Actions, in this exact order
        column.addView(sectionTitle(n, "מה אפשר לעשות עכשיו"), lp(top = 16))
        if (r.replies.isNotEmpty()) {
            column.addView(text("תשובות מוכנות — העתקה בלחיצה:", 11.5f, muted, bold = true), lp(top = 6))
            r.replies.forEach { column.addView(replyRow(it), lp(top = 6)) }
        }
        column.addView(blockSection(), lp(top = 10))
        column.addView(button("פנייה למוקד 105 בוואטסאפ", Color.parseColor("#ECFDF5"), Color.parseColor("#065F46")) {
            host.leave()
            DeviceActions.openHotlineWhatsApp(ctx)
        }, lp(top = 8))
        column.addView(emergencySection(), lp(top = 8))

        column.addView(link("לתעד את השיחה ולשמור כ-PDF") { document() }.apply { gravity = Gravity.CENTER }, lp(top = 12))
        column.addView(
            text("את לא חייבת להחליט עכשיו. אפשר לצאת מהשיחה בכל רגע.", 11.5f, muted).apply { gravity = Gravity.CENTER },
            lp(top = 4),
        )
        val footer = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        footer.addView(link("לפרופיל באפליקציה") {
            host.leave()
            DeviceActions.openApp(ctx, "/contact/${alert.contactId}")
        })
        footer.addView(text("·", 12f, muted).apply { setPadding(dp(ctx, 8), 0, dp(ctx, 8), 0) })
        footer.addView(link("סגירת ההתראה") { host.closeAll() })
        column.addView(footer, lp(top = 6))

        val scroll = MaxHeightScrollView(ctx, (ctx.resources.displayMetrics.heightPixels * 0.72).toInt()).apply {
            isVerticalScrollBarEnabled = false
            addView(column)
        }
        return FrameLayout(ctx).apply {
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            background = rounded(Color.WHITE, 28f, ctx, stroke = Color.parseColor("#EFEBF8"))
            elevation = dp(ctx, 14).toFloat()
            addView(scroll)
        }
    }

    // ---------------------------------------------------------------- sections

    private fun header(): View {
        val row = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val badge = FrameLayout(ctx).apply {
            val box = TextView(ctx).apply {
                text = "✓"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                background = GradientDrawable(
                    GradientDrawable.Orientation.TL_BR, intArrayOf(Color.parseColor("#3B2F7E"), Color.parseColor("#6348C9")),
                ).apply { cornerRadius = dp(ctx, 14).toFloat() }
            }
            addView(box, FrameLayout.LayoutParams(dp(ctx, 46), dp(ctx, 46)).apply { setMargins(dp(ctx, 4), dp(ctx, 4), 0, 0) })
            addView(View(ctx).apply {
                background = OverlayController.circleBg(OverlayController.riskColor(r.riskLevel), Color.WHITE, 2)
            }, FrameLayout.LayoutParams(dp(ctx, 15), dp(ctx, 15), Gravity.TOP or Gravity.END))
        }
        row.addView(badge)
        val titles = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(ctx, 12), 0, dp(ctx, 8), 0)
            addView(text("● ${if (high) "הודעה חריגה · סיכון גבוה" else "שווה לשים לב"}", 11.5f, if (high) redText else Color.parseColor("#B45309"), bold = true))
            addView(text(r.title.ifBlank { if (high) "הודעה חריגה" else "שווה לשים לב" }, 18f, ink, bold = true))
            val where = alert.platform?.let { " · ${it.label}" } ?: ""
            addView(text("${alert.contactName}$where", 12f, muted))
        }
        row.addView(titles, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        row.addView(TextView(ctx).apply {
            text = "✕"
            contentDescription = "סגירה"
            setTextColor(Color.parseColor("#3B2F7E"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            gravity = Gravity.CENTER
            background = OverlayController.circleBg(soft)
            setOnClickListener { host.collapse() }
        }, LinearLayout.LayoutParams(dp(ctx, 36), dp(ctx, 36)))
        return row
    }

    /** A first-time sender on trial: one tap to keep monitoring them permanently. */
    private fun promoteRow(): View {
        val row = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 10), dp(ctx, 10))
            background = rounded(soft, 16f, ctx)
        }
        row.addView(text("זה איש קשר חדש שנמצא בליווי זמני.", 12f, Color.parseColor("#3B2F7E")),
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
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
            setTextColor(Color.parseColor("#5B3FD1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = OverlayController.circleBg(soft)
        }, LinearLayout.LayoutParams(dp(ctx, 20), dp(ctx, 20)).apply { marginEnd = dp(ctx, 6) })
        addView(text(title, 13.5f, ink, bold = true))
    }

    private fun quoteBlock(quote: String): View = FrameLayout(ctx).apply {
        background = rounded(Color.parseColor("#F8F6FD"), 12f, ctx)
        val bar = View(ctx).apply { setBackgroundColor(Color.parseColor("#5B3FD1")) }
        addView(bar, FrameLayout.LayoutParams(dp(ctx, 3), ViewGroup.LayoutParams.MATCH_PARENT, Gravity.START))
        addView(text("״${quote.take(600)}״", 14f, ink).apply {
            setPadding(dp(ctx, 14), dp(ctx, 10), dp(ctx, 12), dp(ctx, 10))
        })
    }

    /** No app can block inside another app: open the exact chat + show the steps for this app. */
    private fun blockSection(): View {
        val wrap = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val steps = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 12), dp(ctx, 10))
            background = rounded(Color.parseColor("#F8F6FD"), 16f, ctx)
            val app = alert.platform?.label
            addView(text(if (app != null) "איך חוסמים ב$app:" else "איך חוסמים:", 12.5f, ink, bold = true))
            addView(text(Coping.blockSteps(alert.platform), 12.5f, body), lp(top = 4))
            addView(text(Coping.BLOCK_NOTE, 11.5f, muted), lp(top = 4))
            addView(button("פתיחת הצ׳אט כדי לחסום", purple, Color.WHITE) {
                host.leave()
                DeviceActions.openChat(ctx, alert)
                Toast.makeText(ctx, Coping.blockSteps(alert.platform), Toast.LENGTH_LONG).show()
            }, lp(top = 8))
        }
        wrap.addView(button("לחסום את ${alert.contactName}", soft, purple) {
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
            background = rounded(Color.parseColor("#F8F6FD"), 16f, ctx)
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
            return button("להוספת איש חירום עכשיו", soft, purple) {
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
                background = rounded(Color.parseColor("#F8F6FD"), 16f, ctx)
            }
            row.addView(TextView(ctx).apply {
                text = c.name.take(1)
                setTextColor(Color.parseColor("#E11D48"))
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                background = rounded(Color.parseColor("#FFF4F1"), 12f, ctx)
            }, LinearLayout.LayoutParams(dp(ctx, 34), dp(ctx, 34)))
            row.addView(text("${c.name} · ${c.relation}", 13f, ink, bold = true).apply {
                setPadding(dp(ctx, 10), 0, dp(ctx, 6), 0)
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            row.addView(smallButton("חיוג") { host.leave(); DeviceActions.dial(ctx, c.phone) })
            row.addView(smallButton("הודעה") { host.leave(); DeviceActions.sms(ctx, c.phone) },
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    marginStart = dp(ctx, 6)
                })
            list.addView(row, lp(top = 6))
        }
        list.addView(text("ההודעה: ״${DeviceActions.HELP_MESSAGE}״ — בלי שום תוכן מהשיחה.", 11f, muted), lp(top = 4))
        wrap.addView(button("לפנות לאיש החירום שבחרת", soft, purple) {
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
            background = rounded(Color.parseColor("#F8F6FD"), 22f, ctx, stroke = Color.parseColor("#EFEBF8"))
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

    /** The PDF report is built by the app from this alert (title, quote, why, coping — no replies). */
    private fun document() {
        if (alert.contactId == "demo") {
            Toast.makeText(ctx, "בהתראת דוגמה אין שיחה לתעד", Toast.LENGTH_SHORT).show()
            return
        }
        host.leave()
        DeviceActions.openApp(ctx, "/contact/${alert.contactId}?report=1")
    }

    // ---------------------------------------------------------------- view helpers

    private fun lp(top: Int = 0) = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
    ).apply { topMargin = dp(ctx, top) }

    private fun text(s: String, sp: Float, color: Int, bold: Boolean = false) = TextView(ctx).apply {
        text = s
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.START
        textDirection = View.TEXT_DIRECTION_RTL
        setLineSpacing(0f, 1.15f)
    }

    private fun button(label: String, bg: Int, fg: Int, onClick: () -> Unit) = TextView(ctx).apply {
        text = label
        setTextColor(fg)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        setPadding(dp(ctx, 14), dp(ctx, 12), dp(ctx, 14), dp(ctx, 12))
        background = rounded(bg, 16f, ctx)
        setOnClickListener { onClick() }
    }

    private fun smallButton(label: String, onClick: () -> Unit) = TextView(ctx).apply {
        text = label
        setTextColor(Color.WHITE)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        setPadding(dp(ctx, 14), dp(ctx, 7), dp(ctx, 14), dp(ctx, 7))
        background = rounded(purple, 18f, ctx)
        setOnClickListener { onClick() }
    }

    private fun link(label: String, onClick: () -> Unit) = TextView(ctx).apply {
        text = label
        setTextColor(Color.parseColor("#5B3FD1"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(0, dp(ctx, 6), 0, dp(ctx, 6))
        setOnClickListener { onClick() }
    }
}
