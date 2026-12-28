import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/app_icon.dart';
import 'package:gamecon/quick_actions.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/two_factor.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';
import 'support/shots.dart';

class _Api extends Api {
  _Api(super.token);
  final calls = <(String, String, Object?)>[];
  Map<String, dynamic> user = {};

  @override
  Future<Map<String, dynamic>> me() async => user;

  @override
  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body]) async {
    calls.add(('POST', path, body));
    user = {...user, 'two_factor_codes': true};
    return {'recovery_codes': ['aaaa-bbbb']};
  }

  @override
  Future<Map<String, dynamic>> delete(String path, [Map<String, dynamic>? body]) async {
    calls.add(('DELETE', path, body));
    user = {...user, 'two_factor_codes': false};
    return {'ok': true};
  }
}

class _Session extends Session {
  _Session(super.prefs);
  late final fake = _Api(() => token);

  @override
  Api get api => fake;
}

Map<String, dynamic> _me(int id, {List<String> modules = const ['feed', 'messages', 'friends', 'music', 'families', 'party', 'games'], Map<String, bool> plugins = const {'ready_to_play': true, 'air_alerts': true}}) =>
    {'id': id, 'name': 'Марк', 'username': 'mark', 'modules': modules, 'plugins': plugins, 'android_icon': 'mono'};

void main() {
  setUpAll(loadTestFonts);
  final native = <MethodCall>[];
  var icon = 'neon';

  setUp(() {
    native.clear();
    icon = 'neon';
    debugDefaultTargetPlatformOverride = null;
    SharedPreferences.setMockInitialValues({'token': 'token'});
    for (final name in ['gamecon/share', 'gamecon/app']) {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(MethodChannel(name), (call) async {
        native.add(call);
        if (call.method == 'appIcon') return icon;
        if (call.method == 'setAppIcon') {
          icon = '${call.arguments}';
          return true;
        }
        return null;
      });
    }
  });

  Future<_Session> open([Map<String, dynamic>? me]) async => _Session(await SharedPreferences.getInstance())..me = me ?? _me(1);
  List<String> ids(Session s) => [for (final a in QuickActions.list(s)) a.id];

  test('закріплені — перші, далі часті; без повторів, вимкнених розділів і понад чотири', () async {
    final session = await open();
    expect(ids(session), ['shelter', 'alerts', 'ready', 'report']);
    for (var i = 0; i < 5; i++) {
      await QuickActions.opened(session, '/music');
      if (i < 3) await QuickActions.opened(session, '/friends');
      await QuickActions.opened(session, '/games/42');
    }
    expect(ids(session), ['/music', '/friends', 'shelter', 'alerts']);
    await QuickActions.setPins(session, ['camera', '/music', 'camera']);
    expect(ids(session), ['camera', '/music', '/friends', 'shelter']);

    // Режим без музики й плагін тривог вимкнено: їхні дії зникають, а закріплення чекає.
    session.me = _me(1, modules: ['feed', 'messages', 'friends', 'party', 'games'], plugins: const {'ready_to_play': true});
    expect(ids(session), ['camera', '/friends', 'ready', '/messages']);
    expect(QuickActions.pins(session), contains('/music'));
    // Інший акаунт має свої закріплення й звички.
    session.me = _me(2);
    expect(ids(session), ['shelter', 'alerts', 'ready', 'report']);
    session.dispose();
  });

  test('система отримує список лише після змін, а після виходу він порожній', () async {
    final session = await open();
    await QuickActions.again(session);
    await QuickActions.sync(session);
    expect(native.where((c) => c.method == 'quick'), hasLength(1));
    final first = (native.single.arguments as List).first as Map;
    expect([first['id'], first['uri'], (first['icon'] as List).isNotEmpty], ['shelter', 'gamecon://widget/shelter', true]);
    await QuickActions.clear();
    expect(native.last.arguments, isEmpty);
    session.dispose();
  });

  test('ярлик веде лише в доступний розділ', () async {
    final session = await open();
    Uri link(String path) => Uri(scheme: 'gamecon', host: 'widget', path: '/open', queryParameters: {'path': path});
    expect(QuickActions.routeFor(session, link('/music')), '/music');
    for (final bad in ['/clans', '/settings', 'https://example.org', '//example.org', 'camera']) {
      expect(QuickActions.routeFor(session, link(bad)), isNull, reason: bad);
    }
    session.dispose();
  });

  test('значок адміністратора: лише у фоні, без музики; без мережі лишається останній', () async {
    final session = await open();
    expect(await AppIcon.sync(session, AppLifecycleState.resumed), isFalse);
    expect(await AppIcon.sync(session, AppLifecycleState.paused, busy: true), isFalse);
    expect(icon, 'neon');
    expect(await AppIcon.sync(session, AppLifecycleState.paused), isTrue);
    expect(icon, 'mono');
    expect(await AppIcon.sync(session, AppLifecycleState.paused), isFalse, reason: 'той самий удруге не ставимо');
    session.me = null;
    await AppIcon.sync(session, AppLifecycleState.paused);
    session.me = {..._me(1), 'android_icon': 'unknown'};
    await AppIcon.sync(session, AppLifecycleState.paused);
    expect(icon, 'mono');
    session.dispose();
  });

  for (final (name, light, width, scale) in [('dark', false, 393.0, 1.0), ('light', true, 393.0, 1.0), ('big320', false, 320.0, 1.5)]) {
    testWidgets('картка швидких дій і коди 2FA: $name', (tester) async {
      palette = light ? arcticPalette : neonPalette;
      addTearDown(() => palette = neonPalette);
      tester.view.physicalSize = Size(width * 2, 1900);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      final session = await open({..._me(1), 'two_factor': true, 'two_factor_codes': false});
      session.fake.user = session.me!;
      final player = TrackPlayer();
      await tester.pumpWidget(RepaintBoundary(
        key: const ValueKey('shot'),
        child: AppScope(
          session: session,
          player: player,
          child: MaterialApp(
            theme: gameConTheme(),
            builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale), disableAnimations: true), child: child!),
            home: Scaffold(backgroundColor: light ? const Color(0xFFDCE4F0) : const Color(0xFF16233C), body: ListView(padding: const EdgeInsets.all(14), children: const [QuickActionsCard(), SizedBox(height: 12), TwoFactorCard()])),
          ),
        ),
      ));
      await tester.pumpAndSettle();
      await expectReadable(tester);
      await saveShot(tester, 'quick-$name');
      expect(find.text('Показати коди'), findsNothing);
      if (name == 'dark') {
        await tester.tap(find.byTooltip('Закріпити: Звіт'));
        await tester.pumpAndSettle();
        expect(QuickActions.pins(session), ['report']);
        await tester.tap(find.byType(Switch));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), 'password');
        await tester.tap(find.text('Увімкнути'));
        await tester.pumpAndSettle();
        expect(find.text('aaaa-bbbb'), findsOneWidget);
        await tester.tap(find.text('Готово'));
        await tester.pumpAndSettle();
        expect(find.text('Показати коди'), findsOneWidget);
        await tester.tap(find.byType(Switch));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), 'password');
        await tester.tap(find.text('Вимкнути'));
        await tester.pumpAndSettle();
        expect(session.fake.calls.last.$1, 'DELETE');
        expect(find.text('Показати коди'), findsNothing);
        await tester.pump(const Duration(seconds: 6));
      }
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      player.dispose();
      session.dispose();
    });
  }
}
