import 'package:flutter/services.dart';

/// Передзавантаження файлів анімацій (.riv, .lottie) — docs/MOTION_ZERO_LOADING_SPEC.md, §4.
/// Екран ніколи не читає файл у момент відкриття: часті анімації гріються після першого кадру
/// й лежать у пам'яті. Нові файли — у assets/motion/{rive,lottie}/ і в [MotionAssetPreloader.registry].
abstract final class MotionAssetPreloader {
  /// Ключ → шлях в assets і чи гріти одразу після старту.
  static const Map<String, ({String path, bool warm})> registry = {};

  static final Map<String, Future<ByteData>> _cache = {};

  /// Байти ассета: з пам'яті або одне читання на всіх.
  static Future<ByteData>? load(String key) {
    final asset = registry[key];
    if (asset == null) return null;
    return _cache.putIfAbsent(asset.path, () {
      final f = rootBundle.load(asset.path);
      f.catchError((Object _) {
        _cache.remove(asset.path);
        return ByteData(0);
      });
      return f;
    });
  }

  /// Прогрів після першого кадру; в режимі економії трафіку — нічого.
  static Future<void> warm({bool saveData = false}) async {
    if (saveData) return;
    for (final e in registry.entries) {
      if (e.value.warm) await load(e.key)?.catchError((Object _) => ByteData(0));
    }
  }
}
