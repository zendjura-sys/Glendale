import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/day_card.dart';
import 'package:material_ui/material_ui.dart';

/// Найменший прозорий PNG — замість картинки з сервера.
final _pixel = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');

void main() {
  Widget app(Map<String, dynamic> data, List<String> asked) => MaterialApp(
    home: Scaffold(
      body: SingleChildScrollView(
        child: DayCardView(
          data: data,
          fetch: (path) async {
            asked.add(path);
            return _pixel;
          },
        ),
      ),
    ),
  );

  testWidgets('стиль і приховане змінюють картинку, а порожньою картка не буває', (tester) async {
    final asked = <String>[];
    await tester.pumpWidget(app({'version': 'v1', 'date': '2026-12-26', 'parts': ['games', 'track'], 'empty': false}, asked));
    await tester.pump();
    expect(asked.single, endsWith('/day-card/poster.jpg?v=v1'));

    await tester.tap(find.text('Чек'));
    await tester.pump();
    expect(asked.last, endsWith('/day-card/receipt.jpg?v=v1'));

    await tester.ensureVisible(find.text('Музика дня'));
    await tester.tap(find.text('Музика дня'));
    await tester.pump();
    expect(asked.last, endsWith('&hide=track'));

    // Останню частину прибрати не можна.
    await tester.tap(find.text('Ігри й час'));
    await tester.pump();
    expect(asked.last, endsWith('&hide=track'));
    expect(asked.length, 3);
  });

  testWidgets('закритий профіль: пояснення замість картинки', (tester) async {
    final asked = <String>[];
    await tester.pumpWidget(app({'empty': true, 'closed': true, 'parts': <String>[]}, asked));
    expect(find.text('Ваш профіль закритий'), findsOneWidget);
    expect(asked, isEmpty);
  });
}
