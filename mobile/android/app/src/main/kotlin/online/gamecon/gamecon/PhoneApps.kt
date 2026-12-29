package online.gamecon.gamecon

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Handler
import android.os.Looper
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import kotlin.concurrent.thread

/**
 * «Ігри на телефоні»: програми зі значком у меню. Викликається лише після згоди людини; перелік далі застосунку не йде.
 * Видимість дає <queries> у маніфесті — дозвіл QUERY_ALL_PACKAGES не потрібен. Робочий профіль система сюди не показує.
 */
object PhoneApps {
    private const val ICON = 144

    /** Довга робота — не на головному потоці: на слабкому телефоні сотня програм читається помітно. */
    fun list(context: Context, result: MethodChannel.Result) = later(result) {
        val pm = context.packageManager
        val menu = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        pm.queryIntentActivities(menu, 0)
            .map { it.activityInfo.applicationInfo }
            .distinctBy { it.packageName }
            .filter { it.packageName != context.packageName }
            .map { mapOf("package" to it.packageName, "title" to pm.getApplicationLabel(it).toString(), "game" to (it.category == ApplicationInfo.CATEGORY_GAME)) }
            .sortedBy { (it["title"] as String).lowercase() }
    }

    fun icon(context: Context, name: String?, result: MethodChannel.Result) = later(result) {
        val icon = context.packageManager.getApplicationIcon(name ?: "")
        val bitmap = Bitmap.createBitmap(ICON, ICON, Bitmap.Config.ARGB_8888)
        icon.setBounds(0, 0, ICON, ICON)
        icon.draw(Canvas(bitmap))
        ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    }

    /** false — програму вже видалили або вимкнули. */
    fun open(context: Context, name: String?): Boolean {
        val intent = context.packageManager.getLaunchIntentForPackage(name ?: "") ?: return false
        return try {
            context.startActivity(intent)
            true
        } catch (e: Exception) {
            false
        }
    }

    private fun later(result: MethodChannel.Result, work: () -> Any?) {
        val main = Handler(Looper.getMainLooper())
        thread(name = "phone-apps") {
            val answer = runCatching(work)
            main.post { answer.fold({ result.success(it) }, { result.error("phone_apps", it.message, null) }) }
        }
    }
}
