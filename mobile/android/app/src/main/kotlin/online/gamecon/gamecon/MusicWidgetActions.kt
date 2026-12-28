package online.gamecon.gamecon

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.ryanheise.audioservice.AudioServicePlugin
import es.antonborri.home_widget.HomeWidgetBackgroundIntent
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.embedding.engine.FlutterEngineCache
import io.flutter.plugin.common.MethodChannel

private const val CHANNEL = "gamecon/music-widget"

private fun send(engine: FlutterEngine, action: String, done: () -> Unit = {}) {
    MethodChannel(engine.dartExecutor.binaryMessenger, CHANNEL).invokeMethod(
        action,
        null,
        object : MethodChannel.Result {
            override fun success(result: Any?) = done()

            override fun error(code: String, message: String?, details: Any?) = done()

            override fun notImplemented() = done()
        },
    )
}

/** Кнопки віджета музики. Застосунок працює — команда йде просто в його плеєр, інакше його піднімає [MusicWidgetService]. */
class MusicWidgetActions : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action?.takeIf { it in setOf("toggle", "prev", "next", "like") } ?: return
        val engine = FlutterEngineCache.getInstance().get(AudioServicePlugin.getFlutterEngineId())
        try {
            when {
                engine != null -> send(engine, action)
                // Зірочці плеєр не потрібен: вистачить фонового запиту.
                action == "like" -> HomeWidgetBackgroundIntent.getBroadcast(context, Uri.parse("gamecon://widget/music-like")).send()
                else -> ContextCompat.startForegroundService(context, Intent(context, MusicWidgetService::class.java).setAction(action))
            }
        } catch (_: Exception) {
            // Система не дозволила старт із фону: людина відкриє застосунок із самого віджета.
        }
    }
}

/**
 * Піднімає плеєр закритого застосунку: кнопка медіасесії для цього не годиться, бо audio_service губить натискання,
 * доки Dart не запущено. Щойно музика заграла, сповіщення передає естафету плеєру.
 */
class MusicWidgetService : Service() {
    private val main = Handler(Looper.getMainLooper())

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(MUSIC, getString(R.string.music_channel), NotificationManager.IMPORTANCE_LOW))
        val note = NotificationCompat.Builder(this, MUSIC)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.music_widget_starting))
            .setSilent(true)
            .build()
        try {
            ServiceCompat.startForeground(this, NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } catch (_: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }
        val action = intent?.action
        if (action == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        // Команда чекає в черзі каналу, доки main() підключить обробник.
        send(AudioServicePlugin.getFlutterEngine(this), action) { main.postDelayed({ stopSelf() }, 1500) }
        main.postDelayed({ stopSelf() }, 25_000)
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private companion object {
        // Той самий канал, що й у плеєра (GcAudioHandler).
        const val MUSIC = "online.gamecon.app.audio"
        const val NOTE = 7310
    }
}
