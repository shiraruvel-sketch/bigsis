package com.bigsis.app.monitor

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Local, app-private storage shared by the background services and the web UI.
 *
 * The React UI is the source of truth for contacts and settings; it pushes a mirror here
 * (BigSisPlugin.syncState) so the notification listener can work while the UI is closed.
 * Stored: contact names/aliases/per-app names/phone/platforms/status, emergency contacts, protection
 * switch, server URL, pending risk events (contact id, level, title, explanation, pattern labels, time)
 * and pending contact events (new senders put on trial, "add to permanent monitoring" taps).
 * Never stored: message text. Captured messages live only in RAM (ConversationBuffer).
 */
object BigSisStore {
    private const val PREFS = "bigsis_native"
    private const val KEY_STATE = "state"
    private const val KEY_EVENTS = "risk_events"
    private const val KEY_CONTACT_EVENTS = "contact_events"
    private const val KEY_SUMMARIES = "conversation_summaries"
    private const val MAX_EVENTS = 100
    private const val DAY_MS = 24L * 60 * 60 * 1000
    const val DEFAULT_TRIAL_DAYS = 5

    const val DEFAULT_API_URL = "https://bigsis-backend-g9kb.onrender.com"

    /**
     * status: "monitored" (permanent), "trial" (unknown sender, monitored until trialEndsAt),
     * "undecided" / "ignored" (known, not monitored).
     */
    data class MonitoredContact(
        val id: String,
        val name: String,
        val aliases: List<String>,
        val phone: String,
        val platforms: Set<String>,
        val paused: Boolean,
        val handles: Map<String, String> = emptyMap(),
        val status: String = "monitored",
        val trialEndsAt: Long = 0L,
        val conversationSummary: String = "",
        val claimedFacts: List<String> = emptyList(),
        val summaryUpdatedAt: Long = 0L,
    ) {
        fun isActive(now: Long): Boolean =
            !paused && (status == "monitored" || (status == "trial" && trialEndsAt > now))

        val isTrial: Boolean get() = status == "trial" || status == "undecided"
    }

    data class EmergencyContact(val name: String, val phone: String, val relation: String)

    /** Privacy-safe per-conversation factual profile kept only in the app's private sandbox. */
    data class ConversationMemory(
        val summary: String = "",
        val claimedFacts: List<String> = emptyList(),
        val updatedAt: Long = 0L,
    ) {
        fun formatForPrompt(): String {
            val s = summary.trim().take(280)
            val facts = claimedFacts.map { it.trim().take(80) }.filter { it.isNotEmpty() }.take(6)
            if (s.isEmpty() && facts.isEmpty()) return ""
            if (s.isNotEmpty() && facts.isNotEmpty()) {
                val missing = facts.filter { !s.contains(it) }
                return if (missing.isNotEmpty()) "$s (${missing.joinToString(" · ")})".take(340) else s
            }
            return s.ifEmpty { facts.joinToString(" · ").take(340) }
        }
    }

    data class State(
        val synced: Boolean,
        val protectionOn: Boolean,
        val apiUrl: String,
        val contacts: List<MonitoredContact>,
        val emergency: List<EmergencyContact>,
        val trialDays: Int = DEFAULT_TRIAL_DAYS,
    )

    @Volatile private var cached: State? = null

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun state(ctx: Context): State {
        cached?.let { return it }
        val raw = prefs(ctx).getString(KEY_STATE, null)
        val parsed = if (raw == null) null else runCatching { parse(JSONObject(raw)) }.getOrNull()
        val result = parsed ?: State(false, false, DEFAULT_API_URL, emptyList(), emptyList())
        cached = result
        return result
    }

    /** Saves the mirror pushed from the web UI. Returns the parsed state. */
    fun saveState(ctx: Context, json: JSONObject): State {
        val parsed = parse(json)
        prefs(ctx).edit().putString(KEY_STATE, json.toString()).apply()
        cached = parsed
        reconcileSyncedMemories(ctx, parsed.contacts)
        return parsed
    }

    /**
     * Reads the latest local sandbox memory for a conversation:
     * prefers the background sandbox override if newer than the synced UI state.
     */
    @Synchronized
    fun getMemory(ctx: Context, contactId: String): ConversationMemory {
        val syncedContact = state(ctx).contacts.firstOrNull { it.id == contactId }
        val syncedMem = if (syncedContact != null) {
            ConversationMemory(
                summary = syncedContact.conversationSummary,
                claimedFacts = syncedContact.claimedFacts,
                updatedAt = syncedContact.summaryUpdatedAt,
            )
        } else {
            ConversationMemory()
        }
        val map = runCatching { JSONObject(prefs(ctx).getString(KEY_SUMMARIES, "{}")) }.getOrDefault(JSONObject())
        val localObj = map.optJSONObject(contactId) ?: return syncedMem
        val localMem = ConversationMemory(
            summary = localObj.optString("conversation_summary").trim(),
            claimedFacts = localObj.optJSONArray("claimed_facts").strings().take(6),
            updatedAt = localObj.optLong("updatedAt", 0L),
        )
        return if (localMem.updatedAt >= syncedMem.updatedAt) localMem else syncedMem
    }

