package online.gamecon.gamecon

import android.app.Activity
import android.os.Build
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import io.flutter.plugin.common.MethodChannel

class AppPasskeys {
    val available get() = Build.VERSION.SDK_INT >= 28
    private var active: CancellationSignal? = null

    fun cancel() {
        active?.cancel()
        active = null
    }

    fun login(activity: Activity, options: String?, result: MethodChannel.Result) {
        if (!available || options == null || active != null) {
            result.error("unavailable", null, null)
            return
        }
        val signal = CancellationSignal()
        active = signal
        try {
            val request = GetCredentialRequest(listOf(GetPublicKeyCredentialOption(options)))
            CredentialManager.create(activity).getCredentialAsync(
                activity, request, signal, ContextCompat.getMainExecutor(activity),
                object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                    override fun onResult(response: GetCredentialResponse) {
                        active = null
                        val credential = response.credential as? PublicKeyCredential
                        if (credential == null) result.error("unexpected", null, null)
                        else result.success(credential.authenticationResponseJson)
                    }

                    override fun onError(e: GetCredentialException) {
                        active = null
                        if (e is GetCredentialCancellationException) result.success(null)
                        else result.error("unavailable", null, null)
                    }
                }
            )
        } catch (e: IllegalArgumentException) {
            active = null
            result.error("invalid_options", null, null)
        }
    }
}
