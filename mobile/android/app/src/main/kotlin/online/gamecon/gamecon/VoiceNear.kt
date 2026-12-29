package online.gamecon.gamecon

import android.app.Activity
import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.PowerManager

/**
 * Голосове біля вуха: піднесли телефон — звук тихо йде в динамік розмови, а екран гасне; забрали — знову гучно.
 * З навушниками, Bluetooth чи під час дзвінка нічого не змінюємо.
 */
class VoiceNear(private val activity: Activity, private val onChange: (Boolean) -> Unit) : SensorEventListener {
    private val sensors = activity.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val audio = activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var screen: PowerManager.WakeLock? = null
    private var near = false
    private var on = false

    fun start() {
        if (on || audio.mode != AudioManager.MODE_NORMAL || headphones()) return
        val sensor = sensors.getDefaultSensor(Sensor.TYPE_PROXIMITY) ?: return
        on = sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        if (!on) return
        val power = activity.getSystemService(Context.POWER_SERVICE) as PowerManager
        if (power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
            // Довше за п'ять хвилин голосових не буває: замок відпустить сам, навіть якщо застосунок вб'ють.
            screen = power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "gamecon:voice").apply { acquire(5 * 60_000L) }
        }
    }

    fun stop() {
        if (!on) return
        on = false
        sensors.unregisterListener(this)
        screen?.let { if (it.isHeld) it.release(PowerManager.RELEASE_FLAG_WAIT_FOR_NO_PROXIMITY) }
        screen = null
        if (near) route(false)
        near = false
    }

    override fun onSensorChanged(event: SensorEvent) {
        val close = event.values[0] < minOf(event.sensor.maximumRange, 5f)
        if (!on || close == near) return
        near = close
        route(close)
        onChange(close)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    @Suppress("DEPRECATION")
    private fun route(ear: Boolean) {
        audio.mode = if (ear) AudioManager.MODE_IN_COMMUNICATION else AudioManager.MODE_NORMAL
        if (Build.VERSION.SDK_INT >= 31) {
            val speaker = audio.availableCommunicationDevices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE }
            if (ear && speaker != null) audio.setCommunicationDevice(speaker) else audio.clearCommunicationDevice()
        } else {
            audio.isSpeakerphoneOn = false
        }
    }

    private fun headphones() = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any {
        it.type in setOf(
            AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET,
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, 26, // 26 — BLE-навушники (Android 12+)
        )
    }
}
