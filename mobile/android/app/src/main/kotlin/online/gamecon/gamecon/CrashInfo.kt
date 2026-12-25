package online.gamecon.gamecon

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import androidx.annotation.RequiresApi

/** Чому система закрила застосунок минулого разу: вильоти й «не відповідає», яких Dart не бачить (Android 11+). */
object CrashInfo {
    fun read(context: Context, since: Long): Map<String, Any> {
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val exits = if (Build.VERSION.SDK_INT >= 30) {
            try {
                manager.getHistoricalProcessExitReasons(null, 0, 5).filter { it.timestamp > since }.mapNotNull(::describe)
            } catch (e: Exception) {
                emptyList()
            }
        } else {
            emptyList()
        }
        return mapOf(
            "device" to "${Build.MANUFACTURER} ${Build.MODEL}".take(80),
            "low_ram" to manager.isLowRamDevice,
            "now" to System.currentTimeMillis(),
            // Назва часового поясу («Europe/Warsaw»): сам Dart знає лише зсув.
            "zone" to java.util.TimeZone.getDefault().id,
            "exits" to exits,
        )
    }

    @RequiresApi(30)
    private fun describe(exit: ApplicationExitInfo): Map<String, Any>? {
        val reason = when (exit.reason) {
            ApplicationExitInfo.REASON_CRASH -> "java_crash"
            ApplicationExitInfo.REASON_CRASH_NATIVE -> "native_crash"
            ApplicationExitInfo.REASON_ANR -> "anr"
            ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "too_much_resources"
            // Забрали пам'ять у згорнутого застосунку — звичайна річ; у відкритого — виліт.
            ApplicationExitInfo.REASON_LOW_MEMORY ->
                if (exit.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND) "low_memory" else return null
            else -> return null
        }
        // Слід ANR — це текст; слід нативного збою двійковий, він лише засмітив би звіт.
        val trace = if (exit.reason == ApplicationExitInfo.REASON_ANR) {
            try {
                exit.traceInputStream?.bufferedReader()?.use { reader ->
                    val buffer = CharArray(8000)
                    val read = reader.read(buffer)
                    if (read > 0) String(buffer, 0, read) else ""
                }
            } catch (e: Exception) {
                null
            }
        } else {
            null
        }
        return mapOf("reason" to reason, "description" to (exit.description ?: ""), "trace" to (trace ?: ""), "memory_mb" to (exit.pss / 1024).toInt())
    }
}
