package online.gamecon.overlay_picker;

import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import io.flutter.embedding.engine.plugins.FlutterPlugin;
import io.flutter.plugin.common.MethodCall;
import io.flutter.plugin.common.MethodChannel;

/**
 * Вибір фото, відео й файлів з ігрового оверлею. У рушії оверлею немає Activity, тож звичайні
 * image_picker / file_picker там не працюють: запускаємо прозору {@link PickerActivity} в окремій
 * задачі (дозвіл «Поверх інших застосунків» дозволяє старт із фону), вона відкриває системний вибір.
 */
public class OverlayPickerPlugin implements FlutterPlugin, MethodChannel.MethodCallHandler {
    private static MethodChannel.Result pending;
    private static final Handler main = new Handler(Looper.getMainLooper());

    private Context context;
    private MethodChannel channel;

    @Override
    public void onAttachedToEngine(@NonNull FlutterPluginBinding binding) {
        context = binding.getApplicationContext();
        channel = new MethodChannel(binding.getBinaryMessenger(), "gamecon/overlay_picker");
        channel.setMethodCallHandler(this);
    }

    @Override
    public void onDetachedFromEngine(@NonNull FlutterPluginBinding binding) {
        channel.setMethodCallHandler(null);
    }

    @Override
    public void onMethodCall(@NonNull MethodCall call, @NonNull MethodChannel.Result result) {
        if ("save".equals(call.method)) {
            save(call.argument("name"), call.argument("bytes"), result);
            return;
        }
        if ("foreground".equals(call.method)) {
            String app = ForegroundApp.packageName(context);
            Map<String, Object> now = new java.util.HashMap<>();
            now.put("allowed", ForegroundApp.allowed(context));
            now.put("own", context.getPackageName().equals(app));
            now.put("game", ForegroundApp.gameLabel(context, app));
            result.success(now);
            return;
        }
        if ("open".equals(call.method)) {
            open(call.argument("url"), result);
            return;
        }
        if (!"pick".equals(call.method)) {
            result.notImplemented();
            return;
        }
        if (pending != null) {
            // Попередній вибір не повернувся (Activity вбили) — закриваємо його порожнім.
            pending.success(new ArrayList<>());
        }
        pending = result;
        Intent intent = new Intent(context, PickerActivity.class);
        String kind = call.argument("kind");
        Boolean multiple = call.argument("multiple");
        Integer limit = call.argument("limit");
        intent.putExtra("kind", kind == null ? "image" : kind);
        intent.putExtra("multiple", multiple != null && multiple);
        intent.putExtra("limit", limit == null ? 10 : limit);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
        try {
            context.startActivity(intent);
        } catch (Exception e) {
            pending = null;
            result.error("start", e.getMessage(), null);
        }
    }

    /**
     * Вивести GameCon наперед на потрібній сторінці — як посилання з іншого застосунку. Працює й тоді,
     * коли вікно GameCon уже закрили: дозвіл «Поверх інших застосунків» дозволяє старт із фону.
     */
    private void open(String url, MethodChannel.Result result) {
        Intent intent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (intent == null || url == null) {
            result.success(false);
            return;
        }
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(android.net.Uri.parse(url));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        try {
            context.startActivity(intent);
            result.success(true);
        } catch (Exception e) {
            result.success(false);
        }
    }

    /**
     * Зберегти файл у «Завантаження» без діалогу (у оверлеї немає Activity для системного діалогу).
     * Android 10+ — через MediaStore без дозволів; старіші — у теку застосунку.
     */
    private void save(String name, byte[] bytes, MethodChannel.Result result) {
        if (name == null || bytes == null) {
            result.error("args", "name/bytes", null);
            return;
        }
        String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        new Thread(() -> {
            try {
                String where;
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    android.content.ContentValues v = new android.content.ContentValues();
                    v.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, safe);
                    v.put(android.provider.MediaStore.Downloads.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/GameCon");
                    android.net.Uri uri = context.getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) throw new java.io.IOException("insert");
                    try (java.io.OutputStream os = context.getContentResolver().openOutputStream(uri)) {
                        if (os == null) throw new java.io.IOException("open");
                        os.write(bytes);
                    }
                    where = android.os.Environment.DIRECTORY_DOWNLOADS + "/GameCon/" + safe;
                } else {
                    java.io.File dir = context.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) dir = context.getFilesDir();
                    java.io.File f = new java.io.File(dir, safe);
                    try (java.io.FileOutputStream os = new java.io.FileOutputStream(f)) {
                        os.write(bytes);
                    }
                    where = f.getAbsolutePath();
                }
                String done = where;
                main.post(() -> result.success(done));
            } catch (Exception e) {
                main.post(() -> result.error("save", e.getMessage(), null));
            }
        }).start();
    }

    /** Повертає обрані файли в Dart (з будь-якого потоку). */
    static void deliver(List<Map<String, Object>> files) {
        main.post(() -> {
            if (pending == null) return;
            MethodChannel.Result r = pending;
            pending = null;
            r.success(files);
        });
    }
}
