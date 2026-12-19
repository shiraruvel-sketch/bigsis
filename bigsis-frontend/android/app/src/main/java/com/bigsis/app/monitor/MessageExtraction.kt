package com.bigsis.app.monitor

import android.app.Notification
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import java.text.Normalizer

/**
 * Supported chat / social apps, in the same popularity order as src/services/platforms.js.
 * `phoneBook` apps show the name saved in the phone's contacts (or the raw number when unsaved).
 */
enum class ChatPlatform(val key: String, val label: String, val packages: Set<String>, val phoneBook: Boolean = false) {
    WHATSAPP("whatsapp", "וואטסאפ", setOf("com.whatsapp", "com.whatsapp.w4b"), phoneBook = true),
    INSTAGRAM("instagram", "אינסטגרם", setOf("com.instagram.android", "com.instagram.lite")),
    TIKTOK("tiktok", "טיקטוק", setOf("com.zhiliaoapp.musically", "com.ss.android.ugc.trill", "com.zhiliaoapp.musically.go")),
    SNAPCHAT("snapchat", "סנאפצ׳ט", setOf("com.snapchat.android")),
    TELEGRAM("telegram", "טלגרם", setOf("org.telegram.messenger", "org.telegram.messenger.web", "org.telegram.plus"), phoneBook = true),
    DISCORD("discord", "דיסקורד", setOf("com.discord")),
    ROBLOX("roblox", "רובלוקס", setOf("com.roblox.client")),
    X("x", "X (טוויטר)", setOf("com.twitter.android")),
    MESSENGER("messenger", "מסנג׳ר", setOf("com.facebook.orca", "com.facebook.mlite"));

    companion object {
        fun fromPackage(pkg: String): ChatPlatform? = entries.firstOrNull { pkg in it.packages }
        fun fromKey(key: String): ChatPlatform? = entries.firstOrNull { it.key == key }
    }
}

/** One incoming message pulled from a notification. */
data class IncomingMessage(val sender: String, val text: String, val timestamp: Long, val isGroup: Boolean)

/**
 * Pulls sender + text out of a chat notification.
 * Limitation (by design of Android): only what the notification shows is available —
 * long messages may be cut, several messages may be bundled, media has no text.
 */
object NotificationParser {

    fun parse(sbn: StatusBarNotification): List<IncomingMessage> {
        val n = sbn.notification ?: return emptyList()
        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return emptyList()
        if (n.flags and Notification.FLAG_ONGOING_EVENT != 0) return emptyList()

        // Preferred: MessagingStyle (WhatsApp, Telegram and newer Instagram use it).
        val style = runCatching { NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n) }.getOrNull()
        if (style != null && style.messages.isNotEmpty()) {
            val isGroup = style.isGroupConversation
            return style.messages.mapNotNull { m ->
                // A null person means the message was written by the user herself.
                val sender = m.person?.name?.toString()?.trim().orEmpty()
                val text = m.text?.toString()?.trim().orEmpty()
                if (sender.isEmpty() || text.isEmpty()) null
                else IncomingMessage(sender, text, m.timestamp, isGroup)
            }
        }

        // Fallback: plain title (= sender) and text (= content).
        val extras = n.extras ?: return emptyList()
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))
            ?.toString()?.trim().orEmpty()
        if (title.isEmpty() || text.isEmpty()) return emptyList()
        val isGroup = extras.getBoolean(Notification.EXTRA_IS_GROUP_CONVERSATION, false) ||
            extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE) != null ||
            looksLikeGroupTitle(title)
        return listOf(IncomingMessage(title, text, sbn.postTime, isGroup))
    }

    /** Old WhatsApp style for groups: "Group name: Sender" or "Sender @ Group name". */
    private fun looksLikeGroupTitle(title: String) = title.contains(": ") || title.contains(" @ ")
}

/**
 * Filters out automatic WhatsApp / chat-app system and media-only placeholders (e.g.
 * "📄 הקובץ נשלח: app-debug.apk", "🎤 נשלחה הודעה קולית (0:02)", "📷 תמונה", "הודעה זו נמחקה")
 * so they are never buffered or sent to `/analyze`. Captions with free text are preserved.
 */
