import 'package:gamecon/people.dart';
import 'package:gamecon/settings.dart';
import 'package:gamecon/widgets.dart' show NetImage, ScreenScroll;
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/services.dart';
import 'package:gamecon/backgrounds.dart';

// Превʼю нового скла (макети застосунку): шапка, заголовок з «назад», чипи, картки, док.
// Знімки лише локально: GC_SHOTS=dir flutter test test/glass_design_preview_test.dart
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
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
  const skin = 'https://example.org/profile-skin.webp';
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    if (out != null) await loadTestFonts();
  });

  for (final (screen, light) in [
    ('glass', false),
    ('glass', true),
    ('profile', false),
    ('profile', true),
    ('family', false),
    ('family', true),
  ]) {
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
          if (screen == 'profile') {
            final image = await tester.runAsync(() async {
              final bytes = await rootBundle.load('assets/family_sections/listen.webp');
              final codec = await ui.instantiateImageCodec(bytes.buffer.asUint8List());
              final frame = await codec.getNextFrame();
              codec.dispose();
              return frame.image;
            });
            const provider = CachedNetworkImageProvider(skin);
            // The wallpaper uses the original image. NetImage requests the cover at the card width.
            final logicalWidth = tester.view.physicalSize.width / tester.view.devicePixelRatio - 28;
            final cover = ResizeImage.resizeIfNeeded(NetImage.decodeWidth(logicalWidth, 0, tester.view.devicePixelRatio), null, provider);
            for (final key in [provider, await cover.obtainKey(ImageConfiguration.empty)]) {
              PaintingBinding.instance.imageCache.putIfAbsent(
                key,
                () => OneFrameImageStreamCompleter(Future.value(ImageInfo(image: image!.clone()))),
              );
            }
            image!.dispose();
            await session.setLocalWallpaper(1, 'assets/brand/lobby.webp');
          }
          final router = GoRouter(
            initialLocation: '/$screen',
            routes: [
              ShellRoute(
                builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
                routes: [
                  GoRoute(path: '/profile/edit', builder: (_, _) => const SettingsScreen.editProfile()),
                  GoRoute(path: '/settings', builder: (_, state) => SettingsScreen(initialTab: state.uri.queryParameters['tab'])),
                  GoRoute(path: '/away', builder: (_, _) => const ScreenScroll(belowHeader: true, children: [BackgroundPicker()])),
                  GoRoute(
                    path: '/$screen',
                    builder: (_, _) => switch (screen) {
                      'family' => const FamilyScreen(slug: 'LS'),
                      'profile' => const ProfileScreen(),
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
            final cover = find.byTooltip('Меню профілю');
            expect(tester.getCenter(play).dy, lessThan(tester.getCenter(cover).dy));
            expect(tester.getCenter(play).dx, tester.getCenter(cover).dx);
            final pass = find.byTooltip('Сезонний пропуск');
            final card = find.byTooltip('Game Card');
            expect(tester.getCenter(pass).dy, greaterThan(tester.getCenter(cover).dy));
            expect(tester.getCenter(card).dy, greaterThan(tester.getCenter(pass).dy));
            expect(tester.getCenter(card).dx, tester.getCenter(cover).dx);
            expect(find.text('Редагувати профіль'), findsNothing);
          } else {
            expect(find.text('Усі сім’ї'), findsOneWidget);
            expect(find.text('Відкрити форум'), findsOneWidget);
            expect(find.text('Активні сім’ї'), findsOneWidget);
            expect(find.text('Гравці'), findsOneWidget);
            expect(find.text('647'), findsOneWidget);
            expect(find.text('Black Family'), findsOneWidget);
          }
          Future<void> capture(String name) async {
            if (out == null) return;
            await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 450)));
            await tester.pump(const Duration(milliseconds: 250));
            await tester.runAsync(() async {
              final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
              final image = await boundary.toImage(pixelRatio: 1);
              final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
              File('$out/$name-${light ? 'light' : 'dark'}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
            });
          }
          await capture(screen);
          if (screen == 'profile') {
            const profileKey = ValueKey('profile-wallpaper');
            expect(find.byKey(profileKey), findsOneWidget);
            final coverBottom = tester.getBottomLeft(find.byKey(const ValueKey('profile-cover-fade'))).dy;
            final onlineTop = tester.getTopLeft(find.text('онлайн').first).dy;
            expect(coverBottom - onlineTop, inInclusiveRange(54, 68));
            expect(tester.getSize(find.byKey(profileKey)), const Size(390, 844));
            expect(session.skinFor('/profile'), skin);
            expect(session.skinFor('/u/someone'), isNull);
            await tester.tap(find.byTooltip('Меню профілю'));
            await tester.pump();
            await tester.pump(const Duration(milliseconds: 500));
            expect(find.text('Налаштування'), findsOneWidget);
            expect(find.text('Скін профілю'), findsNothing);
            expect(find.text('Редагувати профіль'), findsOneWidget);
            await capture('profile-menu');
            await tester.tap(find.text(light ? 'Редагувати профіль' : 'Налаштування'));
            await tester.pump();
            await tester.pump(const Duration(milliseconds: 500));
            await tester.pump(const Duration(milliseconds: 500));
            expect(find.byType(SettingsScreen), findsOneWidget);
            expect(router.state.uri.path, light ? '/profile/edit' : '/settings');
            expect(find.text('Основне'), light ? findsOneWidget : findsNothing);
            expect(find.text('Моя сторінка'), light ? findsNothing : findsOneWidget);
            expect(find.byKey(profileKey), findsNothing);
            await capture(light ? 'profile-edit' : 'profile-settings');
            router.pop();
            await tester.pump();
            await tester.pump(const Duration(milliseconds: 500));
            router.go('/away');
            await tester.pump();
            await tester.pump(const Duration(seconds: 1));
            expect(find.byType(UserBackdrop), findsOneWidget);
            expect(find.byKey(profileKey), findsNothing);
            expect(find.byKey(const ValueKey('personal-wallpaper')), findsOneWidget);
            expect(session.localWallpaper, 'assets/brand/lobby.webp');
            expect(find.byTooltip('Прибрати фото'), findsOneWidget);
            await capture('wallpaper');
            final other = Session(prefs)..me = {'id': 2};
            expect(other.localWallpaper, isNull);
            other.dispose();
          }
          await tester.pumpWidget(const SizedBox());
          router.dispose();
        },
        () => MockClient(
          (request) async => http.Response(
            jsonEncode(
              request.url.path.endsWith('/families')
                  ? {
                      'stats': {'families': 42, 'recruiting': 18, 'players': 647},
                      'families': {
                        'data': [
                          for (final (name, tag, count) in [
                            ('Black Family', 'BL', 312),
                            ('Los Santos Family', 'LS', 184),
                            ('Vortex Family', 'VX', 267),
                          ])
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
                        {'display': 'Kira', 'rank_title': 'Лідер', 'nickname': 'Kira', 'username': 'kira', 'rank': 10},
                        {'display': 'MaxPower', 'rank_title': 'Заступник', 'nickname': 'MaxPower', 'username': 'max', 'rank': 9},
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
                        'skin_image': skin,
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
