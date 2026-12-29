import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/widgets.dart';

/// «Повернути» (T22): напис видно п’ять секунд, дія скасовується один раз.
void main() {
  Future<void> show(WidgetTester tester, Future<void> Function() back) async {
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: Builder(builder: (context) => TextButton(onPressed: () => toastUndo(context, 'Запис видалено.', back), child: const Text('Прибрати'))),
      ),
    ));
    await tester.tap(find.text('Прибрати'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
  }

  testWidgets('«Повернути» скасовує дію й ховає напис', (tester) async {
    var times = 0;
    await show(tester, () async => times++);
    await tester.tap(find.text('Повернути'));
    await tester.pumpAndSettle();
    expect(times, 1);
    expect(find.text('Повернути'), findsNothing);
  });

  testWidgets('через п’ять секунд напис зникає сам, дія лишається', (tester) async {
    var times = 0;
    await show(tester, () async => times++);
    await tester.pump(const Duration(milliseconds: 4200));
    expect(find.text('Повернути'), findsOneWidget);
    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();
    expect(find.text('Повернути'), findsNothing);
    expect(times, 0);
  });

  testWidgets('невдале повернення показує помилку', (tester) async {
    await show(tester, () async => throw Exception('Повернути вже не можна.'));
    await tester.tap(find.text('Повернути'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Повернути вже не можна.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
  });
}
