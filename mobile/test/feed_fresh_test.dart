// «5 нових записів» над стрічкою: самі не вставляються, з’являються після натискання; з економією трафіку — без запитів.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/feed.dart';
import 'package:gamecon/posts.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

class _FeedApi extends Api {
  _FeedApi() : super(() => 'token');
  int newest = 12;
  final asked = <String>[];

  @override
  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) async {
    if (path.startsWith(Api.site('/feed/fresh'))) {
      asked.add(path);
      return {'count': 5};
    }
    if (path.startsWith('/api/v1/feed?')) {
      return {
        'tab': 'friends',
        'posts': {
          'data': [
            for (var id = newest; id > newest - 10; id--)
              {'id': id, 'body': 'Запис $id', 'author': {'id': 2, 'name': 'Олег Коваль', 'first_name': 'Олег', 'username': 'oleg'}, 'created_at': '2026-12-26T10:00:00Z', 'attachments': <dynamic>[]},
          ],
          'current_page': 1, 'last_page': 1,
        },
      };
    }
    return {};
  }
}

class _FeedSession extends Session {
  _FeedSession(super.prefs, this.feed);
  final Api feed;

  @override
  Api get api => feed;
}

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['SHOTS'];

  for (final saver in [false, true]) {
    testWidgets(saver ? 'економія трафіку: не питаємо' : 'капсула показує нове після натискання', (tester) async {
      SharedPreferences.setMockInitialValues({'token': 'token'});
      tester.view.physicalSize = const Size(786, 1704);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      final api = _FeedApi();
      final session = _FeedSession(await SharedPreferences.getInstance(), api)
        ..me = {'id': 1, 'name': 'Марк', 'first_name': 'Марк', 'username': 'mark', 'modules': null, 'plugins': {'fresh_posts': true}, 'prefs': {'data_saver': saver}};
      final key = GlobalKey();
      final router = GoRouter(routes: [GoRoute(path: '/', builder: (_, _) => const Scaffold(backgroundColor: Color(0xFF0C0D10), body: FeedScreen()))]);
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: AppScope(
          session: session,
          player: TrackPlayer(),
          child: MaterialApp.router(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            routerConfig: router,
            builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(disableAnimations: true), child: child!),
          ),
        ),
      ));
      Future<void> settle() async {
        for (var i = 0; i < 12; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      Future<void> shot(String name) async {
        if (out == null) return;
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }

      await settle();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -1500));
      await settle();
      await tester.pump(const Duration(minutes: 1));
      await settle();
      if (saver) {
        expect(api.asked, isEmpty);
      } else {
        expect(api.asked.single, contains('after=12'));
        await shot('fresh-before');
        api.newest = 17;
        await tester.tap(find.text('5 нових записів'));
        await settle();
        await shot('fresh-after');
        expect(find.text('5 нових записів'), findsNothing);
        final first = tester.widget<PostCard>(find.byType(PostCard).first);
        expect(first.post['id'], 17);
        expect(tester.getTopLeft(find.byType(PostCard).first).dy, lessThan(400));
      }
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    });
  }
}
