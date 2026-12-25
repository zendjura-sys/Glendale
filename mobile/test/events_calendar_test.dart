import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/events.dart';
import 'package:gamecon/state.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('день на стрічці лишає тільки його події, паті відкривається, а не «Піду»', (tester) async {
    tester.view.physicalSize = const Size(412 * 3, 1200 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final now = DateTime.now();
    Map<String, dynamic> event(String title, int days, String? rsvp) => {
          'key': title, 'kind': rsvp == null ? 'party' : 'clan', 'title': title, 'type_label': 'Подія',
          'starts_at': DateTime(now.year, now.month, now.day + days, 12).toUtc().toIso8601String(),
          'where': {'name': 'Де', 'url': '/party/1'}, 'status': null, 'going_count': 1, 'can_decline': false, 'rsvp_url': rsvp,
        };
    await http.runWithClient(() async {
      await tester.pumpWidget(AppScope(session: Session(prefs), player: TrackPlayer(), child: const MaterialApp(home: Scaffold(body: EventsScreen()))));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump(const Duration(milliseconds: 600));
      expect(find.text('Катка'), findsOneWidget);
      expect(find.text('Рейд'), findsOneWidget);
      expect(find.text('Відкрити'), findsOneWidget);
      expect(find.text('Піду'), findsOneWidget);
      final day = DateTime(now.year, now.month, now.day + 1);
      await tester.tap(find.text('${day.day}').first);
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('Рейд'), findsNothing);
      expect(find.text('Катка'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    }, () => MockClient((request) async => http.Response.bytes(
          utf8.encode(jsonEncode({
            'events': [event('Катка', 1, null), event('Рейд', 2, '/clans/a/events/1/rsvp')],
            'kinds': {'clan': 'Клани', 'party': 'Паті'}, 'reminder_lead': 30, 'reminder_leads': [10, 30, 60, 1440],
          })), 200, headers: {'content-type': 'application/json'})));
  });
}
