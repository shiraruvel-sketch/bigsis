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
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.widget.Toast
import androidx.core.content.FileProvider
import com.bigsis.app.MainActivity
import java.io.File

/** Phone actions used by the overlay card and the plugin. None of them dials or sends by itself. */
object DeviceActions {
    const val HOTLINE_105 = "105"
    /** Official 105 WhatsApp line (052-1210105). */
    const val HOTLINE_105_WHATSAPP = "https://wa.me/972521210105"
    const val HELP_MESSAGE = "היי, אני צריכה עזרה רגע, אפשר להתקשר אליי?"

    private const val REPORTS_DIR = "reports"
    private const val MAX_LOCAL_REPORTS = 20
    private val main = Handler(Looper.getMainLooper())

    data class SavedFile(
        val location: String,
        val filePath: String,
        val mime: String,
        val filename: String,
    )

    enum class OpenFileResult {
        OPENED,
        SHARED,
        NO_APP,
        MISSING,
    }

    private fun toast(ctx: Context, message: String, long: Boolean = false) {
        val app = ctx.applicationContext
        main.post {
            Toast.makeText(app, message, if (long) Toast.LENGTH_LONG else Toast.LENGTH_SHORT).show()
        }
    }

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
     * 4.10: saves a file on this device only:
     * - Always writes an app-private FileProvider copy (files/reports/) so instant open works
     *   reliably from both MainActivity and the background Overlay/Service on all Android versions.
     * - Also exports a copy to Downloads/BigSis (MediaStore on API 29+, Documents/BigSis on API 26-28).
     */
    fun saveFileDetailed(ctx: Context, filename: String, bytes: ByteArray, mime: String): SavedFile? {
        val safeName = filename.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifEmpty { "bigsis.bin" }
        return try {
            val reportsDir = File(ctx.filesDir, REPORTS_DIR).apply { mkdirs() }
            val localFile = File(reportsDir, safeName)
            localFile.writeBytes(bytes)
            pruneOldReports(reportsDir)

            val publicLocation = savePublicCopy(ctx, safeName, bytes, mime)
            SavedFile(
                location = publicLocation ?: "האפליקציה › דוחות › $safeName",
                filePath = localFile.absolutePath,
                mime = mime,
                filename = safeName,
            )
        } catch (e: Exception) {
            null
        }
    }

    private fun savePublicCopy(ctx: Context, safeName: String, bytes: ByteArray, mime: String): String? =
        runCatching {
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
                "מסמכים › BigSis › $safeName"
            }
        }.getOrNull()

    private fun pruneOldReports(dir: File) {
        runCatching {
            val files = dir.listFiles()?.sortedByDescending { it.lastModified() } ?: return
            if (files.size > MAX_LOCAL_REPORTS) {
                files.drop(MAX_LOCAL_REPORTS).forEach { it.delete() }
            }
        }
    }

    fun clearReports(ctx: Context) {
        runCatching { File(ctx.filesDir, REPORTS_DIR).deleteRecursively() }
    }

    /** Backwards-compatible wrapper returning the readable location string. */
    fun saveFile(ctx: Context, filename: String, bytes: ByteArray, mime: String): String? =
        saveFileDetailed(ctx, filename, bytes, mime)?.location

    fun saveTextFileDetailed(ctx: Context, filename: String, text: String): SavedFile? =
        saveFileDetailed(ctx, filename, ("\uFEFF" + text).toByteArray(Charsets.UTF_8), "text/plain")

    fun saveTextFile(ctx: Context, filename: String, text: String): String? =
        saveTextFileDetailed(ctx, filename, text)?.location

    /**
     * Immediately opens a saved report via FileProvider + ACTION_VIEW with
     * FLAG_GRANT_READ_URI_PERMISSION and FLAG_ACTIVITY_NEW_TASK (safe from Service/Overlay).
     * If no viewer app exists on the device, falls back to a share sheet or a clear Hebrew message.
     */
    fun openSavedFile(ctx: Context, filePath: String, mime: String = "application/pdf"): OpenFileResult {
        val file = File(filePath)
        if (!file.exists() || file.length() == 0L) {
            toast(ctx, "קובץ הדוח לא נמצא במכשיר")
            return OpenFileResult.MISSING
        }
        val uri = runCatching {
            FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        }.getOrNull()
        if (uri == null) {
            toast(ctx, "לא ניתן לפתוח את קובץ הדוח כרגע")
            return OpenFileResult.MISSING
        }

        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            clipData = ClipData.newRawUri("", uri)
        }
        try {
            ctx.startActivity(viewIntent)
            return OpenFileResult.OPENED
        } catch (_: ActivityNotFoundException) {
            // No dedicated PDF/text viewer installed → open share chooser so she can still view/send it.
        } catch (_: SecurityException) {
            // Fall through to share chooser.
        }

        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            clipData = ClipData.newRawUri("", uri)
        }
        val chooser = Intent.createChooser(shareIntent, "פתיחה או שיתוף של הדוח").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return try {
            ctx.startActivity(chooser)
            toast(ctx, "לא נמצאה אפליקציה לקריאת הקובץ — נפתח תפריט שיתוף", long = true)
            OpenFileResult.SHARED
        } catch (_: Exception) {
            toast(ctx, "לא נמצאה אפליקציה לקריאת PDF במכשיר. התקיני קורא PDF או פתחי את הדוח מתיקיית ההורדות.", long = true)
            OpenFileResult.NO_APP
        }
    }
}
