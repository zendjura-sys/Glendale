package online.gamecon.gamecon

import android.content.ComponentName
import android.content.Context
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.sp
import androidx.wear.protolayout.LayoutElementBuilders.*
import androidx.wear.protolayout.ModifiersBuilders.Clickable
import androidx.wear.protolayout.ModifiersBuilders.Modifiers
import androidx.wear.protolayout.ModifiersBuilders.Semantics
import androidx.wear.protolayout.ResourceBuilders.Resources
import androidx.wear.protolayout.TimelineBuilders.Timeline
import androidx.wear.tiles.RequestBuilders.ResourcesRequest
import androidx.wear.tiles.RequestBuilders.TileRequest
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

private const val CACHE = "wear_tiles"
private const val AGE = 15 * 60 * 1000L

internal object WearTiles {
    fun update(context: Context, values: Map<String, String>) {
        val edit = context.getSharedPreferences(CACHE, Context.MODE_PRIVATE).edit().clear()
        for ((key, value) in values) edit.putString(key, value)
        edit.putLong("updated", System.currentTimeMillis()).apply()
        val updater = TileService.getUpdater(context)
        listOf(PartyTile::class.java, ShiftTile::class.java, EventTile::class.java).forEach {
            updater.requestUpdate(it)
        }
    }
}

class PartyTile : GameConTile("party", R.string.tile_party)
class ShiftTile : GameConTile("shift", R.string.tile_shift)
class EventTile : GameConTile("event", R.string.tile_event)

abstract class GameConTile(private val key: String, private val label: Int) : TileService() {
    private fun line(value: String, size: Float, color: Int) = Text.Builder()
        .setText(value)
        .setMaxLines(2)
        .setFontStyle(FontStyle.Builder().setSize(sp(size)).setColor(argb(color)).build())
        .build()

    override fun onTileRequest(requestParams: TileRequest): ListenableFuture<Tile> {
        val prefs = getSharedPreferences(CACHE, MODE_PRIVATE)
        val age = System.currentTimeMillis() - prefs.getLong("updated", 0)
        val value = if (age in 0L until AGE) prefs.getString(key, null) else null
        val title = if (value == null) "GameCon" else getString(label)
        val detail = value ?: getString(R.string.tile_open)
        val launch = ActionBuilders.launchAction(
            ComponentName(this, MainActivity::class.java),
            mapOf("gc_tile" to ActionBuilders.stringExtra(key))
        )
        val modifiers = Modifiers.Builder()
            .setClickable(Clickable.Builder().setId(key).setOnClick(launch).build())
            .setSemantics(Semantics.Builder().setContentDescription("$title. $detail").build())
            .build()
        val content = Column.Builder().setWidth(dp(146f)).setModifiers(modifiers)
            .addContent(line(title, 16f, 0xff88aaff.toInt()))
            .addContent(Spacer.Builder().setHeight(dp(8f)).build())
            .addContent(line(detail, 15f, 0xffffffff.toInt()))
            .build()
        return Futures.immediateFuture(Tile.Builder().setResourcesVersion("1")
            .setFreshnessIntervalMillis(AGE).setTileTimeline(Timeline.fromLayoutElement(content)).build())
    }

    override fun onTileResourcesRequest(requestParams: ResourcesRequest): ListenableFuture<Resources> =
        Futures.immediateFuture(Resources.Builder().setVersion("1").build())
}
