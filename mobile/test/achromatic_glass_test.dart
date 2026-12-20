import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/theme.dart' show neonPalette, arcticPalette;
import 'package:gamecon/core/theme/motion_tokens.dart';
import 'package:gamecon/core/widgets/achromatic_glass_surface.dart';

bool _achromatic(Color c) =>
    (c.r - c.g).abs() < 0.001 && (c.g - c.b).abs() < 0.001;

Widget _wrap(Widget child, {bool highContrast = false}) => MaterialApp(
  theme: ThemeData(extensions: const [GlassThemeExtension.dark]),
  home: MediaQuery(
    data: MediaQueryData(highContrast: highContrast),
    child: Scaffold(body: Center(child: child)),
  ),
);

void main() {
  test(
    'AA for card and input labels over the brightest and darkest lobby art',
    () {
      for (final (glass, palette, canvas) in [
        (
          GlassThemeExtension.dark,
          neonPalette,
          Color.alphaBlend(
            const Color(0x88000000),
            FrostedGlassTheme.wallpaperPeak,
          ),
        ),
        (
          GlassThemeExtension.light,
          arcticPalette,
          Color.alphaBlend(const Color(0x99ffffff), Colors.black),
        ),
      ]) {
        final card = Color.alphaBlend(glass.surface, canvas);
        for (final bg in [card, Color.alphaBlend(glass.nestedFill, card)]) {
          for (final text in [palette.ink, palette.soft, palette.muted]) {
            final luminance = [text.computeLuminance(), bg.computeLuminance()]
              ..sort();
            expect(
              (luminance.last + .05) / (luminance.first + .05),
              greaterThanOrEqualTo(4.5),
              reason: '$text on $bg',
            );
          }
        }
      }
    },
  );

  test('скло без колірного відтінку: вкладені шари ахроматичні', () {
    for (final g in [GlassThemeExtension.dark, GlassThemeExtension.light]) {
      for (final c in [
        g.surface,
        g.active,
        g.solidFallback,
        g.nestedFill,
        g.nestedHover,
        g.nestedPressed,
        g.popupVeil,
      ]) {
        expect(_achromatic(c), isTrue, reason: '$c');
      }
    }
  });

  test('зникнення коротше за появу, кросфейд найкоротший', () {
    expect(MotionDurations.exit < MotionDurations.standard, isTrue);
    expect(MotionDurations.crossfade < MotionDurations.micro, isTrue);
  });

  testWidgets(
    'розмиття у bento й optical, висока контрастність — без розмиття',
    (t) async {
      await t.pumpWidget(_wrap(const AchromaticGlassSurface(child: Text('a'))));
      expect(find.byType(BackdropFilter), findsOneWidget);
      await t.pumpWidget(
        _wrap(
          const AchromaticGlassSurface(
            tier: GlassTier.optical,
            child: Text('a'),
          ),
        ),
      );
      expect(find.byType(BackdropFilter), findsOneWidget);
      await t.pumpWidget(
        _wrap(
          const AchromaticGlassSurface(
            tier: GlassTier.optical,
            child: Text('a'),
          ),
          highContrast: true,
        ),
      );
      expect(find.byType(BackdropFilter), findsNothing);
    },
  );

  testWidgets('натискання викликає дію', (t) async {
    var taps = 0;
    await t.pumpWidget(
      _wrap(
        AchromaticGlassSurface(onTap: () => taps++, child: const Text('Ok')),
      ),
    );
    await t.tap(find.text('Ok'));
    await t.pumpAndSettle();
    expect(taps, 1);
  });
}
