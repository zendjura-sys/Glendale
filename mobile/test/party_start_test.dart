import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/party_start.dart';
import 'package:gamecon/state.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('обраного друга кличе, без друзів шукає гравців', (tester) async {
    tester.view.physicalSize = const Size(412 * 3, 1200 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final sent = <String>[];
    await http.runWithClient(() async {
      await tester.pumpWidget(AppScope(
        session: Session(prefs),
        player: TrackPlayer(),
        child: MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: PartyStartCard(
                start: const {
                  'games': [
                    {'slug': 'dota', 'name': 'Dota 2'},
                  ],
                  'friends': [
                    {'id': 7, 'name': 'Олена', 'username': 'olena', 'is_online': true, 'playing': {'label': 'Dota 2'}},
                  ],
                  'play_now': {'searching': false, 'sizes': [1, 2], 'party': null},
                  'mine': [],
                },
                onLater: () {},
                onChanged: () async {},
              ),
            ),
          ),
        ),
      ));
      await tester.pump();
      expect(find.text('Знайти гравців зараз'), findsOneWidget);
      await tester.tap(find.text('Олена'));
      await tester.pump();
      expect(find.text('Покликати 1 друга'), findsOneWidget);
      // Зняли вибір — знову пошук.
      await tester.tap(find.text('Олена'));
      await tester.pump();
      await tester.tap(find.text('Знайти гравців зараз'));
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pump(const Duration(milliseconds: 50));
      expect(sent, ['POST /api/v1/site/party/play-now {"game":"dota","size":2}']);
      expect(find.textContaining('Шукаємо'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    }, () => MockClient((request) async {
          sent.add('${request.method} ${request.url.path} ${request.body}');
          return http.Response.bytes(utf8.encode(jsonEncode({'searching': true, 'game': {'slug': 'dota', 'name': 'Dota 2'}, 'waiting': 1, 'sizes': [1, 2]})), 200, headers: {'content-type': 'application/json'});
        }));
  });
}
