package com.bigsis.app.monitor

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.animation.OvershootInterpolator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.text.TextUtils
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlin.math.abs
import kotlin.math.hypot

/**
 * 4.6 floating bubble + 4.7 expanded explanation card + 4.8 exit replies, drawn over any app
 * with a TYPE_APPLICATION_OVERLAY window.
 *
 * - One bubble only: a new alert updates the existing bubble.
 * - Colored dot (red/yellow) + a 2–4 word title next to it that fades after a few seconds.
 * - Tap → the card "grows" out of it.
 * - Long-press or drag → a round ✕ target appears at the bottom-center (Messenger style). Dropping the
 *   bubble on it hides the bubble; near the target the bubble is pulled onto it and the target grows
 *   and turns red. Dropped anywhere else, the bubble snaps back to the nearest side edge.
 * - Not tapped for a minute → shrinks to the screen edge and stays until closed.
 * - The card doesn't block the chat (touches outside it reach the app below) and closes with ✕.
 */
@SuppressLint("StaticFieldLeak") // holds only the application context
object OverlayController {
    private const val TAG = "BigSisOverlay"
    private const val LABEL_MS = 4_500L
    private const val SHRINK_MS = 60_000L

    private val main = Handler(Looper.getMainLooper())
    private var appCtx: Context? = null
    private var wm: WindowManager? = null

    private var alert: RiskAlert? = null
    private var bubble: LinearLayout? = null
    private var bubbleParams: WindowManager.LayoutParams? = null
    private var label: TextView? = null
    private var circle: FrameLayout? = null
    private var dot: View? = null
    private var card: View? = null
    private var target: FrameLayout? = null
    private var targetCircle: TextView? = null
    private var targetHint: TextView? = null

    private val hideLabel = Runnable { label?.visibility = View.GONE; refreshBubbleLayout() }
    private val shrink = Runnable { shrinkBubble() }

    // ---------------------------------------------------------------- public API

    fun show(ctx: Context, newAlert: RiskAlert) = main.post {
        val app = ctx.applicationContext
        if (!Settings.canDrawOverlays(app)) return@post
        appCtx = app
        wm = app.getSystemService(WindowManager::class.java)
        alert = newAlert
        if (card != null) {
            // The card is open: refresh it in place with the newest alert.
            removeCard()
            openCard()
        } else {
            showBubble()
        }
        vibrateOnce(app)
    }

    fun dismiss() = main.post {
        main.removeCallbacks(hideLabel)
        main.removeCallbacks(shrink)
        removeTarget()
        removeCard()
        bubble?.let { safeRemove(it) }
        bubble = null
        bubbleParams = null
        label = null
        circle = null
        dot = null
        alert = null
    }

    // ---------------------------------------------------------------- bubble

