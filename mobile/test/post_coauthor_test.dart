import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/posts.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// Спільний пост (T110): два імені в шапці, згода, відмова й вибір друга.
void main() {
  setUpAll(loadShotFonts);
  late List<String> sent;

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Map<String, dynamic> person(int id, String name) => {'id': id, 'name': name, 'username': 'u$id', 'avatar_url': null};
  Map<String, dynamic> post(Map<String, dynamic> extra) => {
        'id': 9,
        'body': 'Наш перший рейд удвох.',
        'visibility': 'public',
        'author': person(1, 'Олена'),
        'created_at': DateTime.now().toUtc().toIso8601String(),
        'likes_count': 3,
        'comments_count': 0,
        'comments_enabled': true,
        'attachments': <dynamic>[],
        'comments': <dynamic>[],
        'can': <String, dynamic>{},
        ...extra,
      };

  Future<void> show(WidgetTester tester, Map<String, dynamic> data, int me, Map<String, dynamic> Function(http.Request) reply, Future<void> Function() then) async {
    sent = [];
    final client = MockClient((r) async {
      sent.add('${r.method} ${r.url.path.split('/site').last} ${r.body}');
      return http.Response.bytes(utf8.encode(jsonEncode(reply(r))), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    tester.view.physicalSize = const Size(780, 1300);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': me, 'username': 'u$me', 'plugins': {'post_coauthors': true}};
      await tester.pumpWidget(RepaintBoundary(
        key: const ValueKey('shot'),
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            home: Scaffold(backgroundColor: voidColor, body: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(14, 40, 14, 40), child: PostCard(post: data))),
          ),
        ),
      ));
      await settle(tester);
      await then();
    }, () => client);
  }

  testWidgets('співавтор погоджується — у шапці два імені', (tester) async {
    await show(tester, post({'coauthor_invite': {'mine': true, 'name': 'Марк'}}), 2, (_) => {'post': post({'coauthor': person(2, 'Марк')})}, () async {
      expect(find.text('Марк'), findsNothing);
      await saveShot(tester, 'coauthor_invite');
      await tester.tap(find.text('Погодитися'));
      await settle(tester);
      expect(sent.single, startsWith('POST /posts/9/coauthor/accept'));
      expect(find.text('Марк'), findsOneWidget);
      expect(find.text('Погодитися'), findsNothing);
      await saveShot(tester, 'coauthor_done');
      await tester.pump(const Duration(seconds: 5));
    });
  });

  testWidgets('відмова прибирає запрошення', (tester) async {
    await show(tester, post({'coauthor_invite': {'mine': true, 'name': 'Марк'}}), 2, (_) => {'post': null}, () async {
      await tester.tap(find.text('Відмовитися'));
      await settle(tester);
      expect(sent.single, startsWith('DELETE /posts/9/coauthor'));
      expect(find.text('Відмовитися'), findsNothing);
      expect(find.text('Марк'), findsNothing);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  testWidgets('автор кличе друга з меню запису', (tester) async {
    await show(tester, post({'can': {'invite_coauthor': true}}), 1, (r) => r.method == 'GET' ? {'friends': [person(2, 'Марк')]} : {'post': post({'coauthor_invite': {'mine': false, 'name': 'Марк'}})}, () async {
      await tester.tap(find.byTooltip('Дії з записом'));
      await settle(tester);
      await tester.tap(find.text('Покликати співавтора'));
      await settle(tester);
      await saveShot(tester, 'coauthor_pick');
      await tester.tap(find.text('Марк'));
      await settle(tester);
      expect(sent.last, 'POST /posts/9/coauthor {"user_id":2}');
      expect(find.text('Марк ще не відповідає на запрошення.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    });
  });
}
