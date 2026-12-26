package online.gamecon.gamecon

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import es.antonborri.home_widget.HomeWidgetLaunchIntent
import es.antonborri.home_widget.HomeWidgetPlugin
import es.antonborri.home_widget.HomeWidgetProvider

/**
 * Віджет «Музика», малий: обкладинка на всю плитку й кнопки. Дані кладе Flutter (lib/music_widget.dart), коли
 * змінюється трек або пауза; тут лише малюємо, планових оновлень немає — батарея не витрачається.
 */
open class MusicWidgetProvider : HomeWidgetProvider() {
    protected open val wide = false

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray, widgetData: SharedPreferences) {
        for (id in appWidgetIds) draw(context, appWidgetManager, id, widgetData)
    }

    /** Змінили розмір: тло малюється під нові пропорції. */
    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        super.onAppWidgetOptionsChanged(context, manager, id, options)
        draw(context, manager, id, HomeWidgetPlugin.getData(context))
    }

    private fun draw(context: Context, manager: AppWidgetManager, id: Int, data: SharedPreferences) {
        val views = RemoteViews(context.packageName, if (wide) R.layout.music_wide_widget else R.layout.music_widget)
        val title = data.getString("mw_title", null).orEmpty()
        val playing = data.getString("mw_playing", null) == "1"
        val open = HomeWidgetLaunchIntent.getActivity(context, MainActivity::class.java, Uri.parse("gamecon://widget/music"))
        val cover = data.getString("mw_cover", null)?.let(::read)

        val options = manager.getAppWidgetOptions(id)
        val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0).takeIf { it > 0 } ?: if (wide) 320 else 160
        val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0).takeIf { it > 0 } ?: 160
        if (cover != null) {
            views.setImageViewBitmap(R.id.music_back, fill(if (wide) blur(cover) else cover, width.coerceAtMost(480), height.coerceAtMost(480), radius(context)))
        }

        views.setImageViewResource(R.id.music_play, if (playing) R.drawable.music_pause else R.drawable.music_play)
        views.setContentDescription(R.id.music_play, context.getString(if (playing) R.string.music_widget_pause else if (title.isEmpty()) R.string.music_widget_play else R.string.music_widget_resume))
        views.setOnClickPendingIntent(R.id.music_root, open)
        // Ще нічого не слухали: будь-яка кнопка веде до музики.
        views.setOnClickPendingIntent(R.id.music_play, if (title.isEmpty()) open else action(context, "toggle"))
        for ((view, name) in listOf(R.id.music_prev to "prev", R.id.music_next to "next")) {
            views.setViewVisibility(view, if (title.isEmpty()) View.GONE else View.VISIBLE)
            views.setOnClickPendingIntent(view, action(context, name))
        }

        if (wide) {
            if (cover != null) views.setImageViewBitmap(R.id.music_cover, fill(cover, 168, 168, 32f))
            views.setTextViewText(R.id.music_title, title.ifEmpty { context.getString(R.string.music_widget_empty) })
            val artist = data.getString("mw_artist", null).orEmpty()
            val resume = data.getString("mw_resume", null) ?: context.getString(R.string.music_widget_resume)
            views.setTextViewText(
                R.id.music_artist,
                if (title.isEmpty()) context.getString(R.string.music_widget_hint) else if (playing) artist else listOf(resume, artist).filter { it.isNotEmpty() }.joinToString(" · "),
            )
            // Радіо й чужі потоки «Улюбленого» не мають.
            val liked = data.getString("mw_like", null).orEmpty()
            views.setViewVisibility(R.id.music_like, if (title.isEmpty() || liked.isEmpty()) View.GONE else View.VISIBLE)
            views.setImageViewResource(R.id.music_like, if (liked == "1") R.drawable.music_star_on else R.drawable.music_star)
            views.setOnClickPendingIntent(R.id.music_like, action(context, "like"))
        }
        manager.updateAppWidget(id, views)
    }

    private fun action(context: Context, name: String): PendingIntent = PendingIntent.getBroadcast(
        context,
        0,
        Intent(context, MusicWidgetActions::class.java).setAction(name),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun radius(context: Context): Float {
        val metrics = context.resources.displayMetrics
        val pixels = if (Build.VERSION.SDK_INT >= 31) context.resources.getDimension(android.R.dimen.system_app_widget_background_radius) else 24f * metrics.density
        return pixels / metrics.density * SCALE
    }

    /** Обкладинка не більша за 480 пікселів: система обмежує пам’ять картинок віджета. */
    private fun read(path: String): Bitmap? = try {
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, size)
        var step = 1
        while (minOf(size.outWidth, size.outHeight) / (step * 2) >= 480) step *= 2
        BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = step })
    } catch (_: Exception) {
        null
    }

    /** Вписує картинку в прямокутник [w]×[h] dp по центру, із заокругленими кутами. */
    private fun fill(source: Bitmap, w: Int, h: Int, radius: Float): Bitmap {
        val width = (w * SCALE).toInt().coerceAtLeast(1)
        val height = (h * SCALE).toInt().coerceAtLeast(1)
        val scale = maxOf(width.toFloat() / source.width, height.toFloat() / source.height)
        val shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
        shader.setLocalMatrix(
            Matrix().apply {
                setScale(scale, scale)
                postTranslate((width - source.width * scale) / 2, (height - source.height * scale) / 2)
            },
        )
        val out = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { this.shader = shader }
        Canvas(out).drawRoundRect(RectF(0f, 0f, width.toFloat(), height.toFloat()), radius, radius, paint)
        return out
    }

    /** Сильне розмиття на маленькій копії: три проходи по рядках і стовпцях, без RenderScript. */
    private fun blur(source: Bitmap): Bitmap {
        val n = 48
        val small = Bitmap.createScaledBitmap(source, n, n, true)
        var from = IntArray(n * n)
        small.getPixels(from, 0, n, 0, 0, n, n)
        repeat(3) {
            for (vertical in listOf(false, true)) {
                val to = IntArray(n * n)
                for (line in 0 until n) for (at in 0 until n) {
                    var r = 0
                    var g = 0
                    var b = 0
                    for (shift in -REACH..REACH) {
                        val other = (at + shift).coerceIn(0, n - 1)
                        val pixel = from[if (vertical) other * n + line else line * n + other]
                        r += pixel shr 16 and 0xFF
                        g += pixel shr 8 and 0xFF
                        b += pixel and 0xFF
                    }
                    val count = REACH * 2 + 1
                    to[if (vertical) at * n + line else line * n + at] = (0xFF shl 24) or (r / count shl 16) or (g / count shl 8) or (b / count)
                }
                from = to
            }
        }
        return Bitmap.createBitmap(from, n, n, Bitmap.Config.ARGB_8888)
    }

    private companion object {
        const val SCALE = 1.5f
        const val REACH = 4
    }
}

/** Віджет «Музика», широкий: назва, виконавець, кнопки й «Улюблене» над розмитою обкладинкою. */
class MusicWideWidgetProvider : MusicWidgetProvider() {
    override val wide = true
}
