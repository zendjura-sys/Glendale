import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/chat.dart';
import 'package:gamecon/chrome.dart';
import 'package:gamecon/hub.dart';
import 'package:gamecon/lobby.dart';
import 'package:gamecon/core/widgets/illustrated_banner.dart';
import 'package:gamecon/stories.dart';
import 'package:gamecon/feed_pulse.dart';
import 'package:gamecon/wrapped.dart';
import 'package:gamecon/kept_tabs.dart';
import 'package:gamecon/people.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/settings.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    await loadTestFonts();
  });
  final data = {
    'quests': List.generate(4, (i) => {'id': i}),
    'connections': [
      for (final name in ['Google', 'Discord']) {'provider': name.toLowerCase(), 'label': name, 'connected': true, 'account': 'test_user'},
    ],
    'rail': [
      for (final name in ['APEX', 'Medellin', 'GameCon']) {'key': name, 'name': name, 'unread': name == 'APEX' ? 1 : 0},
    ],
    'conversations': [
      for (var i = 0; i < 15; i++)
        {
          'id': i + 1,
          'type': i < 2 ? 'group' : 'direct',
          'title': ['[APEX] APEX', '[MON] MONSORY', 'Hikaro Haruko', 'Павло', 'Ірина', 'Олег'][i % 6],
          'unread': i == 0 ? 1 : (i == 3 ? 126 : 0),
          'is_muted': i == 3,
          'pinned': i == 0,
          if (i == 3) 'peer': {'username': 'pavlo', 'is_online': true},
          'last_message': {'preview': i < 2 ? 'Тижневі виплати · 07.12–13.12' : 'До зустрічі на сервері!'},
        },
    ],
  };
  for (final light in [false, true]) {
    for (final screen in ['lobby', 'frost', 'hub', 'inbox', 'friends', 'notices', 'security', 'save']) {
      testWidgets('$screen header and contrast light=$light', (tester) async {
        await http.runWithClient(
          () async {
            SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
            final session = Session(await SharedPreferences.getInstance())
              ..me = {
                'id': 1,
                'name': 'Тоні Старк',
                'username': 'tonny',
                'streak': {'days': 5},
                'android_carousel': ['families', 'music'],
              };
            palette = light ? arcticPalette : neonPalette;
            addTearDown(() => palette = neonPalette);
            tester.view.physicalSize = const Size(1080, 2400);
            tester.view.devicePixelRatio = 3;
            tester.view.viewPadding = const FakeViewPadding(top: 120, bottom: 60);
            tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
            addTearDown(tester.view.reset);
            final router = GoRouter(
              initialLocation: screen == 'inbox' ? '/messages' : '/$screen',
              routes: [
                ShellRoute(
                  builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
                  routes: [
                    GoRoute(
                      path: screen == 'inbox' ? '/messages' : '/$screen',
                      builder: (_, state) => switch (screen) {
                        'security' => const SettingsScreen(initialTab: 'security'),
                        'save' => Center(
                          child: PendingBar(count: 1, busy: false, onSave: () {}, onDiscard: () {}),
                        ),
                        'hub' => const HubScreen(),
                        'lobby' => ScreenScroll(
                          children: [
                            LobbyHeader(ready: false, busy: false, onToggle: () {}),
                            const Gap(12),
                            const StoriesStrip(),
                            const FeedPulse(),
                            const WrappedBanner(year: 2026),
                          ],
                        ),
                        'frost' => ScreenScroll(
                          children: [
                            const StoriesStrip(),
                            const FeedPulse(),
                            const WrappedBanner(year: 2026),
                            const Gap(12),
                            Segmented(
                              options: [
                                SegmentOption('friends', 'Друзі'),
                                SegmentOption('rec', 'Рекомендації'),
                                SegmentOption('act', 'Активність'),
                              ],
                              selected: 'friends',
                              onSelect: (_) {},
                            ),
                            const Gap(12),
                            Glass(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('GameCon News', style: display(18)),
                                  const Gap(8),
                                  Text('Сьогодні о 19:00 збираємось на сервері.', style: body(15)),
                                ],
                              ),
                            ),
                            const Gap(400),
                          ],
                        ),
                        'inbox' => TabSlot.route(state, '/messages', () => const MessagesScreen()),
                        'friends' => TabSlot.route(state, '/friends', () => const FriendsScreen()),
                        _ => ScreenScroll(
                          children: [
                            Text('Сповіщення', style: display(22)),
                            const SizedBox(height: 12),
                            Glass(
                              child: Column(
                                children: [
                                  for (final (kind, verb) in [
                                    ('family_event', 'Заплановано подію'),
                                    ('system', 'Щотижневий звіт'),
                                    ('post_like', 'Оцінила ваш запис'),
                                    ('friend_request', 'Надіслав заявку в друзі'),
                                  ])
                                    NotificationRow(
                                      row: {
                                        'kind': kind,
                                        'text': verb,
                                        'actor': {'name': kind == 'family_event' ? 'APEX' : 'GameCon'},
                                      },
                                      onTap: () {},
                                    ),
                                ],
                              ),
                            ),
                          ],
                        ),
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
            for (var i = 0; i < 8; i++) {
              await tester.pump(const Duration(milliseconds: 150));
            }
            final bottom = tester.getBottomLeft(find.byType(TopBar)).dy;
            void checkHeader() {
              for (final list in find.byType(ListView).evaluate()) {
                expect(tester.getTopLeft(find.byWidget(list.widget)).dy, greaterThanOrEqualTo(bottom));
              }
            }

            checkHeader();
            if (screen == 'lobby') {
              final banner = find.byType(IllustratedBanner).first;
              expect(tester.widget<IllustratedBanner>(banner).asset, 'assets/brand/families.webp');
              // Розмиття — лише під скляною кнопкою, сам банер без нього.
              expect(find.descendant(of: banner, matching: find.byType(BackdropFilter)), findsOneWidget);
            }
            if (screen == 'frost') {
              expect(find.text('Момент'), findsOneWidget);
              expect(find.text('Я готовий грати'), findsOneWidget);
              expect(find.text('Твій 2026 у GameCon'), findsOneWidget);
              for (final type in [StoriesStrip, FeedPulse, WrappedBanner, Segmented]) {
                expect(find.descendant(of: find.byType(type), matching: find.byType(BackdropFilter)), findsOneWidget);
              }
            }
            if (screen == 'security') {
              // Кожен розділ налаштувань — окремий екран зі своєю назвою.
              expect(find.text('Безпека'), findsWidgets);
              await tester.ensureVisible(find.text('Захист входу'));
              await tester.pump(const Duration(milliseconds: 500));
              checkHeader();
            }
            if (screen == 'save') {
              // Скляна кнопка прозора, тож підпис має колір тексту теми.
              expect(tester.widget<Text>(find.text('Зберегти')).style!.color, ink);
            }
            if (screen == 'hub') {
              expect(find.text('[APEX] APEX'), findsWidgets);
              expect(find.byType(ListView), findsAtLeastNWidgets(2));
              await tester.drag(find.byType(ListView).last, const Offset(0, -160));
              await tester.pump(const Duration(milliseconds: 300));
              checkHeader();
            }
            if (screen == 'inbox') {
              expect(find.text('99+'), findsOneWidget);
              for (final badge in find.byType(UnreadBadge).evaluate()) {
                final parent = find.byWidget(badge.widget);
                final bg =
                    (tester.widget<Container>(find.descendant(of: parent, matching: find.byType(Container))).decoration as BoxDecoration)
                        .color!;
                final color = tester.widget<Text>(find.descendant(of: parent, matching: find.byType(Text))).style!.color!;
                final values = [color.computeLuminance(), bg.computeLuminance()]..sort();
                expect((values.last + .05) / (values.first + .05), greaterThanOrEqualTo(4.5));
              }
            }
            if (screen == 'notices') {
              expect(find.byType(NotificationRow), findsNWidgets(4));
              expect(badgeForeground(Colors.white), Colors.black);
            }
            await expectReadable(tester);
            if (out != null) {
              await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 250)));
              await tester.pump(const Duration(milliseconds: 300));
              await tester.runAsync(() async {
                final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
                final image = await boundary.toImage(pixelRatio: 1);
                final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
                File('$out/$screen-${light ? 'light' : 'dark'}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
                image.dispose();
              });
            }
            if (screen == 'inbox') {
              await tester.tap(find.text('Непрочитані'));
              await tester.pump(const Duration(milliseconds: 350));
              expect(find.byType(UnreadBadge), findsNWidgets(2));
              expect(find.text('Hikaro Haruko'), findsNothing);
              await tester.enterText(find.byType(TextField), '@PAVLO');
              await tester.pump();
              expect(find.text('Павло'), findsOneWidget);
              expect(find.byType(UnreadBadge), findsOneWidget);
              await tester.enterText(find.byType(TextField), '');
              await tester.tap(find.text('Групи'));
              await tester.pump();
              expect(find.text('[MON] MONSORY'), findsOneWidget);
              expect(find.text('Павло'), findsNothing);
            }
            if (screen == 'friends') {
              expect(find.text('Олена Коваль'), findsOneWidget);
              await tester.tap(find.text('Онлайн'));
              await tester.pump(const Duration(milliseconds: 50));
              await tester.tap(find.text('Заявки'));
              await tester.pump();
              await tester.pump(const Duration(milliseconds: 800));
              expect(find.text('Андрій'), findsOneWidget);
              expect(find.text('Олена Коваль'), findsNothing);
              await tester.ensureVisible(find.text('Надіслані'));
              await tester.pumpAndSettle();
              await tester.tap(find.text('Надіслані'));
              await tester.pumpAndSettle();
              expect(find.text('Віктор'), findsOneWidget);
              await tester.enterText(find.byType(TextField), '@victor');
              await tester.pump(const Duration(milliseconds: 400));
              await tester.pump(const Duration(milliseconds: 450));
              expect(find.text('Віктор'), findsOneWidget);
            }
            if (screen == 'lobby') {
              await tester.drag(find.byType(PageView).first, const Offset(-310, 0));
              await tester.pumpAndSettle();
              expect(tester.widget<IllustratedBanner>(find.byType(IllustratedBanner).last).asset, 'assets/family_sections/listen.webp');
            }
            await tester.pumpWidget(const SizedBox());
            router.dispose();
          },
          () => MockClient((request) async {
            Object result = data;
            if (request.url.path.endsWith('/friends')) {
              final tab = request.url.queryParameters['tab'];
              if (tab == 'online') await Future<void>.delayed(const Duration(milliseconds: 500));
              final names = switch (tab) {
                'requests' => ['Андрій'],
                'outgoing' => ['Віктор'],
                _ => ['Олена Коваль', 'Hikaro Haruko', 'Павло', 'Ірина', 'Олег', 'Данило', 'Аліна'],
              };
              result = {
                'counts': {'all': 7, 'online': 2, 'requests': 1, 'outgoing': 1},
                'users': {
                  'current_page': 1,
                  'last_page': 1,
                  'data': [
                    for (final (i, name) in names.indexed)
                      if (['', 'victor'].contains(request.url.queryParameters['q']))
                        {
                          'id': i + 2,
                          'name': name,
                          'username': tab == 'outgoing' ? 'victor' : 'player_$i',
                          'is_online': i < 2,
                          'mutual': [4, 2, 0, 1, 3, 0, 2][i],
                          'relation': tab == 'requests' ? 'incoming' : (tab == 'outgoing' ? 'outgoing' : 'friends'),
                        },
                  ],
                },
              };
            }
            return http.Response(jsonEncode(result), 200, headers: {'content-type': 'application/json; charset=utf-8'});
          }),
        );
      });
    }
  }
}