    /**
     * Saves a compact, privacy-safe factual profile summary in the app's private sandbox
     * and queues a sync event so the React UI updates automatically on next open.
     */
    @Synchronized
    fun saveMemory(
        ctx: Context,
        contactId: String,
        summary: String,
        claimedFacts: List<String>,
        at: Long = System.currentTimeMillis(),
    ) {
        val cleanSummary = summary.trim().take(280)
        val cleanFacts = claimedFacts.map { it.trim().take(80) }.filter { it.isNotEmpty() }.distinct().take(6)
        val map = runCatching { JSONObject(prefs(ctx).getString(KEY_SUMMARIES, "{}")) }.getOrDefault(JSONObject())
        map.put(
            contactId,
            JSONObject()
                .put("conversation_summary", cleanSummary)
                .put("claimed_facts", JSONArray(cleanFacts))
                .put("updatedAt", at),
        )
        prefs(ctx).edit().putString(KEY_SUMMARIES, map.toString()).apply()
        addContactEvent(
            ctx,
            JSONObject()
                .put("type", "summary")
                .put("contactId", contactId)
                .put("conversation_summary", cleanSummary)
                .put("claimed_facts", JSONArray(cleanFacts))
                .put("at", at),
        )
    }

    /** Keeps sandbox summaries aligned when the user clears or resets a summary from the UI. */
    @Synchronized
    private fun reconcileSyncedMemories(ctx: Context, contacts: List<MonitoredContact>) {
        val raw = prefs(ctx).getString(KEY_SUMMARIES, null) ?: return
        val map = runCatching { JSONObject(raw) }.getOrNull() ?: return
        var dirty = false
        for (c in contacts) {
            val local = map.optJSONObject(c.id) ?: continue
            val localAt = local.optLong("updatedAt", 0L)
            if (c.summaryUpdatedAt >= localAt) {
                if (c.conversationSummary.isEmpty() && c.claimedFacts.isEmpty()) {
                    map.remove(c.id)
                } else {
                    map.put(
                        c.id,
                        JSONObject()
                            .put("conversation_summary", c.conversationSummary)
                            .put("claimed_facts", JSONArray(c.claimedFacts))
                            .put("updatedAt", c.summaryUpdatedAt),
                    )
                }
                dirty = true
            }
        }
        if (dirty) prefs(ctx).edit().putString(KEY_SUMMARIES, map.toString()).apply()
    }

    /** Used by the "turn off" action on the persistent notification. */
    fun setProtectionOn(ctx: Context, on: Boolean) {
        val raw = prefs(ctx).getString(KEY_STATE, null) ?: return
        val json = runCatching { JSONObject(raw) }.getOrNull() ?: return
        json.put("protectionOn", on)
        saveState(ctx, json)
    }

    @Synchronized
    fun addRiskEvent(ctx: Context, event: JSONObject) {
        val list = runCatching { JSONArray(prefs(ctx).getString(KEY_EVENTS, "[]")) }.getOrDefault(JSONArray())
        list.put(event)
        while (list.length() > MAX_EVENTS) list.remove(0)
        prefs(ctx).edit().putString(KEY_EVENTS, list.toString()).apply()
    }

    @Synchronized
    fun consumeRiskEvents(ctx: Context): JSONArray {
        val list = runCatching { JSONArray(prefs(ctx).getString(KEY_EVENTS, "[]")) }.getOrDefault(JSONArray())
        prefs(ctx).edit().remove(KEY_EVENTS).apply()
        return list
    }

    // ------------------------------------------------------------ contact events (opt-out model)

    @Synchronized
    private fun addContactEvent(ctx: Context, event: JSONObject) {
        val list = runCatching { JSONArray(prefs(ctx).getString(KEY_CONTACT_EVENTS, "[]")) }.getOrDefault(JSONArray())
        list.put(event)
        while (list.length() > MAX_EVENTS) list.remove(0)
        prefs(ctx).edit().putString(KEY_CONTACT_EVENTS, list.toString()).apply()
    }

    @Synchronized
    fun consumeContactEvents(ctx: Context): JSONArray {
        val list = runCatching { JSONArray(prefs(ctx).getString(KEY_CONTACT_EVENTS, "[]")) }.getOrDefault(JSONArray())
        prefs(ctx).edit().remove(KEY_CONTACT_EVENTS).apply()
        return list
    }

