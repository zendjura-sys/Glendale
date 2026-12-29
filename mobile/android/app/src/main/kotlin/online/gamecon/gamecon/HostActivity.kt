package online.gamecon.gamecon

import android.content.pm.PackageManager
import android.os.Bundle
import androidx.core.view.WindowCompat
import com.ryanheise.audioservice.AudioServiceActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.security.MessageDigest

// Медіасесія плеєра (фон, шторка, заблокований екран) потребує AudioServiceActivity.
class HostActivity : AudioServiceActivity() {
    // Від краю до краю (Android 15, SDK 35): вмикаємо явно й на старших версіях, щоб вигляд був однаковий;
    // відступи під системні панелі Flutter бере з MediaQuery (viewPadding), див. main.dart (SystemUiMode.edgeToEdge).
    override fun onCreate(savedInstanceState: Bundle?) {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        routeTile(intent)
        shareIn.accept(this, intent)
        super.onCreate(savedInstanceState)
    }

    private fun routeTile(intent: android.content.Intent) {
        val key = intent.getStringExtra("gc_tile") ?: return
        if (key !in setOf("party", "event", "shift")) return
        intent.action = android.content.Intent.ACTION_VIEW
        intent.data = android.net.Uri.parse("gamecon://wear/$key")
    }

    override fun onNewIntent(intent: android.content.Intent) {
        routeTile(intent)
        super.onNewIntent(intent)
        shareIn.accept(this, intent)
    }

    private val passkeys = AppPasskeys()
    private val integrity = AppIntegrity()
    private val cutout = PhotoCutout()
    private val updates = AppUpdates()
    private val shareIn by lazy { ShareIn(applicationContext) }
    private var voiceNear: VoiceNear? = null
    private var callPip: CallPip? = null

    /** Відкриваємо щось самі (вибір фото, дозвіл) — це не «людина пішла», віконце дзвінка не потрібне. */
    private var launching = false

    override fun onDestroy() {
        passkeys.cancel()
        voiceNear?.stop()
        callPip?.stopListening()
        super.onDestroy()
    }

    override fun startActivityForResult(intent: android.content.Intent, requestCode: Int, options: Bundle?) {
        launching = true
        super.startActivityForResult(intent, requestCode, options)
    }

