import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/families/overview.dart';
import 'package:gamecon/families/tab_kit.dart';
import 'package:gamecon/families/tab_tasks.dart';
import 'package:gamecon/group_features.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// Справи (T105), заступник на час (T106) і «Місяць до місяця» (T102).
void main() {
  setUpAll(loadShotFonts);
  late List<String> sent;

  Future<void> show(WidgetTester tester, Widget Function(Session session) child, Future<void> Function() then) async {
    sent = [];
    final client = MockClient((r) async {
      sent.add('${r.method} ${r.url.path.split('/site').last} ${r.body}');
      return http.Response.bytes(utf8.encode(jsonEncode({'message': 'Готово.'})), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    tester.view.physicalSize = const Size(780, 1700);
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
        child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(backgroundColor: voidColor, body: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(14, 40, 14, 40), child: child(session)))),
      )));
      await settle(tester);
      await then();
    }, () => client);
  }

  Map<String, dynamic> task(int id, String title, {String status = 'waiting', bool mine = false, Map<String, dynamic>? assignee, bool late = false, List<String> can = const []}) => {
        'id': id, 'title': title, 'note': id == 1 ? 'Червону, не дорожче мільйона' : null, 'due_on': '2026-05-12', 'late': late, 'status': status, 'mine': mine, 'assignee': assignee, 'creator': 'Vito_Corleone', 'done_at': null,
        'can': {for (final k in ['take', 'drop', 'done', 'reopen', 'edit', 'delete']) k: can.contains(k)},
      };

  testWidgets('вільну справу беруть, свою закривають, нову доручають', (tester) async {
    await show(tester, (session) {
      final ctx = FamilyContext(slug: 'crl', can: const {'tasks.manage': true}, reload: ({extra}) async {}, api: session.api, data: {
        'people': [{'id': 5, 'name': 'Rocco_Lampone'}],
        'open': [
          task(1, 'Купити фуру', status: 'taken', mine: true, late: true, assignee: {'id': 1, 'name': 'Tonny_Scaletta', 'away': false}, can: ['done', 'drop', 'edit', 'delete']),
          task(2, 'Зібрати бензин на бізвар', can: ['take', 'edit', 'delete']),
          task(3, 'Поговорити з новачками', assignee: {'id': 5, 'name': 'Rocco_Lampone', 'away': true}, can: ['done', 'edit', 'delete']),
        ],
        'done': [],
      });
      return TasksTab(ctx: ctx);
    }, () async {
      expect(find.text('Строк минув 12 травня'), findsOneWidget);
      expect(find.text('Чекає: Rocco_Lampone · у відпустці · до 12 травня'), findsOneWidget);
      await saveShot(tester, 'tasks');
      await tester.tap(find.text('Візьму'));
      await settle(tester);
      await tester.tap(find.text('Готово').first);
      await settle(tester);
      expect(sent.map((s) => s.split(' ').take(2).join(' ')), ['POST /f/crl/tasks/2/take', 'POST /f/crl/tasks/1/done']);

      await tester.tap(find.text('Нова справа'));
      await settle(tester);
      await saveShot(tester, 'task-form');
      await tester.enterText(find.byType(EditableText).first, 'Прибрати склад');
      await tester.tap(find.text('Додати'));
      await settle(tester);
      expect(sent.last, contains('"title":"Прибрати склад"'));
      expect(sent.last, contains('"assignee_id":null'));
    });
  });

  testWidgets('заступник: казну не позначено, без людини не надіслати', (tester) async {
    await show(tester, (session) => DeputyCard(
          kind: 'family',
          id: 3,
          people: const [(5, 'Rocco_Lampone')],
          data: const {
            'leader': true, 'max_days': 60, 'current': null, 'absence_to': null,
            'permissions': [{'key': 'members.manage', 'label': 'Приймати заявки, змінювати ранги, виключати', 'money': false}, {'key': 'treasury.manage', 'label': 'Казна: виплати, ручні операції', 'money': true}],
          },
          act: (call) async {
            await call(session.api);
            return true;
          },
        ), () async {
      await tester.tap(find.text('Обрати людину'));
      await settle(tester);
      expect(tester.widgetList<Switch>(find.byType(Switch)).map((s) => s.value), [true, false]);
      await tester.tap(find.text('Хто'));
      await settle(tester);
      await tester.tap(find.text('Rocco_Lampone').last);
      await settle(tester);
      await saveShot(tester, 'deputy');
      await tester.tap(find.text('Передати права'));
      await settle(tester);
      expect(sent.single, allOf(contains('POST /deputy/family/3'), contains('"user_id":5'), contains('"permissions":["members.manage"]')));
    });
  });

  testWidgets('місяць до місяця: проміжок назвою місяця', (tester) async {
    await show(tester, (_) => const FamilyMonthCard({
          'from': '2026-12-01', 'day': 2, 'prev_from': '2026-11-01', 'prev_day': 2,
          'rows': [{'key': 'active', 'now': 12, 'was': 9}, {'key': 'reports', 'now': 4, 'was': 4}, {'key': 'left', 'now': 2, 'was': 0}, {'key': 'treasury', 'now': -120000, 'was': 500000}],
        }), () async {
      expect(find.text('1–2 грудня проти 1–2 листопада'), findsOneWidget);
      await saveShot(tester, 'month');
    });
  });
}

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}
