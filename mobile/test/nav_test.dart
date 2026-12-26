import 'package:material_ui/material_ui.dart';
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
      ..me = {
        'nav_tabs': ['profile', 'feed', 'messages', 'friends'],
      };
    expect(session.navTabs, ['/feed', '/messages', '/friends', '/events']);
    session.me = {
      'nav_tabs': ['profile', 'music', 'cinema', 'messages'],
    };
    expect(session.navTabs, ['/music', '/messages']);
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
    final session = Session(await SharedPreferences.getInstance())
      ..me = {
        'id': 7,
        'nav_tabs': ['music', 'cinema', 'nope'],
      };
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
    await tester.pumpWidget(
      MaterialApp(
        home: AppScope(
          session: session,
          player: TrackPlayer(),
          child: const Scaffold(body: SingleChildScrollView(child: NavEditor())),
        ),
      ),
    );

    await tester.tap(find.byTooltip('Перемістити: Головна'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Більше').last);
    await tester.pumpAndSettle();
    expect(session.navTabs, ['/messages', '/friends', '/events']);
    expect(session.navigation.zones[NavZone.more], contains('/feed'));
    await tester.tap(find.text('Швидкі кнопки'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byTooltip('Перемістити: Музика'));
    await tester.tap(find.byTooltip('Перемістити: Музика'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Нижня панель').last);
    await tester.pumpAndSettle();
    expect(session.navTabs, ['/messages', '/friends', '/events', '/music']);
  });

  test('один розділ в одному місці, вибір окремий для кожного акаунта', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final session = Session(prefs)
      ..me = {
        'id': 42,
        'android_carousel': ['music', 'games', 'music', 'cinema'],
      };
    void unique(NavZone location) {
      final layout = session.navigation;
      expect(layout.zones[location], contains('/music'));
      final all = layout.zones.values.expand((zone) => zone).toList();
      expect(all.toSet(), hasLength(all.length));
      expect(all, isNot(contains('/cinema')));
      expect(all, isNot(contains('/profile')));
    }

    unique(NavZone.carousel);
    await session.placeSection('/music', NavZone.more);
    unique(NavZone.more);
    final displaced = session.navigation.zones[NavZone.quick]!.last;
    await session.placeSection('/music', NavZone.quick);
    expect(session.navigation.zones[NavZone.more], contains(displaced));
    unique(NavZone.quick);
    session.me = {
      'id': 43,
      'android_carousel': ['music'],
    };
    unique(NavZone.carousel);
    session.me = {
      'id': 42,
      'android_carousel': ['music'],
    };
    unique(NavZone.quick);
    await session.placeSection('/music', NavZone.carousel);
    unique(NavZone.carousel);
    session.me = {'id': 42, 'android_carousel': []};
    expect(session.navigation.zones[NavZone.carousel], isEmpty);
    session.me = {
      'id': 42,
      'android_carousel': ['music'],
      'nav_tabs': ['music'],
    };
    unique(NavZone.dock);
  });
}
