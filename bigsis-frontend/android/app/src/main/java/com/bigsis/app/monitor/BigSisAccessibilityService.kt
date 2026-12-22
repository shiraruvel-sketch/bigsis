package com.bigsis.app.monitor

import android.accessibilityservice.AccessibilityService
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import com.bigsis.app.BigSisPlugin

/**
 * Tracks the last observed incoming message per chat so transient `findSenderName() == null`
 * glitches never reset a chat's baseline and swallow the next incoming message.
 */
internal class ChatBaselineTracker(private val maxChats: Int = 50) {
    private val lastSeen = LinkedHashMap<String, String>()

    fun onMessageObserved(chatKey: String, lastIncoming: String?): String? {
        if (chatKey !in lastSeen) {
            put(chatKey, lastIncoming.orEmpty())
            return null
        }
        if (lastIncoming.isNullOrEmpty() || lastIncoming == lastSeen[chatKey]) {
            return null
        }
        put(chatKey, lastIncoming)
        return lastIncoming
    }

    fun clear() {
        lastSeen.clear()
    }

    private fun put(chatKey: String, value: String) {
        lastSeen.remove(chatKey)
        lastSeen[chatKey] = value
        while (lastSeen.size > maxChats) {
            val oldest = lastSeen.entries.firstOrNull()?.key ?: break
            lastSeen.remove(oldest)
        }
    }
}

internal fun isScrolledAwayFromBottom(
    eventType: Int,
    className: String?,
    itemCount: Int,
    toIndex: Int,
): Boolean {
    if (eventType != AccessibilityEvent.TYPE_VIEW_SCROLLED) return false
    val cls = className.orEmpty()
    if (cls.contains("HorizontalScrollView") || cls.contains("EditText")) return false
    return itemCount >= 3 && toIndex >= 0 && toIndex < itemCount - 2
}

class BigSisAccessibilityService : AccessibilityService() {

    private val main = Handler(Looper.getMainLooper())

    private val chatTracker = ChatBaselineTracker()
    private var scrolledAwayFromBottom: Boolean = false

    private val scanRunnable = Runnable { scanActiveWindow() }

    private fun scanActiveWindow() {
        if (scrolledAwayFromBottom) return
        val state = BigSisStore.state(this)
        if (!state.synced || !state.protectionOn) return

        val (root, rootPkg) = findWhatsAppRoot() ?: return
        try {
            processWhatsAppWindow(root, rootPkg, state)
        } finally {
            recycleQuietly(root)
        }
    }

    private fun findWhatsAppRoot(): Pair<AccessibilityNodeInfo, String>? {
        val active = rootInActiveWindow
        if (active != null) {
            val activePkg = active.packageName?.toString().orEmpty()
            if (ChatPlatform.fromPackage(activePkg) == ChatPlatform.WHATSAPP) {
                return active to activePkg
            }
            recycleQuietly(active)
        }

        val allWindows = runCatching { windows }.getOrNull() ?: return null
        val ordered = allWindows.sortedByDescending { if (it.isActive) 1 else 0 }
        for (window in ordered) {
            if (window.type != AccessibilityWindowInfo.TYPE_APPLICATION) continue
            val root = runCatching { window.root }.getOrNull() ?: continue
            val pkg = root.packageName?.toString().orEmpty()
            if (ChatPlatform.fromPackage(pkg) == ChatPlatform.WHATSAPP) {
                return root to pkg
            }
            recycleQuietly(root)
        }
        return null
    }

