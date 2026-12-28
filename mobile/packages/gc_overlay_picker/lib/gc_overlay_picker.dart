import 'package:flutter/services.dart';

/// Обраний файл: копія в кеші застосунку.
class PickedFile {
  const PickedFile(this.path, this.name, this.mime, this.size);
  final String path;
  final String name;
  final String? mime;
  final int size;
}

/// Системний вибір фото/відео/файлів, що працює й з оверлею поверх гри: плагін відкриває
/// прозору Activity в окремій задачі (GameCon наперед не виходить), а вона — системний вибір.
class GcOverlayPicker {
  static const _channel = MethodChannel('gamecon/overlay_picker');

  /// [kind]: image | media (фото й відео) | video | file.
  static Future<List<PickedFile>> pick({String kind = 'image', bool multiple = false, int limit = 10}) async {
    final list = await _channel.invokeListMethod<Map<Object?, Object?>>('pick', {'kind': kind, 'multiple': multiple, 'limit': limit});
    return [
      for (final m in list ?? const <Map<Object?, Object?>>[])
        if (m['path'] is String) PickedFile(m['path']! as String, (m['name'] as String?) ?? 'file', m['mime'] as String?, (m['size'] as num?)?.toInt() ?? 0),
    ];
  }

  /// Зберегти файл у «Завантаження/GameCon» без діалогу. Повертає, куди збережено.
  static Future<String?> save(String name, Uint8List bytes) => _channel.invokeMethod<String>('save', {'name': name, 'bytes': bytes});

  /// Що на екрані: чи є «Доступ до використання», чи це сам GameCon, і назва гри (null — не гра).
  static Future<({bool allowed, bool own, String? game})> foreground() async {
    final m = await _channel.invokeMapMethod<String, Object?>('foreground');
    return (allowed: m?['allowed'] == true, own: m?['own'] == true, game: m?['game'] as String?);
  }

  /// Вивести GameCon наперед на сторінці [url] (посилання сайту). false — Android не дозволив.
  static Future<bool> open(String url) async => await _channel.invokeMethod<bool>('open', {'url': url}) ?? false;
}
