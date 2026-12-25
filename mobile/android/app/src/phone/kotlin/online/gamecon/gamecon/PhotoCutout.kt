package online.gamecon.gamecon

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import io.flutter.plugin.common.MethodChannel
import java.io.File
import kotlin.math.max

/** Стікер із фото: вирізає людину чи предмет прямо на телефоні (ML Kit). Саме фото нікуди не надсилаємо. */
class PhotoCutout {
    fun cut(activity: Activity, path: String?, result: MethodChannel.Result) {
        if (path == null) return result.success(null)
        Thread {
            val photo = try {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(File(path))) { decoder, info, _ ->
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    // Для стікера 512 пікселів великого знімка не треба: менше пам'яті й швидше.
                    val side = max(info.size.width, info.size.height)
                    if (side > MAX_SIDE) decoder.setTargetSize(max(1, info.size.width * MAX_SIDE / side), max(1, info.size.height * MAX_SIDE / side))
                }
            } catch (_: Throwable) {
                null
            }
            if (photo == null) {
                activity.runOnUiThread { result.success(null) }
                return@Thread
            }
            val segmenter = SubjectSegmentation.getClient(SubjectSegmenterOptions.Builder().enableForegroundBitmap().build())
            segmenter.process(InputImage.fromBitmap(photo, 0))
                .addOnSuccessListener { found ->
                    val cut = found.foregroundBitmap
                    val saved = if (cut == null) null else try {
                        File(activity.cacheDir, "cutout-${System.currentTimeMillis()}.png").also { file ->
                            file.outputStream().use { cut.compress(Bitmap.CompressFormat.PNG, 100, it) }
                        }.path
                    } catch (_: Throwable) {
                        null
                    }
                    result.success(saved)
                }
                // Модуль Google Play ще завантажується (перший раз) або його немає на цьому телефоні.
                .addOnFailureListener { result.error("cutout", it.message, null) }
                .addOnCompleteListener { segmenter.close() }
        }.start()
    }

    private companion object {
        const val MAX_SIDE = 1024
    }
}
