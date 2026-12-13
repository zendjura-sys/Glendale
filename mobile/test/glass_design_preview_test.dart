import 'package:gamecon/people.dart';

// Превʼю нового скла (макети застосунку): шапка, заголовок з «назад», чипи, картки, док.
// Знімки лише локально: GC_SHOTS=dir flutter test test/glass_design_preview_test.dart
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/families.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';

import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:go_router/go_router.dart';

import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    if (out != null) await loadTestFonts();
  });

  for (final (screen, light) in [('glass', false), ('glass', true), ('profile', false), ('profile', true), ('family', false), ('family', true)]) {
    testWidgets('нове скло будується $screen: ${light ? 'light' : 'dark'}', (tester) async {
      await http.runWithClient(
        () async {
          SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
          final prefs = await SharedPreferences.getInstance();
          palette = light ? arcticPalette : neonPalette;
          addTearDown(() => palette = neonPalette);
          final session = Session(prefs)
            ..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'admin', 'email': 'tony@example.com'}
            ..unreadChats = 3
            ..unreadNotifications = 12;
          tester.view.physicalSize = const Size(1170, 2532);
          tester.view.devicePixelRatio = 3.0;
          tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
          addTearDown(tester.view.reset);
          final router = GoRouter(
            initialLocation: '/$screen',
            routes: [
              ShellRoute(
                builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
                routes: [
                  GoRoute(
                    path: '/$screen',
                    builder: (_, _) => switch (screen) {
                      'family' => const FamilyScreen(slug: 'LS'),
                      'profile' => const ProfileScreen(username: 'tonny'),
                      _ => const FamiliesScreen(),
                    },
                  ),
                ],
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
          await tester.pump(const Duration(milliseconds: 300));
          await tester.pump(const Duration(seconds: 2));
          if (screen == 'family') {
            expect(find.text('Los Santos Family'), findsOneWidget);
            expect(find.text('Подати заявку'), findsOneWidget);
            expect(find.text('Про сім’ю'), findsOneWidget);
          } else if (screen == 'profile') {
            expect(find.textContaining('Тоні', findRichText: true), findsWidgets);
            expect(find.text('@tonny'), findsOneWidget);
            final play = find.byTooltip('Грати музику скіна');
            final cover = find.byTooltip('Змінити обкладинку');
            expect(tester.getCenter(play).dy, lessThan(tester.getCenter(cover).dy));
            expect(tester.getCenter(play).dx, tester.getCenter(cover).dx);
          } else {
            expect(find.text('Усі сім’ї'), findsOneWidget);
            expect(find.text('Відкрити форум'), findsOneWidget);
            expect(find.text('Активні сім’ї'), findsOneWidget);
            expect(find.text('Гравці'), findsOneWidget);
            expect(find.text('647'), findsOneWidget);
            expect(find.text('Black Family'), findsOneWidget);
          }
          if (out != null) {
            await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 450)));
            await tester.pump(const Duration(milliseconds: 250));
            await tester.runAsync(() async {
              final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
              final image = await boundary.toImage(pixelRatio: 1);
              final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
              File('$out/$screen-${light ? 'light' : 'dark'}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
            });
          }
          await tester.pumpWidget(const SizedBox());
        },
        () => MockClient(
          (request) async => http.Response(
            jsonEncode(
              request.url.path.endsWith('/families')
                  ? {
                      'stats': {'families': 42, 'recruiting': 18, 'players': 647},
                      'families': {
                        'data': [
                          for (final (name, tag, count) in [('Black Family', 'BL', 312), ('Los Santos Family', 'LS', 184), ('Vortex Family', 'VX', 267)])
                            {
                              'name': name,
                              'tag': tag,
                              'slug': tag,
                              'status': 'verified',
                              'members_count': count,
                              'is_recruiting': tag != 'LS',
                              'server': {'name': 'GTA RP'},
                              'description': tag == 'LS' ? 'Дружня сім’я' : 'Командна гра та турніри',
                            },
                        ],
                      },
                    }
                  : request.url.path.endsWith('/f/LS')
                  ? {
                      'family': {
                        'name': 'Los Santos Family',
                        'slug': 'LS',
                        'tag': 'LS',
                        'server': {'name': 'GTA RP'},
                        'members_count': 247,
                        'status': 'verified',
                        'is_recruiting': true,
                        'description': 'Наша команда допомагає новачкам і проводить спільні події на сервері.',
                        'created_at': '2024-08-12',
                      },
                      'leaders': [
                        {
                          'display': 'Kira',
                          'rank_title': 'Лідер',
                          'nickname': 'Kira', 'username': 'kira', 'rank': 10,
                        },
                        {
                          'display': 'MaxPower',
                          'rank_title': 'Заступник',
                          'nickname': 'MaxPower', 'username': 'max', 'rank': 9,
                        },
                      ],
                    }
                  : request.url.path.endsWith('/u/tonny')
                  ? {
                      'profile': {
                        'id': 1,
                        'name': 'Тоні Старк',
                        'username': 'tonny',
                        'is_verified': true,
                        'is_online': true,
                        'skin_track': {'url': '/example.mp3', 'autoplay': false},
                        'status': 'Граю. Спілкуюсь. Живу в GameCon',
                        'joined_at': '2024-08-12',
                      },
                      'relation': 'self',
                      'stats': {'friends': 653, 'posts': 1234, 'photos': 78},
                      'audio': {'tracks': 53},
                    }
                  : {},
            ),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          ),
        ),
      );
    });
  }
}
