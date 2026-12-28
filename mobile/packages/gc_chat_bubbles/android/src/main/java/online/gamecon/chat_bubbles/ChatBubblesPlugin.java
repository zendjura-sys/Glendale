package online.gamecon.chat_bubbles;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Person;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;

import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;

import java.util.Collections;
import java.util.List;
import java.util.Map;

import io.flutter.embedding.engine.plugins.FlutterPlugin;
import io.flutter.plugin.common.MethodCall;
import io.flutter.plugin.common.MethodChannel;

/**
 * Бульбашки бесід. Саме сповіщення малює flutter_local_notifications — разом із «Відповісти» й «Прочитано»;
 * тут ми беремо вже показане й додаємо ярлик розмови та {@link Notification.BubbleMetadata}. Дозвіл «поверх
 * інших вікон» не потрібен: бульбашку показує сама система, а людина керує нею в налаштуваннях телефона.
 */
public class ChatBubblesPlugin implements FlutterPlugin, MethodChannel.MethodCallHandler {
    /** Вікно бесіди оголошує застосунок: воно запускає його рушій. */
    private static final String ACTIVITY = "online.gamecon.gamecon.BubbleActivity";
    public static final String EXTRA_CHAT = "gc_bubble_chat";
    private static final String SHORTCUT = "bubble-";
    private static final int WAIT_STEPS = 12;

    /** Бесіда, розгорнута в бульбашці (ставить BubbleActivity). */
    public static volatile String visible;
    private static ChatBubblesPlugin host;
    private static String pendingPath;

    private final Handler main = new Handler(Looper.getMainLooper());
    private Context context;
    private MethodChannel channel;

    @Override
    public void onAttachedToEngine(@NonNull FlutterPluginBinding binding) {
        context = binding.getApplicationContext();
        channel = new MethodChannel(binding.getBinaryMessenger(), "gamecon/chat_bubbles");
        channel.setMethodCallHandler(this);
    }

    @Override
    public void onDetachedFromEngine(@NonNull FlutterPluginBinding binding) {
        channel.setMethodCallHandler(null);
        if (host == this) host = null;
    }

    @Override
    public void onMethodCall(@NonNull MethodCall call, @NonNull MethodChannel.Result result) {
        switch (call.method) {
            case "support":
                result.success(support());
                break;
            case "settings":
                openSettings();
                result.success(null);
                break;
            case "update":
                if (Build.VERSION.SDK_INT < 30 || "unsupported".equals(support()) || "off".equals(support())) {
                    result.success(false);
                } else {
                    update(call, result, Boolean.TRUE.equals(call.argument("wait")) ? WAIT_STEPS : 0);
                }
                break;
            case "settle":
                result.success(Build.VERSION.SDK_INT >= 30 && settle(call.argument("tag"), intOf(call.argument("id"))));
                break;
            case "closeAll":
                if (Build.VERSION.SDK_INT >= 30) closeAll();
                result.success(null);
                break;
            case "visible":
                result.success(visible);
                break;
            case "attachMain":
                host = this;
                result.success(pendingPath);
                pendingPath = null;
                break;
            case "mainAlive":
                result.success(host != null);
                break;
            case "openApp":
                openApp(call.argument("path"));
                result.success(null);
                break;
            default:
                result.notImplemented();
        }
    }

    private NotificationManager notifications() {
        return context.getSystemService(NotificationManager.class);
    }

    private String support() {
        if (Build.VERSION.SDK_INT < 30) return "unsupported";
        ActivityManager activities = context.getSystemService(ActivityManager.class);
        if (activities != null && activities.isLowRamDevice()) return "unsupported";
        if (Build.VERSION.SDK_INT < 31) return notifications().areBubblesAllowed() ? "all" : "off";
        if (!notifications().areBubblesEnabled()) return "off";
        int preference = notifications().getBubblePreference();
        if (preference == NotificationManager.BUBBLE_PREFERENCE_ALL) return "all";
        return preference == NotificationManager.BUBBLE_PREFERENCE_SELECTED ? "selected" : "off";
    }

