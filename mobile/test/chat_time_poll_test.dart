import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat_time_poll.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// «Коли всім зручно» в чаті (T97).
void main() {
  setUpAll(loadShotFonts);
  late List<String> sent;

  Future<void> show(WidgetTester tester, Widget child, Future<void> Function() then, {Map<String, dynamic> Function(http.Request r)? reply, int status = 200, Map<String, Object> prefs = const {}}) async {
    sent = [];
    final client = MockClient((r) async {
      sent.add('${r.method} ${r.url.path.split('/site').last} ${r.body}');
      return http.Response.bytes(utf8.encode(jsonEncode(reply?.call(r) ?? {'message': 'Готово.'})), r.method == 'GET' ? 200 : status, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    tester.view.physicalSize = const Size(780, 1700);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues(prefs);
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'username': 'tonny', 'plugins': {'time_polls': true}};
      await tester.pumpWidget(RepaintBoundary(
        key: const ValueKey('shot'),
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: child),
        ),
      ));
      await settle(tester);
      await then();
    }, () => client);
  }

  Widget page(Widget child) => Scaffold(backgroundColor: voidColor, body: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(14, 40, 14, 40), child: child));

  final now = DateTime.now();
  Map<String, dynamic> option(int id, int days, {List<int> yes = const [], List<int> maybe = const [], List<int> no = const []}) =>
      {'id': id, 'starts_at': DateTime(now.year, now.month, now.day + days, 20).toUtc().toIso8601String(), 'yes': yes, 'maybe': maybe, 'no': no};
  Map<String, dynamic> card(List<Map<String, dynamic>> options, {bool closed = false, String? outcome, int? chosen}) => {
        'id': 5,
        'body': 'Збір перед рейдом',
        'time_poll': {
          'options': options,
          'people': [
            {'id': 1, 'name': 'Tonny', 'avatar_url': null},
            {'id': 2, 'name': 'Олена', 'avatar_url': null},
            {'id': 3, 'name': 'Марк', 'avatar_url': null},
          ],
          'closed': closed,
          'outcome': outcome,
          'chosen_id': chosen,
          'can': {'call': true, 'event': true},
        },
      };
  Widget chat(Map<String, dynamic> message, {bool own = true}) => page(Align(alignment: Alignment.topLeft, child: Glass(child: TimePollCard(message: message, conversation: 7, own: own, canClose: own, onUpdated: (_) {}))));

  test('найкращий — де більше людей може; минулий не беремо; порівну — раніший', () {
    final poll = {'options': [option(1, -1, yes: [1, 2, 3]), option(2, 1, yes: [1], maybe: [2, 3]), option(3, 2, yes: [1, 2])]};
    expect(bestTime(poll, now)?['id'], 2);
    expect(bestTime({'options': [option(1, 1)]}, now), isNull);
    expect(firstTimes(DateTime(2026, 12, 26, 19, 30)), [DateTime(2026, 12, 27, 20), DateTime(2026, 12, 28, 20)]);
    expect(firstTimes(DateTime(2026, 12, 26, 12)).first, DateTime(2026, 12, 26, 20));
  });

  testWidgets('відповідь одним дотиком, автор робить із найкращого дзвінок', (tester) async {
    final options = [option(1, -1, yes: [1]), option(2, 1, yes: [1, 2], maybe: [3]), option(3, 2, yes: [1], no: [2])];
    await show(tester, chat(card(options)), () async {
      expect(find.text('Найкраще'), findsOneWidget);
      // Для минулого варіанта кнопок уже немає.
      expect(find.text('Якщо треба'), findsNWidgets(2));
      await saveShot(tester, 'time-poll');
      await tester.tap(find.text('Якщо треба').last);
      await settle(tester);
      expect(sent.last, 'POST /messages/7/messages/5/time-poll {"option":3,"answer":"maybe"}');
      await tester.tap(find.text('Можу').first);
      await settle(tester);
      expect(sent.last, endsWith('{"option":2,"answer":null}'));
      await tester.tap(find.text('Запланувати дзвінок'));
      await settle(tester);
      expect(sent.last, 'POST /messages/7/messages/5/time-poll/decide {"option":2,"as":"call"}');
      expect(find.text('Час обрано, дзвінок заплановано'), findsOneWidget);
      expect(find.text('Можу'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    }, reply: (r) => {'message': r.url.path.endsWith('decide') ? card(options, closed: true, outcome: 'call', chosen: 2) : card(options)});
  });

  testWidgets('чужа картка: без кнопок автора', (tester) async {
    await show(tester, chat(card([option(2, 1, yes: [2]), option(3, 2)]), own: false), () async {
      expect(find.text('Можу'), findsNWidgets(2));
      expect(find.text('Створити подію'), findsNothing);
      expect(find.text('Закрити опитування'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    });
  });

  testWidgets('нове опитування: два вечори, третій — днем пізніше', (tester) async {
    await show(tester, Scaffold(backgroundColor: voidColor, body: Builder(builder: (context) => Center(child: TextButton(onPressed: () => askTime(context, conversation: 7), child: const Text('go'))))), () async {
      await tester.tap(find.text('go'));
      await settle(tester);
      expect(find.text('20:00'), findsNWidgets(2));
      await tester.enterText(find.byType(TextField), 'Рейд');
      await tester.tap(find.text('Додати час'));
      await settle(tester);
      await saveShot(tester, 'time-poll-form');
      await tester.tap(find.text('Запитати групу'));
      await settle(tester);
      expect(sent.last, startsWith('POST /messages/7/time-polls {"title":"Рейд","times":['));
      expect(RegExp('Z"').allMatches(sent.last).length, 3);
    }, reply: (_) => {'message': card([option(1, 1), option(2, 2)])});
  });
}

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}
