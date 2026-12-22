package com.bigsis.app.monitor

import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** The server's fixed 7-field contract (chapter 8), normalised the same way as the web client. */
data class AnalysisResult(
    val isRisky: Boolean,
    val riskLevel: String,
    val title: String,
    val explanation: String,
    val patterns: List<String>,
    val replies: List<String>,
    val suggestDocumentation: Boolean,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("is_risky", isRisky)
        .put("risk_level", riskLevel)
        .put("title", title)
        .put("xray_explanation", explanation)
        .put("detected_patterns", JSONArray(patterns))
        .put("suggested_replies", JSONArray(replies))
        .put("suggest_documentation", suggestDocumentation)

    companion object {
        fun fromJson(o: JSONObject): AnalysisResult {
            val level = o.optString("risk_level").takeIf { it in setOf("none", "medium", "high") } ?: "none"
            val risky = o.optBoolean("is_risky", false) && level != "none"
            fun list(name: String) = o.optJSONArray(name)?.let { a ->
                (0 until a.length()).mapNotNull { a.optString(it).trim().takeIf { s -> s.isNotEmpty() } }
            } ?: emptyList()
            return AnalysisResult(
                isRisky = risky,
                riskLevel = if (risky) level else "none",
                title = o.optString("title").trim(),
                explanation = o.optString("xray_explanation").trim(),
                patterns = list("detected_patterns"),
                replies = list("suggested_replies").take(3),
                suggestDocumentation = o.optBoolean("suggest_documentation", false),
            )
        }
    }
}

/**
 * Sends one message (+ up to 3 previous ones as context) to POST /analyze.
 *
 * Fail-open: on any error nothing happens and the phone is never blocked — the call runs on a
 * background thread, so the chat app is never waiting for it.
 *
 * Timeouts: the spec asks for 3 s, but measured server latency for risky messages is 3–5 s
 * (the model writes a longer answer exactly when it matters), and a sleeping Render instance
 * needs ~30–60 s to wake up. A 3 s cut-off would silently drop most real alerts, so the first
 * attempt waits LIVE_TIMEOUT_MS and a single retry waits COLD_START_TIMEOUT_MS.
 */
/** Compact privacy-safe profile summary returned by POST /update-summary. */
data class SummaryUpdateResult(
    val updated: Boolean,
    val conversationSummary: String,
    val claimedFacts: List<String>,
    val contradictionDetected: Boolean,
    val contradictionNote: String,
) {
    companion object {
        fun fromJson(o: JSONObject): SummaryUpdateResult {
            val facts = o.optJSONArray("claimed_facts")?.let { a ->
                (0 until a.length()).mapNotNull { a.optString(it).trim().takeIf { s -> s.isNotEmpty() } }.take(6)
            } ?: emptyList()
            return SummaryUpdateResult(
                updated = o.optBoolean("updated", false),
                conversationSummary = o.optString("conversation_summary").trim().take(280),
                claimedFacts = facts,
                contradictionDetected = o.optBoolean("contradiction_detected", false),
                contradictionNote = o.optString("contradiction_note").trim().take(140),
            )
        }
    }
}

object Analyzer {
    private const val TAG = "BigSisAnalyzer"
    const val LIVE_TIMEOUT_MS = 20_000
    const val COLD_START_TIMEOUT_MS = 45_000
    const val SUMMARY_TIMEOUT_MS = 12_000

    private val executor = Executors.newSingleThreadExecutor()
    private val summaryExecutor = Executors.newSingleThreadExecutor()

    fun analyze(
        apiUrl: String,
        sender: String,
        message: String,
        recent: List<String>,
        conversationSummary: String = "",
        onResult: (AnalysisResult) -> Unit,
    ) {
        val payload = JSONObject()
            .put("sender", sender)
            .put("message", message)
            .put("recent_messages", JSONArray(recent.takeLast(3)))
        if (conversationSummary.isNotBlank()) {
            payload.put("conversation_summary", conversationSummary.trim().take(350))
        }
        val body = payload.toString()
        executor.execute {
            val raw = post("$apiUrl/analyze", body, LIVE_TIMEOUT_MS)
                ?: post("$apiUrl/analyze", body, COLD_START_TIMEOUT_MS)
                ?: return@execute // fail-open: silently skip
            val result = runCatching { AnalysisResult.fromJson(JSONObject(raw)) }
                .onFailure { Log.w(TAG, "json parse failed: ${it.javaClass.simpleName}") }
                .getOrNull() ?: return@execute
            Log.d(TAG, "parsed result: isRisky=${result.isRisky}, riskLevel=${result.riskLevel}")
            onResult(result)
        }
    }

    /**
     * Background update of the local per-conversation sandbox profile (POST /update-summary).
     * Runs on a separate thread so it never delays real-time /analyze alerts. Fail-open on errors.
     */
    fun updateSummary(
        apiUrl: String,
        currentSummary: String,
        claimedFacts: List<String>,
        message: String,
        detectedPatterns: List<String>,
        riskLevel: String,
        onResult: (SummaryUpdateResult) -> Unit,
    ) {
        val body = JSONObject()
            .put("current_summary", currentSummary.trim().take(300))
            .put("claimed_facts", JSONArray(claimedFacts.take(6)))
            .put("message", message.take(1500))
            .put("detected_patterns", JSONArray(detectedPatterns.take(3)))
            .put("risk_level", riskLevel.takeIf { it in setOf("none", "medium", "high") } ?: "none")
            .toString()
        summaryExecutor.execute {
            val raw = post("$apiUrl/update-summary", body, SUMMARY_TIMEOUT_MS) ?: return@execute
            val result = runCatching { SummaryUpdateResult.fromJson(JSONObject(raw)) }
                .onFailure { Log.w(TAG, "summary json parse failed: ${it.javaClass.simpleName}") }
                .getOrNull() ?: return@execute
            onResult(result)
        }
    }

    /** Wakes up a sleeping server (Render free tier) so the first real message is fast. */
    fun warmUp(apiUrl: String) {
        executor.execute { get("$apiUrl/health", COLD_START_TIMEOUT_MS) }
    }

    private fun post(url: String, body: String, timeoutMs: Int): String? = request(url, timeoutMs) { conn ->
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
    }

    private fun get(url: String, timeoutMs: Int): String? = request(url, timeoutMs) { it.requestMethod = "GET" }

    private fun request(url: String, timeoutMs: Int, prepare: (HttpURLConnection) -> Unit): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                setRequestProperty("Accept", "application/json")
            }
            prepare(conn)
            val code = conn.responseCode
            if (code !in 200..299) {
                Log.w(TAG, "request returned HTTP $code")
                null
            } else {
                conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            }
        } catch (e: Exception) {
            // Zero-PII logging: never log message content.
            Log.w(TAG, "request failed: ${e.javaClass.simpleName}")
            null
        } finally {
            conn?.disconnect()
        }
    }
}
