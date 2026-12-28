// Налаштування: перелік розділів, кожен своїм екраном, «назад» веде до переліку, пошук знаходить потрібне.
// Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/settings.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  for (final light in [false, true]) {
    final mode = light ? 'light' : 'dark';
    testWidgets('перелік розділів, вхід, «назад» і пошук: $mode', (tester) async {
      await http.runWithClient(() async {
        SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion, 'theme': mode});
        final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Марко', 'first_name': 'Марко', 'username': 'marko'};
        palette = light ? arcticPalette : neonPalette;
        addTearDown(() => palette = neonPalette);
        tester.view.physicalSize = const Size(1170, 2532);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        final router = GoRouter(initialLocation: '/settings', routes: [
          ShellRoute(
            builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
            routes: [GoRoute(path: '/settings', builder: (_, state) => SettingsScreen(initialTab: state.uri.queryParameters['tab']))],
          ),
        ]);
        final key = GlobalKey();
        await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
        Future<void> settle() async {
          for (var i = 0; i < 8; i++) {
            await tester.pump(const Duration(milliseconds: 100));
          }
        }

        Future<void> shot(String name) async {
          if (out == null) return;
          await tester.runAsync(() async {
            final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
            File('$out/$name-$mode.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
          });
        }

        await settle();
        expect(find.text('Центр керування акаунтом'), findsOneWidget);
        await expectReadable(tester);
        await shot('home');

        for (final name in ['Вигляд', 'Безпека', 'Приватність', 'Меню й розділи', 'Акаунт', 'Застосунок', 'Моя сторінка']) {
          await tester.scrollUntilVisible(find.text(name), 200, scrollable: find.byType(Scrollable).first);
          await tester.ensureVisible(find.text(name));
          await settle();
          await tester.tap(find.text(name));
          await settle();
          expect(find.byType(SettingsGroupLabel), name == 'Приватність' ? findsNothing : findsWidgets, reason: name);
          expect(find.text('Центр керування акаунтом'), findsNothing, reason: name);
          if (name == 'Безпека' || name == 'Приватність' || name == 'Вигляд') await shot(name);
          router.pop();
          await settle();
        }

        await tester.scrollUntilVisible(find.byType(TextField), -300, scrollable: find.byType(Scrollable).first);
        await settle();
        await tester.enterText(find.byType(TextField).first, 'пароль');
        await settle();
        await tester.tap(find.text('Пароль'));
        await settle();
        expect(find.text('Змінити пароль'), findsOneWidget);
        router.pop();
        await settle();
        // Центр знаходиться і за новою назвою, і за колишньою.
        for (final (word, row) in [('GC ID Support', 'Мої скарги'), ('приватність і безпека', 'Батьківський контроль')]) {
          await tester.enterText(find.byType(TextField).first, word);
          await settle();
          expect(find.text(row), findsOneWidget, reason: word);
        }
        await tester.pumpWidget(const SizedBox());
      }, () => MockClient((_) async => http.Response('{}', 200, headers: {'content-type': 'application/json'})));
    });
  }
}
