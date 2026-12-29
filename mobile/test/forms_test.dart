import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fonts.dart';

/// Форми в шторках: невдале надсилання не з'їдає текст, закриття перепитує, кнопка доступна над клавіатурою.
void main() {
  setUpAll(loadTestFonts);

  Future<({TextEditingController title, List<String> sent, GlobalKey key})> open(WidgetTester tester, {required List<bool> answers, int extra = 6}) async {
    final title = TextEditingController();
    final others = [for (var i = 0; i < extra; i++) TextEditingController()];
    final sent = <String>[];
    final key = GlobalKey();
    tester.view.physicalSize = const Size(1080, 1920);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(RepaintBoundary(
      key: key,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: gameConTheme(),
        home: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: TextButton(
                onPressed: () => showGcSheet<bool>(
                  context,
                  form: true,
                  title: 'Нова новина',
                  builder: (_) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 8, children: [
                    GcField(controller: title, label: 'Заголовок'),
                    for (var i = 0; i < others.length; i++) GcField(controller: others[i], label: 'Поле ${i + 1}', maxLines: i == 0 ? 4 : 1, minLines: i == 0 ? 3 : null),
                    SendButton(
                      label: 'Опублікувати',
                      send: () async {
                        if (!filled(context, {'Заголовок': title})) return false;
                        sent.add(title.text);
                        return answers.removeAt(0);
                      },
                    ),
                  ]),
                ),
                child: const Text('Відкрити'),
              ),
            ),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('Відкрити'));
    await tester.pumpAndSettle();
    return (title: title, sent: sent, key: key);
  }

  testWidgets('порожнє поле називаємо, помилка лишає форму з текстом, успіх закриває', (tester) async {
    final form = await open(tester, answers: [false, true]);
    // Клавіатура відкрита: до кнопки догортаємо.
    tester.view.viewInsets = const FakeViewPadding(bottom: 900);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    final button = find.text('Опублікувати');
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    expect(tester.getBottomLeft(button).dy, lessThan(340));
    await tester.tap(button);
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.textContaining('Заповніть поле «Заголовок»'), findsOneWidget);
    expect(form.sent, isEmpty);

    await tester.ensureVisible(find.text('Заголовок').first);
    final height = tester.getSize(find.byType(GcField).first).height;
    await tester.enterText(find.byType(EditableText).first, 'Збір о сьомій');
    await tester.pumpAndSettle();
    expect(tester.getSize(find.byType(GcField).first).height, closeTo(height, 1), reason: 'поле не стрибає');
    expect(find.text('Заголовок'), findsWidgets, reason: 'підпис поля не зникає, коли в ньому є текст');
    if (Platform.environment['GC_SHOTS'] case final out?) {
      await tester.runAsync(() async {
        final image = await (form.key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/form.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    }
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pumpAndSettle();
    expect(find.text('Збір о сьомій'), findsOneWidget);
    await tester.tap(button);
    await tester.pumpAndSettle(const Duration(seconds: 5));
    expect(button, findsNothing);
    expect(form.sent, ['Збір о сьомій', 'Збір о сьомій']);
  });

  testWidgets('дотик повз і змах перепитують, лише якщо щось набрали', (tester) async {
    await open(tester, answers: [], extra: 1);
    await tester.tapAt(const Offset(180, 20));
    await tester.pumpAndSettle();
    expect(find.text('Опублікувати'), findsNothing);

    await tester.tap(find.text('Відкрити'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(EditableText).first, 'Чернетка');
    await tester.pumpAndSettle();
    await tester.tapAt(const Offset(180, 20));
    await tester.pumpAndSettle();
    expect(find.text('Закрити й втратити введене?'), findsOneWidget);
    await tester.tap(find.text('Скасувати'));
    await tester.pumpAndSettle();
    expect(find.text('Чернетка'), findsOneWidget);
    await tester.fling(find.text('Нова новина'), const Offset(0, 400), 1500);
    await tester.pumpAndSettle();
    expect(find.text('Закрити й втратити введене?'), findsOneWidget);
    await tester.tap(find.text('Закрити').last);
    await tester.pumpAndSettle();
    expect(find.text('Опублікувати'), findsNothing);
  });
}
