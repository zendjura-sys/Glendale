package online.gamecon.gamecon

import android.app.Activity
import io.flutter.plugin.common.MethodChannel

/** Застосунок годинника оновлює сам магазин. */
class AppUpdates {
    fun available(activity: Activity, result: MethodChannel.Result) = result.success(null)

    fun start(activity: Activity, result: MethodChannel.Result) = result.success(false)
}