    private fun showBubble() {
        val ctx = appCtx ?: return
        val a = alert ?: return
        if (bubble == null) createBubble(ctx)
        dot?.background = circleBg(riskColor(a.result.riskLevel), stroke = Color.WHITE, strokeDp = 2)
        label?.text = shortTitle(a.result.title)
        label?.visibility = View.VISIBLE
        bubble?.visibility = View.VISIBLE
        restoreSize()
        refreshBubbleLayout()
        main.removeCallbacks(hideLabel)
        main.removeCallbacks(shrink)
        main.postDelayed(hideLabel, LABEL_MS)
        main.postDelayed(shrink, SHRINK_MS)
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun createBubble(ctx: Context) {
        val size = dp(ctx, 58)
        val c = FrameLayout(ctx).apply {
            layoutParams = LinearLayout.LayoutParams(size, size)
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR, intArrayOf(Color.parseColor("#3B2F7E"), Color.parseColor("#6348C9")),
            ).apply { shape = GradientDrawable.OVAL }
            elevation = dp(ctx, 8).toFloat()
            contentDescription = "האחות הגדולה — לחצי לפרטים"
            addView(TextView(ctx).apply {
                text = "✓"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f)
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            })
        }
        val d = View(ctx).apply {
            layoutParams = FrameLayout.LayoutParams(dp(ctx, 16), dp(ctx, 16), Gravity.TOP or Gravity.START)
            elevation = dp(ctx, 9).toFloat()
        }
        c.addView(d)
        val l = TextView(ctx).apply {
            setTextColor(Color.parseColor("#1E1B3A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
            maxWidth = dp(ctx, 190)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            setPadding(dp(ctx, 12), dp(ctx, 7), dp(ctx, 12), dp(ctx, 7))
            background = rounded(Color.WHITE, 18f, ctx)
            elevation = dp(ctx, 6).toFloat()
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginStart = dp(ctx, 8); marginEnd = dp(ctx, 8)
            }
        }
        val root = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_LTR
            setPadding(dp(ctx, 6), dp(ctx, 6), dp(ctx, 6), dp(ctx, 6))
            clipToPadding = false
            clipChildren = false
        }
        val screen = ctx.resources.displayMetrics
        val params = overlayParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.TOP or Gravity.START
            x = screen.widthPixels - size - dp(ctx, 12)
            y = (screen.heightPixels * 0.32).toInt()
        }
        circle = c; dot = d; label = l; bubble = root; bubbleParams = params
        root.setOnTouchListener(BubbleTouch(ctx))
        arrangeLabel()
        createTarget() // added first, so the bubble window is drawn above it
        try {
            val manager = wm ?: throw IllegalStateException("WindowManager unavailable")
            manager.addView(root, params)
        } catch (e: Exception) {
            Log.w(TAG, "addView failed for bubble: ${e.javaClass.simpleName}: ${e.message}")
            bubble = null
            removeTarget()
            alert?.let { Notifications.showRiskFallback(ctx, it) }
        }
    }

    /** Label goes on the side facing the middle of the screen. */
    private fun arrangeLabel() {
        val root = bubble ?: return
        val ctx = appCtx ?: return
        val p = bubbleParams ?: return
        val onRight = p.x > ctx.resources.displayMetrics.widthPixels / 2
        root.removeAllViews()
        if (onRight) { root.addView(label); root.addView(circle) } else { root.addView(circle); root.addView(label) }
    }

    private fun refreshBubbleLayout() {
        val root = bubble ?: return
        val p = bubbleParams ?: return
        val ctx = appCtx ?: return
        root.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
        val width = ctx.resources.displayMetrics.widthPixels
        // Keep the circle anchored when the label appears/disappears on the left.
        if (p.x > width / 2) p.x = width - root.measuredWidth
        p.x = p.x.coerceIn(0, (width - root.measuredWidth).coerceAtLeast(0))
        runCatching { wm?.updateViewLayout(root, p) }
    }

    private fun shrinkBubble() {
        val c = circle ?: return
        label?.visibility = View.GONE
        c.animate().scaleX(0.72f).scaleY(0.72f).alpha(0.85f).setDuration(250).start()
        snapToEdge()
    }

    private fun restoreSize() {
        circle?.apply { scaleX = 1f; scaleY = 1f; alpha = 1f }
    }

    private fun snapToEdge() {
        val ctx = appCtx ?: return
        val p = bubbleParams ?: return
        val root = bubble ?: return
        val width = ctx.resources.displayMetrics.widthPixels
        val height = ctx.resources.displayMetrics.heightPixels
        root.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
        val fromX = p.x
        val toX = if (p.x + root.measuredWidth / 2 > width / 2) width - root.measuredWidth else 0
        p.y = p.y.coerceIn(0, (height - root.measuredHeight - dp(ctx, 24)).coerceAtLeast(0))
        arrangeLabel()
        // Short slide to the edge.
        android.animation.ValueAnimator.ofInt(fromX, toX).apply {
            duration = 200
            addUpdateListener {
                p.x = it.animatedValue as Int
                runCatching { wm?.updateViewLayout(root, p) }
            }
            start()
        }
    }

    // ---------------------------------------------------------------- ✕ dismiss target

    private const val TARGET_DP = 64
    private const val TARGET_BOTTOM_DP = 48
    private const val MAGNET_DP = 90

    /** Bottom-center ✕ in its own untouchable window (hidden until a drag starts), with a soft gradient. */
    private fun createTarget() {
        val ctx = appCtx ?: return
        if (target != null) return
        val size = dp(ctx, TARGET_DP)
        val circleView = TextView(ctx).apply {
            text = "✕"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = circleBg(Color.parseColor("#C01E1B3A"), stroke = Color.parseColor("#B3FFFFFF"), strokeDp = 2)
            elevation = dp(ctx, 10).toFloat()
            contentDescription = "גררי לכאן כדי להסתיר את הבועה"
        }
        val hint = TextView(ctx).apply {
            text = "גררי לכאן כדי להסתיר"
            setTextColor(Color.parseColor("#1E1B3A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(ctx, 10), dp(ctx, 3), dp(ctx, 10), dp(ctx, 3))
            background = rounded(Color.parseColor("#F2FFFFFF"), 12f, ctx)
        }
        val root = FrameLayout(ctx).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.BOTTOM_TOP, intArrayOf(Color.parseColor("#661E1B3A"), Color.TRANSPARENT),
            )
            clipChildren = false
            addView(hint, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = dp(ctx, TARGET_BOTTOM_DP + TARGET_DP + 10) })
            addView(circleView, FrameLayout.LayoutParams(size, size, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
                bottomMargin = dp(ctx, TARGET_BOTTOM_DP)
            })
        }
        val params = WindowManager.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(ctx, 220),
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT,
        ).apply { gravity = Gravity.BOTTOM }
        root.alpha = 0f
        root.visibility = View.INVISIBLE
        try {
            wm?.addView(root, params)
            target = root; targetCircle = circleView; targetHint = hint
        } catch (e: Exception) {
            target = null
        }
    }

    private fun showTarget() {
        val ctx = appCtx ?: return
        val t = target ?: return
        val c = targetCircle ?: return
        setTargetHover(false)
        t.animate().cancel()
        t.visibility = View.VISIBLE
        c.translationY = dp(ctx, 40).toFloat()
        t.animate().alpha(1f).setDuration(160).start()
        c.animate().translationY(0f).setInterpolator(OvershootInterpolator()).setDuration(220).start()
    }

    private fun hideTarget() {
        val t = target ?: return
        t.animate().cancel()
        t.animate().alpha(0f).setDuration(140).withEndAction { t.visibility = View.INVISIBLE }.start()
    }

    private fun removeTarget() {
        target?.let { safeRemove(it) }
        target = null; targetCircle = null; targetHint = null
    }

    /** The ✕ center on screen, or null before it is laid out. */
    private fun targetCenter(): IntArray? {
        val c = targetCircle ?: return null
        if (c.width == 0) return null
        val loc = IntArray(2)
        c.getLocationOnScreen(loc)
        return intArrayOf(loc[0] + c.width / 2, loc[1] + c.height / 2)
    }

    private fun setTargetHover(on: Boolean) {
        val c = targetCircle ?: return
        val ctx = appCtx ?: return
        c.animate().scaleX(if (on) 1.3f else 1f).scaleY(if (on) 1.3f else 1f).setDuration(120).start()
        c.background = if (on) {
            circleBg(Color.parseColor("#E11D48"), stroke = Color.WHITE, strokeDp = 2)
        } else {
            circleBg(Color.parseColor("#C01E1B3A"), stroke = Color.parseColor("#B3FFFFFF"), strokeDp = 2)
        }
        targetHint?.text = if (on) "שחררי כדי להסתיר" else "גררי לכאן כדי להסתיר"
        if (on) tick(ctx)
    }

    private fun tick(ctx: Context) {
        val effect = VibrationEffect.createOneShot(18, 60)
        runCatching {
            if (Build.VERSION.SDK_INT >= 31) {
                ctx.getSystemService(VibratorManager::class.java)?.defaultVibrator?.vibrate(effect)
            } else {
                @Suppress("DEPRECATION")
                (ctx.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)?.vibrate(effect)
            }
        }
    }

    /** Dropped on the ✕: the bubble shrinks into it and is removed. */
    private fun dismissIntoTarget() {
        val c = circle
        hideTarget()
        if (c == null) {
            dismiss()
            return
        }
        c.animate().scaleX(0f).scaleY(0f).alpha(0f).setDuration(180).withEndAction {
            dismiss()
        }.start()
    }

    private class BubbleTouch(ctx: Context) : View.OnTouchListener {
        private val slop = ViewConfiguration.get(ctx).scaledTouchSlop
        private val longPressMs = ViewConfiguration.getLongPressTimeout().toLong()
        private val magnet = dp(ctx, MAGNET_DP)
        private var downX = 0f
        private var downY = 0f
        private var startX = 0
        private var startY = 0
        private var dragging = false
        private var armed = false
        private var over = false
        private val longPress = Runnable {
            armed = true
            startDragUi()
            bubbleParams?.let { startX = it.x; startY = it.y }
            appCtx?.let { tick(it) }
        }

        /** Drag mode: label hidden (just the round head), ✕ target shown. */
        private fun startDragUi() {
            main.removeCallbacks(hideLabel)
            main.removeCallbacks(shrink)
            label?.visibility = View.GONE
            restoreSize()
            refreshBubbleLayout()
            showTarget()
        }

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(v: View, e: MotionEvent): Boolean {
            val p = bubbleParams ?: return false
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = e.rawX; downY = e.rawY; startX = p.x; startY = p.y
                    dragging = false; armed = false; over = false
                    main.postDelayed(longPress, longPressMs)
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - downX
                    val dy = e.rawY - downY
                    if (!dragging && (abs(dx) > slop || abs(dy) > slop)) {
                        dragging = true
                        main.removeCallbacks(longPress)
                        if (!armed) {
                            armed = true
                            startDragUi()
                            // The label was just hidden and the window re-laid out: continue from there.
                            startX = p.x - dx.toInt()
                            startY = p.y - dy.toInt()
                        }
                    }
                    if (!dragging) return true
                    var nx = (startX + dx).toInt()
                    var ny = (startY + dy).toInt().coerceAtLeast(0)
                    val t = targetCenter()
                    val nowOver = t != null && hypot(e.rawX - t[0], e.rawY - t[1]) < magnet
                    if (nowOver != over) {
                        over = nowOver
                        setTargetHover(over)
                    }
                    if (over && t != null) {
                        // Magnet: center the head on the ✕ (window coordinates are relative to the screen top-left).
                        val loc = IntArray(2)
                        v.getLocationOnScreen(loc)
                        val offX = loc[0] - p.x
                        val offY = loc[1] - p.y
                        nx = t[0] - v.width / 2 - offX
                        ny = t[1] - v.height / 2 - offY
                    }
                    p.x = nx; p.y = ny
                    runCatching { wm?.updateViewLayout(v, p) }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    main.removeCallbacks(longPress)
                    when {
                        over && e.actionMasked == MotionEvent.ACTION_UP -> dismissIntoTarget()
                        armed || dragging -> {
                            hideTarget()
                            snapToEdge()
                            main.postDelayed(shrink, SHRINK_MS)
                        }
                        e.actionMasked == MotionEvent.ACTION_UP -> openCard()
                    }
                    over = false
                }
            }
            return true
        }
    }

    // ---------------------------------------------------------------- card

    private fun openCard() {
        val ctx = appCtx ?: return
        val a = alert ?: return
        main.removeCallbacks(hideLabel)
        main.removeCallbacks(shrink)
        bubble?.visibility = View.GONE

        val content = OverlayCard(ctx, a, CardHost).build()
        val root = FrameLayout(ctx).apply {
            setPadding(dp(ctx, 10), 0, dp(ctx, 10), dp(ctx, 14))
            clipToPadding = false
            addView(content)
        }
        val params = overlayParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.BOTTOM
        }
        try {
            wm?.addView(root, params)
            card = root
            // The bubble "grows" into the card.
            content.pivotX = content.resources.displayMetrics.widthPixels.toFloat()
            content.pivotY = 0f
            content.scaleX = 0.6f; content.scaleY = 0.6f; content.alpha = 0f
            content.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(220).start()
        } catch (e: Exception) {
            card = null
            bubble?.visibility = View.VISIBLE
        }
    }

    private fun removeCard() {
        card?.let { safeRemove(it) }
        card = null
    }

    /** Actions the card can ask for. */
    object CardHost {
        /** ✕ — close the card and return to the chat; the bubble stays until she closes it. */
        fun collapse() = main.post {
            removeCard()
            if (alert != null) {
                bubble?.visibility = View.VISIBLE
                label?.visibility = View.GONE
                restoreSize()
                refreshBubbleLayout()
                main.postDelayed(shrink, SHRINK_MS)
            }
        }

        /** Before opening another app (dialer, SMS, BigSis) — get out of the way. */
        fun leave() = collapse()

        fun closeAll() = dismiss()
    }

    // ---------------------------------------------------------------- helpers

    private fun overlayParams(w: Int, h: Int) = WindowManager.LayoutParams(
        w, h,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
        PixelFormat.TRANSLUCENT,
    )

    private fun safeRemove(v: View) {
        v.animate().cancel()
        if (v.isAttachedToWindow) {
            runCatching { wm?.removeViewImmediate(v) }
                .onFailure { runCatching { wm?.removeView(v) } }
        }
    }

    private fun shortTitle(title: String): String {
        val words = title.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        return if (words.isEmpty()) "שווה לשים לב" else words.take(4).joinToString(" ")
    }

    private fun vibrateOnce(ctx: Context) {
        val effect = VibrationEffect.createOneShot(70, 90)
        runCatching {
            if (Build.VERSION.SDK_INT >= 31) {
                ctx.getSystemService(VibratorManager::class.java)?.defaultVibrator?.vibrate(effect)
            } else {
                @Suppress("DEPRECATION")
                (ctx.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)?.vibrate(effect)
            }
        }
    }

    fun riskColor(level: String): Int =
        if (level == "high") Color.parseColor("#E8566F") else Color.parseColor("#F5A524")

    fun dp(ctx: Context, v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), ctx.resources.displayMetrics).toInt()

    fun rounded(color: Int, radiusDp: Float, ctx: Context, stroke: Int? = null) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = radiusDp * ctx.resources.displayMetrics.density
        if (stroke != null) setStroke(dp(ctx, 1), stroke)
    }

    fun circleBg(color: Int, stroke: Int? = null, strokeDp: Int = 0) = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(color)
        if (stroke != null && appCtx != null) setStroke(dp(appCtx!!, strokeDp), stroke)
    }
}

/** A ScrollView that never grows taller than a fraction of the screen. */
class MaxHeightScrollView(ctx: Context, private val maxPx: Int) : ScrollView(ctx) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        super.onMeasure(widthMeasureSpec, MeasureSpec.makeMeasureSpec(maxPx, MeasureSpec.AT_MOST))
    }
}
