// Панель лідера: заявка, перевірка, сплячі, пропозиція лідерства; вузький екран без виходу за край.
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/leader.dart';
import 'package:gamecon/theme.dart';
import 'package:material_ui/material_ui.dart';

Map<String, dynamic> _user(int id, String name) => {'id': id, 'name': name, 'username': 'user$id', 'avatar_url': null};

final _group = {
  'kind': 'family', 'id': 1, 'name': '[SCL] Scaletta Family', 'image': null, 'href': '/f/scaletta', 'members_count': 10, 'waiting': 3,
  'requests_total': 1,
  'requests': [
    {'user': _user(2, 'Олег'), 'nickname': 'Oleg_Hunter [81020]', 'note': 'Є мікрофон, онлайн 4 години', 'at': '2026-12-23T08:00:00Z', 'answers': []},
  ],
  'queue': [{'key': 'reports', 'count': 2}, {'key': 'cashouts', 'count': 0}],
  'events': [{'title': 'Тижневі збори', 'starts_at': '2026-12-24T18:00:00Z'}],
  'away_total': 1,
  'away': [{'user': _user(3, 'Олена'), 'days': 25}],
  'blocked': <Map<String, dynamic>>[],
  'leadership': {'kind': 'family', 'id': 1, 'is_leader': false, 'can_claim': false, 'panel': true,
    'request': {'id': 5, 'type': 'offer', 'mine': true, 'user': _user(1, 'Марк'), 'due_at': '2026-12-30T08:00:00Z'}},
};

Widget _app(Widget child) => MaterialApp(theme: gameConTheme(), home: Scaffold(body: SingleChildScrollView(padding: const EdgeInsets.all(12), child: child)));

void main() {
  testWidgets('панель показує заявки, справи та пропозицію й влазить у вузький екран', (tester) async {
    tester.view.physicalSize = const Size(330, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(LeaderDesk(group: _group, reload: () async {})));
    await tester.pump(const Duration(milliseconds: 400));
    for (final t in ['Oleg_Hunter [81020]', 'Прийняти', 'Звіти учасників', 'Тижневі збори', '25 дн. без входу', 'Вам пропонують стати лідером', 'Чорний список']) {
      expect(find.text(t), findsOneWidget, reason: t);
    }
    expect(find.text('Запити на виплату'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('гостю пояснено, як вступити; закрита група — лише за запрошенням', (tester) async {
    await tester.pumpWidget(_app(const JoinGuide(kind: 'family', mode: 'request')));
    expect(find.text('Подайте заявку: RP-нікнейм і Static ID з гри'), findsOneWidget);
    await tester.pumpWidget(_app(const JoinGuide(kind: 'clan', mode: 'closed')));
    expect(find.textContaining('Набір зараз закрито'), findsOneWidget);
  });
}
