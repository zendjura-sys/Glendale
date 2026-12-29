import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/widgets/arctic_glass/animated_lucide_icon.dart';

void main() {
  testWidgets('Іконка реагує на вибір і поважає зменшення руху', (tester) async {
    Widget icon(bool active, {bool reduced = false}) => MediaQuery(
      data: MediaQueryData(disableAnimations: reduced),
      child: AnimatedLucideIcon(active: active, child: const SizedBox.square(dimension: 24)),
    );
    final motion = find.descendant(of: find.byType(AnimatedLucideIcon), matching: find.byType(Transform));
    await tester.pumpWidget(icon(false));
    expect(motion, findsNothing);
    await tester.pumpWidget(icon(true));
    await tester.pump(const Duration(milliseconds: 40));
    expect(motion, findsWidgets);
    await tester.pump(const Duration(milliseconds: 220));
    expect(motion, findsNothing);
    await tester.pumpWidget(icon(false, reduced: true));
    await tester.pumpWidget(icon(true, reduced: true));
    await tester.pump(const Duration(milliseconds: 40));
    expect(motion, findsNothing);
  });
}