object MessageFilter {
    private val invisible = Regex("[\\u200b\\u200e\\u200f\\u202a-\\u202e\\u2060-\\u2069\\ufeff\\ufe0e\\ufe0f]")
    private val multiSpace = Regex("[\\s\\u00a0\\u202f]+")
    private val leadingMediaIcon = Regex(
        "^(?:(?:📄|📷|📸|🖼|🎥|📹|🎤|🎙|🎵|🎧|💟|🏷|👾|🎞|📍|👤|📊|📞|🚫|📎|①|1\\u20e3)\\s*)+",
    )
    private val bareDuration = Regex("^\\(?\\d{1,2}:\\d{2}(?::\\d{2})?\\)?$")
    private val trailingMediaMeta = Regex(
        "(?:\\s*(?:\\(\\s*(?:\\d{1,2}:\\d{2}(?::\\d{2})?|\\d+\\s*(?:עמוד(?:ים)?|דף|דפים|pages?)|(?:עמוד|דף)\\s*\\d+|[\\d.,]+\\s*(?:kb|mb|gb|b|bytes?|ק\"ב|מ\"ב))\\s*\\)|[•·]\\s*(?:\\d+\\s*(?:עמוד(?:ים)?|דף|דפים|pages?)|(?:עמוד|דף)\\s*\\d+|[\\d.,]+\\s*(?:kb|mb|gb|b|bytes?|ק\"ב|מ\"ב))))+\\s*$",
        RegexOption.IGNORE_CASE,
    )
    private val passiveMediaPrefix = Regex(
        "^(?:(?:נשלחה?|נשלחו|התקבלה?|התקבלו)\\s+(?:\\d+\\s+)?|sent\\s+(?:an?\\s+|\\d+\\s+)?|\\d+\\s+)",
        RegexOption.IGNORE_CASE,
    )
    private val passiveMediaSuffix = Regex("\\s+(?:נשלחה?|נשלחו|התקבלה?|התקבלו)$")
    private val standaloneFileName = Regex(
        "^[^\\s/\\\\]{1,120}\\.(?:apk|pdf|docx?|xlsx?|pptx?|zip|rar|7z|mp[34]|m4a|wav|ogg|opus|jpe?g|png|gif|webp|heic|mov|avi|mkv|vcf|csv|txt)$",
        RegexOption.IGNORE_CASE,
    )
    private val reactionNotice = Regex(
        "^(?:הגיב(?:ה|/ה)?\\s+ב-.+\\s+להודעה\\s+\".*\"|reacted\\s+.+\\s+to\\s+\".*\")$",
        RegexOption.IGNORE_CASE,
    )

    private val systemPrefixes = listOf(
        "הקובץ נשלח:",
        "הקובץ נשלח :",
        "קובץ נשלח:",
        "קובץ נשלח :",
        "נשלח קובץ:",
        "נשלח קובץ :",
        "נשלח מסמך:",
        "נשלח מסמך :",
        "המסמך נשלח:",
        "המסמך נשלח :",
        "הקובץ התקבל:",
        "קובץ התקבל:",
        "התקבל קובץ:",
        "file sent:",
        "sent a file:",
        "sent file:",
        "document sent:",
        "sent a document:",
        "ההודעות והשיחות מוצפנות מקצה לקצה",
        "messages and calls are end-to-end encrypted",
        "ממתין להודעה זו",
        "waiting for this message",
    )

