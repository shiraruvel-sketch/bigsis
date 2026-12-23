package com.bigsis.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.ContactsContract
import android.provider.Settings
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import com.bigsis.app.monitor.AlertCenter
import com.bigsis.app.monitor.AnalysisResult
import com.bigsis.app.monitor.BigSisNotificationListener
import com.bigsis.app.monitor.BigSisStore
import com.bigsis.app.monitor.ChatPlatform
import com.bigsis.app.monitor.ConversationBuffer
import com.bigsis.app.monitor.DeviceActions
import com.bigsis.app.monitor.IncidentQuotes
import com.bigsis.app.monitor.OverlayController
import com.bigsis.app.monitor.PhoneBook
import com.bigsis.app.monitor.ProtectionService
import com.bigsis.app.monitor.RiskAlert
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONObject

/**
 * Bridge between the React UI (src/services/native.js) and the native protection layer.
 */
@CapacitorPlugin(
    name = "BigSis",
    permissions = [
        Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS]),
        Permission(alias = "contacts", strings = [Manifest.permission.READ_CONTACTS]),
    ],
)
class BigSisPlugin : Plugin() {

    private var pendingRoute: String? = null

    override fun load() {
        instance = this
        pendingRoute = activity?.intent?.getStringExtra(MainActivity.EXTRA_ROUTE)
    }

    override fun handleOnDestroy() {
        if (instance === this) instance = null
    }

    override fun handleOnResume() {
        notifyListeners("appResumed", JSObject())
    }

    override fun handleOnNewIntent(intent: Intent) {
        val route = intent.getStringExtra(MainActivity.EXTRA_ROUTE) ?: return
        intent.removeExtra(MainActivity.EXTRA_ROUTE)
        notifyListeners("navigate", JSObject().put("route", route))
    }

    // ------------------------------------------------------------ state sync

    /** The UI pushes contacts, emergency contacts, master switch and server URL. */
    @PluginMethod
    fun syncState(call: PluginCall) {
        val state = call.getObject("state") ?: return call.reject("missing state")
        val before = BigSisStore.state(context)
        val after = BigSisStore.saveState(context, JSONObject(state.toString()))
        if (!before.synced || before.protectionOn != after.protectionOn) ProtectionService.apply(context)
        else if (after.protectionOn) ProtectionService.start(context)
        call.resolve()
    }

    /** 4.1: permission check on every app open + native protection state. */
    @PluginMethod
    fun getStatus(call: PluginCall) {
        val ctx = context
        val state = BigSisStore.state(ctx)
        val pm = ctx.getSystemService(PowerManager::class.java)
        val postGranted = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        call.resolve(
            JSObject()
                .put("native", true)
                .put("sdk", Build.VERSION.SDK_INT)
                .put("notificationAccess", BigSisNotificationListener.isEnabled(ctx))
                .put("overlay", Settings.canDrawOverlays(ctx))
                .put("postNotifications", postGranted)
                .put("batteryUnrestricted", pm?.isIgnoringBatteryOptimizations(ctx.packageName) == true)
                .put("synced", state.synced)
                .put("protectionOn", state.protectionOn),
        )
    }

    // ------------------------------------------------------------ permissions (one at a time)

    @PluginMethod
    fun openNotificationAccessSettings(call: PluginCall) {
        openSettings(call, Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
    }

    @PluginMethod
    fun openOverlaySettings(call: PluginCall) {
        openSettings(call, Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}")))
    }

    /** On Android 13+ a sideloaded app must first get "Allow restricted settings" from App info. */
    @PluginMethod
    fun openAppDetails(call: PluginCall) {
        openSettings(call, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
    }

    @PluginMethod
    fun requestBatteryExemption(call: PluginCall) {
        val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))
        try {
            activity.startActivity(direct)
            call.resolve()
        } catch (e: Exception) {
            openSettings(call, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }

    @PluginMethod
    fun requestPostNotifications(call: PluginCall) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            call.resolve(JSObject().put("granted", true))
        } else {
            requestPermissionForAlias("notifications", call, "postNotificationsResult")
        }
    }

    @PermissionCallback
    private fun postNotificationsResult(call: PluginCall) {
        call.resolve(JSObject().put("granted", getPermissionState("notifications") == PermissionState.GRANTED))
    }

    private fun openSettings(call: PluginCall, intent: Intent) {
        try {
            activity.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            call.reject("settings screen not available")
        }
    }

    // ------------------------------------------------------------ data from the background

    /** Risk events gathered while the UI was closed (contact id, level, patterns — no text). */
    @PluginMethod
    fun consumeRiskEvents(call: PluginCall) {
        val events = BigSisStore.consumeRiskEvents(context)
        call.resolve(JSObject().put("events", JSArray(events.toString())))
    }

    /** New senders put on trial in the background + "add to permanent monitoring" taps in the bubble. */
    @PluginMethod
    fun consumeContactEvents(call: PluginCall) {
        val events = BigSisStore.consumeContactEvents(context)
        call.resolve(JSObject().put("events", JSArray(events.toString())))
    }

    /** Flagged messages from this session's RAM buffer, so a report can quote them. */
    @PluginMethod
    fun getIncidentQuotes(call: PluginCall) {
        val arr = JSArray()
        IncidentQuotes.all().forEach {
            arr.put(JSObject().put("contactId", it.contactId).put("at", it.at).put("quote", it.quote))
        }
        call.resolve(JSObject().put("quotes", arr))
    }

    @PluginMethod
    fun consumeLaunchRoute(call: PluginCall) {
        val route = pendingRoute
        pendingRoute = null
        call.resolve(JSObject().put("route", route))
    }

