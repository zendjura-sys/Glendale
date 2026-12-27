package online.gamecon.gamecon

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager

/**
 * Значок застосунку, який обрав адміністратор (lib/app_icon.dart): у маніфесті кілька activity-alias з різними значками, увімкнений — рівно один.
 * Вибір пам'ятає сама система, тож оновлення застосунку його не скидає.
 */
object AppIcon {
    const val NEON = "neon"

    private val ALIASES = linkedMapOf(
        NEON to "online.gamecon.gamecon.MainActivity",
        "white" to "online.gamecon.gamecon.IconWhite",
        "glass_light" to "online.gamecon.gamecon.IconGlassLight",
        "glass_dark" to "online.gamecon.gamecon.IconGlassDark",
        "mono" to "online.gamecon.gamecon.IconMono",
        "festive" to "online.gamecon.gamecon.IconFestive",
    )

    fun current(context: Context): String =
        ALIASES.entries.firstOrNull { (name, alias) -> name != NEON && state(context, alias) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED }?.key ?: NEON

    fun set(context: Context, name: String): Boolean {
        val chosen = ALIASES[name] ?: return false
        return try {
            // Спершу вмикаємо новий: без жодного значка застосунок зник би зі списку.
            switch(context, chosen, PackageManager.COMPONENT_ENABLED_STATE_ENABLED)
            ALIASES.values.filter { it != chosen }.forEach { switch(context, it, PackageManager.COMPONENT_ENABLED_STATE_DISABLED) }
            true
        } catch (e: Exception) {
            // Такого значка в цій збірці немає (годинник) — лишаємо звичайний.
            switch(context, ALIASES.getValue(NEON), PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
            false
        }
    }

    private fun state(context: Context, alias: String): Int = try {
        context.packageManager.getComponentEnabledSetting(ComponentName(context, alias))
    } catch (e: IllegalArgumentException) {
        PackageManager.COMPONENT_ENABLED_STATE_DISABLED
    }

    private fun switch(context: Context, alias: String, state: Int) {
        if (state(context, alias) != state) {
            context.packageManager.setComponentEnabledSetting(ComponentName(context, alias), state, PackageManager.DONT_KILL_APP)
        }
    }
}