    override fun onResume() {
        super.onResume()
        launching = false
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!launching) callPip?.onLeave()
    }

    override fun onPictureInPictureModeChanged(inside: Boolean, config: android.content.res.Configuration) {
        super.onPictureInPictureModeChanged(inside, config)
        callPip?.onChanged(inside)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        shareIn.attach(MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "gamecon/share"))
        // SHA-1 підпису встановленого застосунку — для діагностики входу через Google (DEVELOPER_ERROR).
        val voiceEvents = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "gamecon/voice")
        // Віконце відеодзвінка: Flutter каже, коли воно доречне, сюди повертаються кнопки.
        val pipChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "gamecon/pip")
        val pip = CallPip(this, pipChannel).also { callPip = it }
        pipChannel.setMethodCallHandler { call, result ->
            if (call.method != "update") return@setMethodCallHandler result.notImplemented()
            pip.update(call.arguments<Map<String, Any?>>() ?: emptyMap())
            result.success(null)
        }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "gamecon/app").setMethodCallHandler { call, result ->
            when (call.method) {
                "passkeyAvailable" -> result.success(passkeys.available)
                "passkeyLogin" -> passkeys.login(this, call.arguments as? String, result)
                "integrityToken" -> integrity.token(this, call.argument<String>("project"), call.argument<String>("data"), result)
                "wearTiles" -> {
                    WearTiles.update(this, call.arguments<Map<String, String>>() ?: emptyMap())
                    result.success(null)
                }
                // Нова версія в Google Play: чи є і відкрити екран оновлення (лише збірка з магазину).
                "playUpdate" -> updates.available(this, result)
                "playUpdateStart" -> updates.start(this, result)
                // Стікер із фото: вирізає людину чи предмет на телефоні, повертає шлях до PNG.
                "photoCutout" -> cutout.cut(this, call.arguments as? String, result)
                // Картинка з буфера обміну: чи є (без читання вмісту) і копія в кеші.
                "clipboardHasImage" -> result.success(clipboardImageType() != null)
                "clipboardImage" -> result.success(copyClipboardImage())
                // Голосове біля вуха: звук у динамік розмови, екран гасне.
                "voiceNear" -> {
                    if (call.arguments == true) {
                        (voiceNear ?: VoiceNear(this) { near -> voiceEvents.invokeMethod("near", near) }.also { voiceNear = it }).start()
                    } else {
                        voiceNear?.stop()
                    }
                    result.success(null)
                }
                // Значок застосунку: один для всіх, обирає адміністратор.
                "appIcon" -> result.success(AppIcon.current(this))
                "setAppIcon" -> result.success(AppIcon.set(this, call.arguments as? String ?: AppIcon.NEON))
                "crashInfo" -> result.success(CrashInfo.read(this, call.argument<Number>("since")?.toLong() ?: 0L))
                "signingSha1" -> result.success(signingSha1())
                // Показ альбому: екран не гасне.
                "keepScreenOn" -> {
                    val flag = android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                    if (call.arguments == true) window.addFlags(flag) else window.clearFlags(flag)
                    result.success(null)
                }
                // «Моя візитка»: повна яскравість лише для цього вікна, поки QR на екрані.
                "fullBrightness" -> {
                    window.attributes = window.attributes.apply { screenBrightness = if (call.arguments == true) 1f else -1f }
                    result.success(null)
                }
                // «Граю в…» з телефона: доступ до використання й фонова перевірка гри на екрані.
                "usageAccess" -> result.success(PlayingDetector.hasUsageAccess(this))
                "openUsageAccess" -> {
                    startActivity(android.content.Intent(android.provider.Settings.ACTION_USAGE_ACCESS_SETTINGS))
                    result.success(true)
                }
                "playingSchedule" -> {
                    PlayingDetector.schedule(this, call.argument<Boolean>("enabled") == true)
                    result.success(true)
                }
                "playingCheck" -> {
                    PlayingDetector.checkNow(this)
                    result.success(true)
                }
                // «Ігри на телефоні»: перелік лише після згоди, далі застосунку не йде.
                "phoneApps" -> PhoneApps.list(applicationContext, result)
                "phoneAppIcon" -> PhoneApps.icon(applicationContext, call.arguments as? String, result)
                "phoneAppOpen" -> result.success(PhoneApps.open(this, call.arguments as? String))
                // «Вивід звуку» в плеєрі: системний перемикач навушників, колонок і Cast.
                "audioOutput" -> result.success(showOutputSwitcher())
                // Музика у фоні: Wi-Fi не засинає, поки грає потік (див. GcAudioHandler).
                "wifiLock" -> {
                    setWifiLock(call.argument<Boolean>("held") == true)
                    result.success(true)
                }
                // Системні налаштування каналу сповіщень (звук «Повітряної тривоги» з файлів телефону).
                "channelSettings" -> {
                    val intent = if (android.os.Build.VERSION.SDK_INT >= 26) {
                        android.content.Intent(android.provider.Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                            .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, packageName)
                            .putExtra(android.provider.Settings.EXTRA_CHANNEL_ID, call.argument<String>("channel") ?: "air_alerts")
                    } else {
                        android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:$packageName"))
                    }
                    startActivity(intent)
                    result.success(true)
                }
                // Блокування застосунку: відбиток чи обличчя через системний BiometricPrompt (Android 9+).
                "biometricAvailable" -> result.success(AppLockBiometric.available(this))
                "biometricAuth" -> AppLockBiometric.authenticate(
                    this,
                    call.argument<String>("title") ?: "GameCon",
                    call.argument<String>("cancel") ?: "PIN",
                ) { ok -> result.success(ok) }
                // GameCon Connect: пристрої для відтворення (див. ConnectScan).
                "connectOutputs" -> result.success(ConnectScan.outputs(this))
                "connectBonded" -> result.success(ConnectScan.bonded(this))
                "connectCast" -> ConnectScan.cast(this, (call.argument<Int>("ms") ?: 3000).toLong()) { result.success(it) }
                "connectWifiDirect" -> ConnectScan.wifiDirect(this, (call.argument<Int>("ms") ?: 5000).toLong()) { result.success(it) }
                "connectMulticast" -> {
                    ConnectScan.multicast(this, call.argument<Boolean>("held") == true)
                    result.success(true)
                }
                "connectPermissions" -> requestConnectPermissions(result)
                "castSettings" -> {
                    val intent = android.content.Intent("android.settings.CAST_SETTINGS")
                    try {
                        startActivity(intent)
                    } catch (e: Exception) {
                        startActivity(android.content.Intent(android.provider.Settings.ACTION_WIRELESS_SETTINGS))
                    }
                    result.success(true)
                }
                "bluetoothSettings" -> {
                    startActivity(android.content.Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS))
                    result.success(true)
                }
                else -> result.notImplemented()
            }
        }
    }

    private val clipboard get() = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager

    /** Лише тип: сам вміст буфера читаємо тоді, коли людина натиснула «Вставити». */
    private fun clipboardImageType(): String? = clipboard.primaryClipDescription?.let { about ->
        (0 until about.mimeTypeCount).map(about::getMimeType).firstOrNull { it in setOf("image/png", "image/jpeg", "image/gif", "image/webp") }
    }

    private fun copyClipboardImage(): String? {
        val type = clipboardImageType() ?: return null
        val uri = clipboard.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri ?: return null
        return try {
            val file = java.io.File(cacheDir, "paste-${System.currentTimeMillis()}.${type.substringAfter('/').replace("jpeg", "jpg")}")
            contentResolver.openInputStream(uri)?.use { from -> file.outputStream().use { from.copyTo(it) } } ?: return null
            file.path
        } catch (_: Exception) {
            null
        }
    }

    private var permissionResult: MethodChannel.Result? = null

    /** Дозволи для пошуку пристроїв: Bluetooth (Android 12+) і Wi-Fi поруч (Android 13+). */
    private fun requestConnectPermissions(result: MethodChannel.Result) {
        val wanted = buildList {
            if (android.os.Build.VERSION.SDK_INT >= 31) add(android.Manifest.permission.BLUETOOTH_CONNECT)
            if (android.os.Build.VERSION.SDK_INT >= 33) add(android.Manifest.permission.NEARBY_WIFI_DEVICES)
        }.filter { !ConnectScan.hasPermission(this, it) }
        if (wanted.isEmpty()) return result.success(true)
        permissionResult?.success(false)
        permissionResult = result
        requestPermissions(wanted.toTypedArray(), CONNECT_PERMISSIONS)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == CONNECT_PERMISSIONS) {
            permissionResult?.success(grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED })
            permissionResult = null
        }
    }

    @Suppress("DEPRECATION")
    private fun setWifiLock(held: Boolean) {
        val lock = wifiLock ?: (applicationContext.getSystemService(WIFI_SERVICE) as android.net.wifi.WifiManager)
            .createWifiLock(android.net.wifi.WifiManager.WIFI_MODE_FULL_HIGH_PERF, "gamecon:music")
            .also {
                it.setReferenceCounted(false)
                wifiLock = it
            }
        if (held && !lock.isHeld) lock.acquire()
        if (!held && lock.isHeld) lock.release()
    }

    companion object {
        private const val CONNECT_PERMISSIONS = 4201

        // Один замок на процес: живе довше за Activity, поки музику тримає медіасервіс.
        private var wifiLock: android.net.wifi.WifiManager.WifiLock? = null
    }

    /** Системний перемикач виводу звуку: Android 14+ — MediaRouter2, Android 11–13 — діалог SystemUI. */
    private fun showOutputSwitcher(): Boolean {
        return try {
            if (android.os.Build.VERSION.SDK_INT >= 34) {
                android.media.MediaRouter2.getInstance(this).showSystemOutputSwitcher()
            } else if (android.os.Build.VERSION.SDK_INT >= 30) {
                sendBroadcast(
                    android.content.Intent("com.android.systemui.action.LAUNCH_MEDIA_OUTPUT_DIALOG")
                        .setPackage("com.android.systemui")
                        .putExtra("package_name", packageName),
                )
                true
            } else {
                false
            }
        } catch (e: Exception) {
            false
        }
    }

    private fun signingSha1(): List<String> {
        val info = packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo
            ?: return emptyList()
        val signatures = if (info.hasMultipleSigners()) info.apkContentsSigners else info.signingCertificateHistory
        return signatures.orEmpty().map { signature ->
            MessageDigest.getInstance("SHA-1").digest(signature.toByteArray()).joinToString(":") { "%02X".format(it) }
        }
    }
}
