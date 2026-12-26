// Простий старт (T6): крок новачка, «Показати все» і картка «Спробуйте ще». Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/sections.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/start.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

const _sections = [
  {'key': 'music', 'name': 'Музика', 'description': 'Треки, плейлисти й радіо.', 'icon': 'music'},
  {'key': 'families', 'name': 'Сім’ї', 'description': 'RP-сім’ї: склад, звіти, банк.', 'icon': 'crown'},
  {'key': 'cinema', 'name': 'Кінопортал', 'description': 'Фільми.', 'icon': 'clapperboard'},
  {'key': 'party', 'name': 'Пошук паті', 'description': 'Знайдіть команду на вечір.', 'icon': 'users'},
];

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  for (final light in [false, true]) {
    final mode = light ? 'light' : 'dark';
    testWidgets('вибір розділу, «Показати все» і картка: $mode', (tester) async {
      final sent = <String>[];
      await http.runWithClient(() async {
        SharedPreferences.setMockInitialValues({'theme': mode});
        final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Марко', 'first_name': 'Марко', 'username': 'marko', 'onboarding': 'mode'};
        palette = light ? arcticPalette : neonPalette;
        addTearDown(() => palette = neonPalette);
        tester.view.physicalSize = const Size(1170, 2532);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        var all = 0;
        final router = GoRouter(initialLocation: '/start', routes: [
          ShellRoute(
            builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
            routes: [
              GoRoute(path: '/start', builder: (_, _) => const StartScreen()),
              GoRoute(path: '/card', builder: (_, _) => ScreenScroll(children: [SimpleStartCard(data: const {'until': '2027-01-02T10:00:00Z', 'more': _sections}, onAll: () => all++)])),
            ],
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
            final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 1);
            File('$out/$name-$mode.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
          });
        }

        await settle();
        // Кіно в застосунку немає — не пропонуємо.
        expect(find.text('Кінопортал'), findsNothing);
        await tester.tap(find.text('Сім’ї').last);
        await settle();
        await expectReadable(tester);
        await shot('start');
        await tester.tap(find.text('Далі'));
        await settle();
        expect(sent, contains('PUT /api/v1/site/settings/sections/simple {"section":"families"}'));

        await tester.ensureVisible(find.text('Показати все'));
        await tester.tap(find.text('Показати все'));
        await settle();
        expect(find.byType(SectionsPicker), findsOneWidget);

        router.go('/card');
        await settle();
        expect(find.textContaining('січня'), findsOneWidget);
        await expectReadable(tester);
        await shot('card');
        await tester.tap(find.text('Пошук паті'));
        await settle();
        expect(sent, contains('POST /api/v1/site/settings/sections/add {"key":"party"}'));
        expect(find.text('Пошук паті'), findsNothing);
        await tester.tap(find.text('Показати все'));
        await settle();
        expect(sent.any((s) => s.startsWith('DELETE /api/v1/site/settings/sections/simple')), isTrue);
        expect(all, 1);
      }, () => MockClient((r) async {
        if (r.method != 'GET') sent.add('${r.method} ${r.url.path} ${r.body}');
        final data = r.url.path.endsWith('/settings/sections')
            ? {'presets': [], 'goals': [], 'choice': {'mode': 'all'}, 'module_names': {}, 'feature_names': {}, 'depends': {}, 'simple_sections': _sections}
            : r.url.path.endsWith('/me')
            ? {'user': {'id': 1, 'name': 'Марко', 'first_name': 'Марко', 'username': 'marko', 'onboarding': 'mode'}}
            : <String, dynamic>{};
        return http.Response.bytes(utf8.encode(jsonEncode(data)), 200, headers: {'content-type': 'application/json'});
      }));
    });
  }
}
