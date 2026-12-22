package com.bigsis.app.monitor

import android.view.accessibility.AccessibilityEvent
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MonitoringLogicTest {

    private fun contact(
        name: String,
        aliases: List<String> = emptyList(),
        phone: String = "",
        platforms: Set<String> = setOf("whatsapp", "telegram", "instagram"),
        paused: Boolean = false,
        handles: Map<String, String> = emptyMap(),
        status: String = "monitored",
        trialEndsAt: Long = 0L,
    ) = BigSisStore.MonitoredContact("id-$name", name, aliases, phone, platforms, paused, handles, status, trialEndsAt)

    @Test
    fun matchesPerAppUsername() {
        val list = listOf(
            contact("דניאל", platforms = setOf("instagram", "roblox"), handles = mapOf("instagram" to "dani_15", "roblox" to "DaniPlays")),
        )
        assertEquals("דניאל", ContactMatcher.match(list, "dani_15", ChatPlatform.INSTAGRAM)?.name)
        assertEquals("דניאל", ContactMatcher.match(list, "DaniPlays", ChatPlatform.ROBLOX)?.name)
        // A username only counts on its own app.
        assertNull(ContactMatcher.match(list, "DaniPlays", ChatPlatform.INSTAGRAM))
        assertNull(ContactMatcher.match(list, "dani_15", ChatPlatform.TIKTOK))
    }

    @Test
    fun trialIsActiveOnlyUntilItEnds() {
        val now = 1_000_000L
        val running = listOf(contact("shira", platforms = setOf("tiktok"), status = "trial", trialEndsAt = now + 1))
        val ended = listOf(contact("shira", platforms = setOf("tiktok"), status = "trial", trialEndsAt = now - 1))
        assertEquals("shira", ContactMatcher.match(running, "shira", ChatPlatform.TIKTOK, now)?.name)
        assertNull(ContactMatcher.match(ended, "shira", ChatPlatform.TIKTOK, now))
        // Ended trial / undecided / ignored people are still "known": never put on trial again.
        assertTrue(ContactMatcher.isKnown(ended, "shira", ChatPlatform.TIKTOK))
        val undecided = listOf(contact("maya", platforms = setOf("instagram"), status = "undecided"))
        assertNull(ContactMatcher.match(undecided, "maya", ChatPlatform.INSTAGRAM, now))
        assertTrue(ContactMatcher.isKnown(undecided, "maya", ChatPlatform.INSTAGRAM))
        assertFalse(ContactMatcher.isKnown(undecided, "someone_new", ChatPlatform.INSTAGRAM))
    }

    @Test
    fun recognisesUnsavedSendersAndStableTrialIds() {
        assertTrue(ContactMatcher.looksLikeUnsavedSender("+972 50-123-4567"))
        assertTrue(ContactMatcher.looksLikeUnsavedSender("\u202a+972 50-123-4567\u202c"))
        assertTrue(ContactMatcher.looksLikeUnsavedSender("~ Dana"))
        assertFalse(ContactMatcher.looksLikeUnsavedSender("אמא"))
        assertFalse(ContactMatcher.looksLikeUnsavedSender("dani2010"))
        assertEquals(
            ContactMatcher.trialId("+972 50-123-4567", ChatPlatform.WHATSAPP),
            ContactMatcher.trialId("050-1234567", ChatPlatform.WHATSAPP),
        )
        assertEquals("auto_tiktok_shirak22", ContactMatcher.trialId("Shira.K_22", ChatPlatform.TIKTOK))
    }

    @Test
    fun copingTipsFollowPatterns() {
        val tips = Coping.tipsFor(listOf("בידוד וסודיות", "מעבר לפלטפורמה פרטית"), "high")
        assertTrue(tips.any { it.contains("סוד") })
        assertTrue(tips.last().contains("105"))
        assertEquals(3, tips.size)
        assertEquals(2, Coping.tipsFor(emptyList(), "medium").size)
    }

    @Test
    fun newAppsAreRecognised() {
        assertEquals(ChatPlatform.TIKTOK, ChatPlatform.fromPackage("com.zhiliaoapp.musically"))
        assertEquals(ChatPlatform.SNAPCHAT, ChatPlatform.fromPackage("com.snapchat.android"))
        assertEquals(ChatPlatform.ROBLOX, ChatPlatform.fromPackage("com.roblox.client"))
        assertEquals(ChatPlatform.DISCORD, ChatPlatform.fromPackage("com.discord"))
        assertNull(ChatPlatform.fromPackage("com.android.chrome"))
    }

    @Test
    fun matchesAfterNormalisation() {
        val list = listOf(contact("Daniel_15"))
        // Case, punctuation, emoji, bidi marks and the "(3 messages)" suffix are ignored.
        assertEquals("Daniel_15", ContactMatcher.match(list, "\u200fdaniel 15 😎 (3 הודעות)", ChatPlatform.WHATSAPP)?.name)
        assertEquals("Daniel_15", ContactMatcher.match(list, "DANIEL.15", ChatPlatform.INSTAGRAM)?.name)
    }

    @Test
    fun hebrewNamesAndAliases() {
        val list = listOf(contact("עומר", aliases = listOf("Omer K", "omer.k.official")))
        assertEquals("עומר", ContactMatcher.match(list, "עומר", ChatPlatform.TELEGRAM)?.name)
        assertEquals("עומר", ContactMatcher.match(list, "omer_k_official", ChatPlatform.INSTAGRAM)?.name)
        assertEquals("עומר", ContactMatcher.match(list, "Omer K", ChatPlatform.WHATSAPP)?.name)
    }

    @Test
    fun doesNotMatchOthersOrPartialNames() {
        val list = listOf(contact("דני"))
        assertNull(ContactMatcher.match(list, "אמא", ChatPlatform.WHATSAPP))
        assertNull(ContactMatcher.match(list, "דניאלה", ChatPlatform.WHATSAPP))
        assertNull(ContactMatcher.match(list, "WhatsApp", ChatPlatform.WHATSAPP))
    }

    @Test
    fun respectsPlatformAndPause() {
        val onlyInsta = listOf(contact("yoav", platforms = setOf("instagram")))
        assertNull(ContactMatcher.match(onlyInsta, "yoav", ChatPlatform.WHATSAPP))
        assertEquals("yoav", ContactMatcher.match(onlyInsta, "yoav", ChatPlatform.INSTAGRAM)?.name)
        val paused = listOf(contact("yoav", paused = true))
        assertNull(ContactMatcher.match(paused, "yoav", ChatPlatform.INSTAGRAM))
    }

    @Test
    fun matchesUnsavedWhatsAppNumberToPhone() {
        val list = listOf(contact("מישהו מהמשחק", phone = "050-123-4567"))
        assertEquals("מישהו מהמשחק", ContactMatcher.match(list, "+972 50-123-4567", ChatPlatform.WHATSAPP)?.name)
        assertNull(ContactMatcher.match(list, "+972 50-123-4568", ChatPlatform.WHATSAPP))
        assertEquals("972501234567", ContactMatcher.phoneKey("00972501234567"))
        assertEquals("", ContactMatcher.phoneKey("12"))
    }

    @Test
    fun parsesRiskyServerResponse() {
        val json = JSONObject(
            """{"is_risky":true,"risk_level":"high","title":"בקשה לשמירת סוד","xray_explanation":"הסבר",
               "detected_patterns":["בידוד וסודיות",""],"suggested_replies":["a","b","c","d"],"suggest_documentation":true}""",
        )
        val r = AnalysisResult.fromJson(json)
        assertTrue(r.isRisky)
        assertEquals("high", r.riskLevel)
        assertEquals(listOf("בידוד וסודיות"), r.patterns)
        assertEquals(3, r.replies.size)
        assertTrue(r.suggestDocumentation)
    }

    @Test
    fun malformedOrSafeResponseIsNotRisky() {
        assertFalse(AnalysisResult.fromJson(JSONObject("""{"is_risky":true,"risk_level":"weird"}""")).isRisky)
        assertFalse(AnalysisResult.fromJson(JSONObject("""{"is_risky":false,"risk_level":"high"}""")).isRisky)
        assertFalse(AnalysisResult.fromJson(JSONObject("{}")).isRisky)
    }

    @Test
    fun dedupesRepostedNotifications() {
        ConversationBuffer.clear()
        val m1 = IncomingMessage("dana", "היי", 1000, false)
        val m2 = IncomingMessage("dana", "מה קורה", 2000, false)
        assertTrue(ConversationBuffer.isNew("c1", ChatPlatform.WHATSAPP, m1))
        assertTrue(ConversationBuffer.isNew("c1", ChatPlatform.WHATSAPP, m2))
        // WhatsApp re-posts the whole conversation: old messages are skipped.
        assertFalse(ConversationBuffer.isNew("c1", ChatPlatform.WHATSAPP, m1))
        assertFalse(ConversationBuffer.isNew("c1", ChatPlatform.WHATSAPP, m2))
        assertTrue(ConversationBuffer.isNew("c1", ChatPlatform.WHATSAPP, IncomingMessage("dana", "חדש", 3000, false)))
    }

    @Test
    fun filtersSystemAndEmptyMediaMessagesButKeepsFreeText() {
        val shouldSkip = listOf(
            "",
            "   ",
            "\u200e\u200f",
            "🎤 נשלחה הודעה קולית (0:02)",
            "\u200f🎤 נשלחה הודעה קולית (0:02)",
            "\u200e🎤\u200f נשלחה הודעה קולית (\u200e0:02\u200e)",
            "הודעה קולית (0:02)",
            "🎤 הודעה קולית (0:12)",
            "הודעה קולית",
            "Voice message (0:02)",
            "🎤 Voice message (0:12)",
            "Audio",
            "🎤 0:02",
            "📄 הקובץ נשלח: app-debug.apk",
            "\u200e📄 הקובץ נשלח: app-debug.apk",
            "הקובץ נשלח: app-debug.apk",
            "נשלח קובץ",
            "נשלח קובץ: app-debug.apk",
            "📄 app-debug.apk",
            "📄 מסמך (2 עמודים)",
            "app-debug.apk",
            "report.pdf • 4.1 MB",
            "📷 תמונה",
            "נשלחה תמונה",
            "📷 נשלחה תמונה",
            "נשלחו 3 תמונות",
            "תמונה",
            "📷 Photo",
            "Photo",
            "🎥 סרטון (0:15)",
            "נשלח סרטון (0:05)",
            "🎥 נשלח סרטון (0:05)",
            "סרטון",
            "Video",
            "💟 מדבקה",
            "נשלח סטיקר",
            "סטיקר",
            "Sticker",
            "מסמך",
            "Document (3 pages)",
            "👾 GIF",
            "GIF",
            "📍 מיקום",
            "איש קשר",
            "1️⃣ תמונה",
            "תמונה לצפייה חד-פעמית",
            "הודעה זו נמחקה",
            "🚫 This message was deleted",
            "שיחה שלא נענתה",
            "📞 שיחה קולית שלא נענתה",
            "הגיבה ב-👍 להודעה \"היי\"",
        )
        for (sample in shouldSkip) {
            assertTrue("Expected to skip: $sample", MessageFilter.shouldSkip(sample))
        }

        val shouldKeep = listOf(
            "היי מה קורה",
            "אל תספרי לאף אחד, זה הסוד שלנו",
            "את ממש בוגרת לגילך",
            "שלחי לי תמונה",
            "שלחי לי תמונה שלך",
            "תשלחי הודעה קולית",
            "בואי לשיחת וידאו",
            "תמחקי את ההודעה הזאת",
            "📷 תמונה בואי ניפגש לבד",
            "📷 תראי מה צילמתי, אל תספרי לאמא",
            "🎥 סרטון אל תספרי לאף אחד",
            "🎥 בואי נעבור לטלגרם",
            "report.pdf - אל תספרי לאף אחד מה יש בפנים",
            "https://t.me/somebody",
        )
        for (sample in shouldKeep) {
            assertFalse("Expected to keep: $sample", MessageFilter.shouldSkip(sample))
        }
    }

    @Test
    fun chatBaselineTrackerKeepsPerChatStateAcrossTransientMisses() {
        val tracker = ChatBaselineTracker()

        // First scan in chat A stores baseline without sending old message.
        assertNull(tracker.onMessageObserved("dana", "היי"))
        // Same message on next scan is ignored.
        assertNull(tracker.onMessageObserved("dana", "היי"))
        // Transient missing text in an already-tracked chat does not reset baseline.
        assertNull(tracker.onMessageObserved("dana", null))
        assertNull(tracker.onMessageObserved("dana", "היי"))
        // New incoming message is emitted.
        assertEquals("את ממש בוגרת לגילך", tracker.onMessageObserved("dana", "את ממש בוגרת לגילך"))
        // Rescan of the same new message is ignored.
        assertNull(tracker.onMessageObserved("dana", "את ממש בוגרת לגילך"))

        // Switching to chat B (initially no incoming messages) tracks B independently without wiping A.
        assertNull(tracker.onMessageObserved("omer", null))
        assertEquals("שלחי לי תמונה שלך", tracker.onMessageObserved("omer", "שלחי לי תמונה שלך"))
        // Returning to chat A still remembers its last message.
        assertNull(tracker.onMessageObserved("dana", "את ממש בוגרת לגילך"))
        assertEquals("בואי נעבור לטלגרם", tracker.onMessageObserved("dana", "בואי נעבור לטלגרם"))
    }

    @Test
    fun scrolledAwayFromBottomOnlyTriggersForMessageListScrolls() {
        assertTrue(
            isScrolledAwayFromBottom(
                eventType = AccessibilityEvent.TYPE_VIEW_SCROLLED,
                className = "android.widget.ListView",
                itemCount = 20,
                toIndex = 10,
            ),
        )
        assertFalse(
            isScrolledAwayFromBottom(
                eventType = AccessibilityEvent.TYPE_VIEW_SCROLLED,
                className = "android.widget.ListView",
                itemCount = 20,
                toIndex = 19,
            ),
        )
        assertFalse(
            isScrolledAwayFromBottom(
                eventType = AccessibilityEvent.TYPE_VIEW_SCROLLED,
                className = "android.widget.ListView",
                itemCount = 2,
                toIndex = 0,
            ),
        )
        assertFalse(
            isScrolledAwayFromBottom(
                eventType = AccessibilityEvent.TYPE_VIEW_SCROLLED,
                className = "android.widget.EditText",
                itemCount = 10,
                toIndex = 0,
            ),
        )
        assertFalse(
            isScrolledAwayFromBottom(
                eventType = AccessibilityEvent.TYPE_VIEW_SCROLLED,
                className = "android.widget.HorizontalScrollView",
                itemCount = 10,
                toIndex = 0,
            ),
        )
        assertFalse(
            isScrolledAwayFromBottom(
                eventType = AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED,
                className = "android.widget.ListView",
                itemCount = 20,
                toIndex = 0,
            ),
        )
    }

    @Test
    fun formatsConversationMemoryAndParsesSummaryUpdate() {
        val mem = BigSisStore.ConversationMemory(
            summary = "טוען שהוא בן 15.",
            claimedFacts = listOf("טוען שהוא בן 15", "אומר שגר בתל אביב"),
        )
        val formatted = mem.formatForPrompt()
        assertTrue(formatted.contains("בן 15"))
        assertTrue(formatted.contains("תל אביב"))

        val parsed = SummaryUpdateResult.fromJson(
            JSONObject(
                """{"updated":true,"conversation_summary":"סתירה בסיפור","claimed_facts":["טוען שהוא בן 15","סתירה: נוהג ברכב"],"contradiction_detected":true,"contradiction_note":"טען בן 15 וכעת נוהג"}""",
            ),
        )
        assertTrue(parsed.updated)
        assertTrue(parsed.contradictionDetected)
        assertEquals(2, parsed.claimedFacts.size)
        assertEquals("סתירה בסיפור", parsed.conversationSummary)
    }
}