    /** Senders put on trial in the background that the UI has not picked up yet. */
    @Synchronized
    fun pendingTrials(ctx: Context): List<MonitoredContact> {
        val list = runCatching { JSONArray(prefs(ctx).getString(KEY_CONTACT_EVENTS, "[]")) }.getOrDefault(JSONArray())
        val promoted = (0 until list.length()).mapNotNull { list.optJSONObject(it) }
            .filter { it.optString("type") == "promote" }.map { it.optString("id") }.toSet()
        return (0 until list.length()).mapNotNull { list.optJSONObject(it) }
            .filter { it.optString("type") == "trial" }
            .map { e ->
                MonitoredContact(
                    id = e.optString("id"),
                    name = e.optString("name"),
                    aliases = emptyList(),
                    phone = e.optString("phone"),
                    platforms = setOf(e.optString("platform")),
                    paused = false,
                    handles = mapOf(e.optString("platform") to e.optString("handle")),
                    status = if (e.optString("id") in promoted) "monitored" else "trial",
                    trialEndsAt = e.optLong("trialEndsAt"),
                )
            }
    }

    /** An unknown sender wrote first → monitored automatically for `trialDays`. Returns the new contact. */
    fun startTrial(ctx: Context, sender: String, platform: ChatPlatform): MonitoredContact {
        val days = state(ctx).trialDays
        val phone = if (ContactMatcher.looksLikeUnsavedSender(sender)) sender.trim().removePrefix("~").trim() else ""
        val contact = MonitoredContact(
            id = ContactMatcher.trialId(sender, platform),
            name = sender.trim().removePrefix("~").trim(),
            aliases = emptyList(),
            phone = phone,
            platforms = setOf(platform.key),
            paused = false,
            handles = mapOf(platform.key to sender.trim()),
            status = "trial",
            trialEndsAt = System.currentTimeMillis() + days * DAY_MS,
        )
        addContactEvent(
            ctx,
            JSONObject()
                .put("type", "trial")
                .put("id", contact.id)
                .put("name", contact.name)
                .put("platform", platform.key)
                .put("handle", sender.trim())
                .put("phone", phone)
                .put("trialEndsAt", contact.trialEndsAt),
        )
        return contact
    }

    /** "Add to permanent monitoring" from the bubble: takes effect now, and the UI is told on next open. */
    fun promote(ctx: Context, contactId: String) {
        addContactEvent(ctx, JSONObject().put("type", "promote").put("id", contactId))
        val raw = prefs(ctx).getString(KEY_STATE, null) ?: return
        val json = runCatching { JSONObject(raw) }.getOrNull() ?: return
        val arr = json.optJSONArray("contacts") ?: return
        for (i in 0 until arr.length()) {
            val c = arr.optJSONObject(i) ?: continue
            if (c.optString("id") == contactId) c.put("status", "monitored").put("trialEndsAt", 0)
        }
        saveState(ctx, json)
    }

    fun clearAll(ctx: Context) {
        prefs(ctx).edit().clear().apply()
        cached = null
    }

    private fun parse(json: JSONObject): State {
        val contacts = mutableListOf<MonitoredContact>()
        json.optJSONArray("contacts")?.let { arr ->
            for (i in 0 until arr.length()) {
                val c = arr.optJSONObject(i) ?: continue
                val name = c.optString("name").trim()
                if (name.isEmpty()) continue
                contacts += MonitoredContact(
                    id = c.optString("id"),
                    name = name,
                    aliases = c.optJSONArray("aliases").strings(),
                    phone = c.optString("phone"),
                    platforms = c.optJSONArray("platforms").strings().toSet(),
                    paused = c.optBoolean("paused", false),
                    handles = c.optJSONObject("handles")?.let { h ->
                        h.keys().asSequence().mapNotNull { k -> h.optString(k).trim().takeIf { it.isNotEmpty() }?.let { k to it } }.toMap()
                    } ?: emptyMap(),
                    status = c.optString("status").ifEmpty { "monitored" },
                    trialEndsAt = c.optLong("trialEndsAt", 0L),
                    conversationSummary = c.optString("conversation_summary").trim().take(280),
                    claimedFacts = c.optJSONArray("claimed_facts").strings().take(6),
                    summaryUpdatedAt = c.optLong("summaryUpdatedAt", 0L),
                )
            }
        }
        val emergency = mutableListOf<EmergencyContact>()
        json.optJSONArray("emergency")?.let { arr ->
            for (i in 0 until arr.length()) {
                val e = arr.optJSONObject(i) ?: continue
                val phone = e.optString("phone").trim()
                if (phone.isEmpty()) continue
                emergency += EmergencyContact(e.optString("name"), phone, e.optString("relation"))
            }
        }
        val api = json.optString("apiUrl").trim().trimEnd('/')
        return State(
            synced = true,
            protectionOn = json.optBoolean("protectionOn", true),
            apiUrl = if (api.startsWith("http")) api else DEFAULT_API_URL,
            contacts = contacts,
            emergency = emergency.take(3),
            trialDays = json.optInt("trialDays", DEFAULT_TRIAL_DAYS).coerceIn(1, 30),
        )
    }

    private fun JSONArray?.strings(): List<String> {
        if (this == null) return emptyList()
        return (0 until length()).mapNotNull { optString(it).trim().takeIf { s -> s.isNotEmpty() } }
    }
}
