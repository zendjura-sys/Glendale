import 'package:gamecon/lobby.dart';
import 'package:gamecon/posts.dart';
// Знімки оболонки (шапка, острів, бічне меню) для перевірки вигляду (лише локально: GC_SHOTS=dir).
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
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
    if (out == null) return;
    await loadTestFonts();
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
        final session = Session(prefs)
          ..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'admin', 'email': 'tony@example.com', 'season': season, 'plugins': {'ready_to_play': true, 'server_tournaments': true, 'account_switcher': true}}
          ..unreadChats = 3
          ..unreadNotifications = 2;
        tester.view.physicalSize = const Size(1170, 2532);
        tester.view.devicePixelRatio = 3.0;
        tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
        addTearDown(tester.view.reset);
        addTearDown(() => currentSeason.value = null);
        final router = GoRouter(initialLocation: '/feed?preview=1', routes: [
          ShellRoute(
            builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
            routes: [GoRoute(path: '/feed', builder: (_, _) => const _Feed())],
          ),
        ]);
        final key = GlobalKey();
        await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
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
          expect(find.text('Згорнути'), findsOneWidget);
          expect(find.text('Збережене'), findsOneWidget);
          expect(find.text('Клани'), findsNothing);
          expect(find.text('Музика'), findsOneWidget);
          expect(tester.getTopLeft(find.text('Пошук у GameCon')).dy, greaterThan(tester.getTopLeft(find.text('Збережене')).dy));
          await capture('$label-more');
          await tester.tap(find.text('Згорнути'));
          await tester.pumpAndSettle();
          await tester.fling(find.text('Пограємо?'), const Offset(-320, 0), 900);
          await tester.pumpAndSettle();
          expect(find.text('Перейти'), findsOneWidget);
          await tester.tap(find.byTooltip('Меню облікового запису'));
          await tester.pumpAndSettle();
          expect(find.text('Відкрити профіль'), findsOneWidget);
          expect(find.text('Чернетки'), findsNothing);
          expect(find.text('Налаштування'), findsNothing);
          expect(find.text('Звернення до підтримки'), findsOneWidget);
          expect(find.text('Змінити акаунт'), findsOneWidget);
          expect(find.text('Вийти'), findsOneWidget);
          await capture('$label-account');
          await tester.tap(find.text('Змінити акаунт'));
          await tester.pumpAndSettle();
          expect(find.text('Додати акаунт'), findsOneWidget);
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
          final session = Session(prefs)
            ..me = {
              'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'admin', 'email': 'tony@example.com',
              'plugins': {for (final key in ['tier_lists', 'duels', 'ideas_board', 'game_deals', 'game_backlog', 'nick_generator']) key: true},
            }
            ..unreadChats = 3
            ..unreadNotifications = 2;
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = ratio;
          tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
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
          expect(find.text('Головна'), findsWidgets);
          if (open) {
            await tester.tap(find.bySemanticsLabel('Меню'));
            await tester.pumpAndSettle(const Duration(milliseconds: 100));
            // Меню Bento Hub: ігровий хаб, медіа, «Ще розділи» й «Про GameCon».
            expect(find.text('Ще розділи'), findsOneWidget);
            expect(find.text('Система'), findsNothing);
            expect(find.text('Про GameCon'), findsOneWidget);
          }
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
            // Друга половина меню — прокрутка вниз.
            final menu = tester.state<ScrollableState>(find.ancestor(of: find.text('Ще розділи'), matching: find.byType(Scrollable)).first);
            menu.position.jumpTo(menu.position.maxScrollExtent);
            await tester.pumpAndSettle(const Duration(milliseconds: 100));
            await shot('$label-more');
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
              builder: (_, _) => const SettingsScreen(initialTab: 'app'),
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
    await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Неоновий синій'), findsOneWidget);
    expect(find.text('Скасувати'), findsOneWidget);
    expect(tester.widget<PendingBar>(find.byType(PendingBar)).count, 0);

    await tester.tap(find.text('Крижана Арктика'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(palette.isLight, isTrue);
    expect(find.text('1 зміна'), findsOneWidget);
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
    tester.view.physicalSize = const Size(1170, 4200);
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
