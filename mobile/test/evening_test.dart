import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/evening.dart';
import 'package:gamecon/state.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/snap.dart';

void main() {
  test('час вечора — людською мовою', () {
    final now = DateTime(2026, 12, 26, 18);
    expect(eveningTime(null, now: now), 'Зараз');
    expect(eveningTime(DateTime(2026, 12, 26, 20).toUtc().toIso8601String(), now: now), 'Сьогодні о 20:00');
    expect(eveningTime(DateTime(2026, 12, 27, 19).toUtc().toIso8601String(), now: now), 'Завтра о 19:00');
  });

  testWidgets('усе вибрано наперед, одне натискання кличе друзів', (tester) async {
    Map<String, dynamic>? sent;
    final client = MockClient((request) async {
      if (request.method == 'POST') sent = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response(
        jsonEncode(request.method == 'POST'
            ? {'href': '/party/1', 'message': 'Паті зібрано — друзі отримали запрошення.', 'invited': 1}
            : {
                'kinds': ['game', 'movie'],
                'friends': [
                  {'id': 7, 'name': 'Марко', 'why': 'ready', 'picked': true},
                  {'id': 8, 'name': 'Ірина', 'why': 'hours', 'picked': false},
                ],
                'games': [
                  {'id': 3, 'title': 'Dota 2', 'image': null, 'friends': [7]},
                  {'id': 4, 'title': 'Rust', 'image': null, 'friends': <int>[]},
                ],
                'movies': [
                  {'id': 9, 'title': 'Дюна', 'image': null, 'friends': <int>[]},
                ],
                'times': [null, '2099-01-01T18:00:00Z'],
              }),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    });
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Я'};
      tester.view.physicalSize = const Size(1170, 2600);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(AppScope(session: session, player: TrackPlayer(), child: const MaterialApp(home: Scaffold(body: EveningSheet()))));
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text('Готовий грати'), findsOneWidget);
      expect(find.text('Спільна з друзями: 1'), findsOneWidget);
      // Кіно в застосунку немає.
      expect(find.text('Дюна'), findsNothing);
      await tester.tap(find.text('Rust'));
      await tester.pump();
      await tester.tap(find.textContaining('Покликати 1'));
      await tester.pump(const Duration(milliseconds: 300));
      expect(sent, {'kind': 'game', 'id': 4, 'friends': [7], 'at': null});
      await tester.pump(const Duration(seconds: 5));
    }, () => client);
  });

  testWidgets('своя гра через пошук і друг, який зараз не вільний', (tester) async {
    Map<String, dynamic>? sent;
    final client = MockClient((request) async {
      if (request.method == 'POST') sent = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response(
        jsonEncode(request.method == 'POST'
            ? {'href': '/party/1', 'message': 'ок', 'invited': 1}
            : request.url.path.endsWith('/games/search')
            ? {'games': [{'id': 50, 'name': 'Козаки: Знову війна', 'cover': null}]}
            : {
                'kinds': ['game'],
                'friends': <Object>[],
                'others': [
                  {'id': 7, 'name': 'Марко'},
                ],
                'games': [
                  {'id': 3, 'title': 'Dota 2', 'image': null, 'friends': <int>[]},
                ],
                'times': [null],
              }),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    });
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Я'};
      tester.view.physicalSize = const Size(1080, 2340);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(AppScope(session: session, player: TrackPlayer(), child: const MaterialApp(home: Scaffold(body: EveningSheet()))));
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump(const Duration(milliseconds: 100));
      await tester.tap(find.text('Марко'));
      await tester.enterText(find.byType(TextField), 'Козаки');
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Козаки: Знову війна'), findsOneWidget);
      expect(find.text('Немає в каталозі'), findsOneWidget);
      await snap(tester, 'evening-search');
      await tester.tap(find.text('Немає в каталозі'));
      await tester.pump();
      expect(find.text('Dota 2'), findsOneWidget);
      await tester.tap(find.textContaining('Покликати 1'));
      await tester.pump(const Duration(milliseconds: 300));
      expect(sent, {'kind': 'game', 'title': 'Козаки', 'friends': [7], 'at': null});
      await tester.pump(const Duration(seconds: 5));
    }, () => client);
  });
}
