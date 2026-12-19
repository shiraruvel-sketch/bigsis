package com.bigsis.app.monitor

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.bigsis.app.BigSisPlugin
import com.bigsis.app.MainActivity
import com.bigsis.app.R

/**
 * 4.3 / 4.14: foreground service with a discreet, persistent "protection is on" notification,
 * so the system doesn't stop protection. Its "turn off" action is the same as the master switch.
 */
class ProtectionService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_TURN_OFF) {
            BigSisStore.setProtectionOn(this, false)
            OverlayController.dismiss()
            ConversationBuffer.clear()
            BigSisPlugin.notifyStateChanged()
            stop()
            return START_NOT_STICKY
        }
        // Always enter the foreground first: a service started with startForegroundService()
        // that stops without calling startForeground() crashes the app.
        try {
            ServiceCompat.startForeground(
                this,
                Notifications.PROTECTION_ID,
                Notifications.protection(this),
                if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
            )
        } catch (e: Exception) {
            // Background start restrictions: the listener keeps working without the foreground service.
            Log.w("BigSisProtection", "startForeground failed: ${e.javaClass.simpleName}")
            stopSelf()
            return START_NOT_STICKY
        }
        if (!BigSisStore.state(this).protectionOn) {
            stop()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    private fun stop() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    companion object {
        const val ACTION_TURN_OFF = "com.bigsis.app.TURN_OFF"

        fun start(ctx: Context) {
            try {
                ContextCompat.startForegroundService(ctx, Intent(ctx, ProtectionService::class.java))
            } catch (e: Exception) {
                Log.w("BigSisProtection", "could not start: ${e.javaClass.simpleName}")
            }
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, ProtectionService::class.java))
        }

        /** Applies the master switch: on → start service, off → stop service and remove the bubble. */
        fun apply(ctx: Context) {
            val state = BigSisStore.state(ctx)
            if (state.protectionOn) {
                start(ctx)
                BigSisNotificationListener.rebind(ctx)
                Analyzer.warmUp(state.apiUrl)
            } else {
                stop(ctx)
                OverlayController.dismiss()
                ConversationBuffer.clear()
            }
        }
    }
}

object Notifications {
    const val PROTECTION_ID = 105
    private const val RISK_ID = 106
    private const val CH_PROTECTION = "protection"
    private const val CH_ALERTS = "alerts"

    private fun ensureChannels(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CH_PROTECTION, "ההגנה פעילה", NotificationManager.IMPORTANCE_MIN).apply {
                description = "התראה קבועה ושקטה שמראה שההגנה פועלת"
                setShowBadge(false)
            },
        )
        nm.createNotificationChannel(
            NotificationChannel(CH_ALERTS, "הודעות ששווה לשים לב אליהן", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "כשאין הרשאה להציג בועה מעל אפליקציות"
            },
        )
    }

    fun openAppIntent(ctx: Context, route: String?, requestCode: Int): PendingIntent {
        val intent = Intent(ctx, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            if (route != null) putExtra(MainActivity.EXTRA_ROUTE, route)
        }
        return PendingIntent.getActivity(
            ctx, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    fun protection(ctx: Context): Notification {
        ensureChannels(ctx)
        val off = PendingIntent.getService(
            ctx, 1,
            Intent(ctx, ProtectionService::class.java).setAction(ProtectionService.ACTION_TURN_OFF),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(ctx, CH_PROTECTION)
            .setSmallIcon(R.drawable.ic_stat_bigsis)
            .setContentTitle("ההגנה פעילה")
            .setContentText("מלווה בשקט את השיחות שבחרת")
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setContentIntent(openAppIntent(ctx, "/", 2))
            .addAction(0, "כיבוי", off)
            .build()
    }

    /** Used only when the overlay permission is missing. */
    fun showRiskFallback(ctx: Context, alert: RiskAlert) {
        ensureChannels(ctx)
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        val n = NotificationCompat.Builder(ctx, CH_ALERTS)
            .setSmallIcon(R.drawable.ic_stat_bigsis)
            .setContentTitle(alert.result.title.ifEmpty { "שווה לשים לב" })
            .setContentText("בשיחה עם ${alert.contactName}. לחצי כדי לראות למה ומה אפשר לעשות")
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(openAppIntent(ctx, "/contact/${alert.contactId}", 3))
            .build()
        runCatching { NotificationManagerCompat.from(ctx).notify(RISK_ID, n) }
    }
}
