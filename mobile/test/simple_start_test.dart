// Шлях новачка (T144): вибір «Усе включено» поступово, картка на головній і GameCon+ після шостого дня. Знімки — GC_SHOTS=dir.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/sections.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/start.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/subscription.dart';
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

const _days = [
  {'day': 1, 'items': [{'key': 'messages', 'name': 'Повідомлення'}, {'key': 'games', 'name': 'Каталог ігор'}]},
  {'day': 2, 'items': [{'key': 'music', 'name': 'Музика'}, {'key': 'photos', 'name': 'Фото'}]},
  {'day': 3, 'items': [{'key': 'servers', 'name': 'Сервери GTA'}, {'key': 'families', 'name': 'Сім’ї (GTA RP)'}]},
  {'day': 4, 'items': [{'key': 'communities', 'name': 'Спільноти'}]},
  {'day': 5, 'items': [{'key': 'party', 'name': 'Пошук паті'}]},
  {'day': 6, 'items': [{'key': 'quests', 'name': 'Завдання й сезони'}, {'key': 'cinema', 'name': 'Кінопортал'}]},
  {'day': 7, 'items': [{'key': 'plus', 'name': 'GameCon+'}]},
];
const _path = {'until': '2027-01-02T10:00:00Z', 'day': 3, 'days': _days, 'more': _sections};

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  for (final light in [false, true]) {
    final mode = light ? 'light' : 'dark';
    testWidgets('сім днів: вибір, картка й GameCon+: $mode', (tester) async {
      final sent = <String>[];
      await http.runWithClient(() async {
        SharedPreferences.setMockInitialValues({'theme': mode});
        final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Марко', 'first_name': 'Марко', 'username': 'marko', 'onboarding': 'mode', 'plus_open': false};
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
              GoRoute(path: '/card', builder: (_, _) => ScreenScroll(children: [SimpleStartCard(data: _path, newcomer: const {'steps': [{'key': 'avatar', 'done': true, 'href': '/profile'}, {'key': 'friend', 'done': false, 'href': '/people'}]}, onAll: () => all++)])),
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
            final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
            File('$out/$name-$mode.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
          });
        }

        await settle();
        // Кіно в застосунку немає — не пропонуємо.
        expect(find.text('Кінопортал'), findsNothing);
        expect(find.text('Відкривати поступово'), findsOneWidget);
        expect(find.textContaining('Повідомлення, Каталог ігор', findRichText: true), findsOneWidget);
        await tester.tap(find.text('6'));
        await settle();
        expect(find.textContaining('День 6: Завдання й сезони', findRichText: true), findsOneWidget);
        await tester.tap(find.text('Сім’ї'));
        await settle();
        await expectReadable(tester);
        await shot('start');
        await tester.ensureVisible(find.text('Далі'));
        await tester.tap(find.text('Далі'));
        await settle();
        expect(sent, contains('PUT /api/v1/site/settings/sections {"mode":"all","goals":[],"extra":[],"path":true,"section":"families"}'));

        await tester.ensureVisible(find.text('Зібрати свій'));
        await settle();
        await tester.tap(find.text('Зібрати свій'));
        await settle();
        await expectReadable(tester);
        await shot('own');

        router.go('/card');
        await settle();
        expect(find.text('День 3 з 7'), findsOneWidget);
        expect(find.textContaining('Завтра: Спільноти', findRichText: true), findsOneWidget);
        expect(find.text('Знайдіть першого друга'), findsOneWidget);
        expect(find.text('Поставте аватар'), findsNothing);
        await expectReadable(tester);
        await shot('card');
        await tester.tap(find.text('Відкрити розділ зараз'));
        await settle();
        await tester.tap(find.text('Пошук паті'));
        await settle();
        expect(sent, contains('POST /api/v1/site/settings/sections/add {"key":"party"}'));
        expect(find.text('Пошук паті'), findsNothing);
        unawaited(showProFeatures(tester.element(find.byType(SimpleStartCard))));
        await settle();
        await settle();
        expect(find.textContaining('після шостого дня'), findsOneWidget);
        expect(find.text('Що дає GameCon+'), findsNothing);
        await shot('later');
        await tester.tap(find.text('Зрозуміло'));
        await settle();
        await settle();
        await tester.tap(find.text('Відкрити все'));
        await settle();
        expect(sent.any((s) => s.startsWith('DELETE /api/v1/site/settings/sections/simple')), isTrue);
        expect(all, 1);
      }, () => MockClient((r) async {
        if (r.method != 'GET') sent.add('${r.method} ${r.url.path} ${r.body}');
        final data = r.url.path.endsWith('/settings/sections')
            ? {
                'presets': [
                  {'id': 'all', 'name': 'Усе включено', 'description': 'Усе, що вміє GameCon: ігри, музика, спільноти й історії.', 'icon': 'layers', 'modules': <String>[]},
                  {'id': 'gamer', 'name': 'Геймер', 'description': 'Ігри, сервери, клани, пошук паті, завдання й моменти.', 'icon': 'gamepad-2', 'modules': <String>[]},
                ],
                'goals': [
                  {'id': 'family', 'name': 'Сім’я та RP', 'icon': 'users-round', 'modules': ['families', 'servers'], 'features': <String>[]},
                  {'id': 'music', 'name': 'Музика', 'icon': 'music-2', 'modules': ['music'], 'features': <String>[]},
                ],
                'path': _days, 'simple': _path, 'own_plugins': [{'key': 'streaks', 'name': 'Серія днів'}], 'choice': {'mode': 'all'}, 'module_names': {'messages': 'Повідомлення', 'families': 'Сім’ї (GTA RP)', 'servers': 'Сервери GTA', 'music': 'Музика', 'photos': 'Фото'}, 'feature_names': {'live': 'Ефіри'}, 'depends': {'families': ['messages']}, 'simple_sections': _sections}
            : r.url.path.endsWith('/me')
            ? {'user': {'id': 1, 'name': 'Марко', 'first_name': 'Марко', 'username': 'marko', 'onboarding': 'mode', 'plus_open': false}}
            : <String, dynamic>{};
        return http.Response.bytes(utf8.encode(jsonEncode(data)), 200, headers: {'content-type': 'application/json'});
      }));
    });
  }
}
