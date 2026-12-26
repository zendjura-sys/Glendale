import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/voice_room.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// Гість у голосовій (T118): позначка «Гість», прибрати й закрити посилання може лише господар.
void main() {
  setUpAll(loadShotFonts);

  Future<List<String>> open(WidgetTester tester, {required bool host, required Future<void> Function() then}) async {
    final sent = <String>[];
    Map<String, dynamic> state(List<Map<String, dynamic>> guests) => {
          'enabled': true,
          'can_manage': host,
          'rooms': [
            {'id': 3, 'name': 'Загальна', 'locked': false, 'count': 1, 'participants': [{'id': 9, 'name': 'Олена Коваленко', 'muted': false}], 'guests': guests, 'can_invite': host, 'guest_link': host ? {'url': 'https://gamecon.online/voice-guest/x', 'expires_at': '2026-12-26T21:00:00Z'} : null},
          ],
        };
    final client = MockClient((r) async {
      if (r.method != 'GET') sent.add('${r.method} ${r.url.path}');
      return http.Response.bytes(utf8.encode(jsonEncode(state(sent.isEmpty ? [{'id': 12, 'name': 'Тарас'}] : []))), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    tester.view.physicalSize = const Size(780, 560);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'username': 'tonny'};
      await tester.pumpWidget(RepaintBoundary(
        key: const ValueKey('shot'),
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(backgroundColor: voidColor, body: SafeArea(child: SingleChildScrollView(padding: const EdgeInsets.all(12), child: VoiceRoomsPanel(type: 'community', id: 5, label: 'Нічна зміна', route: '/communities/x'))))),
        ),
      ));
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      await then();
      await tester.pumpWidget(const SizedBox());
    }, () => client);
    return sent;
  }

  testWidgets('господар бачить гостя й прибирає його', (tester) async {
    final sent = await open(tester, host: true, then: () async {
      expect(find.text('Тарас'), findsOneWidget);
      expect(find.text('Гість'), findsOneWidget);
      await saveShot(tester, 'voice_guest');
      await tester.tap(find.byTooltip('Прибрати гостя'));
      await tester.pump(const Duration(milliseconds: 200));
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.text('Тарас'), findsNothing);
    });
    expect(sent, ['DELETE /api/v1/site/voice/rooms/3/guests/12']);
  });

  testWidgets('учасник бачить позначку, але не прибирає', (tester) async {
    await open(tester, host: false, then: () async {
      expect(find.text('Гість'), findsOneWidget);
      expect(find.byTooltip('Прибрати гостя'), findsNothing);
    });
  });
}
