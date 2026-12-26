// Вибір скла: Налаштування → Під вас. Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/glass_look.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/theme_controller.dart';
import 'package:gamecon/ui/flat_glass.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/readable.dart';
import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);
  tearDown(() {
    GlassStyle.current = const GlassStyle();
    palette = neonPalette;
  });

  Future<SharedPreferences> start(Map<String, Object> saved) async {
    SharedPreferences.setMockInitialValues(saved);
    final prefs = await SharedPreferences.getInstance();
    ThemeController.instance.init(prefs);
    return prefs;
  }

  Widget app(GlobalKey key) => RepaintBoundary(
    key: key,
    child: Builder(builder: (context) => MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: gameConTheme(),
      home: AmbientBackdrop(child: ListView(padding: const EdgeInsets.all(12), children: const [GlassLookPicker()])),
    )),
  );

  testWidgets('вибір одразу діє, зберігається й повертається після запуску', (tester) async {
    tester.view.physicalSize = const Size(393 * 2, 1600);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final prefs = await start({'theme': 'dark'});
    expect(GlassStyle.current, const GlassStyle());
    await tester.pumpWidget(app(GlobalKey()));
    expect(find.text('Повернути звичайне'), findsNothing);

    await tester.tap(find.text('Лише панелі'));
    await tester.pump();
    expect(GlassStyle.current.look, GlassLook.panels);
    await tester.drag(find.byType(Slider), const Offset(400, 0));
    await tester.pump();
    expect(GlassStyle.current.density, 100);
    expect(find.text('Суцільне, без розмиття'), findsOneWidget);
    expect(prefs.getString('glass.look'), 'panels');
    expect(prefs.getInt('glass.density'), 100);

    GlassStyle.current = const GlassStyle();
    ThemeController.instance.init(prefs);
    expect(GlassStyle.current, const GlassStyle(look: GlassLook.panels, density: 100));

    await tester.tap(find.text('Повернути звичайне'));
    await tester.pump();
    expect(GlassStyle.current, const GlassStyle());
  });

  testWidgets('зіпсований збережений вибір не ламає запуск', (tester) async {
    await start({'glass.look': 'щось', 'glass.density': 900});
    expect(GlassStyle.current, const GlassStyle(density: 100));
  });

  final out = Platform.environment['GC_SHOTS'];
  for (final (name, theme, width, scale) in [('dark', 'dark', 393.0, 1.0), ('light', 'light', 393.0, 1.0), ('big320', 'light', 320.0, 1.5)]) {
    testWidgets('картка малюється: $name', (tester) async {
      tester.view.physicalSize = Size(width * 2, scale > 1 ? 2400 : 1360);
      tester.view.devicePixelRatio = 2;
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await start({'theme': theme});
      final key = GlobalKey();
      await tester.pumpWidget(app(key));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await expectReadable(tester);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/look-$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }
    });
  }
}
