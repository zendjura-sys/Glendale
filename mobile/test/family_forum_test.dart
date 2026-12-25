import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/discussions.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(loadTestFonts);

  testWidgets('GameCon Family filters topics and opens a scoped composer', (tester) async {
    final queries = <Uri>[];
    await http.runWithClient(
      () async {
        SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
        final prefs = await SharedPreferences.getInstance();
        final session = Session(prefs)..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'role': 'user'};
        final player = TrackPlayer()..session = session;
        tester.view.physicalSize = const Size(1170, 2532);
        tester.view.devicePixelRatio = 3;
        tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
        addTearDown(tester.view.reset);
        final router = GoRouter(
          initialLocation: '/discussions/families',
          routes: [
            ShellRoute(
              builder: (_, _, child) => AppShell(session: session, player: player, child: child),
              routes: [GoRoute(path: '/discussions/families', builder: (_, _) => const DiscussionsScreen(familyForum: true))],
            ),
          ],
        );
        final key = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router),
          ),
        );
        Future<void> pump() async {
          for (var i = 0; i < 6; i++) {
            await tester.pump(const Duration(milliseconds: 100));
          }
        }

        await pump();
        expect(queries.single.queryParameters['forum'], 'families');
        expect(find.text('Взаємодопомога'), findsNWidgets(2));
        await expectReadable(tester);
        if (out != null) {
          await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 500)));
          await tester.pump();
          await tester.runAsync(() async {
            final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final image = await boundary.toImage();
            final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
            File('$out/family-forum.png').writeAsBytesSync(bytes!.buffer.asUint8List());
          });
        }
        await tester.tap(find.text('Спільні події').first);
        await pump();
        expect(queries.last.queryParameters['category'], 'family_events');
        expect(find.text('Тренування для новачків'), findsNothing);
        await tester.tap(find.text('Нова тема'));
        await pump();
        expect(find.byType(TextField), findsNWidgets(2));
        expect(find.text('Спільні події'), findsWidgets);
        await tester.pumpWidget(const SizedBox());
      },
      () => MockClient((request) async {
        final list = request.url.path.endsWith('/discussions/list');
        if (list) queries.add(request.url);
        final eventsOnly = request.url.queryParameters['category'] == 'family_events';
        return http.Response(
          jsonEncode(
            list
                ? {
                    'categories': {
                      'family_help': 'Взаємодопомога',
                      'family_alliance': 'Союзи й партнерство',
                      'family_events': 'Спільні події',
                      'family_training': 'Навчання та досвід',
                      'family_recruiting': 'Пошук сім’ї',
                    },
                    'discussions': {
                      'data': [
                        if (!eventsOnly)
                          {
                            'id': 1,
                            'title': 'Тренування для новачків',
                            'excerpt': 'Хто допоможе провести перше тренування на сервері?',
                            'category_label': 'Взаємодопомога',
                            'user': {'name': 'Kira'},
                            'replies_count': 7,
                            'likes_count': 12,
                          },
                        {
                          'id': 2,
                          'title': 'Турнір між сім’ями',
                          'excerpt': 'Збираємо команди на неділю. Залишайте картку своєї сім’ї у відповідях.',
                          'category_label': 'Спільні події',
                          'user': {'name': 'MaxPower'},
                          'replies_count': 15,
                          'likes_count': 29,
                        },
                      ],
                      'current_page': 1,
                      'last_page': 1,
                    },
                  }
                : {},
          ),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }),
    );
  });
}
