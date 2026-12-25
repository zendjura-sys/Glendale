import 'package:gamecon/my_center.dart';
import 'package:gamecon/nav_items.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/lobby.dart';
import 'package:gamecon/posts.dart';

// Знімки оболонки (шапка, острів, бічне меню) для перевірки вигляду (лише локально: GC_SHOTS=dir).
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/phone.dart';
import 'package:gamecon/seasonal.dart';
import 'package:gamecon/settings.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

class _HubApi extends Api {
  _HubApi() : super(() => null);
  int catalogRequests = 0;

  @override
  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) async {
    if (path == Api.site('/settings/sections')) catalogRequests++;
    return path == Api.site('/me/hub?center=1')
      ? {
          'center': _center,
          'family': {
            'name': 'APEX',
            'slug': 'apex',
            'treasury': 0,
            'items': 8,
            'pending_reports': 0,
            'dossier': {
              'nickname': 'Mark_Monsory [215976]',
              'server': 'Verba Online',
              'rank_title': 'Президент',
              'balance': 0,
              'warns': 0,
              'warn_limit': 3,
            },
          },
        }
      : {};
  }
}

final _center = {
  'level': {'level': 12, 'title': 'Ветеран', 'xp': 3400, 'level_xp': 3000, 'next_xp': 3800},
  'streak': 9,
  'reward': true,
  'messages': 3,
  'notifications': 2,
  'friend_requests': 1,
  'leader': [
    {'name': 'APEX', 'image': null, 'waiting': 4},
  ],
  'events': [
    {'key': 'family:1', 'title': 'Збір складу перед контрактом', 'where': '[APX] APEX', 'href': '/f/apex/events', 'starts_at': DateTime.now().add(const Duration(hours: 2)).toIso8601String(), 'going': true},
    {'key': 'clan:2', 'title': 'Тренування', 'where': 'Vortex', 'href': '/clans/vortex/events', 'starts_at': DateTime.now().add(const Duration(days: 2)).toIso8601String(), 'going': false},
  ],
  'quests': [
    {'key': 'post', 'title': 'Опублікуйте запис', 'icon': 'pen-line', 'target': 1, 'progress': 1, 'xp': 20, 'done': true, 'claimed': false},
    {'key': 'comment', 'title': 'Залиште 3 коментарі', 'icon': 'message-circle', 'target': 3, 'progress': 1, 'xp': 15, 'done': false, 'claimed': false},
    {'key': 'like', 'title': 'Вподобайте 5 записів', 'icon': 'heart', 'target': 5, 'progress': 5, 'xp': 10, 'done': true, 'claimed': true},
  ],
};

class _PreviewSession extends Session {
  _PreviewSession(super.prefs);

  @override
  Api get api => _hub;

  final _hub = _HubApi();
}

class _Feed extends StatelessWidget {
  const _Feed();

  @override
  Widget build(BuildContext context) {
    return ScreenScroll(children: [
      LobbyHeader(ready: false, busy: false, onToggle: () {}),
      const SizedBox(height: 12),
      Composer(compact: true, onPosted: () {}),
      const SizedBox(height: 12),
      for (final (author, message) in [
        ('GTA RP Family', 'Сьогодні о 19:00 збираємось на сервері. Хто з нами?'),
        ('GameCon', 'На форумі сімей уже можна домовитися про спільне тренування.'),
        ('Vortex Family', 'Шукаємо партнерів для турніру вихідного дня.'),
      ])
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Avatar(name: author, size: 40),
                const SizedBox(width: 10),
                Text(author, style: body(15, weight: FontWeight.w600)),
              ]),
              const SizedBox(height: 8),
              Text(message, style: body(14, color: soft)),
              const SizedBox(height: 10),
            ]),
          ),
        ),
    ]);
  }
}

