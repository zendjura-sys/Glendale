import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat_call_plan.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// «Запланувати дзвінок»: картка міняється за годинником, відповіді й форма говорять із сервером.
void main() {
  final out = Platform.environment['SHOTS'];
  final shot = GlobalKey();

  setUpAll(() async {
    if (out == null) return;
    final font = FontLoader('Onest');
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
      font.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
    }
    await font.load();
    await (FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'))).load();
  });

  Map<String, dynamic> card(Duration untilStart, {List<int> going = const [9], List<int> declined = const [], bool cancelled = false}) {
    final start = DateTime.now().toUtc().add(untilStart);
    return {
      'id': 40, 'conversation_id': 7, 'type': 'call_plan', 'body': 'Збір перед рейдом', 'user': {'id': 9, 'name': 'Марта'},
      'call_plan': {
        'starts_at': start.toIso8601String(),
        'opens_at': start.subtract(const Duration(minutes: 10)).toIso8601String(),
        'ends_at': start.add(const Duration(hours: 3)).toIso8601String(),
        'cancelled': cancelled, 'from_event': false, 'going_ids': going, 'declined_ids': declined,
        'going': [for (final id in going) {'id': id, 'name': 'Марта', 'username': 'marta'}],
      },
    };
  }

  test('вхід відкривається за 10 хвилин і закривається через три години', () {
    final now = DateTime.now();
    PlanPhase phase(Duration until, {bool cancelled = false}) => planPhase(mapOf(card(until, cancelled: cancelled)['call_plan']), now);
    expect(phase(const Duration(minutes: 12)), PlanPhase.soon);
    expect(phase(const Duration(minutes: 9)), PlanPhase.open);
    expect(phase(const Duration(hours: -2)), PlanPhase.open);
    expect(phase(const Duration(hours: -4)), PlanPhase.past);
    expect(phase(const Duration(hours: 1), cancelled: true), PlanPhase.cancelled);
  });

  Future<void> show(WidgetTester tester, Widget Function(BuildContext) child) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'plugins': {'call_plans': true}};
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(AppScope(
      session: session,
      player: TrackPlayer()..session = session,
      child: RepaintBoundary(
        key: shot,
        child: MaterialApp(theme: gameConTheme(), debugShowCheckedModeBanner: false, home: Scaffold(backgroundColor: deep, body: SafeArea(child: Builder(builder: child)))),
      ),
    ));
    await tester.pump(const Duration(milliseconds: 100));
  }

  Future<void> save(WidgetTester tester, String name) async {
    if (out == null) return;
    await tester.runAsync(() async {
      final image = await (shot.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      File('$out/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
    });
  }

  testWidgets('«Буду» йде на сервер, повторний дотик забирає відповідь, у сам час є «Увійти»', (tester) async {
    final sent = <Object?>[];
    await http.runWithClient(() async {
      Map<String, dynamic>? updated;
      await show(tester, (_) => ListView(padding: const EdgeInsets.all(16), children: [
            CallPlanCard(message: card(const Duration(minutes: 5)), conversation: 7, canManage: true, onUpdated: (next) => updated = next),
            const SizedBox(height: 28),
            CallPlanCard(message: card(const Duration(hours: 30), going: const [1, 9]), conversation: 7, canManage: false, onUpdated: (_) {}),
            const SizedBox(height: 28),
            CallPlanCard(message: card(const Duration(hours: 30), cancelled: true), conversation: 7, canManage: true, onUpdated: (_) {}),
          ]));
      expect(find.text('Увійти'), findsOneWidget);
      expect(find.text('Буду'), findsNWidgets(2));
      expect(find.text('Дзвінок скасовано'), findsOneWidget);
      expect(find.text('Скасувати дзвінок'), findsOneWidget);
      await save(tester, 'plan_cards');
      await tester.tap(find.text('Буду').first);
      await tester.pumpAndSettle();
      expect(sent.last, {'going': true});
      expect(mapOf(updated?['call_plan'])['going_ids'], [9, 1]);
      await tester.tap(find.text('Буду').first);
      await tester.pumpAndSettle();
      expect(sent.last, {'going': null});
      await tester.pumpWidget(const SizedBox());
    }, () => MockClient((request) async {
          final going = mapOf(jsonDecode(request.body))['going'];
          sent.add(jsonDecode(request.body));
          return http.Response.bytes(utf8.encode(jsonEncode({'message': card(const Duration(minutes: 5), going: going == true ? const [9, 1] : const [9])})), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }));
  });

  testWidgets('форма: подія групи й свій час, без теми не надсилається', (tester) async {
    final sent = <Object?>[];
    await http.runWithClient(() async {
      await show(tester, (context) => Center(child: TextButton(onPressed: () => planCall(context, conversation: 7), child: const Text('open'))));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Капт'), findsOneWidget);
      await save(tester, 'plan_form');
      await tester.tap(find.text('Запланувати'));
      await tester.pump();
      expect(sent, isEmpty);
      await tester.enterText(find.byType(TextField), 'Збір');
      await tester.pump();
      await tester.tap(find.text('Запланувати'));
      await tester.pumpAndSettle();
      expect(mapOf(sent.single)['title'], 'Збір');
      expect(DateTime.parse('${mapOf(sent.single)['at']}').isUtc, isTrue);
      expect(find.byType(TextField), findsNothing);
    }, () => MockClient((request) async {
          if (request.method == 'POST') sent.add(jsonDecode(request.body));
          final data = request.method == 'GET'
              ? {'events': [{'key': 'family:3', 'title': 'Капт', 'starts_at': DateTime.now().toUtc().add(const Duration(days: 1)).toIso8601String()}]}
              : {'message': card(const Duration(hours: 1))};
          return http.Response.bytes(utf8.encode(jsonEncode(data)), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }));
  });
}
