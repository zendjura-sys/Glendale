package online.gamecon.gamecon

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import android.os.Process
import android.os.SystemClock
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
        val memory = ActivityManager.MemoryInfo().also(manager::getMemoryInfo)
        return mapOf(
            "device" to "${Build.MANUFACTURER} ${Build.MODEL}".take(80),
            "sdk" to Build.VERSION.SDK_INT,
            "low_ram" to manager.isLowRamDevice,
            // Для заміру запуску: пам'ять телефона й скільки вже живе процес.
            "memory_mb" to (memory.totalMem / (1024 * 1024)).toInt(),
            "process_ms" to (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime()),
            "now" to System.currentTimeMillis(),
            // Назва часового поясу («Europe/Warsaw»): сам Dart знає лише зсув.
            "zone" to java.util.TimeZone.getDefault().id,
            "exits" to exits,
        )
    }

    private val NATIVE_NAME = Regex("SIG[A-Z]{2,6}|SEGV_[A-Z]+|BUS_[A-Z]+|/[\\w./=~@+-]+\\.(?:so|apk|odex|oat)|lib[\\w.+-]+\\.so|_Z\\w{4,120}")

    /** Назви з двійкового сліду, у порядку появи: спершу сигнал, далі потік, що впав. */
    private fun nativeTrace(input: java.io.InputStream): String {
        val names = LinkedHashSet<String>()
        val run = StringBuilder()
        val buffer = ByteArray(16 * 1024)
        var left = 1024 * 1024
        while (left > 0 && names.size < 60) {
            val read = input.read(buffer, 0, minOf(buffer.size, left))
            if (read <= 0) break
            left -= read
            for (i in 0 until read) {
                val c = buffer[i].toInt()
                if (c in 33..126 && run.length < 300) {
                    run.append(c.toChar())
                } else {
                    if (run.length >= 6) NATIVE_NAME.findAll(run).forEach { names.add(it.value) }
                    run.setLength(0)
                }
            }
        }
        return names.take(60).joinToString("\n")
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
        // Слід ANR — це текст. Слід нативного збою (Android 12+) двійковий: беремо з нього лише назви
        // сигналу, бібліотек і функцій — без вмісту пам'яті.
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
        } else if (exit.reason == ApplicationExitInfo.REASON_CRASH_NATIVE) {
            try {
                exit.traceInputStream?.use(::nativeTrace)
            } catch (e: Exception) {
                null
            }
        } else {
            null
        }
        return mapOf("reason" to reason, "description" to (exit.description ?: ""), "trace" to (trace ?: ""), "memory_mb" to (exit.pss / 1024).toInt())
    }
}
