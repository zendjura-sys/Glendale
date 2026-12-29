import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/ui/menu.dart';
import 'package:gamecon/widgets.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    await loadTestFonts();
  });

  for (final light in [false, true]) {
    testWidgets('Небезпечні дії стоять окремо внизу, довге меню гортається (light=$light)', (tester) async {
      palette = light ? arcticPalette : neonPalette;
      addTearDown(() => palette = neonPalette);
      tester.view.physicalSize = const Size(360, 560);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final key = GlobalKey();
      String? picked;
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          home: Builder(builder: (context) => Scaffold(body: Center(child: TextButton(
            onPressed: () async => picked = await showGcSheet<String>(context, builder: (sheet) => Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
              child: SheetActions(children: [
                SheetAction(icon: LucideIcons.trash2, label: 'Видалити', color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
                SheetAction(icon: LucideIcons.reply, label: 'Відповісти', onTap: () {}),
                SheetAction(icon: LucideIcons.pin, label: 'Закріпити', onTap: () {}),
                SheetAction(icon: LucideIcons.copy, label: 'Копіювати текст', onTap: () {}),
                SheetAction(icon: LucideIcons.pencil, label: 'Редагувати', onTap: () {}),
                SheetAction(icon: LucideIcons.bookmark, label: 'Зберегти', onTap: () {}),
                SheetAction(icon: LucideIcons.share2, label: 'Поділитися', onTap: () {}),
                SheetAction(icon: LucideIcons.eyeOff, label: 'Не цікаво', onTap: () {}),
                SheetAction(icon: LucideIcons.languages, label: 'Перекласти', onTap: () {}),
                SheetAction(icon: LucideIcons.archive, label: 'В архів', onTap: () {}),
              ]),
            )),
            child: const Text('меню'),
          )))),
        ),
      ));
      await tester.tap(find.text('меню'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byType(MenuGroup), findsNWidgets(2));
      await tester.ensureVisible(find.text('Видалити'));
      await tester.pumpAndSettle();
      expect(tester.getTopLeft(find.text('Видалити')).dy, greaterThan(tester.getTopLeft(find.text('В архів')).dy));
      await expectReadable(tester);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/menu-actions-${light ? 'light' : 'dark'}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
        });
      }
      await tester.tap(find.text('Видалити'));
      await tester.pumpAndSettle();
      expect(picked, 'delete');
    });
  }
}
