// Знімок усього екрана тесту: GC_SHOTS=dir. З них — картинки «Що нового» для застосунку (scripts/news-shots.py).
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> snap(WidgetTester tester, String name) async {
  final out = Platform.environment['GC_SHOTS'];
  if (out == null) return;
  await tester.runAsync(() async {
    final view = tester.binding.renderViews.first;
    final layer = view.debugLayer! as OffsetLayer;
    final image = await layer.toImage(Offset.zero & (view.size * view.flutterView.devicePixelRatio));
    File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
  });
}
