package online.gamecon.gamecon

import android.app.Activity
import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.RemoteAction
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.os.Build
import android.util.Rational
import androidx.core.content.ContextCompat
import io.flutter.plugin.common.MethodChannel

/**
 * Відеодзвінок у віконці поверх інших застосунків («картинка в картинці»). Коли його можна показати,
 * вирішує Flutter (call_pip.dart): є чуже відео чи екран. Музика й кіно сюди не потрапляють.
 */
class CallPip(private val activity: Activity, private val events: MethodChannel) {
    private var active = false
    private var micOn = false
    private var ratio = Rational(9, 16)
    private var labels = emptyMap<String, String>()
    private var receiver: BroadcastReceiver? = null

    private val supported = activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)

    fun update(data: Map<String, Any?>) {
        if (!supported) return
        active = data["active"] == true
        micOn = data["mic"] == true
        ratio = if (data["wide"] == true) Rational(16, 9) else Rational(3, 4)
        @Suppress("UNCHECKED_CAST")
        labels = data["labels"] as? Map<String, String> ?: emptyMap()
        try {
            activity.setPictureInPictureParams(params())
        } catch (_: Exception) {
            // Телефон заборонив віконця (економія чи політика) — дзвінок іде далі без нього.
        }
        // Розмова скінчилась, поки людина в іншому застосунку: порожнє віконце не лишаємо.
        if (!active && activity.isInPictureInPictureMode) activity.moveTaskToBack(true)
    }

    /** Android 8–11: система не відкриває віконце сама, робимо це, коли людина йде з застосунку. */
    fun onLeave() {
        if (!supported || !active || Build.VERSION.SDK_INT >= 31) return
        try {
            activity.enterPictureInPictureMode(params())
        } catch (_: Exception) {
        }
    }

    fun onChanged(inside: Boolean) {
        if (inside) listen() else stopListening()
        events.invokeMethod("mode", inside)
    }

    fun stopListening() {
        receiver?.let(activity::unregisterReceiver)
        receiver = null
    }

    private fun listen() {
        if (receiver != null) return
        val fresh = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                events.invokeMethod("action", intent.getStringExtra(EXTRA))
            }
        }
        receiver = fresh
        ContextCompat.registerReceiver(activity, fresh, IntentFilter(ACTION), ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    private fun params(): PictureInPictureParams {
        val builder = PictureInPictureParams.Builder().setAspectRatio(ratio).setActions(
            listOf(
                action("mic", if (micOn) R.drawable.ic_pip_mic else R.drawable.ic_pip_mic_off, 1),
                action("end", R.drawable.ic_pip_end, 2),
            ),
        )
        if (Build.VERSION.SDK_INT >= 31) builder.setAutoEnterEnabled(active).setSeamlessResizeEnabled(false)
        return builder.build()
    }

    private fun action(key: String, icon: Int, code: Int): RemoteAction {
        val intent = Intent(ACTION).setPackage(activity.packageName).putExtra(EXTRA, key)
        val pending = PendingIntent.getBroadcast(activity, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val label = labels[key] ?: key
        return RemoteAction(Icon.createWithResource(activity, icon), label, label, pending)
    }

    companion object {
        private const val ACTION = "online.gamecon.gamecon.CALL_PIP"
        private const val EXTRA = "action"
    }
}
