package online.gamecon.overlay_picker;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Process;

import androidx.annotation.Nullable;

import java.util.Arrays;

/**
 * Що зараз на екрані (Доступ до використання). Одна відповідь для «Граю в…» і для ігрового оверлею.
 * Події читаємо лише з останнього разу: гра може йти годинами без жодної нової події, а сам запит
 * оверлей робить кожні кілька секунд.
 */
public final class ForegroundApp {
    private static final long FIRST_LOOK = 6 * 60 * 60 * 1000L;

    private static long readUntil = 0;
    private static String current = null;

    private ForegroundApp() {}

    @SuppressWarnings("deprecation")
    public static boolean allowed(Context context) {
        AppOpsManager ops = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
        int mode = Build.VERSION.SDK_INT >= 29
                ? ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName())
                : ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    /** Пакет на передньому плані; null — невідомо або немає доступу. */
    @Nullable
    @SuppressWarnings("deprecation")
    public static synchronized String packageName(Context context) {
        if (!allowed(context)) {
            readUntil = 0;
            current = null;
            return null;
        }
        UsageStatsManager usage = (UsageStatsManager) context.getSystemService(Context.USAGE_STATS_SERVICE);
        long now = System.currentTimeMillis();
        // Годинник перевели назад — читаємо спочатку.
        if (readUntil > now) readUntil = 0;
        UsageEvents events = usage.queryEvents(Math.max(readUntil, now - FIRST_LOOK), now);
        if (events == null) return current;
        UsageEvents.Event event = new UsageEvents.Event();
        long last = 0;
        while (events.hasNextEvent()) {
            events.getNextEvent(event);
            last = event.getTimeStamp();
            if (event.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                current = event.getPackageName();
            } else if (event.getEventType() == UsageEvents.Event.MOVE_TO_BACKGROUND
                    && event.getPackageName() != null && event.getPackageName().equals(current)) {
                current = null;
            }
        }
        // Система дописує події з невеликим запізненням, тож межу тримаємо за останньою прочитаною.
        if (last > 0) readUntil = last + 1;
        return current;
    }

    /** Назва гри: категорія «Ігри» Android або пакет із каталогу GameCon; null — це не гра. */
    @Nullable
    public static String gameLabel(Context context, @Nullable String name) {
        if (name == null || name.equals(context.getPackageName())) return null;
        String saved = context.getSharedPreferences("FlutterSharedPreferences", Context.MODE_PRIVATE).getString("flutter.game_packages", "");
        boolean known = saved != null && Arrays.asList(saved.split(",")).contains(name);
        PackageManager pm = context.getPackageManager();
        try {
            ApplicationInfo info = pm.getApplicationInfo(name, 0);
            boolean game = Build.VERSION.SDK_INT >= 26 && info.category == ApplicationInfo.CATEGORY_GAME;
            return game || known ? pm.getApplicationLabel(info).toString() : null;
        } catch (PackageManager.NameNotFoundException e) {
            return known ? name : null;
        }
    }
}
