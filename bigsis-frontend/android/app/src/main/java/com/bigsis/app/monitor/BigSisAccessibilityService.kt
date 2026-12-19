package com.bigsis.app.monitor

import android.accessibilityservice.AccessibilityService
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.bigsis.app.BigSisPlugin

class BigSisAccessibilityService : AccessibilityService() {

    private val main = Handler(Looper.getMainLooper())

    private var activeChatKey: String? = null
    private var lastSeenInChat: String? = null
    private var pendingPkg: String = "com.whatsapp"
    private var scrolledAwayFromBottom: Boolean = false

    private val scanRunnable = Runnable { scanActiveWindow() }

    private fun scanActiveWindow() {
        if (scrolledAwayFromBottom) return
        val state = BigSisStore.state(this)
        if (!state.synced || !state.protectionOn) return

        val root = rootInActiveWindow ?: return
        try {
            val rootPkg = root.packageName?.toString() ?: pendingPkg
            if (ChatPlatform.fromPackage(rootPkg) != ChatPlatform.WHATSAPP) return
            processWhatsAppWindow(root, rootPkg, state)
        } finally {
            @Suppress("DEPRECATION")
            runCatching { root.recycle() }
        }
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

        pendingPkg = pkg

        if (ev.eventType == AccessibilityEvent.TYPE_VIEW_SCROLLED) {
            val count = ev.itemCount
            val to = ev.toIndex
            scrolledAwayFromBottom = count > 0 && to >= 0 && to < count - 2
        } else {
            scrolledAwayFromBottom = false
        }

        main.removeCallbacks(scanRunnable)
        main.postDelayed(scanRunnable, 350L)
    }

    override fun onInterrupt() {
        main.removeCallbacks(scanRunnable)
    }

    override fun onDestroy() {
        main.removeCallbacks(scanRunnable)
        super.onDestroy()
    }

    private fun processWhatsAppWindow(root: AccessibilityNodeInfo, pkg: String, state: BigSisStore.State) {
        val sender = findSenderName(root, pkg)
        if (sender.isNullOrEmpty()) {
            activeChatKey = null
            lastSeenInChat = null
            return
        }

        if (isGroupChat(root, pkg)) return

        val lastIncoming = findLastIncomingMessage(root, pkg)
        val chatKey = ContactMatcher.normalize(sender).ifEmpty { sender }

        if (chatKey != activeChatKey) {
            activeChatKey = chatKey
            lastSeenInChat = lastIncoming
            return
        }

        if (lastIncoming.isNullOrEmpty() || lastIncoming == lastSeenInChat) return
        lastSeenInChat = lastIncoming
        if (MessageFilter.shouldSkip(lastIncoming)) return

        val contact = resolveContact(state, sender, ChatPlatform.WHATSAPP) ?: return

        val now = System.currentTimeMillis()
        val incoming = IncomingMessage(sender, lastIncoming, now, isGroup = false)
        if (!ConversationBuffer.isNew(contact.id, ChatPlatform.WHATSAPP, incoming)) return

        val recent = ConversationBuffer.recentTexts(contact.id, 3)
        ConversationBuffer.add(contact.id, CapturedMessage(sender, lastIncoming, now, ChatPlatform.WHATSAPP))

        Analyzer.analyze(state.apiUrl, contact.name, lastIncoming, recent) { result ->
            if (result.isRisky) {
                AlertCenter.onRisk(
                    applicationContext,
                    RiskAlert(
                        contactId = contact.id,
                        contactName = contact.name,
                        platform = ChatPlatform.WHATSAPP,
                        result = result,
                        quote = lastIncoming,
                        onTrial = contact.status == "trial",
                    ),
                )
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
            val text = node.text?.toString()?.trim().orEmpty()
            if (text.isEmpty()) continue
            if (!isOutgoingBubble(node, pkg)) return text
        }
        return null
    }

    private fun isOutgoingBubble(textNode: AccessibilityNodeInfo, pkg: String): Boolean {
        var container: AccessibilityNodeInfo? = textNode.parent
        var depth = 0
        while (container != null && depth < 4) {
            val cls = container.className?.toString().orEmpty()
            if (container.isScrollable || cls.contains("ListView") || cls.contains("RecyclerView")) {
                break
            }
            val siblingTexts = container.findAccessibilityNodeInfosByViewId("$pkg:id/message_text")
            if (siblingTexts != null && siblingTexts.size > 1) {
                break
            }
            val statusViews = container.findAccessibilityNodeInfosByViewId("$pkg:id/status")
            if (!statusViews.isNullOrEmpty()) return true
            container = container.parent
            depth++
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
