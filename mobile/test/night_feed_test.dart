import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/night_feed.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/ui/flat_glass.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fonts.dart';

/// Різкі чорно-білі смуги: крізь матове скло вони мають злитися в сіре.
class _Stripes extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    for (var x = 0.0; x < size.width; x += 8) {
      canvas.drawRect(Rect.fromLTWH(x, 0, 8, size.height), Paint()..color = (x ~/ 8).isEven ? const Color(0xFFFFFFFF) : const Color(0xFF000000));
    }
  }

  @override
  bool shouldRepaint(_) => false;
}

void main() {
  setUpAll(loadTestFonts);

  /// Найбільша різниця яскравості вздовж рядка під склом.
  Future<int> spread(WidgetTester tester, Widget Function(Widget child) wrap) async {
    await tester.pumpWidget(MaterialApp(
      home: RepaintBoundary(
        key: const ValueKey('shot'),
        child: BackdropGroup(
          child: Stack(children: [
            Positioned.fill(child: CustomPaint(painter: _Stripes())),
            Positioned.fill(child: wrap(const Center(child: SizedBox(width: 300, height: 200, child: FlatFrostedGlass(grouped: true, child: SizedBox.expand()))))),
          ]),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    final pixels = await tester.runAsync(() async {
      final image = await tester.renderObject<RenderRepaintBoundary>(find.byKey(const ValueKey('shot'))).toImage();
      return ((await image.toByteData(format: ui.ImageByteFormat.rawRgba))!, image.width);
    });
    final (data, width) = pixels!;
    final row = [for (var x = 330; x < 470; x++) data.getUint8((300 * width + x) * 4)];
    row.sort();
    return row.last - row.first;
  }

  testWidgets('нічна стрічка не вимикає матове скло блоків', (tester) async {
    expect(await spread(tester, (child) => child), lessThan(24));
    expect(await spread(tester, (child) => NightDim(child: child)), lessThan(24));
    // Саме так було раніше: шар фільтра над склом — і смуги видно різко.
    expect(await spread(tester, (child) => ColorFiltered(colorFilter: const ColorFilter.mode(Color(0x24000000), BlendMode.darken), child: child)), greaterThan(80));
  });

  testWidgets('кнопка нічного режиму має поля й тримає великий шрифт на вузькому екрані', (tester) async {
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    for (final (width, scale) in [(360.0, 1.0), (320.0, 1.6)]) {
      tester.view.physicalSize = Size(width * 2, 900);
      await tester.pumpWidget(MaterialApp(
        theme: gameConTheme(),
        home: MediaQuery(
          data: MediaQueryData(size: Size(width, 450), textScaler: TextScaler.linear(scale)),
          child: RepaintBoundary(
            key: const ValueKey('card'),
            child: ColoredBox(color: const Color(0xFF16202C), child: Align(alignment: Alignment.topCenter, child: Padding(padding: const EdgeInsets.all(12), child: NightFeedCard(onDisabled: () {})))),
          ),
        ),
      ));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final label = tester.getRect(find.text('Вимкнути нічний режим'));
      final button = tester.getRect(find.byKey(const ValueKey('night-off')));
      expect(label.left - button.left, greaterThanOrEqualTo(12));
      expect(button.right - label.right, greaterThanOrEqualTo(12));
      expect(button.height, greaterThanOrEqualTo(44));
      final dir = Platform.environment['GC_SHOTS'];
      if (dir != null) {
        await tester.runAsync(() async {
          final image = await tester.renderObject<RenderRepaintBoundary>(find.byKey(const ValueKey('card'))).toImage(pixelRatio: 2);
          File('$dir/night-${width.toInt()}.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }
    }
  });
}
