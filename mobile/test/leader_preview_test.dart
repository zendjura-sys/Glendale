// Панель лідера й меню треку в обох темах; капсула перетікає до вибраного. Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/leader.dart';
import 'package:gamecon/music_ui.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/ui/flat_glass.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

Map<String, dynamic> _user(int id, String name) => {'id': id, 'name': name, 'username': 'user$id', 'avatar_url': null};

Map<String, dynamic> _group(String kind, int id, String name, {bool busy = false}) => {
  'kind': kind, 'id': id, 'name': name, 'image': null, 'href': '/f/x', 'members_href': '/f/x/members', 'members_count': 24, 'waiting': busy ? 3 : 0,
  'requests_total': busy ? 1 : 0,
  'requests': [if (busy) {'user': _user(2, 'Олег'), 'nickname': 'Oleg_Hunter [81020]', 'note': 'Є мікрофон, онлайн 4 години', 'at': '2026-12-23T08:00:00Z', 'answers': []}],
  'queue': [{'key': 'reports', 'count': busy ? 2 : 0, 'href': '/f/x/queue'}],
  'events': [if (busy) {'title': 'Тижневі збори', 'starts_at': '2026-12-29T18:00:00Z', 'href': '/f/x/events'}],
  'away_total': busy ? 1 : 0,
  'away': [if (busy) {'user': _user(3, 'Олена'), 'days': 25}],
  'blocked': <Map<String, dynamic>>[],
  'leadership': null,
};

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(loadTestFonts);

  Future<void> shot(WidgetTester tester, GlobalKey key, String name) async {
    if (out == null) return;
    await tester.runAsync(() async {
      final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
      File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
    });
  }

  for (final light in [false, true]) {
    final theme = light ? 'light' : 'dark';
    Future<GlobalKey> open(WidgetTester tester, Widget child) async {
      palette = light ? arcticPalette : neonPalette;
      addTearDown(() => palette = neonPalette);
      SharedPreferences.setMockInitialValues({});
      tester.view.physicalSize = const Size(393, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final key = GlobalKey();
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Марк', 'role': 'admin'};
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: AppScope(session: session, player: TrackPlayer(), child: Scaffold(body: AmbientBackdrop(child: SizedBox.expand(child: BackdropGroup(child: child)))))),
      ));
      await tester.pumpAndSettle();
      return key;
    }

    testWidgets('капсула перетікає до вибраної групи ($theme)', (tester) async {
      final groups = [_group('family', 1, '[APEX] APEX', busy: true), _group('clan', 2, '[THEONE] TheOne'), _group('community', 3, 'GameCon — Офіційна сторінка')];
      var at = 0;
      final key = await open(tester, StatefulBuilder(builder: (context, setState) => ListView(padding: const EdgeInsets.all(14), children: [
        Segmented(
          scroll: true,
          options: [for (final (i, g) in groups.indexed) SegmentOption('$i', '${g['name']}', leading: Avatar(name: '${g['name']}', size: 24, square: true), count: g['waiting'] == 0 ? null : g['waiting'])],
          selected: '$at',
          onSelect: (id) => setState(() => at = int.parse(id)),
        ),
        const SizedBox(height: 12),
        LeaderDesk(group: groups[at], reload: () async {}),
      ])));
      await shot(tester, key, 'leader-$theme');
      double pill() => tester.widget<AnimatedPositioned>(find.descendant(of: find.byType(Segmented), matching: find.byType(AnimatedPositioned))).left!;
      Rect drawn() => tester.getRect(find.descendant(of: find.descendant(of: find.byType(Segmented), matching: find.byType(AnimatedPositioned)), matching: find.byType(DecoratedBox)));
      expect(pill(), 0);
      final before = drawn();
      await tester.tap(find.text('[THEONE] TheOne').first);
      await tester.pump();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 60));
      expect(drawn().width, isNot(closeTo(before.width, 0.01)), reason: 'капсула в дорозі');
      await tester.pumpAndSettle();
      expect(pill(), greaterThan(0));
      final tab = tester.getRect(find.descendant(of: find.byType(Segmented), matching: find.text('[THEONE] TheOne')));
      expect(drawn().left, lessThan(tab.left));
      expect(drawn().right, greaterThan(tab.right));
      expect(find.text('Усе зроблено, нових справ немає'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await shot(tester, key, 'leader-calm-$theme');
    });

    testWidgets('меню треку коротке ($theme)', (tester) async {
      final key = await open(tester, Builder(builder: (context) => Center(child: TextButton(
        onPressed: () => showTrackMenu(context, {'id': 7, 'source': 'local', 'user_id': 1, 'title': 'Нічний драйв', 'artist': 'Lumen Wave', 'album': 'Нічний драйв', 'favorite': true, 'in_library': true}),
        child: const Text('open'),
      ))));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await shot(tester, key, 'track-$theme');
      await tester.tap(find.text('Ще'));
      await tester.pumpAndSettle();
      expect(find.text('Видалити з сайту'), findsOneWidget);
      await shot(tester, key, 'track-more-$theme');
      await tester.tap(find.text('Назад'));
      await tester.pumpAndSettle();
      expect(find.text('Слухати разом'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