    private val emptyMediaAndSystemLabels = setOf(
        // Media placeholders (Hebrew)
        "תמונה",
        "תמונות",
        "סרטון",
        "סרטונים",
        "וידאו",
        "הודעה קולית",
        "הודעות קוליות",
        "הודעת קול",
        "קובץ שמע",
        "קבצי שמע",
        "אודיו",
        "שמע",
        "סטיקר",
        "סטיקרים",
        "מדבקה",
        "מדבקות",
        "מסמך",
        "מסמכים",
        "קובץ",
        "קבצים",
        "הקובץ נשלח",
        "המסמך נשלח",
        "גיף",
        "מיקום",
        "מיקום בזמן אמת",
        "איש קשר",
        "אנשי קשר",
        "סקר",
        "תמונה לצפייה חד-פעמית",
        "תמונה לצפייה חד פעמית",
        "סרטון לצפייה חד-פעמית",
        "סרטון לצפייה חד פעמית",
        "הודעה קולית לצפייה חד-פעמית",
        "הודעה קולית לצפייה חד פעמית",
        // Media placeholders (English)
        "photo",
        "photos",
        "image",
        "images",
        "picture",
        "pictures",
        "video",
        "videos",
        "voice message",
        "voice messages",
        "audio",
        "sticker",
        "stickers",
        "document",
        "documents",
        "file",
        "files",
        "gif",
        "location",
        "live location",
        "contact",
        "contacts",
        "poll",
        "view once photo",
        "view once video",
        "view once voice message",
        // Deleted / call system notices
        "הודעה זו נמחקה",
        "מחקת הודעה זו",
        "this message was deleted",
        "you deleted this message",
        "שיחה שלא נענתה",
        "שיחה קולית שלא נענתה",
        "שיחת וידאו שלא נענתה",
        "שיחה קולית",
        "שיחת וידאו",
        "missed call",
        "missed voice call",
        "missed video call",
        "missed group voice call",
        "missed group video call",
        "voice call",
        "video call",
    )

    fun shouldSkip(raw: String): Boolean {
        val clean = multiSpace.replace(invisible.replace(raw, ""), " ").trim()
        if (clean.isEmpty()) return true

        // Document / file system text starting with "📄" (e.g. "📄 הקובץ נשלח: app-debug.apk").
        if (clean.startsWith("📄")) return true

        val withoutIcon = leadingMediaIcon.replace(clean, "").trim()
        val hadIcon = withoutIcon.length != clean.length
        if (withoutIcon.isEmpty()) return true
        if (hadIcon && bareDuration.matches(withoutIcon)) return true

        val lower = withoutIcon.lowercase()
        if (systemPrefixes.any { lower.startsWith(it) }) return true

        val withoutMeta = trailingMediaMeta.replace(withoutIcon, "").trim()
        if (withoutMeta.isEmpty()) return true
        if (standaloneFileName.matches(withoutMeta)) return true

        val normalizedLabel = withoutMeta.lowercase().trimEnd('.')
        if (normalizedLabel in emptyMediaAndSystemLabels) return true

        val coreLabel = passiveMediaSuffix.replace(
            passiveMediaPrefix.replace(normalizedLabel, "").trim(),
            "",
        ).trim()
        if (coreLabel in emptyMediaAndSystemLabels) return true
        if (standaloneFileName.matches(coreLabel)) return true

        if (reactionNotice.matches(withoutIcon)) return true

        return false
    }
}

/** Matches a notification sender to the contact lists, after normalisation. */
object ContactMatcher {
    private val bidi = Regex("[\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]")
    private val countSuffix = Regex("\\s*\\(\\d+[^)]*\\)\\s*$") // "Dana (3 messages)"
    private val nonWord = Regex("[^\\p{L}\\p{N}]+")
    private val phoneLike = Regex("^[+\\d][\\d\\s\\-().]{6,}$")

    /** Lower-case, strip direction marks, punctuation, emoji and spaces. */
    fun normalize(s: String): String {
        val noBidi = bidi.replace(s, "")
        val noCount = countSuffix.replace(noBidi, "")
        val nfkc = Normalizer.normalize(noCount, Normalizer.Form.NFKC).lowercase()
        return nonWord.replace(nfkc, "")
    }

    /** Digits only, with Israeli local numbers converted to 972… so 050-1234567 == +972 50 123 4567. */
    fun phoneKey(s: String): String {
        var d = s.filter { it.isDigit() }
        if (d.startsWith("00")) d = d.drop(2)
        if (d.startsWith("0")) d = "972" + d.drop(1)
        return if (d.length >= 9) d else ""
    }

