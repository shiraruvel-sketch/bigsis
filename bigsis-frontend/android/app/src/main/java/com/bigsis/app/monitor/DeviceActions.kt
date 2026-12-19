package com.bigsis.app.monitor

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import com.bigsis.app.MainActivity
import java.io.File

/** Phone actions used by the overlay card and the plugin. None of them dials or sends by itself. */
object DeviceActions {
    const val HOTLINE_105 = "105"
    /** Official 105 WhatsApp line (052-1210105). */
    const val HOTLINE_105_WHATSAPP = "https://wa.me/972521210105"
    const val HELP_MESSAGE = "היי, אני צריכה עזרה רגע, אפשר להתקשר אליי?"

    private fun launch(ctx: Context, intent: Intent): Boolean = try {
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (e: ActivityNotFoundException) {
        false
    } catch (e: SecurityException) {
        false
    }

    /** 4.11: ACTION_DIAL opens the dialer with the number ready — no call permission, no auto-dial. */
    fun dial(ctx: Context, phone: String) =
        launch(ctx, Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + phone.filter { it.isDigit() || it == '+' })))

    /** 4.12: prepared SMS without any chat content. */
    fun sms(ctx: Context, phone: String, body: String = HELP_MESSAGE) =
        launch(
            ctx,
            Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + phone.filter { it.isDigit() || it == '+' }))
                .putExtra("sms_body", body),
        )

    fun openUrl(ctx: Context, url: String) = launch(ctx, Intent(Intent.ACTION_VIEW, Uri.parse(url)))

    fun openHotlineWhatsApp(ctx: Context) = openUrl(ctx, HOTLINE_105_WHATSAPP)

    /**
     * Opens the exact chat the alert came from (the notification's own tap action), so she can block
     * the sender there — no app lets another app block for it. Falls back to opening the app itself.
     */
    fun openChat(ctx: Context, alert: RiskAlert): Boolean {
        alert.openChat?.let { pi ->
            val ok = runCatching {
                if (Build.VERSION.SDK_INT >= 34) {
                    val opts = android.app.ActivityOptions.makeBasic()
                        .setPendingIntentBackgroundActivityStartMode(android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
                    pi.send(ctx, 0, null, null, null, null, opts.toBundle())
                } else {
                    pi.send()
                }
            }.isSuccess
            if (ok) return true
        }
        val pkg = alert.platform?.packages?.firstNotNullOfOrNull { ctx.packageManager.getLaunchIntentForPackage(it) }
        return pkg != null && launch(ctx, pkg)
    }

    fun openApp(ctx: Context, route: String) =
        launch(
            ctx,
            Intent(ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(MainActivity.EXTRA_ROUTE, route),
        )

    /** 4.8: copy only — the user decides whether to paste and send. */
    fun copy(ctx: Context, text: String) {
        val cm = ctx.getSystemService(ClipboardManager::class.java)
        cm.setPrimaryClip(ClipData.newPlainText("BigSis", text))
    }

    /**
     * 4.10: saves a file on this device only (Downloads/BigSis). Nothing is sent anywhere.
     * Returns a human-readable location, or null on failure.
     */
    fun saveFile(ctx: Context, filename: String, bytes: ByteArray, mime: String): String? {
        val safeName = filename.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifEmpty { "bigsis.bin" }
        return try {
            if (Build.VERSION.SDK_INT >= 29) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/BigSis")
                }
                val uri = ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
                ctx.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return null
                "הורדות › BigSis › $safeName"
            } else {
                val dir = File(ctx.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS), "BigSis").apply { mkdirs() }
                val file = File(dir, safeName)
                file.writeBytes(bytes)
                file.absolutePath
            }
        } catch (e: Exception) {
            null
        }
    }

    fun saveTextFile(ctx: Context, filename: String, text: String): String? =
        saveFile(ctx, filename, ("\uFEFF" + text).toByteArray(Charsets.UTF_8), "text/plain")
}