void main() {
  final out = Platform.environment['GC_SHOTS'];

  setUpAll(() async {
    await loadTestFonts();
  });

  testWidgets('Швидкі кнопки на вузькому екрані з подвійним шрифтом', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = _PreviewSession(await SharedPreferences.getInstance());
    tester.view.physicalSize = const Size(320, 720);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: gameConTheme(),
      home: Scaffold(body: MediaQuery(
        data: const MediaQueryData(size: Size(320, 720), textScaler: TextScaler.linear(2)),
        child: AppScope(
          session: session,
          player: TrackPlayer(),
          child: SingleChildScrollView(child: LobbyShortcuts(layout: session.navigation)),
        ),
      )),
    ));
    await tester.pumpAndSettle();
    final label = find.text('Спільноти');
    expect(tester.widget<Text>(label).maxLines, isNull);
    expect(tester.getSize(label).height, greaterThan(16));
    await tester.ensureVisible(find.text('Більше'));
    await tester.tap(find.text('Більше'));
    await tester.pumpAndSettle();
    expect(find.text('Усі розділи'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  // Сезонні прикраси (Хелловін, Новий рік) у стрічці телефона — темна й світла теми.
  for (final season in [null, 'halloween', 'newyear']) {
    for (final light in [false, true]) {
      final label = season == null ? 'lobby-${light ? 'light' : 'dark'}' : 'season-$season-${light ? 'light' : 'dark'}';
      testWidgets('сезонні прикраси малюються: $label', (tester) async {
        SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
        final prefs = await SharedPreferences.getInstance();
        palette = light ? arcticPalette : neonPalette;
        addTearDown(() => palette = neonPalette);
        final session = _PreviewSession(prefs)
          ..me = {
            'id': 1,
            'name': 'Тоні Старк',
            'first_name': 'Тоні',
            'username': 'tonny',
            'role': 'admin',
            'email': 'tony@example.com',
            'season': season,
            'plugins': {
              'ready_to_play': true,
              'server_tournaments': true,
              'account_switcher': true,
              'game_nights': true,
              'duels': true,
              'nick_generator': true,
            },
          }
          ..unreadChats = 3
          ..unreadNotifications = 2;
        tester.view.physicalSize = const Size(1170, 2532);
        tester.view.devicePixelRatio = 3.0;
        tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
        addTearDown(tester.view.reset);
        addTearDown(() => currentSeason.value = null);
        final router = GoRouter(
          initialLocation: '/feed?preview=1',
          routes: [
            ShellRoute(
              builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
              routes: [
                GoRoute(path: '/feed', builder: (_, _) => const _Feed()),
                GoRoute(
                  path: '/my-center',
                  builder: (_, _) => MyCenterScreen(session: session),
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
        expect(currentSeason.value, season);
        // Картинки прикрас і кажан вантажаться асинхронно — даємо їм декодуватися.
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 400)));
        await tester.pump(const Duration(milliseconds: 100));
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
        await tester.pump(const Duration(milliseconds: 100));
        Future<void> capture(String name) async {
          if (out == null) return;
          await tester.runAsync(() async {
            final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 1);
            final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
            File('$out/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
          });
        }

        await capture(label);
        if (season == null) {
          expect(find.text('Кіно'), findsNothing);
          expect(find.text('Профіль'), findsNothing);
          expect(find.text('Сторінка'), findsNothing);
          expect(find.text('Пограємо?'), findsOneWidget);
          await tester.tap(find.text('Більше'));
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 400));
          await tester.pumpAndSettle();
          expect(find.text('Усі розділи'), findsOneWidget);
          // Сітка на весь список: розділ — один натиск, без груп і прокрутки.
          expect(find.text('Ігровий простір'), findsNothing);
          expect(find.text('Ігровий вечір'), findsOneWidget);
          expect(find.text('Дуелі'), findsOneWidget);
          expect(find.text('Клани'), findsNothing);
          expect(find.text('Музика'), findsOneWidget);
          await capture('$label-more');
          await tester.enterText(find.byType(EditableText).last, 'збере');
          await tester.pumpAndSettle();
          expect(find.text('Збережене'), findsOneWidget);
          expect(find.text('Дуелі'), findsNothing);
          await capture('$label-search');
          await tester.enterText(find.byType(EditableText).last, '');
          await tester.pumpAndSettle();
          expect(matchingSections(session.navigation, ' МЕДІА ').map((i) => i.path), contains('/music'));
          expect(matchingSections(session.navigation, 'ЗБЕРЕ').map((i) => i.path), contains('/saved'));
          expect(session.navigation.items, isNot(contains('/people')));
          await tester.tap(find.byTooltip('Розташування розділів'));
          await tester.pumpAndSettle();
          expect(find.byType(NavEditor), findsOneWidget);
          Navigator.of(tester.element(find.byType(NavEditor))).pop();
          await tester.pumpAndSettle();
          await session.placeSection('/music', NavZone.more);
          await tester.pumpAndSettle();
          expect(find.text('Музика'), findsOneWidget);
          await tester.tap(find.byTooltip('Закрити'));
          await tester.pumpAndSettle();
          expect(find.text('Усі розділи'), findsNothing);
          expect(find.text('Музика'), findsNothing);
          await tester.fling(find.text('Пограємо?'), const Offset(-320, 0), 900);
          await tester.pumpAndSettle();
          expect(find.text('Перейти'), findsOneWidget);
          await tester.tap(find.byTooltip('Меню облікового запису'));
          await tester.pumpAndSettle();
          expect(find.textContaining('Відкрити профіль'), findsOneWidget);
          expect(find.text('Чернетки'), findsNothing);
          expect(find.text('Налаштування'), findsNothing);
          expect(find.text('Звернення до підтримки'), findsOneWidget);
          expect(find.text('Змінити акаунт'), findsOneWidget);
          expect(find.text('Вийти'), findsOneWidget);
          await capture('$label-account');
          await tester.tap(find.text('Змінити акаунт'));
          await tester.pumpAndSettle();
          expect(find.text('Додати акаунт'), findsOneWidget);
          await capture('$label-accounts');
        }
        await tester.pumpWidget(const SizedBox());
      });
    }
  }

  for (final (name, size, ratio) in [('phone', const Size(1170, 2532), 3.0), ('tablet', const Size(2360, 1640), 2.0)]) {
    for (final light in [false, true]) {
      for (final open in name == 'phone' ? [false, true] : [false]) {
        final label = '$name-${light ? 'light' : 'dark'}${open ? '-menu' : ''}';
        testWidgets('оболонка малюється: $label', (tester) async {
          SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
          final prefs = await SharedPreferences.getInstance();
          palette = light ? arcticPalette : neonPalette;
          addTearDown(() => palette = neonPalette);
          final session = _PreviewSession(prefs)
            ..me = {
              'id': 1,
              'name': 'Тоні Старк',
              'first_name': 'Тоні',
              'username': 'tonny',
              'role': 'admin',
              'email': 'tony@example.com',
              'plugins': {
                for (final key in ['tier_lists', 'duels', 'ideas_board', 'game_deals', 'game_backlog', 'nick_generator']) key: true,
              },
            }
            ..unreadChats = 3
            ..unreadNotifications = 2;
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = ratio;
          tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
          addTearDown(tester.view.reset);
          final router = GoRouter(
            initialLocation: '/feed?preview=1',
            routes: [
              ShellRoute(
                builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
                routes: [
                  GoRoute(path: '/feed', builder: (_, _) => const _Feed()),
                  GoRoute(
                    path: '/my-center',
                    builder: (_, _) => MyCenterScreen(session: session),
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
          expect(find.text('Головна'), findsWidgets);
          if (open) {
            expect(find.bySemanticsLabel('Меню'), findsNothing);
            await tester.drag(find.text('Головна').last, const Offset(0, -180));
            await tester.pumpAndSettle();
            expect(find.text('Ще розділи'), findsNothing);
            await tester.tap(find.byTooltip('Меню облікового запису'));
            await tester.pumpAndSettle();
            await tester.tap(find.text('Мій центр'));
            await tester.pumpAndSettle();
            expect(find.text('Рівень 12 · Ветеран'), findsOneWidget);
            expect(find.text('Непрочитані чати'), findsOneWidget);
            expect(find.text('Збір складу перед контрактом'), findsOneWidget);
          }
          // TalkBack: кожне натискання оболонки має назву.
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          Future<void> shot(String name) async {
            if (out == null) return;
            await tester.runAsync(() async {
              final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
              final image = await boundary.toImage(pixelRatio: 1);
              final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
              File('$out/shell-$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
            });
          }

          await shot(label);
          if (open) {
            final list = find.byType(Scrollable).last;
            await tester.scrollUntilVisible(find.text('RP-досьє персонажа'), 200, scrollable: list);
            await tester.scrollUntilVisible(find.text('Про GameCon'), 200, scrollable: list);
            await tester.drag(list, const Offset(0, -400));
            await tester.pumpAndSettle();
            await shot('$label-end');
            await tester.pumpAndSettle();
            await tester.tap(find.text('Про GameCon'));
            await tester.pumpAndSettle();
            expect(find.text('Що нового'), findsOneWidget);
            await shot('$label-about');
            await tester.tap(find.text('Що нового'));
            await tester.pumpAndSettle();
            expect(find.text('Що нового'), findsOneWidget);
          }
          await tester.pumpWidget(const SizedBox());
        });
      }
    }
  }

  testWidgets('розташування розділів у налаштуваннях', (tester) async {
    SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
    final session = Session(await SharedPreferences.getInstance())
      ..me = {
        'id': 1,
        'name': 'Тоні Старк',
        'first_name': 'Тоні',
        'username': 'tonny',
        'plugins': {'server_tournaments': true, 'ready_to_play': true},
      };
    palette = neonPalette;
    addTearDown(() => palette = neonPalette);
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    final router = GoRouter(
      initialLocation: '/settings',
      routes: [
        ShellRoute(
          builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
          routes: [
            GoRoute(
              path: '/settings',
              builder: (_, _) => const SettingsScreen(initialTab: 'appearance'),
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
    await tester.pump(const Duration(milliseconds: 500));
    await tester.ensureVisible(find.text('Розташування розділів'));
    await tester.pump(const Duration(milliseconds: 500));
    expect(tester.getTopLeft(find.text('Розташування розділів')).dy, greaterThan(48));
    expect(find.text('Розташування розділів'), findsOneWidget);
    expect(find.text('Карусель'), findsOneWidget);
    await expectReadable(tester);
    if (out != null) {
      await tester.runAsync(() async {
        final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final image = await boundary.toImage(pixelRatio: 1);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/settings-navigation.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    }

    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('налаштування: тема видно одразу, зберігається панеллю змін', (tester) async {
    SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
    final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny'};
    palette = neonPalette;
    addTearDown(() => palette = neonPalette);
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    final router = GoRouter(initialLocation: '/settings', routes: [
      ShellRoute(
        builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
        routes: [GoRoute(path: '/settings', builder: (_, _) => const SettingsScreen(initialTab: 'appearance'))],
      ),
    ]);
    final key = GlobalKey();
    await tester.pumpWidget(RepaintBoundary(key: key, child: ListenableBuilder(listenable: session, builder: (_, _) => MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router))));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Темна'), findsOneWidget);
    expect(find.text('Скасувати'), findsOneWidget);
    expect(tester.widget<PendingBar>(find.byType(PendingBar)).count, 0);

    await tester.tap(find.text('Світла'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(palette.isLight, isTrue);
    expect(find.text('1 зміна'), findsOneWidget);
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await tester.pump(const Duration(seconds: 6));
    await expectReadable(tester);
    if (out != null) {
      await tester.runAsync(() async {
        final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final image = await boundary.toImage(pixelRatio: 1);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/settings-appearance.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    }

    await tester.tap(find.text('Скасувати'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(palette.isLight, isFalse);
    expect(tester.widget<PendingBar>(find.byType(PendingBar)).count, 0);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('скляні капсули повідомлень показують тип і зникають автоматично', (tester) async {
    SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
    final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny'};
    palette = arcticPalette;
    addTearDown(() => palette = neonPalette);
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final router = GoRouter(initialLocation: '/feed?preview=1', routes: [
      ShellRoute(
        builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
        routes: [GoRoute(path: '/feed', builder: (_, _) => const _Feed())],
      ),
    ]);
    final key = GlobalKey();
    await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
    await tester.pump(const Duration(milliseconds: 300));
    final context = tester.element(find.byType(_Feed));
    toast(context, 'Вигляд збережено.');
    toast(context, Exception('Не вдалося зберегти зміни.'));
    toast(context, 'Нові функції вже доступні.', kind: ToastKind.info);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 1200));
    expect(find.text('Вигляд збережено.'), findsOneWidget);
    expect(find.text('Не вдалося зберегти зміни.'), findsOneWidget);
    await expectReadable(tester);
    if (out != null) {
      await tester.runAsync(() async {
        final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final image = await boundary.toImage(pixelRatio: 1);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/toasts-app.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    }
    // Самі зникають, коли спливе час.
    await tester.pump(const Duration(seconds: 5));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Вигляд збережено.'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('телефон: набирач, мій номер, подарунок і дзвінки', (tester) async {
    SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
    final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny'};
    palette = neonPalette;
    tester.view.physicalSize = directApk ? const Size(1170, 5700) : const Size(1170, 4200);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final friend = {'id': 2, 'name': 'Пеппер Поттс', 'first_name': 'Пеппер', 'username': 'pepper'};
    final data = {
      'phone': {'number': '+555 (05) 777-45-45', 'tier': 'gold', 'kind': 'random'},
      'codes': {'premium': '777', 'random': '555'},
      'chances': {'bronze': 5, 'silver': 1, 'gold': 0.2, 'platinum': 0.05, 'diamond': 0.01},
      'nextRandomAt': null,
      'cooldownDays': 7,
      'privacy': 'friends',
      'visible': true,
      'incoming': [
        {'id': 9, 'kind': 'gift', 'phone': {'number': '+777 (77) 777-77-77', 'tier': 'diamond'}, 'from': friend, 'to': {}},
      ],
      'outgoing': [],
      'gifts': [],
      'friends': [friend],
      'history': [
        {'id': 1, 'direction': 'missed', 'at': '2026-10-18T19:20:00Z', 'seconds': null, 'conversation_id': 4, 'user': friend, 'phone': {'number': '+555 (12) 345-67-89', 'tier': 'regular'}},
        {'id': 2, 'direction': 'out', 'at': '2026-10-18T18:02:00Z', 'seconds': 125, 'conversation_id': 4, 'user': friend, 'phone': null},
      ],
    };
    final router = GoRouter(initialLocation: '/phone', routes: [
      ShellRoute(
        builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
        routes: [GoRoute(path: '/phone', builder: (_, _) => PhoneScreen(dial: '+77705', preview: data))],
      ),
    ]);
    final key = GlobalKey();
    await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Мій номер'), findsOneWidget);
    expect(find.text('Пеппер дарує вам номер'), findsOneWidget);
    expect(find.text('+777 (05)'), findsOneWidget);
    await tester.tap(find.text('1'));
    await tester.pump();
    expect(find.text('+777 (05) 1'), findsOneWidget);
    await tester.pump(const Duration(seconds: 1));
    await expectReadable(tester);
    if (out != null) {
      await tester.runAsync(() async {
        final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final image = await boundary.toImage(pixelRatio: 1);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/phone.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    }
    await tester.pumpWidget(const SizedBox());
  });
}
