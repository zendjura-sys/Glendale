// Білий на білому: на суцільному primary/accent/ink текст і значки беруть onPrimary (у темній темі primary білий).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/theme.dart';

void main() {
  test('На кольорі теми немає жорстко білого чи чорного тексту', () {
    final fill = RegExp(r'\b(color|backgroundColor): ([^,;]*[?:] )?(primary|accent|ink)\b(?!\.)');
    final surface = RegExp(r'BoxDecoration\(|Material\(|CircleAvatar\(|ColoredBox\(');
    final fixed = RegExp(r'(body|display|Icon)\([^;]*Colors\.(white|black)\b(?!\.)');
    final bad = <String>[];
    for (final file in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'))) {
      final lines = file.readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        // Заливка: у цьому ж рядку або рядком вище відкрито поверхню.
        if (!fill.hasMatch(lines[i]) || !surface.hasMatch(lines[i]) && (i == 0 || !surface.hasMatch(lines[i - 1]))) continue;
        for (var j = i; j < lines.length && j < i + 9; j++) {
          if (j > i && surface.hasMatch(lines[j])) break;
          if (fixed.hasMatch(lines[j]) && !lines[j].contains('contrast:ok')) bad.add('${file.path}:${j + 1}');
        }
      }
    }
    expect(bad, isEmpty);
  });

  test('onPrimary читається в обох темах', () {
    addTearDown(() => palette = neonPalette);
    for (final p in [neonPalette, arcticPalette]) {
      palette = p;
      final a = primary.computeLuminance(), b = onPrimary.computeLuminance();
      expect(((a > b ? a : b) + .05) / ((a > b ? b : a) + .05), greaterThan(7));
    }
  });
}
