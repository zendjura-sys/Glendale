import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/lobby.dart';
import 'package:gamecon/nav_items.dart';
import 'package:gamecon/posts.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

class _Player extends TrackPlayer {
  @override
  Future<void> toggle({bool forcePlay = false}) async {
    playing = !playing;
    notifyListeners();
  }

  @override
  Future<void> next({bool auto = false}) async {
    index++;
    notifyListeners();
  }

  @override
  Future<void> prev() async {
    index--;
    notifyListeners();
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(loadTestFonts);

  test('Only available sections can enter the carousel', () async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())..me = {
      'modules': ['feed', 'messages', 'music', 'photos', 'articles'],
      'android_carousel': ['photos', 'music', 'posts', 'articles', 'news', 'friends', 'cinema', 'duels', 'messages', 'games/news'],
      'plugins': {'duels': true},
    };
    final layout = session.navigation;
    expect(layout.zones[NavZone.carousel], ['/photos', '/music', '/posts', '/articles', '/news', '/duels']);
    expect(layout.allows('/news', NavZone.quick), isFalse);
    expect(layout.allows('/posts', NavZone.more), isFalse);
  });

  testWidgets('Player and poster share the lobby without duplicating shortcuts', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())..me = {
      'modules': ['feed', 'music', 'articles', 'photos', 'events', 'clans', 'moments', 'quests', 'phone', 'games', 'communities', 'families', 'servers', 'party'],
      'android_carousel': ['music', 'news', 'posts', 'articles', 'games', 'communities', 'families', 'servers', 'party'],
    };
    expect(session.navigation.zones[NavZone.quick], ['/photos', '/clans', '/moments', '/quests', '/phone']);
    final player = _Player()
      ..queue = [
        QueueTrack(id: 1, url: '', title: 'Neon Skyline', artist: 'Nightdrive Kyiv'),
        QueueTrack(id: 2, url: '', title: 'Aurora', artist: 'North'),
      ]
      ..index = 0
      ..duration = const Duration(minutes: 3)
      ..position = const Duration(seconds: 74);
    final key = GlobalKey();
    await tester.pumpWidget(MaterialApp(
      theme: gameConTheme(),
      home: Scaffold(body: AppScope(
        session: session, player: player,
        child: SingleChildScrollView(child: SizedBox(width: 360, child: RepaintBoundary(key: key, child: LobbyHeader(
          ready: false, busy: false, onToggle: () {}, highlights: const {
            'news': {'title': 'Оновлення GameCon', 'slug': 'update'},
          },
        )))),
      )),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Neon Skyline'), findsOneWidget);
    await tester.tap(find.byTooltip('Відтворити'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Пауза'), findsOneWidget);
    final out = Platform.environment['GC_SHOTS'];
    await expectReadable(tester);
    if (out != null) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 300));
      });
      await tester.pumpAndSettle();
      await tester.runAsync(() async {
        final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/carousel.png').writeAsBytesSync(bytes!.buffer.asUint8List());
        image.dispose();
      });
    }
    await tester.tap(find.byTooltip('Наступний трек'));
    await tester.pumpAndSettle();
    expect(find.text('Aurora'), findsOneWidget);
    await tester.tap(find.byTooltip('Попередній трек'));
    await tester.pumpAndSettle();
    expect(find.text('Neon Skyline'), findsOneWidget);
    await tester.fling(find.byType(PageView), const Offset(-290, 0), 700);
    await tester.pumpAndSettle();
    expect(find.text('Оновлення GameCon'), findsOneWidget);
  });

  testWidgets('Half-size lobby photo keeps its aspect ratio', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: SingleChildScrollView(child: SizedBox(
      width: 320, child: MediaGrid(preview: true, items: [{'width': 400, 'height': 1000}]),
    )))));
    expect(tester.getSize(find.byType(NetImage)), const Size(160, 400));
  });
}
