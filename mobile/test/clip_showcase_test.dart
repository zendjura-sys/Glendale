import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/clip_showcase.dart';

Map<String, dynamic> _clip(int id, {String visibility = 'all'}) => {'id': id, 'title': 'Кліп $id', 'provider_label': 'Відео', 'url': '/storage/$id.mp4', 'visibility': visibility};

Widget _wrap(Widget child) => MaterialApp(
  home: Scaffold(
    body: SingleChildScrollView(child: SizedBox(width: 360, child: child)),
  ),
);

void main() {
  testWidgets('порожню вітрину бачить лише власник', (tester) async {
    await tester.pumpWidget(_wrap(ClipShowcasePanel(clips: const [], isSelf: false, onSaved: () async {})));
    expect(find.text('Улюблені кліпи'), findsNothing);
    await tester.pumpWidget(_wrap(ClipShowcasePanel(clips: const [], isSelf: true, onSaved: () async {})));
    expect(find.text('Улюблені кліпи'), findsOneWidget);
    expect(find.text('Вибрати'), findsOneWidget);
  });

  testWidgets('кліп відкривається лише після натискання', (tester) async {
    final opened = <String>[];
    await tester.pumpWidget(_wrap(ClipTile(clip: _clip(1, visibility: 'friends'), onOpen: opened.add)));
    expect(find.text('Лише друзі · Відео'), findsOneWidget);
    expect(opened, isEmpty);
    await tester.tap(find.text('Кліп 1'));
    expect(opened.single, endsWith('/storage/1.mp4'));
  });

  testWidgets('порядок кнопками, додавання, прибирання й межа', (tester) async {
    List<int>? saved;
    await tester.pumpWidget(
      _wrap(
        ClipShowcaseEditor(
          data: {
            'max': 3,
            'pinned': [1, 2],
            'clips': [_clip(1), _clip(2), _clip(3), _clip(4)],
          },
          onSave: (ids) async => saved = ids,
        ),
      ),
    );
    await tester.tap(find.byTooltip('Вище: Кліп 2'));
    await tester.pump();
    await tester.tap(find.text('Кліп 3'));
    await tester.pump();
    // Місць більше немає: четвертий не додається.
    expect(find.text('Вітрина повна. Приберіть кліп, щоб додати інший'), findsOneWidget);
    await tester.tap(find.text('Кліп 4'));
    await tester.pump();
    await tester.tap(find.byTooltip('Прибрати: Кліп 1'));
    await tester.pump();
    await tester.tap(find.text('Зберегти'));
    await tester.pumpAndSettle();
    expect(saved, [2, 3]);
    expect(tester.takeException(), isNull);
  });
}
