// Знімок віджета з ключем 'shot' у теку GC_SHOTS (без неї — нічого не робить).
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fonts.dart';

Future<void> loadShotFonts() => loadTestFonts();

/// [images]: false — мережеві картинки в тесті не приходять, чекати на них нема чого.
Future<void> saveShot(WidgetTester tester, String name, {bool images = true}) async {
  final out = Platform.environment['GC_SHOTS'];
  if (out == null) return;
  if (images) {
    await tester.runAsync(() async {
      for (final e in find.byType(Image).evaluate()) {
        await precacheImage((e.widget as Image).image, e);
      }
    });
  }
  await tester.pump();
  final boundary = tester.renderObject<RenderRepaintBoundary>(find.byKey(const ValueKey('shot')));
  await tester.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    File('$out/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
  });
}
