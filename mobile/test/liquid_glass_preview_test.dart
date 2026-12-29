// Матеріал Liquid Glass «Medium» на трьох тлах (біле, синє, «фото») — для звірки з еталоном. Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/widgets/arctic_glass/arctic_glass.dart';
import 'package:gamecon/theme.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);
  for (final light in [false, true]) {
    testWidgets('liquid glass medium: ${light ? 'light' : 'dark'}', (tester) async {
      palette = light ? arcticPalette : neonPalette;
      tester.view.physicalSize = const Size(1200, 620);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      addTearDown(() => palette = neonPalette);
      final art = await tester.runAsync(() async {
        final bytes = await rootBundle.load('assets/brand/lobby.webp');
        final codec = await ui.instantiateImageCodec(bytes.buffer.asUint8List());
        final image = (await codec.getNextFrame()).image;
        codec.dispose();
        return image;
      });
      addTearDown(art!.dispose);
      final key = GlobalKey();
      await tester.pumpWidget(MaterialApp(
        theme: gameConTheme(),
        home: RepaintBoundary(
          key: key,
          child: Stack(children: [
            Positioned.fill(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Expanded(child: ColoredBox(color: Colors.white)),
              const Expanded(child: ColoredBox(color: Color(0xFF0A84FF))),
              Expanded(child: RawImage(image: art, fit: BoxFit.cover)),
            ])),
            const Center(
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 32),
                child: ArcticGlassContainer(height: 130, radius: 28, child: SizedBox.expand()),
              ),
            ),
          ]),
        ),
      ));
      await tester.pumpAndSettle();
      final out = Platform.environment['GC_SHOTS'];

      await tester.runAsync(() async {
        final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final image = await boundary.toImage(pixelRatio: 1);
        addTearDown(image.dispose);
        final pixels = (await image.toByteData(format: ui.ImageByteFormat.rawRgba))!;
        int channel(int x, int c) => pixels.getUint8((155 * image.width + x) * 4 + c);
        // Neutral over white, still blue in the middle, with a softened but local transition.
        expect((channel(100, 0) - channel(100, 2)).abs(), lessThanOrEqualTo(1));
        expect(channel(300, 2) - channel(300, 0), greaterThan(110));
        final contrast = channel(100, 0) - channel(300, 0);
        final width = [for (int x = 100; x < 300; ++x) (channel(x, 0) - channel(300, 0)) / contrast]
            .where((v) => v > 0.1 && v < 0.9).length;
        expect(width, inInclusiveRange(23, 50));
        if (out == null) return;
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/liquid-glass-${light ? 'light' : 'dark'}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    });
  }
}
