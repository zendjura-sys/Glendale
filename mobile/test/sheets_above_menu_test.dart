// Шторки відкриваються над нижнім меню: раніше воно закривало «Зрозуміло» у вікні «Що нового».
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  test('showModalBottomSheet — лише в спільних помічниках', () {
    const allowed = {'lib/ui/feedback.dart', 'lib/core/widgets/arctic_glass/arctic_glass_sheet.dart'};
    final found = [
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>())
        if (f.path.endsWith('.dart') && !allowed.contains(f.path) && f.readAsStringSync().contains(RegExp(r'showModalBottomSheet\s*[<(]'))) f.path,
    ];
    expect(found, isEmpty, reason: 'Беріть showGcSheet або showRootSheet: інакше меню закриє кнопки шторки.');
  });

  testWidgets('кнопку шторки видно й можна натиснути, хоч під нею є меню', (tester) async {
    var menu = 0;
    var done = 0;
    await tester.pumpWidget(MaterialApp(
      home: Stack(children: [
        Navigator(onGenerateRoute: (_) => MaterialPageRoute<void>(builder: (inner) => Scaffold(
              body: Center(child: TextButton(
                onPressed: () => showRootSheet<void>(context: inner, builder: (_) => SizedBox(height: 200, child: Align(alignment: Alignment.bottomCenter, child: TextButton(onPressed: () => done++, child: const Text('Зрозуміло'))))),
                child: const Text('open'),
              )),
            ))),
        Positioned(left: 0, right: 0, bottom: 0, height: 90, child: GestureDetector(onTap: () => menu++, child: const ColoredBox(color: Colors.red))),
      ]),
    ));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Зрозуміло'));
    expect((done, menu), (1, 0));
  });
}
