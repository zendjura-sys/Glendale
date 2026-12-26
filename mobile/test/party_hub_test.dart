import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/tactic_board.dart';

void main() {
  test('hexColor читає #rrggbb', () {
    expect(hexColor('#ff4d6d'), const Color(0xFFFF4D6D));
    expect(hexColor('погано'), const Color(0xFFFFFFFF));
  });

  testWidgets('дошка тактик малює всі інструменти без помилок', (tester) async {
    final strokes = [
      for (final tool in ['arrow', 'line', 'dot', 'grenade', 'smoke', 'flash'])
        {
          'tool': tool,
          'color': '#6b8afd',
          'points': [
            [0.1, 0.1],
            [0.5, 0.4],
            [0.9, 0.8],
          ],
        },
    ];
    await tester.pumpWidget(
      MaterialApp(
        home: CustomPaint(size: const Size(300, 300), painter: TacticPainter(strokes: strokes, current: const [Offset(0.2, 0.2), Offset(0.3, 0.3)], tool: 'arrow', color: '#ffffff')),
      ),
    );
    expect(tester.takeException(), isNull);
  });
}
