import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/families.dart';
import 'package:gamecon/families/tab_kit.dart';
import 'package:gamecon/families/tab_rating.dart';
import 'package:gamecon/ui/choices.dart';
import 'package:gamecon/server_owner.dart';
import 'package:gamecon/servers.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

/// Знак партнера, «Сім’ї цього сервера», заявка на партнерство й чернетки звітів у застосунку.
void main() {
  final out = Platform.environment['GC_SHOTS'];
  if (out != null) setUpAll(loadTestFonts);
  final key = GlobalKey();

  Map<String, dynamic> serverPage({required bool partner}) => {
        'server': {'id': 5, 'slug': 'kyiv', 'name': 'Київ RP', 'platform': 'pc', 'platform_label': 'ПК', 'multiplayer_label': 'FiveM', 'language': 'uk', 'players_online': 420, 'players_max': 800, 'is_partner': partner},
        'families': [
          {'id': 1, 'slug': 'alpha', 'name': 'Альфа', 'tag': 'ALF', 'members_count': 24, 'score': 310, 'is_recruiting': true},
          {'id': 2, 'slug': 'beta', 'name': 'Бета', 'tag': 'BET', 'members_count': 12, 'score': 120, 'is_recruiting': false},
        ],
        'ownership': {
          'news': [
            {'id': 1, 'title': partner ? 'Оновлення мапи' : null, 'body': 'Нові бізнеси в порту вже відкрито.', 'official': partner, 'created_at': '2026-12-22T10:00:00Z'},
          ],
        },
      };

  Map<String, dynamic> familyPage({required bool drafts}) => {
        'family': {'id': 1, 'slug': 'alpha', 'name': 'Альфа', 'tag': 'ALF', 'sections': {}},
        'me': {'id': 3, 'display': 'Тоні'},
        'can': {},
        'badges': {},
        'section': 'reports',
        'reports': {'data': [], 'current_page': 1, 'last_page': 1},
        'status': '',
        'roster': [],
        'usage': {},
        'config': {
          'types': {'bizwar': 'Бізвар', 'contract': 'Контракт', 'investment': 'Інвестиція', 'other': 'Інше'},
          'tiers': {'light': 'Легкий'},
          'rates': {},
          'hours': [19, 20],
          'today': '2026-12-23',
          'min_date': '2026-12-21',
          'require_proof': true,
          'max_proofs': 6,
          'deadline_hours': 48,
        },
        'drafts': drafts
            ? [
                {
                  'id': 9,
                  'type': 'bizwar',
                  'type_label': 'Бізвар',
                  'event_date': '2026-12-22',
                  'description': 'Порт, з Альфою',
                  'source': 'pc',
                  'expired': false,
                  'data': {'wins': '2', 'losses': '1', 'hours': ['20']},
                  'shots': [
                    {'id': 1, 'url': '/f/alpha/reports/drafts/9/shots/1'},
                    {'id': 2, 'url': '/f/alpha/reports/drafts/9/shots/2'},
                  ],
                },
              ]
            : null,
      };

  Future<void> open(WidgetTester tester, Widget screen, Object? Function(http.BaseRequest request, String body) answer, Future<void> Function() body) async {
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
      final prefs = await SharedPreferences.getInstance();
      final session = Session(prefs)..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'role': 'user'};
      final player = TrackPlayer()..session = session;
      tester.view.physicalSize = const Size(1170, 3400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final router = GoRouter(
        initialLocation: '/x',
        routes: [
          ShellRoute(
            builder: (_, _, child) => AppShell(session: session, player: player, child: child),
            routes: [GoRoute(path: '/x', builder: (_, _) => screen)],
          ),
        ],
      );
      await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
      await settle(tester);
      await body();
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 10));
    }, () => MockClient.streaming((request, stream) async {
          if (request.url.path.contains('/shots/')) return http.StreamedResponse(Stream.value(base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')), 200, headers: {'content-type': 'image/png'});
          final sent = await stream.bytesToString();
          return http.StreamedResponse(Stream.value(utf8.encode(jsonEncode(answer(request, sent) ?? {}))), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }));
  }

  Future<void> shot(WidgetTester tester, String name) async {
    if (out == null) return;
    await tester.runAsync(() async {
      final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final image = await boundary.toImage(pixelRatio: 2);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      File('$out/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
    });
  }

  testWidgets('партнер: знак, офіційна новина й набір у сім’ї', (tester) async {
    await open(tester, const ServerScreen(slug: 'kyiv'), (r, _) => r.url.path.endsWith('/servers/kyiv') ? serverPage(partner: true) : null, () async {
      expect(find.text('Партнер'), findsOneWidget);
      expect(find.text('Офіційно'), findsOneWidget);
      expect(find.text('Сім’ї цього сервера'), findsOneWidget);
      expect(find.text('[BET] Бета'), findsOneWidget);
      await shot(tester, 'app_partner');
      await tester.tap(find.text('Набір відкрито'));
      await settle(tester);
      expect(find.text('[ALF] Альфа'), findsOneWidget);
      expect(find.text('[BET] Бета'), findsNothing);
    });
  });

  testWidgets('звичайний сервер без знака партнера', (tester) async {
    await open(tester, const ServerScreen(slug: 'kyiv'), (r, _) => r.url.path.endsWith('/servers/kyiv') ? serverPage(partner: false) : null, () async {
      expect(find.text('Партнер'), findsNothing);
      expect(find.text('Офіційно'), findsNothing);
      expect(find.text('Сім’ї цього сервера'), findsOneWidget);
    });
  });

  testWidgets('власник подає заявку на партнерство', (tester) async {
    String? posted;
    await open(
      tester,
      const ServerManageScreen(slug: 'kyiv', tab: 'partnership'),
      (r, body) {
        if (r.method == 'POST' && r.url.path.endsWith('/servers/kyiv/partnership')) posted = body;
        return {
          'server': {'name': 'Київ RP'},
          'partnership': {'is_owner': true, 'verified': true, 'active': false, 'since': null, 'application': null},
        };
      },
      () async {
        expect(find.textContaining('Партнерство безкоштовне'), findsOneWidget);
        await tester.enterText(find.byType(TextField), 'Працюємо три роки, новини веде Марко.');
        await settle(tester);
        await tester.tap(find.text('Подати заявку'));
        await settle(tester);
        expect(posted, contains('три роки'));
      },
    );
  });

  testWidgets('чернетка відкривається заповненою й надсилається з draft_id', (tester) async {
    String? sent;
    await open(
      tester,
      const FamilyScreen(slug: 'alpha', tab: 'reports'),
      (r, body) {
        if (r.method == 'POST' && r.url.path.endsWith('/f/alpha/reports')) sent = body;
        return r.url.path.contains('/f/alpha') || r.url.path.contains('/families/alpha') ? familyPage(drafts: true) : null;
      },
      () async {
        expect(find.text('Чернетки'), findsOneWidget);
        expect(find.textContaining('Кадрів: 2'), findsOneWidget);
        await shot(tester, 'app_drafts');
        await tester.tap(find.text('Бізвар').first);
        await settle(tester);
        expect(find.text('Чернетка звіту'), findsOneWidget);
        expect(find.text('2/6'), findsOneWidget);
        expect(find.text('Зберегти чернетку'), findsOneWidget);
        await shot(tester, 'app_draft_form');
        await tester.tap(find.text('Надіслати на перевірку'));
        await settle(tester);
        expect(sent, contains('draft_id'));
        expect(sent, contains('2026-12-22'));
      },
    );
  });

  testWidgets('плагін чернеток вимкнено: ні списку, ні кнопки', (tester) async {
    await open(tester, const FamilyScreen(slug: 'alpha', tab: 'reports'), (r, _) => r.url.path.contains('alpha') ? familyPage(drafts: false) : null, () async {
      expect(find.text('Чернетки'), findsNothing);
      await tester.tap(find.text('Подати звіт'));
      await settle(tester);
      expect(find.text('Зберегти чернетку'), findsNothing);
    });
  });

  testWidgets('розділ сім’ї відкривається з першого дотику', (tester) async {
    var asked = 0;
    await open(tester, const FamilyScreen(slug: 'alpha', tab: 'reports'), (r, _) {
      if (!r.url.path.contains('alpha')) return null;
      if (r.url.path.endsWith('/warehouse')) asked++;
      return familyPage(drafts: false);
    }, () async {
      expect(find.text('Склад порожній'), findsNothing);
      await tester.tap(find.text('Склад'));
      await settle(tester);
      expect(find.text('Склад порожній'), findsOneWidget);
      expect(find.text('Подати звіт'), findsNothing);
      expect(asked, 1);
    });
  });

  testWidgets('вкладка в розділі підсвічується, поки дані ще в дорозі', (tester) async {
    final asked = <Map<String, String>?>[];
    var going = <String, String>{};
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: StatefulBuilder(
          builder: (context, set) => ListView(
            children: ratingTab(FamilyContext(
              slug: 'alpha',
              data: const {'periods': {'week': 'Тиждень', 'month': 'Місяць'}, 'period': 'week', 'leaderboard': [], 'config': {}},
              can: const {},
              going: going,
              api: Api(() => null),
              reload: ({extra}) async {
                asked.add(extra);
                set(() => going = extra!);
              },
            )),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('Місяць'));
    await settle(tester);
    expect(asked, [{'period': 'month'}]);
    expect(tester.widget<Segmented>(find.byType(Segmented)).selected, 'month');
  });
}

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}
