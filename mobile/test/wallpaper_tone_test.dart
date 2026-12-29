import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/wallpaper_tone.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

List<int> _photo(List<int> zones) => [
  for (final gray in zones)
    for (var i = 0; i < 24 * 12; i++) ...[gray, gray, gray, 255],
];

double _ratio(Color text, double gray) {
  final a = text.computeLuminance(), b = Color.from(alpha: 1, red: gray, green: gray, blue: gray).computeLuminance();
  return (math.max(a, b) + .05) / (math.min(a, b) + .05);
}

void main() {
  test('біле, чорне й строкате фото: приглушений текст читається в обох темах', () {
    for (final zones in [[255, 255, 255], [0, 0, 0], [240, 20, 128]]) {
      final tone = WallpaperTone.measure(_photo(zones), 24, 36);
      final dark = WallpaperTone.veil(tone, light: false), light = WallpaperTone.veil(tone, light: true);
      for (var i = 0; i < 3; i++) {
        final gray = zones[i] / 255;
        // Темна: шпалери множаться на .6, далі чорна пелена; світла: біла пелена поверх фото.
        expect(_ratio(neonPalette.muted, gray * .6 * (1 - dark[i])), greaterThanOrEqualTo(4.4), reason: 'темна, $zones, смуга $i');
        expect(_ratio(arcticPalette.muted, light[i] + (1 - light[i]) * gray), greaterThanOrEqualTo(4.4), reason: 'світла, $zones, смуга $i');
      }
    }
  });

  test('темне фото не брудниться, світле не сліпить', () {
    final black = WallpaperTone.measure(_photo([0, 0, 0]), 24, 36), white = WallpaperTone.measure(_photo([255, 255, 255]), 24, 36);
    expect(WallpaperTone.veil(black, light: false), everyElement(lessThan(.15)));
    expect(WallpaperTone.veil(white, light: true), everyElement(lessThan(.30)));
  });

  testWidgets('фон міряється один раз, потім береться збережене', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    const lobby = AssetImage('assets/brand/lobby.webp');
    await tester.runAsync(() => WallpaperTone.of(prefs, 'a', lobby));
    final saved = WallpaperTone.read(prefs, 'a')!;
    expect(saved.high.every((v) => v > 0 && v <= 1), isTrue);
    for (var i = 0; i < 10; i++) {
      await tester.runAsync(() => WallpaperTone.of(prefs, 'b$i', lobby));
    }
    expect(WallpaperTone.read(prefs, 'a'), isNull, reason: 'пам’ятаємо лише останні фони');
    expect(WallpaperTone.read(prefs, 'b9'), isNotNull);
  });
}
