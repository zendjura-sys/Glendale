import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/game_overlay.dart';
import 'package:gamecon/overlay/overlay_controller.dart';
import 'package:gamecon/overlay/overlay_layout.dart';
import 'package:gamecon/overlay/overlay_views.dart';
import 'package:gamecon/overlay/overlay_window.dart';
import 'package:gamecon/theme_controller.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// Вікно без Android: запам'ятовує, що з ним робили.
class FakeWindow extends OverlayWindow {
  void Function(String, Size?)? listener;
  final sent = StreamController<dynamic>.broadcast();
  Rect rect = Rect.zero;
  bool shown = false, closed = false, keyboard = false, drag = false, allowed = true;
  String? game = 'Гра';
  Offset at = Offset.zero;
  String? opened;
  int places = 0;

  @override
  void listen(void Function(String event, Size? screen)? l) => listener = l;
  @override
  Stream<dynamic> get messages => sent.stream;
  @override
  Future<Size?> screen() async => const Size(360, 720);
  @override
  Future<void> place(Rect r, {required bool drag, required bool keyboard}) async {
    places++;
    rect = r;
    at = r.topLeft;
    this.drag = drag;
    this.keyboard = keyboard;
  }

  @override
  Future<Offset> position() async => at;
  @override
  Future<void> visible(bool on) async => shown = on;
  @override
  Future<void> close() async => closed = true;
  @override
  Future<({bool allowed, bool own, String? game})> foreground() async => (allowed: allowed, own: false, game: game);
  @override
  Future<bool> open(String url) async {
    opened = url;
    return true;
  }
}

const portrait = Size(360, 720), landscape = Size(800, 360);

