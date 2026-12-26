// Головна застосунку: одна картка «Сьогодні» замість розсипу дрібних, жодних дублів. Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/app_update.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/feed.dart';
import 'package:gamecon/seasonal.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

Map<String, dynamic> _user(int id, String name) => {'id': id, 'name': name, 'first_name': name.split(' ').first, 'username': 'user$id', 'avatar_url': null};

class _HomeApi extends Api {
  _HomeApi({this.night = false}) : super(() => 'token');
  final bool night;

  @override
  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) async {
    if (path.startsWith('/api/v1/feed?')) {
      return {
        'tab': 'friends', 'night': night,
        'online_friends': [for (final (i, n) in ['Софія Мельник', 'Олег Коваль', 'Юлія Мороз', 'Андрій Лис'].indexed) _user(i + 2, n)],
        'posts': {'data': const [], 'current_page': 1, 'last_page': 1},
      };
    }
    if (path == '/api/v1/me/pulse-widget') {
      return {
        'quests': {'done': 1, 'total': 3}, 'friends_online': 4, 'friend_requests': 2,
        'playing': [{'name': 'Олег Коваль', 'label': 'GTA V'}], 'season': {'level': 4, 'max': 30},
        'leader': [{'name': '[APEX] APEX', 'waiting': 3}],
      };
    }
    if (path == Api.site('/quests')) {
      return {
        'weekly': [{'title': 'Напишіть 10 коментарів', 'progress': 4, 'target': 10, 'claimed': false}],
        'quests': [for (var i = 0; i < 3; i++) {'key': 'q$i', 'title': 'Залиште коментар', 'icon': 'heart', 'target': 3, 'progress': i, 'xp': 10, 'done': i == 0, 'claimed': false}],
      };
    }
    if (path == Api.site('/ready')) {
      return {'mine': null, 'games': const [], 'durations': const [30, 60, 120], 'friends': [{'user': _user(3, 'Олег Коваль'), 'game': {'name': 'GTA V'}, 'until': DateTime.now().add(const Duration(hours: 1)).toIso8601String()}]};
    }
    if (path.startsWith('/api/v1/games')) {
      return {'games': {'data': [for (final n in ['Grand Theft Auto V', 'Portal 2', 'Dota 2']) {'name': n, 'slug': 'x', 'cover': null, 'category_label': 'Пригоди'}]}};
    }
    if (path == Api.site('/music/charts')) {
      return {'charts': {'week': [for (final n in ['Нічна зміна', 'Світанок', 'Місто', 'Дощ']) {'id': n.length, 'title': n, 'artist': 'Kyiv Echo', 'cover_url': null}]}};
    }
    if (path == '/api/v1/stories') {
      return {'groups': [{'user': _user(4, 'Юлія Мороз'), 'all_seen': false, 'stories': const []}], 'reactions': const []};
    }
    return {};
  }
}

class _HomeSession extends Session {
  _HomeSession(super.prefs, this.home);
  final Api home;

  @override
  Api get api => home;
}

/// Пістряві шпалери: на них видно, чи скло справді матове.
class _Wallpaper extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..shader = ui.Gradient.linear(Offset.zero, Offset(size.width, size.height), const [Color(0xFF12304F), Color(0xFF35205C), Color(0xFF0B4A52)], const [0, .5, 1]));
    const colors = [Color(0xFF2F7DE0), Color(0xFFB4507E), Color(0xFF2FA58D), Color(0xFFC58A3D)];
    for (var i = 0; i < 40; i++) {
      canvas.drawCircle(Offset((i * 137) % size.width, i * size.height / 40), 14.0 + (i * 29) % 46, Paint()..color = colors[i % 4]);
    }
  }

  @override
  bool shouldRepaint(_) => false;
}

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  const plain = GlassStyle();
  for (final (name, light, night, width, scale, glass) in [
    ('dark', false, false, 393.0, 1.0, plain),
    ('light', true, false, 393.0, 1.0, plain),
    ('night360', false, true, 360.0, 1.0, plain),
    ('big320', false, false, 320.0, 1.5, plain),
    ('flat-dark', false, false, 393.0, 1.0, const GlassStyle(look: GlassLook.flat)),
    ('flat-light', true, false, 393.0, 1.0, const GlassStyle(look: GlassLook.flat)),
    ('panels-dark', false, false, 393.0, 1.0, const GlassStyle(look: GlassLook.panels)),
    ('panels-light', true, false, 393.0, 1.0, const GlassStyle(look: GlassLook.panels)),
    ('clear-light', true, false, 393.0, 1.0, const GlassStyle(density: 0)),
    ('solid-light', true, false, 393.0, 1.0, const GlassStyle(density: 100)),
  ]) {
    testWidgets('головна: $name', (tester) async {
      palette = light ? arcticPalette : neonPalette;
      GlassStyle.current = glass;
      addTearDown(() => GlassStyle.current = const GlassStyle());
      addTearDown(() => palette = neonPalette);
      SharedPreferences.setMockInitialValues({'token': 'token'});
      tester.view.physicalSize = Size(width * 2, 4800);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      final prefs = await SharedPreferences.getInstance();
      final session = _HomeSession(prefs, _HomeApi(night: night))
        ..me = {'id': 1, 'name': 'Марк Шевченко', 'first_name': 'Марк', 'username': 'mark', 'streak': {'days': 9}, 'modules': null};
      // Нова версія: із сайту — з переліком змін, із Google Play — без файлу.
      if (light || scale > 1) {
        AppUpdate.found.value = const AppUpdate(version: '1.2612.11.10', url: 'https://gamecon.online/x.apk', size: 96 << 20, changes: ['GameCon у меню «Поділитися» телефона', 'Віджет музики на головному екрані', 'Сповіщення складаються в групи']);
        addTearDown(() => AppUpdate.found.value = null);
      }
      final key = GlobalKey();
      final router = GoRouter(routes: [GoRoute(path: '/', builder: (_, _) => const Scaffold(backgroundColor: Colors.transparent, body: FeedScreen()))]);
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: AppScope(
          session: session,
          player: TrackPlayer(),
          child: MaterialApp.router(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            routerConfig: router,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale), disableAnimations: true),
              child: Stack(children: [
                // Затемнення — як у UserBackdrop для строкатого фото.
                Positioned.fill(child: ColorFiltered(colorFilter: light ? FrostedGlassTheme.wallpaperLight : FrostedGlassTheme.wallpaperDark, child: CustomPaint(painter: _Wallpaper()))),
                Positioned.fill(child: ColoredBox(color: light ? const Color(0xA6FFFFFF) : const Color(0x24000000))),
                const Positioned.fill(child: SeasonBackdrop(season: 'newyear')),
                Positioned.fill(child: child!),
              ]),
            ),
          ),
        ),
      ));
      for (var i = 0; i < 8; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60)));
        await tester.pump(const Duration(milliseconds: 200));
      }
      expect(tester.takeException(), isNull);
      await expectReadable(tester);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }
      // Одна картка «Сьогодні» без повторів: завдання й друзі онлайн згадані рівно раз.
      expect(find.text('Сьогодні'), findsOneWidget);
      expect(find.text('Завдання дня'), findsOneWidget);
      expect(find.text('Друзі онлайн'), findsNothing);
      expect(find.text('Зараз онлайн'), findsOneWidget);
      await tester.tap(find.text('Завдання дня'));
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('Сезонний пропуск'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 2));
    });
  }
}
