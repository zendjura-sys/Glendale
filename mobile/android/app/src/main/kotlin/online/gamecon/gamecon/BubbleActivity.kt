package online.gamecon.gamecon

import android.content.Context
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import online.gamecon.chat_bubbles.ChatBubblesPlugin

/**
 * Одна бесіда в «бульбашці» Android поверх гри. Окремий рушій із точкою входу `bubbleMain` (lib/chat_bubble.dart).
 *
 * Плагіни — лише ті, що потрібні чату. Повний набір тут шкідливий: audio_service і flutter_overlay_window
 * тримають стан у статичних полях, і друге вікно відібрало б у головного медіасесію та ігровий оверлей.
 */
class BubbleActivity : FlutterActivity() {
    private val chat get() = intent.getStringExtra(ChatBubblesPlugin.EXTRA_CHAT)?.takeIf { id -> id.isNotEmpty() && id.all { it in '0'..'9' } } ?: "0"

    override fun getDartEntrypointFunctionName() = "bubbleMain"

    override fun getInitialRoute() = "/messages/$chat"

    override fun provideFlutterEngine(context: Context) = FlutterEngine(context.applicationContext, null, false)

    // Рушій наш, а не з кешу: закрили бульбашку — звільняємо пам’ять.
    override fun shouldDestroyEngineWithHost() = true

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        listOf(
            { ChatBubblesPlugin() },
            { com.github.dart_lang.jni.JniPlugin() },
            { com.github.dart_lang.jni_flutter.JniFlutterPlugin() },
            { io.flutter.plugins.sharedpreferences.SharedPreferencesPlugin() },
            { com.tekartik.sqflite.SqflitePlugin() },
            { dev.fluttercommunity.plus.connectivity.ConnectivityPlugin() },
            { io.flutter.plugins.firebase.core.FlutterFirebaseCorePlugin() },
            { io.flutter.plugins.firebase.messaging.FlutterFirebaseMessagingPlugin() },
            { com.dexterous.flutterlocalnotifications.FlutterLocalNotificationsPlugin() },
            { online.gamecon.overlay_picker.OverlayPickerPlugin() },
            { com.llfbandit.record.RecordPlugin() },
            { com.ryanheise.audio_session.AudioSessionPlugin() },
            { com.ryanheise.just_audio.JustAudioPlugin() },
            { io.flutter.plugins.videoplayer.VideoPlayerPlugin() },
            { io.flutter.plugins.urllauncher.UrlLauncherPlugin() },
        ).forEach { create ->
            try {
                flutterEngine.plugins.add(create())
            } catch (e: Exception) {
                android.util.Log.w("BubbleActivity", "Плагін не підключено", e)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        ChatBubblesPlugin.visible = chat
    }

    override fun onPause() {
        if (ChatBubblesPlugin.visible == chat) ChatBubblesPlugin.visible = null
        super.onPause()
    }
}
