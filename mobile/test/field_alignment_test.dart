import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);
  for (final dense in [false, true]) {
    testWidgets('Field alignment stays stable with clear action, dense=$dense', (tester) async {
      final controller = TextEditingController();
      addTearDown(controller.dispose);
      await tester.pumpWidget(MaterialApp(
        theme: gameConTheme(),
        home: Scaffold(body: Center(child: ValueListenableBuilder(
          valueListenable: controller,
          builder: (_, value, _) => GcField(
            controller: controller,
            dense: dense,
            label: 'Пошук',
            icon: Icons.search,
            suffixIcon: value.text.isEmpty ? null : IconButton(icon: const Icon(Icons.clear), onPressed: controller.clear),
          ),
        ))),
      ));
      final field = find.byType(TextField);
      final bounds = tester.getRect(field);
      void check(Finder target) => expect(tester.getCenter(target).dy, closeTo(bounds.center.dy, 1));
      check(find.text('Пошук'));
      check(find.byIcon(Icons.search));
      await tester.enterText(field, 'GameCon');
      await tester.pumpAndSettle();
      expect(tester.getRect(field), bounds);
      check(find.byType(EditableText));
      check(find.byIcon(Icons.search));
      check(find.byIcon(Icons.clear));
    });
  }
}
