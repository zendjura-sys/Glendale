import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'media_pick.dart';
import 'platform.dart' show isAndroid;
import 'state.dart';
import 'voice_room.dart';

/// Значки застосунку — ті самі ключі, що в AndroidIcon.php, AppIcon.kt і scripts/app-icons.mjs.
const appIcons = ['neon', 'white', 'glass_light', 'glass_dark', 'mono', 'festive'];

/// Один значок для всіх: обирає адміністратор (Адмінка → Android), приходить у профілі.
/// Без мережі й після виходу лишається останній: його пам’ятає сама система.
abstract final class AppIcon {
  static const channel = MethodChannel('gamecon/app');

  /// Зміна значка може закрити вікно застосунку, тож міняємо лише у фоні, коли нічого не грає й немає розмови.
  static Future<bool> sync(Session session, AppLifecycleState state, {bool busy = false}) async {
    final icon = session.me?['android_icon'];
    if (!isAndroid || state != AppLifecycleState.paused || busy || MediaPick.picking || VoiceCall.instance.status != 'idle' || !appIcons.contains(icon)) return false;
    try {
      if (await channel.invokeMethod<String>('appIcon') == icon) return false;
      return await channel.invokeMethod<bool>('setAppIcon', icon) ?? false;
    } catch (_) {
      return false; // Годинник і телевізор: інших значків у збірці немає.
    }
  }
}
