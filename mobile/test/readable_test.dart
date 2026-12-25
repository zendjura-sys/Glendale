// Сторож має ловити зламаний колір, інакше зелений результат нічого не вартий.
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  setUpAll(loadTestFonts);

  Future<void> show(WidgetTester tester, Color text, Color back) => tester.pumpWidget(MaterialApp(
    home: Scaffold(backgroundColor: back, body: Center(child: Text('Зберегти', style: TextStyle(fontFamily: 'Onest', fontSize: 15, color: text)))),
  ));

  testWidgets('біле на білому й чорне на чорному — помилка', (tester) async {
    for (final (text, back) in [(Colors.white, Colors.white), (const Color(0xFFF2F2F2), Colors.white), (const Color(0xFF111111), Colors.black)]) {
      await show(tester, text, back);
      await expectLater(expectReadable(tester), throwsA(isA<TestFailure>()));
    }
  });

  testWidgets('звичайний напис і неактивна кнопка — без зауважень', (tester) async {
    await show(tester, Colors.black, Colors.white);
    await expectReadable(tester);
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: PrimaryButton(label: 'Далі', onPressed: null))));
    await expectReadable(tester);
  });
}
