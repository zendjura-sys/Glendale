/// Легкі копії картинок (App\Services\Media\ImageThumbs), як resources/js/lib/thumb.ts:
/// `/storage/a/b.webp` → `/storage/thumb/640/a/b.webp.avif`. Немає копії — показуємо оригінал.
class Thumbs {
  Thumbs._();

  static const widths = [160, 640, 1280];

  /// Розширення копій на сервері (avif або webp); null — сервер копій не робить.
  static String? ext;

  static final _missing = <String>{};
  static final _original = RegExp(r'^((?:https?://[^/]+)?/storage/)(?!thumb/|moments/|support-tmp/|stickers/)(.+\.(?:jpe?g|png|webp))$', caseSensitive: false);

  /// Копія не менша за потрібні пікселі; більшої за 1280 немає — тоді оригінал.
  static String of(String url, int? pixels) {
    final e = ext;
    if (e == null || pixels == null) return url;
    final width = widths.where((w) => w >= pixels).firstOrNull;
    final match = width == null ? null : _original.firstMatch(url);
    if (match == null) return url;
    final copy = '${match[1]}thumb/$width/${match[2]}.$e';
    return _missing.contains(copy) ? url : copy;
  }

  /// Копія не відкрилась: до перезапуску просимо оригінал.
  static void failed(String copy) => _missing.add(copy);
}
