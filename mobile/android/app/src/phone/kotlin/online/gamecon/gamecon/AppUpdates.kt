package online.gamecon.gamecon

import android.app.Activity
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability
import io.flutter.plugin.common.MethodChannel

/**
 * Оновлення збірки з Google Play — лише засобами самого Google (In-App Updates), без власного APK: такі правила магазину.
 * Застосунок не з Play або без сервісів Google відповідає «немає оновлення».
 */
class AppUpdates {
    /** Код нової версії в Google Play або null. */
    fun available(activity: Activity, result: MethodChannel.Result) {
        try {
            AppUpdateManagerFactory.create(activity.applicationContext).appUpdateInfo
                .addOnSuccessListener {
                    val ready = it.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE && it.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)
                    result.success(if (ready) it.availableVersionCode() else null)
                }
                .addOnFailureListener { result.success(null) }
        } catch (e: Exception) {
            result.success(null)
        }
    }

    /** Відкриває екран оновлення Google Play; завантаження, встановлення й перезапуск робить він. */
    fun start(activity: Activity, result: MethodChannel.Result) {
        try {
            val manager = AppUpdateManagerFactory.create(activity.applicationContext)
            manager.appUpdateInfo
                .addOnSuccessListener { info ->
                    val started = try {
                        manager.startUpdateFlowForResult(info, activity, AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(), REQUEST)
                    } catch (e: Exception) {
                        false
                    }
                    result.success(started)
                }
                .addOnFailureListener { result.success(false) }
        } catch (e: Exception) {
            result.success(false)
        }
    }

    private companion object {
        const val REQUEST = 4202
    }
}
