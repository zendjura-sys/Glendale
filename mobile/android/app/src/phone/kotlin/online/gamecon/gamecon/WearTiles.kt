package online.gamecon.gamecon

import android.content.Context

// У телефонній збірці немає сервісів Wear OS.
internal object WearTiles {
    @Suppress("UNUSED_PARAMETER")
    fun update(context: Context, values: Map<String, String>) = Unit
}
