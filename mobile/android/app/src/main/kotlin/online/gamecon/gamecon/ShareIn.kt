package online.gamecon.gamecon

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import androidx.core.app.Person
import androidx.core.content.IntentCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import io.flutter.plugin.common.MethodChannel
import java.io.File
import kotlin.concurrent.thread

/**
 * Системне «Поділитися» → GameCon. Чужий файл лише читаємо: одразу копіюємо у свій кеш, бо доступ до нього
 * зникає разом із вікном. Далі вирішує Dart (lib/share_in.dart): чат, допис чи історія.
 */
class ShareIn(private val context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private var channel: MethodChannel? = null
    private var ready: Map<String, Any?>? = null
    private var copying = false
    private var waiting: MethodChannel.Result? = null

    fun attach(channel: MethodChannel) {
        this.channel = channel
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                // Забирає надіслане один раз; файли ще копіюються — відповідь чекає.
                "take" -> if (copying) {
                    waiting?.success(null)
                    waiting = result
                } else {
                    result.success(ready)
                    ready = null
                }
                "chats" -> {
                    showChats(call.arguments<List<Map<String, String?>>>() ?: emptyList())
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
    }

    /** Чи прийшло вікно з «Поділитися». Після цього намір порожній: поворот екрана не надішле те саме вдруге. */
    fun accept(activity: Activity, intent: Intent) {
        val many = intent.action == Intent.ACTION_SEND_MULTIPLE
        if (!many && intent.action != Intent.ACTION_SEND) return
        val fromRecents = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        val uris = try {
            if (many) {
                IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            } else {
                listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
            }
        } catch (e: Exception) {
            emptyList()
        }
        val body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty().take(MAX_TEXT)
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty().take(200)
        // Браузер кладе назву сторінки в тему, а посилання — в текст.
        val text = if (subject.isEmpty() || body.contains(subject)) body else "$subject\n$body".trim()
        val chat = intent.getStringExtra(Intent.EXTRA_SHORTCUT_ID)?.removePrefix(CHAT)?.toIntOrNull()
        activity.intent = Intent(Intent.ACTION_MAIN)
        if (fromRecents || (uris.isEmpty() && text.isEmpty())) return

        copying = true
        thread(name = "share-in") {
            clean()
            val files = uris.take(MAX_FILES).mapIndexedNotNull { i, uri -> copy(uri, i) }
            main.post {
                copying = false
                val share = mapOf("text" to text, "files" to files, "chat" to chat, "skipped" to uris.size - files.size)
                val asked = waiting
                waiting = null
                if (asked != null) {
                    asked.success(share)
                } else {
                    ready = share
                    channel?.invokeMethod("ready", null)
                }
            }
        }
    }

    private val folder get() = File(context.cacheDir, "shared-in")

    /** Копії давніших за добу надсилань уже не потрібні. */
    private fun clean() {
        val old = System.currentTimeMillis() - 24L * 3600 * 1000
        folder.listFiles()?.filter { it.lastModified() < old }?.forEach { it.delete() }
    }

    private fun copy(uri: Uri, index: Int): Map<String, String>? {
        // Лише чужий вміст через постачальника: шлях file:// чи власний постачальник могли б вивести наші файли.
        if (uri.scheme != "content" || uri.authority.orEmpty().startsWith(context.packageName)) return null
        return try {
            val type = context.contentResolver.getType(uri).orEmpty()
            if (!type.startsWith("image/") && !type.startsWith("video/")) return null
            val shown = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                if (it.moveToFirst()) it.getString(0) else null
            }
            val fallback = android.webkit.MimeTypeMap.getSingleton().getExtensionFromMimeType(type) ?: type.substringAfter('/')
            val name = (shown ?: "file.$fallback").replace(Regex("[^\\p{L}\\p{N}._ -]"), "_").takeLast(80)
            folder.mkdirs()
            val file = File(folder, "${System.currentTimeMillis()}-$index-$name")
            val whole = context.contentResolver.openInputStream(uri)?.use { from ->
                file.outputStream().use { to ->
                    val buffer = ByteArray(64 * 1024)
                    var total = 0L
                    while (true) {
                        val read = from.read(buffer)
                        if (read < 0) break
                        total += read
                        if (total > MAX_BYTES) return@use false
                        to.write(buffer, 0, read)
                    }
                    true
                }
            } ?: return null
            if (!whole) {
                file.delete()
                return null
            }
            mapOf("path" to file.path, "name" to name, "type" to type)
        } catch (e: Exception) {
            null
        }
    }

    /** Близькі чати вгорі системного меню (Direct Share). Порожній список прибирає їх: вихід з акаунта або замок PIN. */
    private fun showChats(chats: List<Map<String, String?>>) {
        thread(name = "share-chats") {
            try {
                val free = ShortcutManagerCompat.getMaxShortcutCountPerActivity(context) -
                    ShortcutManagerCompat.getShortcuts(context, ShortcutManagerCompat.FLAG_MATCH_MANIFEST).size
                val items = chats.take(minOf(4, maxOf(0, free))).mapIndexedNotNull { rank, chat ->
                    val id = chat["id"] ?: return@mapIndexedNotNull null
                    val name = chat["name"]?.ifBlank { null } ?: return@mapIndexedNotNull null
                    val icon = chat["icon"]?.let { BitmapFactory.decodeFile(it) }?.let { IconCompat.createWithBitmap(it) }
                        ?: IconCompat.createWithResource(context, R.mipmap.ic_launcher)
                    ShortcutInfoCompat.Builder(context, CHAT + id)
                        .setShortLabel(name)
                        .setIcon(icon)
                        .setPerson(Person.Builder().setName(name).setIcon(icon).build())
                        .setLongLived(true)
                        .setRank(rank)
                        .setCategories(setOf(CATEGORY))
                        .setIntent(
                            Intent("es.antonborri.home_widget.action.LAUNCH", Uri.parse("gamecon://widget/chat?id=$id"), context, MainActivity::class.java),
                        )
                        .build()
                }
                val gone = ShortcutManagerCompat.getDynamicShortcuts(context).map { it.id }.filter { it.startsWith(CHAT) && items.none { new -> new.id == it } }
                if (gone.isNotEmpty()) ShortcutManagerCompat.removeLongLivedShortcuts(context, gone)
                ShortcutManagerCompat.setDynamicShortcuts(context, items)
            } catch (_: Exception) {
            }
        }
    }

    private companion object {
        const val CHAT = "chat-"
        const val CATEGORY = "online.gamecon.gamecon.category.SHARE"
        const val MAX_FILES = 10
        const val MAX_TEXT = 5000
        const val MAX_BYTES = 200L * 1024 * 1024
    }
}
