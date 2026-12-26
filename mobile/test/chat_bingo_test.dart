import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat_bingo.dart';
import 'package:material_ui/material_ui.dart';

Map<String, dynamic> _game({Map<String, dynamic> marks = const {}, bool done = false}) => {
  'kind': 'bingo',
  'phrases': [for (var i = 0; i < 20; i++) 'Фраза $i'],
  'boards': {'1': [for (var i = 0; i < 16; i++) i], '2': [for (var i = 4; i < 20; i++) i]},
  'marks': marks,
  'lines': <String, dynamic>{},
  'winners': <dynamic>[],
  'done': done,
};

void main() {
  test('чекають лише чужі непідтверджені позначки, зокрема не з мого поля', () {
    final g = BingoGame(_game(marks: {'0': [1], '3': [2], '5': [1, 2], '18': [2]}), 1);
    expect(g.waiting, [3, 18]);
    expect([g.ready(5), g.ready(3), g.joined, g.players], [true, false, true, 2]);
    expect(BingoGame(_game(), 7).joined, isFalse);
    // Порожній словник із сервера може прийти списком.
    expect(BingoGame({'phrases': <dynamic>[], 'marks': <dynamic>[], 'boards': <dynamic>[]}, 1).waiting, isEmpty);
  });

  testWidgets('свої фрази: почати можна від 16 різних', (tester) async {
    Map<String, dynamic>? sent;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: BingoSetup(onStart: (body) => sent = body))));
    await tester.tap(find.text('Почати гру'));
    expect(sent, {'set': 'friends'});

    sent = null;
    await tester.tap(find.text('Свої фрази'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(EditableText), [for (var i = 0; i < 16; i++) 'Рядок ${i % 15}'].join('\n'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Почати гру'));
    await tester.tap(find.text('Почати гру'));
    expect(sent, isNull);
    await tester.enterText(find.byType(EditableText), [for (var i = 0; i < 16; i++) 'Рядок $i'].join('\n'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Почати гру'));
    await tester.tap(find.text('Почати гру'));
    expect((sent?['phrases'] as List).length, 16);
  });
}
