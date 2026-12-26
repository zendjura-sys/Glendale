package online.gamecon.gamecon

import android.app.Activity
import io.flutter.plugin.common.MethodChannel

/** На годиннику стікери не роблять. */
class PhotoCutout {
    fun cut(activity: Activity, path: String?, result: MethodChannel.Result) = result.success(null)
}
