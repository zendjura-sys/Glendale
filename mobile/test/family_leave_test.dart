// Вихід із сім’ї: відповідь необов’язкова; картка лідера вміщається. Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/family_leave.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/theme_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  testWidgets('можна вийти без відповіді або з нею', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    ThemeController.instance.init(prefs);
    addTearDown(() => GlassStyle.current = const GlassStyle());
    final session = Session(prefs)..me = {'id': 1, 'name': 'Марко', 'username': 'marko'};
    tester.view.physicalSize = const Size(1080, 2300);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final key = GlobalKey();
    String? answer;
    await tester.pumpWidget(RepaintBoundary(
      key: key,
      child: AppScope(
        session: session,
        player: TrackPlayer()..session = session,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          home: Scaffold(
            backgroundColor: const Color(0xFF17181B),
            body: SafeArea(
              child: Builder(
                builder: (context) => Column(children: [
                  const LeaveReasonsCard(data: {'total': 5, 'items': [{'key': 'quiet', 'label': 'У сім’ї мало активності', 'count': 3}, {'key': 'rules', 'label': 'Не підійшли правила чи норми', 'count': 2}]}),
                  TextButton(onPressed: () async => answer = await askLeave(context, const {'quiet': 'У сім’ї мало активності', 'game': 'Більше не граю на цьому сервері'}), child: const Text('далі')),
                ]),
              ),
            ),
          ),
        ),
      ),
    ));
    Future<void> settle() async {
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await settle();
    await tester.tap(find.text('далі'));
    await settle();
    await tester.tap(find.text('Вийти з сім’ї'));
    await settle();
    expect(answer, '');

    await tester.tap(find.text('далі'));
    await settle();
    await tester.tap(find.text('Більше не граю на цьому сервері'));
    await settle();
    if (out != null) {
      await tester.runAsync(() async {
        final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
        final data = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/leave.png').writeAsBytesSync(data!.buffer.asUint8List());
      });
    }
    await tester.tap(find.text('Вийти з сім’ї'));
    await settle();
    expect(answer, 'game');
  });
}