    // ------------------------------------------------------------ device helpers

    /** 4.2: pick a contact (name + phone) without READ_CONTACTS — the picker grants access to one row. */
    @PluginMethod
    fun pickContact(call: PluginCall) {
        val intent = Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI)
        startActivityForResult(call, intent, "pickContactResult")
    }

    @ActivityCallback
    private fun pickContactResult(call: PluginCall, result: ActivityResult) {
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }
        try {
            context.contentResolver.query(
                uri,
                arrayOf(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER),
                null, null, null,
            )?.use { c ->
                if (c.moveToFirst()) {
                    call.resolve(JSObject().put("name", c.getString(0) ?: "").put("phone", c.getString(1) ?: ""))
                    return
                }
            }
            call.resolve(JSObject().put("cancelled", true))
        } catch (e: Exception) {
            call.reject("could not read contact")
        }
    }

    /** Opt-out onboarding: the phone's contacts (asks for READ_CONTACTS first). Nothing is stored here. */
    @PluginMethod
    fun listPhoneContacts(call: PluginCall) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            requestPermissionForAlias("contacts", call, "contactsPermissionResult")
            return
        }
        resolvePhoneContacts(call)
    }

    @PermissionCallback
    private fun contactsPermissionResult(call: PluginCall) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) resolvePhoneContacts(call)
        else call.resolve(JSObject().put("granted", false).put("contacts", JSArray()))
    }

    private fun resolvePhoneContacts(call: PluginCall) {
        val arr = JSArray()
        PhoneBook.list(context).forEach { arr.put(JSObject().put("name", it.name).put("phone", it.phone)) }
        call.resolve(JSObject().put("granted", true).put("contacts", arr))
    }

    /** The PDF report (base64) → Downloads/BigSis + app-private FileProvider copy. */
    @PluginMethod
    fun saveFile(call: PluginCall) {
        val name = call.getString("filename") ?: "bigsis.pdf"
        val mime = call.getString("mime") ?: "application/pdf"
        val bytes = runCatching { Base64.decode(call.getString("base64") ?: "", Base64.DEFAULT) }.getOrNull()
        if (bytes == null || bytes.isEmpty()) return call.reject("empty file")
        val saved = DeviceActions.saveFileDetailed(context, name, bytes, mime)
        if (saved != null) {
            call.resolve(
                JSObject()
                    .put("location", saved.location)
                    .put("filePath", saved.filePath)
                    .put("mime", saved.mime)
                    .put("filename", saved.filename),
            )
        } else {
            call.reject("save failed")
        }
    }

    /** 4.10: saves a text file on the device only. Resolves with location + filePath for instant open. */
    @PluginMethod
    fun saveTextFile(call: PluginCall) {
        val name = call.getString("filename") ?: "bigsis.txt"
        val text = call.getString("text") ?: ""
        val saved = DeviceActions.saveTextFileDetailed(context, name, text)
        if (saved != null) {
            call.resolve(
                JSObject()
                    .put("location", saved.location)
                    .put("filePath", saved.filePath)
                    .put("mime", saved.mime)
                    .put("filename", saved.filename),
            )
        } else {
            call.reject("save failed")
        }
    }

    /** Opens a previously saved report immediately via FileProvider + ACTION_VIEW. */
    @PluginMethod
    fun openFile(call: PluginCall) {
        val filePath = call.getString("filePath") ?: return call.reject("missing filePath")
        val mime = call.getString("mime") ?: "application/pdf"
        val status = DeviceActions.openSavedFile(context, filePath, mime)
        call.resolve(JSObject().put("status", status.name.lowercase()))
    }

    /** Shows a sample bubble so she (or the team) can see how an alert looks over other apps. */
    @PluginMethod
    fun showTestAlert(call: PluginCall) {
        val result = AnalysisResult(
            isRisky = true,
            riskLevel = call.getString("level", "high") ?: "high",
            title = "בקשה לסוד ולמעבר",
            explanation = "זו התראת דוגמה. כך תיראה הבועה כשמשהו בשיחה ירגיש לא בסדר — זה לא אומר שקרה משהו, רק שכדאי לעצור רגע.",
            patterns = listOf("בידוד וסודיות", "מעבר לפלטפורמה פרטית"),
            replies = listOf("לא מתאים לי לעבור לשם", "אני לא שומרת סודות כאלה", "פחות מתאים לי להמשיך, ביי"),
            suggestDocumentation = true,
        )
        AlertCenter.show(
            context,
            RiskAlert(
                "demo", "דוגמה", ChatPlatform.INSTAGRAM, result,
                quote = "בואי נעבור לטלגרם. ואל תספרי לאף אחד, זה יהיה הסוד שלנו",
                onTrial = true,
            ),
        )
        call.resolve(JSObject().put("overlay", Settings.canDrawOverlays(context)))
    }

    /** 4.14: delete all data — contacts, profiles, settings, RAM buffers, bubble. */
    @PluginMethod
    fun clearAll(call: PluginCall) {
        BigSisStore.clearAll(context)
        ConversationBuffer.clear()
        IncidentQuotes.clear()
        PhoneBook.clear()
        OverlayController.dismiss()
        ProtectionService.stop(context)
        call.resolve()
    }

    companion object {
        @Volatile private var instance: BigSisPlugin? = null

        /** Tells the UI (if open) to pull new risk events. */
        fun notifyRiskEventsAvailable() {
            instance?.notifyListeners("riskEventsAvailable", JSObject())
        }

        /** Protection was switched off from the persistent notification. */
        fun notifyStateChanged() {
            instance?.notifyListeners("stateChanged", JSObject())
        }
    }
}