    private void openSettings() {
        Intent intent = new Intent(Build.VERSION.SDK_INT >= 29 ? Settings.ACTION_APP_NOTIFICATION_BUBBLE_SETTINGS : Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(intent);
        } catch (Exception e) {
            // Виробник прибрав цю сторінку — відкриваємо загальні сповіщення застосунку.
            try {
                context.startActivity(intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS));
            } catch (Exception ignored) {
            }
        }
    }

    private Notification active(String tag, int id) {
        for (StatusBarNotification shown : notifications().getActiveNotifications()) {
            if (shown.getId() == id && tag != null && tag.equals(shown.getTag())) return shown.getNotification();
        }
        return null;
    }

    @RequiresApi(30)
    private void update(MethodCall call, MethodChannel.Result result, int steps) {
        String tag = call.argument("tag");
        int id = intOf(call.argument("id"));
        Notification shown = active(tag, id);
        if (shown == null) {
            if (steps <= 0) {
                result.success(false);
            } else {
                main.postDelayed(() -> update(call, result, steps - 1), 100);
            }
            return;
        }
        try {
            String chat = call.argument("conversation");
            String title = call.argument("title");
            Icon icon = icon(call.argument("icon"), title);
            Person peer = new Person.Builder().setName(title).setKey(SHORTCUT + chat).setIcon(icon).build();
            shortcut(chat, title, icon, peer);

            Notification.MessagingStyle style = new Notification.MessagingStyle(new Person.Builder().setName(call.argument("me")).setKey("me").build());
            List<Map<String, Object>> lines = call.argument("lines");
            String last = "";
            for (Map<String, Object> line : lines == null ? Collections.<Map<String, Object>>emptyList() : lines) {
                last = String.valueOf(line.get("text"));
                Object at = line.get("at");
                style.addMessage(last, at instanceof Number ? ((Number) at).longValue() : System.currentTimeMillis(), Boolean.TRUE.equals(line.get("me")) ? null : peer);
            }
            Notification.Builder builder = Notification.Builder.recoverBuilder(context, shown)
                .setStyle(style)
                .setContentText(last)
                .setShortcutId(SHORTCUT + chat)
                // Поза групою «Чати»: приглушена бульбашка не має тримати в шторці порожній підсумок.
                .setGroup(null)
                .setOnlyAlertOnce(!Boolean.TRUE.equals(call.argument("alert")))
                .setBubbleMetadata(bubble(chat, icon));
            notifications().notify(tag, id, builder.build());
            result.success(true);
        } catch (Exception e) {
            result.success(false);
        }
    }

    @RequiresApi(30)
    private Notification.BubbleMetadata bubble(String chat, Icon icon) {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("gamecon://bubble/" + chat))
            .setClassName(context, ACTIVITY)
            .putExtra(EXTRA_CHAT, chat);
        // Система сама дописує параметри запуску, тож намір мусить бути змінним — зате він явний.
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        return new Notification.BubbleMetadata.Builder(PendingIntent.getActivity(context, chat.hashCode(), open, flags), icon)
            .setDesiredHeight(640)
            .setAutoExpandBubble(false)
            .setSuppressNotification(false)
            .build();
    }

    /** Без довготривалого ярлика розмови Android 11+ бульбашку не покаже. */
    @RequiresApi(30)
    private void shortcut(String chat, String title, Icon icon, Person peer) {
        ShortcutManager shortcuts = context.getSystemService(ShortcutManager.class);
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (shortcuts == null || open == null) return;
        open.setAction("es.antonborri.home_widget.action.LAUNCH").setData(Uri.parse("gamecon://widget/chat?id=" + chat));
        shortcuts.pushDynamicShortcut(new ShortcutInfo.Builder(context, SHORTCUT + chat)
            .setShortLabel(title)
            .setIcon(icon)
            .setPerson(peer)
            .setLongLived(true)
            // Нижче за близькі чати з ShareIn: ті впорядковано від нуля.
            .setRank(9)
            .setIntent(open)
            .build());
    }

    @RequiresApi(30)
    private boolean settle(String tag, int id) {
        Notification shown = active(tag, id);
        Notification.BubbleMetadata old = shown == null ? null : shown.getBubbleMetadata();
        if (old == null || (shown.flags & Notification.FLAG_BUBBLE) == 0) return false;
        if (old.isNotificationSuppressed()) return true;
        try {
            Notification.BubbleMetadata quiet = new Notification.BubbleMetadata.Builder(old.getIntent(), old.getIcon())
                .setDesiredHeight(old.getDesiredHeight())
                .setSuppressNotification(true)
                .build();
            notifications().notify(tag, id, Notification.Builder.recoverBuilder(context, shown).setOnlyAlertOnce(true).setBubbleMetadata(quiet).build());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @RequiresApi(30)
    private void closeAll() {
        for (StatusBarNotification shown : notifications().getActiveNotifications()) {
            if (shown.getNotification().getBubbleMetadata() != null) notifications().cancel(shown.getTag(), shown.getId());
        }
        ShortcutManager shortcuts = context.getSystemService(ShortcutManager.class);
        if (shortcuts == null) return;
        java.util.ArrayList<String> ids = new java.util.ArrayList<>();
        for (ShortcutInfo item : shortcuts.getShortcuts(ShortcutManager.FLAG_MATCH_DYNAMIC | ShortcutManager.FLAG_MATCH_CACHED)) {
            if (item.getId().startsWith(SHORTCUT)) ids.add(item.getId());
        }
        if (!ids.isEmpty()) shortcuts.removeLongLivedShortcuts(ids);
    }

    private void openApp(String path) {
        Intent intent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (intent == null) return;
        if (host != null) {
            host.channel.invokeMethod("open", path);
        } else {
            pendingPath = path;
        }
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    /** Аватар у видимій частині адаптивного значка (72 зі 108); без фото — перша літера імені. */
    private static Icon icon(String file, String name) {
        final int size = 324;
        final int edge = size / 6;
        Bitmap canvasBitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(canvasBitmap);
        canvas.drawColor(Color.rgb(0x2F, 0x5D, 0xF0));
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        Bitmap photo = file == null ? null : photo(file);
        if (photo != null) {
            int side = Math.min(photo.getWidth(), photo.getHeight());
            int left = (photo.getWidth() - side) / 2;
            int top = (photo.getHeight() - side) / 2;
            canvas.drawBitmap(photo, new Rect(left, top, left + side, top + side), new RectF(edge, edge, size - edge, size - edge), paint);
        } else {
            String letter = name == null || name.trim().isEmpty() ? "G" : name.trim().substring(0, name.trim().offsetByCodePoints(0, 1)).toUpperCase();
            paint.setColor(Color.WHITE);
            paint.setTextSize(size * 0.34f);
            paint.setFakeBoldText(true);
            paint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText(letter, size / 2f, size / 2f - (paint.ascent() + paint.descent()) / 2f, paint);
        }
        return Icon.createWithAdaptiveBitmap(canvasBitmap);
    }

    private static Bitmap photo(String file) {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file, options);
        options.inSampleSize = Math.max(1, Math.min(options.outWidth, options.outHeight) / 432);
        options.inJustDecodeBounds = false;
        return BitmapFactory.decodeFile(file, options);
    }

    private static int intOf(Object value) {
        return value instanceof Number ? ((Number) value).intValue() : 0;
    }
}
