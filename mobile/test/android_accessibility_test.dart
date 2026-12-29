import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chrome.dart';
import 'package:gamecon/theme.dart';

void main() {
  testWidgets('Кнопка сповіщень читає повний лічильник і має зону 48 dp', (
    tester,
  ) async {
    var taps = 0;
    await tester.pumpWidget(
      MaterialApp(
        theme: gameConTheme(),
        home: Scaffold(
          body: Center(
            child: MediaQuery(
              data: const MediaQueryData(disableAnimations: true),
              child: GlassCircleButton(
                icon: Icons.notifications,
                label: 'Сповіщення',
                badge: 127,
                onTap: () => taps++,
              ),
            ),
          ),
        ),
      ),
    );
    final button = find.bySemanticsLabel('Сповіщення');
    expect(button, findsOneWidget);
    expect(tester.getSemantics(button).getSemanticsData().value, '127');
    expect(find.text('99+'), findsOneWidget);
    expect(find.byType(AnimatedScale), findsNothing);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await tester.tap(button);
    expect(taps, 1);
  });
}