    /** WhatsApp shows an unsaved sender as a raw number, sometimes as "~ name". */
    fun looksLikeUnsavedSender(sender: String): Boolean {
        val clean = bidi.replace(sender, "").trim()
        return clean.startsWith("~") || phoneLike.matches(clean)
    }

    /** Same person on this app: the per-app username, the display name, an alias or the phone number. */
    fun matches(c: BigSisStore.MonitoredContact, sender: String, platform: ChatPlatform): Boolean {
        if (platform.key !in c.platforms) return false
        val key = normalize(sender)
        val phone = phoneKey(sender)
        if (key.isEmpty() && phone.isEmpty()) return false
        val names = listOfNotNull(c.handles[platform.key], c.name) + c.aliases
        val nameHit = key.isNotEmpty() && names.any { normalize(it) == key }
        val cPhone = phoneKey(c.phone)
        val phoneHit = phone.isNotEmpty() && cPhone.isNotEmpty() && phone == cPhone
        return nameHit || phoneHit
    }

    /** The actively monitored contact this message belongs to (permanent, or a running trial). */
    fun match(
        contacts: List<BigSisStore.MonitoredContact>,
        sender: String,
        platform: ChatPlatform,
        now: Long = System.currentTimeMillis(),
    ): BigSisStore.MonitoredContact? = contacts.firstOrNull { it.isActive(now) && matches(it, sender, platform) }

    /** Anyone she already decided about (any status, including paused / undecided / ignored). */
    fun isKnown(contacts: List<BigSisStore.MonitoredContact>, sender: String, platform: ChatPlatform): Boolean =
        contacts.any { matches(it, sender, platform) }

    /** Stable id for a sender put on trial, so the same person is never added twice. */
    fun trialId(sender: String, platform: ChatPlatform): String {
        val k = phoneKey(sender).ifEmpty { normalize(sender) }
        return "auto_${platform.key}_${k.ifEmpty { sender.hashCode().toUInt().toString() }}"
    }
}

/** A captured message, kept in RAM only (never written to disk unless the user documents it). */
data class CapturedMessage(val sender: String, val text: String, val timestamp: Long, val platform: ChatPlatform)

/**
 * RAM-only memory of recent messages per monitored contact:
 * the last 3 are sent to the server as context, and the documentation file (4.10) is built from them.
 */
object ConversationBuffer {
    private const val MAX_PER_CONTACT = 30
    private val byContact = HashMap<String, ArrayDeque<CapturedMessage>>()
    private val lastSeen = HashMap<String, Long>()
    private val lastText = HashMap<String, String>()

    /** True if this message was already processed (notifications are re-posted with old messages). */
    @Synchronized
    fun isNew(contactId: String, platform: ChatPlatform, msg: IncomingMessage): Boolean {
        val k = "${platform.key}|$contactId"
        val prevTs = lastSeen[k] ?: 0L
        val prevText = lastText[k]
        if (msg.timestamp < prevTs) return false
        if (msg.timestamp == prevTs && msg.text == prevText) return false
        // Fallback notifications without timestamps per message: drop an identical repeat.
        if (msg.text == prevText && msg.timestamp - prevTs < 60_000) return false
        lastSeen[k] = msg.timestamp
        lastText[k] = msg.text
        return true
    }

    @Synchronized
    fun recentTexts(contactId: String, count: Int): List<String> =
        byContact[contactId]?.takeLast(count)?.map { it.text } ?: emptyList()

    @Synchronized
    fun add(contactId: String, msg: CapturedMessage) {
        val q = byContact.getOrPut(contactId) { ArrayDeque() }
        q.addLast(msg)
        while (q.size > MAX_PER_CONTACT) q.removeFirst()
    }

    @Synchronized
    fun messages(contactId: String): List<CapturedMessage> = byContact[contactId]?.toList() ?: emptyList()

    @Synchronized
    fun clear() {
        byContact.clear()
        lastSeen.clear()
        lastText.clear()
    }
}