void main() {
  late FakeWindow window;
  late OverlayController c;
  List<Map<String, dynamic>> ringing = [];

  Future<void> setup({String mode = 'games', bool streamer = false, String? token = 't'}) async {
    ringing = [];
    SharedPreferences.setMockInitialValues({
      'token': ?token,
      GameOverlay.modeKey: mode,
      'streamer.active': streamer,
      OverlayController.leftKey: false,
      OverlayController.atKey: .3,
    });
    window = FakeWindow();
    c = OverlayController(
      window: window,
      watchEvery: const Duration(days: 1),
      buildApp: (_) async => throw const SocketException('немає мережі'),
      client: MockClient((req) async {
        final body = switch (req.url.path) {
          '/api/v1/me/pulse-widget' => {'messages': 3, 'notifications': 2, 'friends_online': 4},
          '/api/v1/calls/incoming' => {'calls': ringing},
          _ => <String, dynamic>{},
        };
        return http.Response.bytes(utf8.encode(jsonEncode(body)), 200);
      }),
    )..attach();
  }

  tearDown(() => c.dispose());

  test('у режимі «лише в іграх» крапля з’являється з грою і ховається після двох перевірок без неї', () async {
    await setup();
    window.game = null;
    await c.start(portrait);
    expect((c.phase, window.shown), (OverlayPhase.hidden, false));

    window.game = 'Гра';
    await c.watch();
    expect((c.phase, window.shown, window.drag, window.keyboard), (OverlayPhase.bubble, true, true, false));
    expect(window.rect.width, closeTo(OverlayLayout.bubble, .001));
    expect(window.rect.right, portrait.width);

    window.game = null;
    await c.watch();
    expect(c.phase, OverlayPhase.bubble);
    await c.watch();
    expect((c.phase, window.shown), (OverlayPhase.hidden, false));
  });

  test('без доступу до використання чи без входу служба не лишається', () async {
    await setup();
    window.allowed = false;
    await c.start(portrait);
    expect((window.closed, c.running), (true, false));
    c.dispose();

    await setup(token: null);
    await c.start(portrait);
    expect((window.closed, c.running), (true, false));
  });

  test('панель: у портреті весь екран, у широкій грі — збоку; після повороту й згортання крапля на місці', () async {
    await setup(mode: 'background');
    await c.start(portrait);
    // Людина відтягнула краплю до лівого краю.
    window.at = const Offset(4, 500);
    await c.openPanel();
    expect((c.left, window.rect, window.keyboard), (true, const Rect.fromLTWH(0, 0, -1, -1), true));

    window.listener!('screen', landscape);
    await Future<void>.delayed(const Duration(milliseconds: 260));
    expect(window.rect, const Rect.fromLTWH(0, 0, 440, -1));

    await c.collapse();
    expect((window.rect.left, window.keyboard), (0.0, false));
    expect(window.rect.bottom, lessThanOrEqualTo(landscape.height));
    expect(window.rect.top / (landscape.height - OverlayLayout.bubble), closeTo(500 / (portrait.height - OverlayLayout.bubble), .01));
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool(OverlayController.leftKey), isTrue);
  });

  test('швидкі подвійні натиски не ламають вікно, а вибір файлів ховає й повертає панель', () async {
    await setup(mode: 'background');
    await c.start(portrait);
    await Future.wait([c.openPanel(), c.collapse(), c.openPanel(), c.collapse()]);
    expect((c.phase, c.settling, window.rect.width), (OverlayPhase.bubble, false, OverlayLayout.bubble));

    await c.openPanel();
    await c.beforePick();
    expect((c.phase, window.shown), (OverlayPhase.picking, false));
    await c.afterPick();
    expect((c.phase, window.shown), (OverlayPhase.panel, true));
  });

  test('дзвінок показує картку, а не панель на весь екран; згас — знову крапля', () async {
    await setup(mode: 'background');
    await c.start(portrait);
    await pumpEventQueue();
    ringing = [
      {
        'id': 7,
        'conversation_id': 1,
        'caller': {'name': 'Марк'},
      },
    ];
    await c.pollCalls();
    expect((c.phase, window.rect.height.round(), c.callTitle(ringing.first)), (OverlayPhase.ring, 84, 'Марк'));
    ringing = [];
    await c.pollCalls();
    expect(c.phase, OverlayPhase.bubble);
  });

  test('прибрали вікно — жодних запитів і таймерів; повернулися в GameCon — оверлей зникає', () async {
    await setup(mode: 'background');
    await c.start(portrait);
    window.listener!('closed', null);
    expect((c.running, c.phase), (false, OverlayPhase.hidden));

    await c.start(portrait);
    window.sent.add({'in_app': true});
    await pumpEventQueue();
    expect((window.closed, c.running), (true, false));
  });

  test('режим стримера: ні чисел на краплі, ні імені того, хто дзвонить', () async {
    await setup(mode: 'background', streamer: true);
    await c.start(portrait);
    await c.refresh();
    expect((c.count('messages'), c.unread), (3, 0));
    expect(c.callTitle({'title': 'Марк'}), 'Дзвінок');
  });

  // ───────────── Знімки: GC_SHOTS=тека flutter test test/overlay_test.dart ─────────────

  Future<void> shot(WidgetTester tester, String name, Size size, {double scale = 1, bool light = false, required Future<void> Function() act}) async {
    await tester.runAsync(loadShotFonts);
    tester.view
      ..physicalSize = size * 2
      ..devicePixelRatio = 2;
    tester.platformDispatcher.textScaleFactorTestValue = scale;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    ThemeController.instance.setPref(light ? 'light' : 'dark', save: false);
    await tester.pumpWidget(
      RepaintBoundary(
        key: const ValueKey('shot'),
        child: GameOverlayApp(buildApp: c.buildApp, controller: c),
      ),
    );
    await act();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump(const Duration(milliseconds: 300));
    expect(tester.takeException(), isNull);
    await saveShot(tester, name);
  }

  testWidgets('крапля, картка дзвінка й панель малюються без переповнень', (tester) async {
    await setup(mode: 'background');
    await shot(
      tester,
      'overlay-bubble',
      const Size(68, 68),
      act: () async {
        await c.start(portrait);
        await c.refresh();
      },
    );
    expect(find.byType(OverlayBubble), findsOneWidget);
    expect(find.text('5'), findsOneWidget);

    ringing = [
      {
        'id': 7,
        'conversation_id': 1,
        'caller': {'name': 'Олександра Вишневецька'},
      },
    ];
    await shot(tester, 'overlay-ring', const Size(340, 134), scale: 2, act: c.pollCalls);
    expect(find.byType(OverlayCallCard), findsOneWidget);
    ringing = [];
    await c.pollCalls();
    c.stop();
    await tester.pumpWidget(const SizedBox());
  });

  for (final (name, size, light, scale) in [
    ('portrait-dark', portrait, false, 1.0),
    ('portrait-light', portrait, true, 1.0),
    ('landscape', const Size(440, 336), false, 1.0),
    ('big-font', portrait, false, 1.8),
  ]) {
    testWidgets('панель: $name', (tester) async {
      await setup(mode: 'background');
      final router = GoRouter(
        initialLocation: '/feed',
        routes: [
          GoRoute(
            path: '/feed',
            builder: (_, _) => const Scaffold(
              backgroundColor: Colors.transparent,
              body: Center(child: Text('Стрічка')),
            ),
          ),
          GoRoute(
            path: '/messages',
            builder: (_, _) => const Scaffold(
              backgroundColor: Colors.transparent,
              body: Center(child: Text('Чати')),
            ),
          ),
        ],
      );
      addTearDown(router.dispose);
      await shot(
        tester,
        'overlay-$name',
        size,
        light: light,
        scale: scale,
        act: () async {
          await c.start(size.width == 440 ? landscape : portrait);
          await c.openPanel();
          await c.refresh();
        },
      );
      expect(find.text('Спробувати ще раз'), findsOneWidget);
      // «Назад» телефона згортає панель у краплю.
      await tester.sendKeyEvent(LogicalKeyboardKey.goBack, physicalKey: PhysicalKeyboardKey.escape);
      await tester.pump(const Duration(milliseconds: 100));
      expect(c.phase, OverlayPhase.bubble);
      c.stop();
      await tester.pumpWidget(const SizedBox());
    });
  }

  testWidgets('режим стримера: панель спершу питає', (tester) async {
    await setup(mode: 'background', streamer: true);
    await shot(
      tester,
      'overlay-streamer',
      portrait,
      act: () async {
        await c.start(portrait);
        await c.openPanel();
      },
    );
    expect(find.text('Показати все одно'), findsOneWidget);
    c.stop();
    await tester.pumpWidget(const SizedBox());
  });
}
