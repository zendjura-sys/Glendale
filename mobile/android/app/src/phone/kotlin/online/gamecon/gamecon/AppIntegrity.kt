package online.gamecon.gamecon

import android.app.Activity
import android.util.Base64
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest
import io.flutter.plugin.common.MethodChannel
import java.security.MessageDigest

/**
 * Play Integrity (стандартний запит): токен, за яким сервер питає в Google, чи це справжній GameCon.
 * Будь-яка невдача, зокрема телефон без сервісів Google, повертає null: вхід і реєстрація йдуть без токена.
 */
class AppIntegrity {
    private var provider: StandardIntegrityTokenProvider? = null

    /** [data] — «дія\nхто\nодноразовий ключ»; у Google іде лише її SHA-256, без пошти. */
    fun token(activity: Activity, project: String?, data: String?, result: MethodChannel.Result) {
        val number = project?.toLongOrNull()
        if (number == null || data == null) {
            result.success(null)
            return
        }
        try {
            val digest = MessageDigest.getInstance("SHA-256").digest(data.toByteArray(Charsets.UTF_8))
            val hash = Base64.encodeToString(digest, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
            val ready = provider
            if (ready != null) {
                request(ready, hash, result)
                return
            }
            IntegrityManagerFactory.createStandard(activity.applicationContext)
                .prepareIntegrityToken(PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(number).build())
                .addOnSuccessListener {
                    provider = it
                    request(it, hash, result)
                }
                .addOnFailureListener { result.success(null) }
        } catch (e: Exception) {
            result.success(null)
        }
    }

    private fun request(from: StandardIntegrityTokenProvider, hash: String, result: MethodChannel.Result) {
        try {
            from.request(StandardIntegrityTokenRequest.builder().setRequestHash(hash).build())
                .addOnSuccessListener { result.success(it.token()) }
                .addOnFailureListener {
                    // Підготовлений постачальник міг застаріти: наступного разу підготуємо новий.
                    provider = null
                    result.success(null)
                }
        } catch (e: Exception) {
            provider = null
            result.success(null)
        }
    }
}
