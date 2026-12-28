import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/families/tab_kit.dart';
import 'package:gamecon/families/tab_promotions.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// Підвищення (T101, T103): поступ словами, рішення лідера й екзамен без правильних відповідей.
void main() {
  setUpAll(loadShotFonts);

  testWidgets('видно, скільки лишилося; лідер вирішує; екзамен здається після всіх відповідей', (tester) async {
    final sent = <String>[];
    final client = MockClient((r) async {
      sent.add('${r.method} ${r.url.path.split('/promotions').last} ${r.body}');
      final Object body = switch (r.method) {
        'POST' when r.url.path.endsWith('/exam') => {
            'questions': [
              {'q': 'Де склад?', 'options': ['На базі', 'У порту']},
              {'q': 'Хто приймає звіти?', 'options': ['Офіцер', 'Новачок']},
            ]
          },
        'PUT' => {'passed': true, 'score': 2, 'total': 2},
        _ => {'message': 'Готово.'},
      };
      return http.Response.bytes(utf8.encode(jsonEncode(body)), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    Future<void> settle() async {
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
    }

    tester.view.physicalSize = const Size(780, 1700);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'username': 'tonny'};
      final ctx = FamilyContext(
        slug: 'crl',
        can: const {'members.manage': true},
        reload: ({extra}) async {},
        api: session.api,
        data: {
          'ready': [
            {
              'member': {'id': 5, 'display': 'Rocco_Lampone | 412', 'nickname': 'Rocco_Lampone', 'rank': 3, 'rank_title': 'Боєць'},
              'to_rank': 4,
              'to_title': 'Капітан',
              'away': true,
              'needs': [{'key': 'days', 'have': 14, 'need': 14}, {'key': 'reports', 'have': 5, 'need': 5}],
              'exam_result': '8 з 10',
            },
          ],
          'mine': {
            'rank': 8,
            'title': 'Заступник',
            'needs': [{'key': 'days', 'have': 14, 'need': 14}, {'key': 'reports', 'have': 3, 'need': 5}],
            'clean': true,
            'ready': false,
            'exam': {'questions': 2, 'pass': 80, 'pause_hours': 24, 'passed': false, 'result': null, 'again_at': null, 'attempt': null},
          },
          'rules': const [],
        },
      );
      await tester.pumpWidget(RepaintBoundary(
        key: const ValueKey('shot'),
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            home: Scaffold(backgroundColor: voidColor, body: SafeArea(child: SingleChildScrollView(padding: const EdgeInsets.all(14), child: PromotionsTab(ctx: ctx)))),
          ),
        ),
      ));
      await settle();
      expect(find.text('Лишилося: 2 звіти'), findsOneWidget);
      expect(find.textContaining('у відпустці'), findsOneWidget);
      await saveShot(tester, 'promotions');

      await tester.tap(find.text('Підвищити'));
      await settle();
      expect(sent.single, startsWith('POST /5 '));
      expect(jsonDecode(sent.single.split(' ').last), {'action': 'promote', 'rank': 4});
      sent.clear();

      await tester.tap(find.text('Почати екзамен'));
      await settle();
      expect(find.text('Ще без відповіді: 2'), findsOneWidget);
      await tester.tap(find.text('На базі'));
      await settle();
      await tester.tap(find.text('Офіцер'));
      await settle();
      await saveShot(tester, 'promotions_exam');
      await tester.tap(find.text('Здати'));
      await settle();
      expect(sent.last, 'PUT /exam {"answers":[0,0]}');
      expect(find.textContaining('Складено: 2 з 2'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
    }, () => client);
  });
}
