import 'package:flutter/services.dart';

/// Чи може телефон показувати бесіди «бульбашками» і що дозволено в його налаштуваннях.
enum BubbleSupport { unsupported, off, selected, all }

/// Системні «бульбашки» розмов (Android 11+). Плагін, а не канал вікна: сповіщення малює й фоновий рушій.
class GcChatBubbles {
  static const _channel = MethodChannel('gamecon/chat_bubbles');

  static void listen(Future<void> Function(MethodCall call) handler) => _channel.setMethodCallHandler(handler);

  static Future<BubbleSupport> support() async => switch (await _call<String>('support')) {
        'all' => BubbleSupport.all,
        'selected' => BubbleSupport.selected,
        'off' => BubbleSupport.off,
        _ => BubbleSupport.unsupported,
      };

  /// Системна сторінка «Бульбашки» цього застосунку.
  static Future<void> settings() => _call<void>('settings');

  /// Перетворює вже показане сповіщення бесіди на бульбашку з рядками [lines]. false — сповіщення ще немає
  /// або телефон не вміє. [wait] — щойно показали: система віддає його із затримкою.
  static Future<bool> update({required String conversation, required int id, required String tag, required String title, required String me, required List<Map<String, Object?>> lines, String? icon, bool alert = true, bool wait = false}) async =>
      await _call<bool>('update', {'conversation': conversation, 'id': id, 'tag': tag, 'title': title, 'me': me, 'lines': lines, 'icon': icon, 'alert': alert, 'wait': wait}) ?? false;

  /// Прочитано: рядок зі шторки зникає, а сама бульбашка лишається. false — бульбашки немає.
  static Future<bool> settle({required int id, required String tag}) async => await _call<bool>('settle', {'id': id, 'tag': tag}) ?? false;

  static Future<void> closeAll() => _call<void>('closeAll');

  /// Бесіда, розгорнута в бульбашці просто зараз.
  static Future<String?> visible() => _call<String>('visible');

  /// Головне вікно живе: воно саме приймає push. Повертає шлях, який просила бульбашка до запуску.
  static Future<String?> attachMain() => _call<String>('attachMain');

  static Future<bool> mainAlive() async => await _call<bool>('mainAlive') ?? false;

  /// З бульбашки — у звичайний GameCon.
  static Future<void> openApp(String path) => _call<void>('openApp', {'path': path});

  static Future<T?> _call<T>(String method, [Object? arguments]) async {
    try {
      return await _channel.invokeMethod<T>(method, arguments);
    } on MissingPluginException {
      return null;
    } on PlatformException {
      return null;
    }
  }
}
