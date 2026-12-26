import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/boot_splash.dart';

void main() {
  testWidgets('Заставка показується один раз і враховує зменшення руху', (tester) async {
    Widget screen(bool reduce) => MaterialApp(
          home: MediaQuery(
            data: MediaQueryData(disableAnimations: reduce),
            child: const BootSplash(child: SizedBox.shrink()),
          ),
        );

    await tester.pumpWidget(screen(false));
    final mark = find.byType(Image);
    expect(mark, findsOneWidget);
    final start = tester.getTopLeft(mark);
    await tester.pump(const Duration(milliseconds: 300));
    expect(tester.getTopLeft(mark), isNot(start));
    await tester.pumpWidget(screen(true));
    final still = tester.getTopLeft(mark);
    await tester.pump(const Duration(milliseconds: 300));
    expect(tester.getTopLeft(mark), still);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(screen(false));
    expect(mark, findsNothing);
    await tester.pump(const Duration(seconds: 3));
  });
}
