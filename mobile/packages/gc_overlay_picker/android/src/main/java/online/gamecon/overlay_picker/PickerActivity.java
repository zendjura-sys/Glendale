package online.gamecon.overlay_picker;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Прозора Activity: відкриває системний вибір, копіює обране в кеш і закривається. */
public class PickerActivity extends Activity {
    private static final int REQUEST = 7431;
    private boolean delivered = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) return; // Відновлення після повороту — вибір уже відкрито.
        Intent in = getIntent();
        String kind = in.getStringExtra("kind");
        boolean multiple = in.getBooleanExtra("multiple", false);
        int limit = Math.max(1, in.getIntExtra("limit", 10));
        try {
            startActivityForResult(chooser(kind == null ? "image" : kind, multiple, limit), REQUEST);
        } catch (Exception e) {
            finishWith(new ArrayList<>());
        }
    }

    private Intent chooser(String kind, boolean multiple, int limit) {
        boolean visual = !"file".equals(kind);
        if (visual && Build.VERSION.SDK_INT >= 33) {
            // Системний вибір фото Android 13+: без дозволу на всю галерею.
            Intent i = new Intent(MediaStore.ACTION_PICK_IMAGES);
            if ("image".equals(kind)) i.setType("image/*");
            if ("video".equals(kind)) i.setType("video/*");
            if (multiple) i.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(limit, MediaStore.getPickImagesMaxLimit()));
            return i;
        }
        Intent i = new Intent("file".equals(kind) ? Intent.ACTION_OPEN_DOCUMENT : Intent.ACTION_GET_CONTENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        switch (kind) {
            case "image": i.setType("image/*"); break;
            case "video": i.setType("video/*"); break;
            case "media":
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "video/*"});
                break;
            default: i.setType("*/*");
        }
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
        return i;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST) return;
        if (resultCode != RESULT_OK || data == null) {
            finishWith(new ArrayList<>());
            return;
        }
        List<Uri> uris = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int k = 0; k < clip.getItemCount(); k++) uris.add(clip.getItemAt(k).getUri());
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        // Копіюємо поза головним потоком: відео можуть бути великими.
        new Thread(() -> {
            List<Map<String, Object>> out = new ArrayList<>();
            File dir = new File(getCacheDir(), "overlay_pick");
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            for (Uri uri : uris) {
                Map<String, Object> f = copy(uri, dir);
                if (f != null) out.add(f);
            }
            runOnUiThread(() -> finishWith(out));
        }).start();
    }

    private Map<String, Object> copy(Uri uri, File dir) {
        String name = "file";
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
        } catch (Exception ignored) {
        }
        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        File target = new File(dir, System.currentTimeMillis() + "_" + name);
        try (InputStream in = getContentResolver().openInputStream(uri); OutputStream os = new FileOutputStream(target)) {
            if (in == null) return null;
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
        } catch (Exception e) {
            return null;
        }
        Map<String, Object> m = new HashMap<>();
        m.put("path", target.getAbsolutePath());
        m.put("name", name);
        m.put("mime", getContentResolver().getType(uri));
        m.put("size", target.length());
        return m;
    }

    private void finishWith(List<Map<String, Object>> files) {
        if (delivered) return;
        delivered = true;
        OverlayPickerPlugin.deliver(files);
        finish();
        overridePendingTransition(0, 0);
    }

    @Override
    protected void onDestroy() {
        // Закрили інакше (система, «Назад» до результату) — віддаємо порожній список, щоб Dart не чекав.
        if (!delivered && isFinishing()) {
            delivered = true;
            OverlayPickerPlugin.deliver(new ArrayList<>());
        }
        super.onDestroy();
    }
}