    private fun recycleQuietly(node: AccessibilityNodeInfo?) {
        if (node == null) return
        @Suppress("DEPRECATION")
        runCatching { node.recycle() }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        val state = BigSisStore.state(this)
        if (state.synced && state.protectionOn) {
            ProtectionService.start(this)
            Analyzer.warmUp(state.apiUrl)
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val ev = event ?: return
        val pkg = ev.packageName?.toString() ?: return
        if (ChatPlatform.fromPackage(pkg) != ChatPlatform.WHATSAPP) return

        scrolledAwayFromBottom = if (ev.eventType == AccessibilityEvent.TYPE_VIEW_SCROLLED) {
            isScrolledAwayFromBottom(
                eventType = ev.eventType,
                className = ev.className?.toString(),
                itemCount = ev.itemCount,
                toIndex = ev.toIndex,
            )
        } else {
            false
        }

        main.removeCallbacks(scanRunnable)
        main.postDelayed(scanRunnable, 350L)
    }

    override fun onInterrupt() {
        main.removeCallbacks(scanRunnable)
    }

    override fun onDestroy() {
        main.removeCallbacks(scanRunnable)
        chatTracker.clear()
        super.onDestroy()
    }

    private fun processWhatsAppWindow(root: AccessibilityNodeInfo, pkg: String, state: BigSisStore.State) {
        val sender = findSenderName(root, pkg)
        if (sender.isNullOrEmpty()) {
            return
        }

        if (isGroupChat(root, pkg)) return

        val lastIncoming = findLastIncomingMessage(root, pkg)
        val chatKey = ContactMatcher.normalize(sender).ifEmpty { sender }

        val newIncoming = chatTracker.onMessageObserved(chatKey, lastIncoming) ?: return
        if (MessageFilter.shouldSkip(newIncoming)) return

        val contact = resolveContact(state, sender, ChatPlatform.WHATSAPP) ?: return

        val now = System.currentTimeMillis()
        val incoming = IncomingMessage(sender, newIncoming, now, isGroup = false)
        if (!ConversationBuffer.isNew(contact.id, ChatPlatform.WHATSAPP, incoming)) return

        val recent = ConversationBuffer.recentTexts(contact.id, 3)
        ConversationBuffer.add(contact.id, CapturedMessage(sender, newIncoming, now, ChatPlatform.WHATSAPP))
        val memory = BigSisStore.getMemory(applicationContext, contact.id)

        Analyzer.analyze(
            apiUrl = state.apiUrl,
            sender = contact.name,
            message = newIncoming,
            recent = recent,
            conversationSummary = memory.formatForPrompt(),
        ) { result ->
            if (result.isRisky) {
                AlertCenter.onRisk(
                    applicationContext,
                    RiskAlert(
                        contactId = contact.id,
                        contactName = contact.name,
                        platform = ChatPlatform.WHATSAPP,
                        result = result,
                        quote = newIncoming,
                        onTrial = contact.status == "trial",
                    ),
                )
            }
            Analyzer.updateSummary(
                apiUrl = state.apiUrl,
                currentSummary = memory.summary,
                claimedFacts = memory.claimedFacts,
                message = newIncoming,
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

    private fun findSenderName(root: AccessibilityNodeInfo, pkg: String): String? {
        val ids = listOf(
            "$pkg:id/conversation_contact_name",
            "$pkg:id/conversation_contact_name_tv",
            "$pkg:id/toolbar_title",
        )
        for (id in ids) {
            val text = findFirstText(root, id)
            if (!text.isNullOrEmpty()) return text
        }
        return null
    }

    private fun findFirstText(root: AccessibilityNodeInfo, viewId: String): String? {
        val nodes = root.findAccessibilityNodeInfosByViewId(viewId) ?: return null
        return nodes.firstNotNullOfOrNull { it.text?.toString()?.trim()?.takeIf { s -> s.isNotEmpty() } }
    }

    private fun isGroupChat(root: AccessibilityNodeInfo, pkg: String): Boolean {
        val groupSenderLabels = root.findAccessibilityNodeInfosByViewId("$pkg:id/name_in_group_tv")
        return !groupSenderLabels.isNullOrEmpty()
    }

    private fun findLastIncomingMessage(root: AccessibilityNodeInfo, pkg: String): String? {
        val textNodes = root.findAccessibilityNodeInfosByViewId("$pkg:id/message_text")
        if (textNodes.isNullOrEmpty()) return null

        for (i in textNodes.indices.reversed()) {
            val node = textNodes[i]
            if (isInsideQuotedMessage(node, root)) continue
            val text = node.text?.toString()?.trim().orEmpty()
            if (text.isEmpty()) continue
            if (!isOutgoingBubble(node, pkg)) return text
        }
        return null
    }

    private fun isOutgoingBubble(textNode: AccessibilityNodeInfo, pkg: String): Boolean {
        var current: AccessibilityNodeInfo? = textNode
        var depth = 0
        while (current != null && depth < 4) {
            val parent = current.parent ?: break
            if (isListContainer(parent)) {
                if (current !== textNode && hasDirectBubbleStatus(current, pkg)) {
                    return true
                }
                break
            }
            if (containsMultipleMessages(parent, pkg)) {
                break
            }
            if (hasDirectBubbleStatus(parent, pkg)) {
                return true
            }
            if (parent.collectionItemInfo != null) {
                break
            }
            current = parent
            depth++
        }
        return false
    }

    private fun isListContainer(node: AccessibilityNodeInfo): Boolean {
        if (node.isScrollable || node.collectionInfo != null) return true
        val cls = node.className?.toString().orEmpty()
        return cls.contains("ListView") || cls.contains("RecyclerView")
    }

    private fun containsMultipleMessages(container: AccessibilityNodeInfo, pkg: String): Boolean {
        val texts = container.findAccessibilityNodeInfosByViewId("$pkg:id/message_text")
        if (texts != null && texts.count { !isInsideQuotedMessage(it, container) } > 1) return true
        val dates = container.findAccessibilityNodeInfosByViewId("$pkg:id/date")
        if (dates != null && dates.count { !isInsideQuotedMessage(it, container) } > 1) return true
        val dateWrappers = container.findAccessibilityNodeInfosByViewId("$pkg:id/date_wrapper")
        if (dateWrappers != null && dateWrappers.count { !isInsideQuotedMessage(it, container) } > 1) return true
        return false
    }

    private fun hasDirectBubbleStatus(container: AccessibilityNodeInfo, pkg: String): Boolean {
        val statusViews = container.findAccessibilityNodeInfosByViewId("$pkg:id/status")
        if (statusViews.isNullOrEmpty()) return false
        return statusViews.any { !isInsideQuotedMessage(it, container) }
    }

    private fun isInsideQuotedMessage(
        node: AccessibilityNodeInfo,
        stopAt: AccessibilityNodeInfo? = null,
    ): Boolean {
        var cur: AccessibilityNodeInfo? = node
        var steps = 0
        while (cur != null && cur != stopAt && steps < 8) {
            val id = cur.viewIdResourceName?.lowercase().orEmpty()
            if (id.contains("quoted")) return true
            cur = cur.parent
            steps++
        }
        return false
    }

    private fun resolveContact(
        state: BigSisStore.State,
        sender: String,
        platform: ChatPlatform,
    ): BigSisStore.MonitoredContact? {
        val pending = BigSisStore.pendingTrials(this)
        val all = state.contacts + pending
        ContactMatcher.match(all, sender, platform)?.let { return it }
        if (ContactMatcher.isKnown(all, sender, platform)) return null
        if (!isUnknownSender(sender, platform)) return null
        return BigSisStore.startTrial(this, sender, platform).also {
            main.post { BigSisPlugin.notifyRiskEventsAvailable() }
        }
    }

    private fun isUnknownSender(sender: String, platform: ChatPlatform): Boolean {
        if (!platform.phoneBook) return true
        if (ContactMatcher.looksLikeUnsavedSender(sender)) return !PhoneBook.contains(this, sender)
        return PhoneBook.granted(this) && !PhoneBook.contains(this, sender)
    }
}
