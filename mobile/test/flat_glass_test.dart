import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/ui/flat_glass.dart';
import 'package:gamecon/widgets.dart' show GcSelect;
import 'package:gamecon/ui/gc_id_auth_shell.dart';

void main() {
  testWidgets('floating selection has one blur and keeps the selected value', (tester) async {
    String? picked;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: Center(child: GcSelect<String>(
        value: 'one',
        items: const [('one', 'Один'), ('two', 'Два')],
        onChanged: (v) => picked = v,
      ))),
    ));
    await tester.tap(find.text('Один'));
    await tester.pumpAndSettle();
    final popup = find.byWidgetPredicate((w) => w is GlassSurface && w.floating);
    expect(find.descendant(of: popup, matching: find.byType(BackdropFilter)), findsOneWidget);
    await tester.tap(find.text('Два'));
    await tester.pumpAndSettle();
    expect(picked, 'two');
  });

  for (final theme in [ThemeData.dark(), ThemeData.light()]) {
    testWidgets('scroll across a high-contrast seam ${theme.brightness}', (tester) async {
      final boundary = GlobalKey();
      await tester.pumpWidget(
        MaterialApp(
          theme: theme,
          home: Center(
            child: RepaintBoundary(
              key: boundary,
              child: SizedBox(
                width: 240,
                height: 240,
                child: Stack(
                  children: [
                    const Column(
                      children: [
                        Expanded(
                          child: ColoredBox(color: Colors.black, child: SizedBox.expand()),
                        ),
                        Expanded(
                          child: ColoredBox(color: Colors.white, child: SizedBox.expand()),
                        ),
                      ],
                    ),
                    BackdropGroup(
                      child: ListView(
                        padding: EdgeInsets.zero,
                        children: const [
                          SizedBox(height: 140),
                          GlassSurface(grouped: true, child: SizedBox(height: 120)),
                          SizedBox(height: 250),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
      tester.state<ScrollableState>(find.byType(Scrollable)).position.jumpTo(80);
      await tester.pump();
      final pixels = await tester.runAsync(() async {
        final image = await (boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage();
        final data = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
        image.dispose();
        return data!;
      });
      int red(int y) => pixels!.getUint8((240 * y + 120) * 4);
      expect(red(155) - red(85), greaterThan(75));
      for (var y = 96; y < 144; y++) {
        expect((red(y + 1) - red(y)).abs(), lessThan(7), reason: 'edge at y=$y');
      }
    });
  }
  testWidgets('Medium uses one blur across nested surfaces', (t) async {
    await t.pumpWidget(
      const MaterialApp(
        home: FlatGlass(child: FlatGlass(child: Text('GC'))),
      ),
    );
    expect(find.byType(BackdropFilter), findsOneWidget);
  });

  testWidgets('GC ID accepts a pasted code as six digits', (t) async {
    final code = TextEditingController();
    addTearDown(code.dispose);
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: GcOtp(controller: code, onSubmit: () {}),
        ),
      ),
    );
    await t.enterText(find.byType(TextField), '123 4567');
    await t.pump();
    expect(code.text, '123456');
    for (final digit in '123456'.split('')) {
      expect(find.text(digit), findsOneWidget);
    }
  });
}
