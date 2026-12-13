import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/nav_items.dart';
import 'package:gamecon/settings.dart';
import 'package:gamecon/state.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('чистить список розділів панелі', () {
    expect(cleanNav(['/music', '/music', '/nope', '/feed', '/cinema', '/photos', '/families']), ['/music', '/feed', '/photos', '/families']);
  });

  test('старі вкладки не повертають профіль чи кіно в док', () async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())
      ..me = {'nav_tabs':['profile','feed','messages','friends']};
    expect(session.navTabs, ['/feed','/messages','/friends','/events']);
    session.me = {'nav_tabs':['profile','music','cinema','messages']};
    expect(session.navTabs, ['/music','/messages']);
  });

  test('підсвічує потрібний розділ або «Меню»', () {
    const tabs = ['/music', '/profile', '/messages'];
    expect(navIndexFor(tabs, '/music/playlists/3'), 0);
    expect(navIndexFor(tabs, '/u/tonny', username: 'tonny'), 1);
    expect(navIndexFor(tabs, '/messages/12'), 2);
    expect(navIndexFor(tabs, '/musician'), isNull);
    expect(navIndexFor(tabs, '/feed'), isNull);
  });

  test('панель береться з акаунта, як на сайті', () async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())..me = {'id': 7, 'nav_tabs': ['music', 'cinema', 'nope']};
    expect(session.navTabs, ['/music']);
    session.me = {'id': 8, 'nav_tabs': <String>[]};
    expect(session.navTabs, defaultNav);
  });

  test('без профілю вибір живе локально', () async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    expect(session.navTabs, defaultNav);
    await session.setNavTabs(['/music', '/cinema']);
    expect(session.navTabs, ['/music']);
    await session.setNavTabs(defaultNav);
    expect(session.prefs.getStringList('nav.tabs.0'), isNull);
  });

  testWidgets('прибраний розділ переходить у меню, доданий — у панель', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    await tester.pumpWidget(MaterialApp(
      home: AppScope(
        session: session,
        player: TrackPlayer(),
        child: const Scaffold(body: SingleChildScrollView(child: NavEditor())),
      ),
    ));

    await tester.tap(find.byTooltip('Прибрати в меню').first);
    await tester.pumpAndSettle();
    expect(session.navTabs, ['/messages', '/friends', '/events']);
    expect(find.widgetWithText(GestureDetector, 'Головна'), findsWidgets);

    await tester.tap(find.text('Музика'));
    await tester.pumpAndSettle();
    expect(session.navTabs, ['/messages', '/friends', '/events', '/music']);
  });
}
