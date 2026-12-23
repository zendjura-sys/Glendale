import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/recaps.dart';

const _day = <String, dynamic>{
  'enabled': true,
  'ready': true,
  'hidden': false,
  'from_hour': 19,
  'sections': [
    {
      'key': 'friends',
      'rows': [
        {'kind': 'new_friends', 'n': 2, 'names': ['Марко', 'Ліна'], 'href': '/friends'},
        {'kind': 'friend_posts', 'n': 5, 'href': '/feed'},
      ],
    },
    {
      'key': 'progress',
      'rows': [
        {'kind': 'streak', 'n': 7, 'best': 12, 'href': '/me'},
      ],
    },
    {
      'key': 'tomorrow',
      'rows': [
        {'kind': 'event', 'name': 'Збір сім’ї', 'at': '2026-12-24T18:00:00Z', 'href': '/events'},
      ],
    },
  ],
};

Widget _wrap(Widget child) => MaterialApp(
  home: Scaffold(
    body: SingleChildScrollView(child: SizedBox(width: 360, child: child)),
  ),
);

void main() {
  testWidgets('картка лобі: по рядку з розділу, перехід і «Сховати»', (tester) async {
    final opened = <String>[];
    var hidden = 0;
    await tester.pumpWidget(_wrap(DayRecapCard(day: _day, onHide: () => hidden++, onOpen: opened.add)));

    expect(find.text('2 нові друзі'), findsOneWidget);
    expect(find.text('Марко, Ліна'), findsOneWidget);
    expect(find.text('Збір сім’ї'), findsOneWidget);
    await tester.tap(find.text('2 нові друзі'));
    await tester.tap(find.text('Увесь підсумок'));
    expect(opened, ['/friends', '/day-recap']);
    await tester.tap(find.byTooltip('Сховати на сьогодні'));
    expect(hidden, 1);
    expect(tester.takeException(), isNull);
  });

  test('картки немає, доки підсумок не готовий, порожній або схований', () {
    expect(DayRecapCard.visible(_day), isTrue);
    expect(DayRecapCard.visible({..._day, 'hidden': true}), isFalse);
    expect(DayRecapCard.visible({..._day, 'ready': false}), isFalse);
    expect(DayRecapCard.visible({..._day, 'sections': const []}), isFalse);
    expect(DayRecapCard.visible(const {}), isFalse);
  });

  testWidgets('екран: розділи, а без новин і у вимкненому — пояснення', (tester) async {
    await tester.pumpWidget(_wrap(DayRecapView(day: _day, onOpen: (_) {})));
    expect(find.text('Друзі'), findsOneWidget);
    expect(find.text('Твій день'), findsOneWidget);
    expect(find.text('Серія: 7 днів'), findsOneWidget);
    expect(find.text('Найкраща: 12'), findsOneWidget);

    await tester.pumpWidget(_wrap(DayRecapView(day: {..._day, 'ready': false, 'sections': const []})));
    expect(find.text('Підсумку поки немає'), findsOneWidget);
    await tester.pumpWidget(_wrap(DayRecapView(day: {..._day, 'enabled': false})));
    expect(find.text('Підсумок дня вимкнено'), findsOneWidget);
  });
}
