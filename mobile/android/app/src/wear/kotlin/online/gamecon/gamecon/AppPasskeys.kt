package online.gamecon.gamecon

import android.app.Activity
import io.flutter.plugin.common.MethodChannel

class AppPasskeys {
    val available = false
    fun cancel() = Unit
    fun login(activity: Activity, options: String?, result: MethodChannel.Result) = result.notImplemented()
}
