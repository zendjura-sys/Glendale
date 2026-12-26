package online.gamecon.gamecon

import android.app.Activity
import io.flutter.plugin.common.MethodChannel

/** На годиннику вхід іде з телефона, тож Play Integrity тут не потрібен. */
class AppIntegrity {
    fun token(activity: Activity, project: String?, data: String?, result: MethodChannel.Result) = result.success(null)
}
