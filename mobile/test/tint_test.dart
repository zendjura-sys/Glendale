import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/tint.dart';

/// Колірна пляма фото (T21): ті самі кольори, що й на сайті (tests/js/tint.test.ts).
void main() {
  test('чотири кольори чвертей, зіпсоване — нічого', () {
    expect(tintColors('8ADwAP__'), const [Color(0xFFFF0000), Color(0xFF00FF00), Color(0xFF0000FF), Color(0xFFFFFFFF)]);
    expect(tintColors('-'), isNull);
    expect(tintColors('<script>'), isNull);
    expect(tintColors(null), isNull);
  });

  testWidgets('пляма малюється на все місце фото', (tester) async {
    final key = GlobalKey();
    await tester.pumpWidget(Center(child: RepaintBoundary(key: key, child: const SizedBox(width: 60, height: 60, child: TintBox('8ADwAP__', fallback: Color(0xFF888888))))));
    final data = await tester.runAsync(() async {
      final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage();
      return image.toByteData(format: ui.ImageByteFormat.rawRgba);
    });
    List<int> at(int x, int y) => [for (var i = 0; i < 3; i++) data!.getUint8((y * 60 + x) * 4 + i)];
    expect(at(1, 1)[0], greaterThan(220));
    expect(at(58, 1)[1], greaterThan(220));
    expect(at(1, 58)[2], greaterThan(220));
    expect(at(58, 58).every((v) => v > 220), isTrue);
  });
}
