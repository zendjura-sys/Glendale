import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/wear.dart';
import 'package:gamecon/wear_actions.dart';
import 'package:gamecon/window_mode.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];
  final frame = GlobalKey();

  Future<void> shot(WidgetTester tester, String name) async {
    if (out == null) return;
    await tester.runAsync(() async {
      final boundary = frame.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final image = await boundary.toImage(pixelRatio: 2);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      File('$out/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      image.dispose();
    });
  }

  Future<Session> prepare(WidgetTester tester, Size size) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    return Session(await SharedPreferences.getInstance());
  }

  Widget screen(Widget child) => MaterialApp(
    debugShowCheckedModeBanner: false,
    theme: gameConTheme(),
    home: RepaintBoundary(
      key: frame,
      child: Material(color: deep, child: child),
    ),
  );

  test('Плитки поважають модулі та не записують приватні назви', () {
    final now = DateTime(2026, 12, 12, 12);
    final event = {'title': 'Приватна подія', 'starts_at': '2026-12-13T09:05:00'};
    expect(wearTileLines(modules: {}, now: now, event: event, ready: {}), isEmpty);
    expect(wearTileLines(modules: {'party'}, now: now), isEmpty);
    final lines = wearTileLines(
      modules: {'party', 'events', 'families'},
      now: now,
      event: event,
      shift: {'starts_at': '2026-12-12T11:00:00', 'ends_at': '2026-12-12T13:00:00'},
      ready: {'mine': {}},
    );
    expect(lines['event'], '13.12  09:05');
    expect(lines['shift'], '12.12  11:00');
    expect(lines['party'], 'Готовий грати');
    expect(wearTileLines(modules: {'events'}, event: event, now: now.add(const Duration(days: 2)))['event'], 'Немає подій');
  });

  testWidgets('Режим одного вікна зберігається на пристрої', (tester) async {
    final session = await prepare(tester, const Size(460, 148));
    expect(useSideNavigation(839, false), isFalse);
    expect(useSideNavigation(840, false), isTrue);
    await tester.pumpWidget(
      screen(
        Center(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: WindowModeSwitch(session: session),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Одне вікно'));
    await tester.pumpAndSettle();
    expect(useSideNavigation(1400, session.singleWindow), isFalse);
    expect(Session(session.prefs).singleWindow, isTrue);
    await shot(tester, 'window-mode');
    await tester.tap(find.text('Одне вікно'));
    await tester.pumpAndSettle();
    expect(useSideNavigation(1400, session.singleWindow), isTrue);
  });

  testWidgets('Плитка переводить до потрібного блока без зміни готовності', (tester) async {
    final session = await prepare(tester, const Size(227, 227));
    await tester.pumpWidget(
      screen(
        WearHome(
          session: session,
          demo: const {
            'name': 'Марк',
            'pulse': {
              'friends_online': 4,
              'next_event': {'title': 'Турнір', 'starts_at': '2027-01-02T19:00:00'},
            },
            'ready': {},
          },
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 250));
    session.takeLink(Uri.parse('gamecon://wear/party'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(session.handoff, isNull);
    expect(find.text('Готовий грати'), findsOneWidget);
    expect(find.text('Фото в запис'), findsOneWidget);
    expect(find.text('Турнір'), findsOneWidget);
    await shot(tester, 'wear-party');
  });

  testWidgets('Фото не публікується до підтвердження, аудиторію можна змінити', (tester) async {
    await prepare(tester, const Size(227, 227));
    final sent = <String>[];
    await tester.pumpWidget(screen(const SizedBox()));
    await tester.runAsync(() => precacheImage(ResizeImage(FileImage(File('assets/brand/logo-mark.png')), width: 320), frame.currentContext!));
    await tester.pumpWidget(
      screen(
        WearPhotoReview(
          path: 'assets/brand/logo-mark.png',
          publish: (value) async {
            sent.add(value);
          },
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 300));
    expect(sent, isEmpty);
    await tester.tap(find.text('Тільки мені'));
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.text('Друзям'), findsOneWidget);
    await shot(tester, 'wear-photo');
    await tester.ensureVisible(find.text('Опублікувати'));
    await tester.pump();
    await tester.tap(find.text('Опублікувати'));
    await tester.pump();
    expect(sent, ['friends']);
  });
}
