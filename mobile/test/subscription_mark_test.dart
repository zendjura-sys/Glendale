import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/subscription_mark.dart';

void main() {
  test('контур читає скорочений запис і дуги', () {
    final box = markPath('M10 10H30V30A10 10 0 0 1 20 40L10 40 10 10Z').getBounds();
    expect(box, const Rect.fromLTRB(10, 10, 30, 40));
  });

  testWidgets('усі чотири знаки малюються й мають підпис', (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: Row(children: [for (final kind in SubscriptionKind.values) SubscriptionMark(kind, size: 40)]),
    ));
    expect(tester.takeException(), isNull);
    for (final kind in SubscriptionKind.values) {
      expect(find.byTooltip(kind.title), findsOneWidget);
    }
  });
}
