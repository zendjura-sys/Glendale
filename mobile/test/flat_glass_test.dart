import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/widgets/arctic_glass/arctic_cascade.dart';
import 'package:gamecon/ui/flat_glass.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/ui/glass_button.dart';
import 'package:gamecon/widgets.dart' show GcSelect;
import 'package:gamecon/ui/gc_id_auth_shell.dart';

void main() {
  test('текст на склі читається і на білих, і на чорних шпалерах', () {
    // Яскравість сірого після шпалер, затемнення, скла й пелени — як у FlatFrostedGlass та UserBackdrop.
    double contrast(double a, double b) {
      final x = Color.from(alpha: 1, red: a, green: a, blue: a).computeLuminance() + .05;
      final y = Color.from(alpha: 1, red: b, green: b, blue: b).computeLuminance() + .05;
      return x > y ? x / y : y / x;
    }

    double veil(double v, double alpha) => v * (1 - alpha) + alpha;
    const white = 1.0;
    final onWallpaper = white * .6 * (1 - 0x47 / 255);
    expect(contrast(.96, onWallpaper), greaterThan(4.5));
    // Верх картки: заливка .12 і відблиск .06.
    expect(contrast(.96, veil(veil(onWallpaper * .74, .12), .06)), greaterThan(4.5));
    final black = veil(0, 0x80 / 255);
    expect(contrast(.07, black), greaterThan(4.5));
    expect(contrast(.07, veil(black * .8 + .2, .40)), greaterThan(4.5));
  });

  test('кожен вигляд і щільність скла лишають текст читабельним', () {
    // Найгірші шпалери: білі в темній темі, чорні у світлій; далі — як у FlatFrostedGlass.
    Color grey(double v) => Color.from(alpha: 1, red: v, green: v, blue: v);
    double contrast(Color a, Color b) {
      final x = a.computeLuminance() + .05, y = b.computeLuminance() + .05;
      return x > y ? x / y : y / x;
    }

    for (final light in [false, true]) {
      final behind = grey(light ? (0x80 / 255) * .8 + .2 : .6 * (1 - 0x47 / 255) * .74);
      final now = FrostedGlassTheme.styled(light);
      final usual = contrast(now.textPrimary, Color.alphaBlend(now.nestedFill, Color.alphaBlend(now.surface, behind)));
      for (final look in GlassLook.values) {
        for (var density = 0; density <= 100; density += 5) {
          final g = FrostedGlassTheme.styled(light, GlassStyle(look: look, density: density));
          final reason = '$look $density ${light ? 'світла' : 'темна'}';
          for (final base in [g.surface, g.popup, g.solidFallback]) {
            final surface = Color.alphaBlend(base, behind);
            expect(contrast(g.textPrimary, surface), greaterThan(4.5), reason: reason);
            // Плашка в картці на суто білому фото: не гірше, ніж у звичайному вигляді.
            expect(contrast(g.textPrimary, Color.alphaBlend(g.nestedFill, surface)), greaterThan(math.min(4.5, usual - .001)), reason: reason);
          }
        }
      }
    }
    expect(FrostedGlassTheme.styled(false), same(FrostedGlassTheme.dark));
    expect(FrostedGlassTheme.styled(true), same(FrostedGlassTheme.light));
  });

  testWidgets('«Лише панелі»: розмиття мають панель і вікно, картка суцільна; суцільне скло — ніде', (tester) async {
    addTearDown(() => GlassStyle.current = const GlassStyle());
    Future<int> blurs(GlassStyle style) async {
      GlassStyle.current = style;
      await tester.pumpWidget(MaterialApp(key: UniqueKey(), home: const Column(children: [
        FlatFrostedGlass(child: Text('Картка')),
        FlatFrostedGlass(panel: true, child: Text('Док')),
        FlatFrostedGlass(floating: true, child: Text('Меню')),
      ])));
      return find.byType(BackdropFilter).evaluate().length;
    }

    expect(await blurs(const GlassStyle()), 3);
    expect(await blurs(const GlassStyle(look: GlassLook.flat)), 3);
    expect(await blurs(const GlassStyle(look: GlassLook.panels)), 2);
    expect(await blurs(const GlassStyle(density: 100)), 0);
  });

  testWidgets('поява картки не вимикає розмиття', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: ArcticCascade(child: FlatFrostedGlass(child: Text('Картка')))),
    );
    await tester.pump(const Duration(milliseconds: 60));
    final above = tester.widgetList<Opacity>(find.ancestor(of: find.byType(BackdropFilter), matching: find.byType(Opacity)));
    expect(above.map((w) => w.opacity), everyElement(1));
    await tester.pumpAndSettle();
  });

  testWidgets(
    'Medium isolates modal filters and shares the blur within a card',
    (tester) async {
      for (final glass in [FrostedGlassTheme.dark, FrostedGlassTheme.light]) {
        final dark = glass == FrostedGlassTheme.dark;
        expect(glass.surface.a, dark ? .12 : .40);
        expect(glass.nestedFill.a, dark ? .10 : .46);
        expect(glass.nestedPressed.a, dark ? .06 : .32);
        expect(glass.active.a, dark ? .22 : .88);
        expect(glass.popupBase.a, dark ? .42 : .62);
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(brightness: dark ? Brightness.dark : Brightness.light, extensions: [glass]),
            home: BackdropGroup(
              child: Column(
                children: [
                  FlatFrostedGlass(
                    grouped: true,
                    child: GlassButton(label: 'Ok', onPressed: () {}),
                  ),
                  const GlassToast(child: Text('Message')),
                ],
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final filters = tester
            .widgetList<BackdropFilter>(find.byType(BackdropFilter))
            .toList();
        expect(filters, hasLength(2));
        expect(
          filters.first.filter,
          ui.ImageFilter.compose(
            outer: dark ? FrostedGlassTheme.backdropDark : FrostedGlassTheme.backdropLight,
            inner: ui.ImageFilter.blur(sigmaX: 18, sigmaY: 18, tileMode: TileMode.clamp),
          ),
        );
        expect(
          filters.last.filter,
          ui.ImageFilter.compose(
            outer: dark ? FrostedGlassTheme.backdropDark : FrostedGlassTheme.backdropLight,
            inner: ui.ImageFilter.blur(sigmaX: 20, sigmaY: 20, tileMode: TileMode.clamp),
          ),
        );
        expect(
          tester
              .widgetList<FlatFrostedGlass>(find.byType(FlatFrostedGlass))
              .where((w) => w.active),
          hasLength(1),
        );
      }
    },
  );

  testWidgets('floating selection has one blur and keeps the selected value', (
    tester,
  ) async {
    String? picked;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Center(
            child: GcSelect<String>(
              value: 'one',
              items: const [('one', 'Один'), ('two', 'Два')],
              onChanged: (v) => picked = v,
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Один'));
    await tester.pumpAndSettle();
    final popup = find.byWidgetPredicate(
      (w) => w is GlassSurface && w.floating,
    );
    expect(
      find.descendant(of: popup, matching: find.byType(BackdropFilter)),
      findsOneWidget,
    );
    await tester.tap(find.text('Два'));
    await tester.pumpAndSettle();
    expect(picked, 'two');
  });

  for (final theme in [ThemeData.dark(), ThemeData.light()]) {
    testWidgets('scroll across a high-contrast seam ${theme.brightness}', (
      tester,
    ) async {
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
                          child: ColoredBox(
                            color: Colors.black,
                            child: SizedBox.expand(),
                          ),
                        ),
                        Expanded(
                          child: ColoredBox(
                            color: Colors.white,
                            child: SizedBox.expand(),
                          ),
                        ),
                      ],
                    ),
                    BackdropGroup(
                      child: ListView(
                        padding: EdgeInsets.zero,
                        children: const [
                          SizedBox(height: 140),
                          GlassSurface(
                            grouped: true,
                            child: SizedBox(height: 120),
                          ),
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
      tester
          .state<ScrollableState>(find.byType(Scrollable))
          .position
          .jumpTo(80);
      await tester.pump();
      final pixels = await tester.runAsync(() async {
        final image =
            await (boundary.currentContext!.findRenderObject()!
                    as RenderRepaintBoundary)
                .toImage();
        final data = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
        image.dispose();
        return data!;
      });
      int red(int y) => pixels!.getUint8((240 * y + 120) * 4);
      expect(red(155) - red(85), greaterThan(75));
      for (var y = 96; y < 144; y++) {
        expect(
          (red(y + 1) - red(y)).abs(),
          lessThan(7),
          reason: 'edge at y=$y',
        );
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
