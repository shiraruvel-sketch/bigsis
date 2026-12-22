package com.bigsis.app.monitor

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import com.bigsis.app.BigSisPlugin
import org.json.JSONArray
import org.json.JSONObject

/**
 * A risky result tied to the contact it came from.
 * `quote` (the message itself) and `openChat` (the notification's own tap action, which opens that
 * exact chat — used for "block") live in RAM only.
 */
data class RiskAlert(
    val contactId: String,
    val contactName: String,
    val platform: ChatPlatform?,
    val result: AnalysisResult,
    val at: Long = System.currentTimeMillis(),
    val quote: String = "",
    val onTrial: Boolean = false,
    val openChat: PendingIntent? = null,
)

/** RAM-only list of flagged messages, so a report made in this session can quote them. */
object IncidentQuotes {
    private const val MAX = 100
    data class Quote(val contactId: String, val at: Long, val quote: String)
    private val list = ArrayDeque<Quote>()

    @Synchronized fun add(q: Quote) {
        list.addLast(q)
        while (list.size > MAX) list.removeFirst()
    }

    @Synchronized fun all(): List<Quote> = list.toList()

    @Synchronized fun clear() = list.clear()
}

/**
 * 4.3: background service that receives every new notification from the system.
 * A message is analysed only if: the app is supported, the master switch is on, it is not a group
 * conversation, and the sender is monitored — permanently, or on trial.
 *
 * Opt-out model: an unknown sender who writes first (an unsaved number on WhatsApp/Telegram, or a
 * new account on the other apps) is put on trial automatically for `trialDays`. People she already
 * decided about (undecided / ignored / paused) are never put on trial again.
 */
class BigSisNotificationListener : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        val state = BigSisStore.state(this)
        if (state.synced && state.protectionOn) {
            ProtectionService.start(this)
            Analyzer.warmUp(state.apiUrl)
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val platform = ChatPlatform.fromPackage(sbn.packageName) ?: return
        val state = BigSisStore.state(this)
        if (!state.synced || !state.protectionOn) return
        val openChat = sbn.notification?.contentIntent

        for (msg in NotificationParser.parse(sbn)) {
            if (msg.isGroup) continue // group messages are not analysed
            if (MessageFilter.shouldSkip(msg.text)) continue
            val contact = resolveContact(state, msg.sender, platform) ?: continue
            if (!ConversationBuffer.isNew(contact.id, platform, msg)) continue

            val recent = ConversationBuffer.recentTexts(contact.id, 3)
            ConversationBuffer.add(contact.id, CapturedMessage(msg.sender, msg.text, msg.timestamp, platform))
            val memory = BigSisStore.getMemory(applicationContext, contact.id)

            Analyzer.analyze(
                apiUrl = state.apiUrl,
                sender = contact.name,
                message = msg.text,
                recent = recent,
                conversationSummary = memory.formatForPrompt(),
            ) { result ->
                if (result.isRisky) {
                    AlertCenter.onRisk(
                        applicationContext,
                        RiskAlert(
                            contact.id, contact.name, platform, result,
                            quote = msg.text, onTrial = contact.status == "trial", openChat = openChat,
                        ),
                    )
                }
                Analyzer.updateSummary(
                    apiUrl = state.apiUrl,
                    currentSummary = memory.summary,
                    claimedFacts = memory.claimedFacts,
                    message = msg.text,
                    detectedPatterns = if (result.isRisky) result.patterns else emptyList(),
                    riskLevel = if (result.isRisky) result.riskLevel else "none",
                ) { summaryRes ->
                    if (summaryRes.updated) {
                        BigSisStore.saveMemory(
                            applicationContext,
                            contact.id,
                            summaryRes.conversationSummary,
                            summaryRes.claimedFacts,
                        )
                        main.post { BigSisPlugin.notifyRiskEventsAvailable() }
                    }
                }
            }
        }
    }

    /** Monitored or on trial → that contact. Unknown first-time sender → a new trial. Otherwise null. */
    private fun resolveContact(state: BigSisStore.State, sender: String, platform: ChatPlatform): BigSisStore.MonitoredContact? {
        val pending = BigSisStore.pendingTrials(this)
        val all = state.contacts + pending
        ContactMatcher.match(all, sender, platform)?.let { return it }
        if (ContactMatcher.isKnown(all, sender, platform)) return null // paused, undecided, ignored, expired trial
        if (!isUnknownSender(sender, platform)) return null
        return BigSisStore.startTrial(this, sender, platform).also {
            main.post { BigSisPlugin.notifyRiskEventsAvailable() }
        }
    }

    /**
     * WhatsApp / Telegram: unsaved number (or a name not in the phone book, when contacts access was given).
     * Other apps: anyone she hasn't decided about yet counts as a new account.
     */
    private fun isUnknownSender(sender: String, platform: ChatPlatform): Boolean {
        if (!platform.phoneBook) return true
        if (ContactMatcher.looksLikeUnsavedSender(sender)) return !PhoneBook.contains(this, sender)
        return PhoneBook.granted(this) && !PhoneBook.contains(this, sender)
    }

    private val main = Handler(Looper.getMainLooper())

    companion object {
        fun isEnabled(ctx: Context): Boolean =
            NotificationManagerCompat.getEnabledListenerPackages(ctx).contains(ctx.packageName)

        /** Asks the system to reconnect the listener (e.g. after protection is switched back on). */
        fun rebind(ctx: Context) {
            runCatching { requestRebind(ComponentName(ctx, BigSisNotificationListener::class.java)) }
        }
    }
}

/** Routes a risky result to: the local risk profile, the web UI and the floating bubble. */
object AlertCenter {
    private val main = Handler(Looper.getMainLooper())

    fun onRisk(ctx: Context, alert: RiskAlert) {
        // 4.5: risk profile event — level, title, explanation and pattern labels; never the message text.
        BigSisStore.addRiskEvent(
            ctx,
            JSONObject()
                .put("contactId", alert.contactId)
                .put("risk_level", alert.result.riskLevel)
                .put("title", alert.result.title)
                .put("explanation", alert.result.explanation)
                .put("detected_patterns", JSONArray(alert.result.patterns))
                .put("platform", alert.platform?.key ?: "")
                .put("at", alert.at),
        )
        if (alert.quote.isNotEmpty()) IncidentQuotes.add(IncidentQuotes.Quote(alert.contactId, alert.at, alert.quote))
        main.post {
            runCatching { BigSisPlugin.notifyRiskEventsAvailable() }
                .onFailure { Log.w("BigSisAlertCenter", "notifyRiskEventsAvailable failed: ${it.javaClass.simpleName}") }
            show(ctx, alert)
        }
    }

    /** 4.6: bubble over the current app; if overlay permission is missing, a regular notification instead. */
    fun show(ctx: Context, alert: RiskAlert) {
        if (Settings.canDrawOverlays(ctx)) {
            OverlayController.show(ctx, alert)
        } else {
            Notifications.showRiskFallback(ctx, alert)
        }
    }
}
