import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/core/theme/motion_tokens.dart';
import 'package:gamecon/core/widgets/achromatic_glass_surface.dart';

bool _achromatic(Color c) => (c.r - c.g).abs() < 0.001 && (c.g - c.b).abs() < 0.03;

Widget _wrap(Widget child, {bool highContrast = false}) => MaterialApp(
      theme: ThemeData(extensions: const [GlassThemeExtension.dark]),
      home: MediaQuery(data: MediaQueryData(highContrast: highContrast), child: Scaffold(body: Center(child: child))),
    );

void main() {
  test('скло без колірного відтінку: обідок і вкладені шари ахроматичні', () {
    for (final g in [GlassThemeExtension.dark, GlassThemeExtension.light]) {
      for (final c in [g.rimHighlight, g.rimMid, g.rimShadow, g.nestedFill, g.nestedHover, g.opticalVeil]) {
        expect(_achromatic(c), isTrue, reason: '$c');
      }
    }
  });

  test('зникнення коротше за появу, кросфейд найкоротший', () {
    expect(MotionDurations.exit < MotionDurations.standard, isTrue);
    expect(MotionDurations.crossfade < MotionDurations.micro, isTrue);
  });

  testWidgets('розмиття лише в optical, висока контрастність — без розмиття', (t) async {
    await t.pumpWidget(_wrap(const AchromaticGlassSurface(child: Text('a'))));
    expect(find.byType(BackdropFilter), findsNothing);
    await t.pumpWidget(_wrap(const AchromaticGlassSurface(tier: GlassTier.optical, child: Text('a'))));
    expect(find.byType(BackdropFilter), findsOneWidget);
    await t.pumpWidget(_wrap(const AchromaticGlassSurface(tier: GlassTier.optical, child: Text('a')), highContrast: true));
    expect(find.byType(BackdropFilter), findsNothing);
  });

  testWidgets('натискання викликає дію', (t) async {
    var taps = 0;
    await t.pumpWidget(_wrap(AchromaticGlassSurface(onTap: () => taps++, child: const Text('Ok'))));
    await t.tap(find.text('Ok'));
    await t.pumpAndSettle();
    expect(taps, 1);
  });
}
