import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/main.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/web_links.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('посилання сайту → шлях', () {
    expect(siteLinkPath(Uri.parse('https://gamecon.online/u/tonny')), '/u/tonny');
    expect(siteLinkPath(Uri.parse('https://www.gamecon.online/posts/5?comment=7')), '/posts/5?comment=7');
    expect(siteLinkPath(Uri.parse('https://gamecon.online')), '/');
    expect(siteLinkPath(Uri.parse('https://example.com/u/tonny')), isNull);
    expect(siteLinkPath(Uri.parse('gamecon://auth?code=1')), isNull);
  });

  test('екран є в застосунку — відкриваємо тут, немає — у браузері', () {
    Widget page(_, _) => const SizedBox();
    final router = GoRouter(routes: [
      GoRoute(path: '/feed', builder: page),
      GoRoute(path: '/u/:username', builder: page),
      GoRoute(path: '/families', builder: page, routes: [GoRoute(path: ':slug', builder: page)]),
      GoRoute(path: '/bots/:client/install', builder: page),
    ]);
    addTearDown(router.dispose);
    expect(appRouteForSiteLink(router, Uri.parse('https://gamecon.online/u/tonny')), '/u/tonny');
    expect(appRouteForSiteLink(router, Uri.parse('https://gamecon.online/families/corleone')), '/families/corleone');
    expect(appRouteForSiteLink(router, Uri.parse('https://gamecon.online/bots/abc/install?permissions=8')), '/bots/abc/install?permissions=8');
    expect(appRouteForSiteLink(router, Uri.parse('https://gamecon.online/admin/users')), isNull);
    expect(appRouteForSiteLink(router, Uri.parse('https://example.com/u/tonny')), isNull);
  });

  test('застосунок приймає посилання сайту (раніше відкидав, навіть запрошення бота)', () async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    session.takeLink(Uri.parse('https://example.com/x'));
    expect(session.handoff, isNull);
    session.takeLink(Uri.parse('https://gamecon.online/bots/abc/install'));
    expect(session.handoff?.path, '/bots/abc/install');
  });

  test('справжній роутер застосунку знаходить екрани для посилань сайту', () async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    final router = buildRouter(session: session, player: TrackPlayer()..session = session, initialLocation: '/feed');
    addTearDown(router.dispose);
    final found = <String, bool>{};
    for (final path in ['/u/tonny', '/posts/5', '/messages/12', '/families/corleone', '/clans/7', '/communities/fans',
        '/events/3', '/discussions', '/games/gta-5', '/servers/1', '/music', '/streams/live', '/party', '/invite', '/bots/abc/install']) {
      found[path] = appRouteForSiteLink(router, Uri.parse('https://gamecon.online$path')) != null;
    }
    // ignore: avoid_print
    print('посилання → екрани: $found');
    for (final path in ['/u/tonny', '/posts/5', '/messages/12', '/families/corleone', '/bots/abc/install']) {
      expect(found[path], isTrue, reason: path);
    }
    expect(appRouteForSiteLink(router, Uri.parse('https://gamecon.online/admin/users')), isNull);
    expect(appRouteForSiteLink(router, Uri.parse('https://gamecon.online/t/gta')), '/t/gta');
    expect(appRouteForSiteLink(router, Uri.parse('https://gamecon.online/t/42')), isNull, reason: 'турнір — на сайті');
  });
}
