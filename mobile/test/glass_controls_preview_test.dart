// Усі прості елементи на склі: чипи, списки, плитки, поля, кнопки, календар, годинник, шторка.
// Знімки — GC_SHOTS=dir flutter test test/glass_controls_preview_test.dart
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/ui/flat_glass.dart';
import 'package:gamecon/ui/glass_controls.dart';
import 'package:gamecon/widgets.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fonts.dart';

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    if (out != null) await loadTestFonts();
  });

  for (final light in [false, true]) {
    testWidgets('elements stay flat glass: ${light ? 'light' : 'dark'}', (tester) async {
      palette = light ? arcticPalette : neonPalette;
      addTearDown(() => palette = neonPalette);
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final key = GlobalKey();
      String? picked = 'day';
      late BuildContext page;

      Future<void> shot(String name) async {
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        if (out == null) return;
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/controls-$name-${light ? 'light' : 'dark'}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
        });
      }

      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          locale: const Locale('uk'),
          localizationsDelegates: GlobalMaterialLocalizations.delegates,
          supportedLocales: const [Locale('uk')],
          home: Stack(fit: StackFit.expand, children: [
            Image.asset('assets/brand/lobby.webp', fit: BoxFit.cover),
            ColoredBox(color: light ? const Color(0x99ffffff) : const Color(0x73000000)),
            Scaffold(
              body: StatefulBuilder(builder: (context, set) {
                page = context;
                return BackdropGroup(
                  child: ListView(padding: const EdgeInsets.fromLTRB(12, 50, 12, 20), children: [
                    Glass(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      const CardTitle('Нове голосування', icon: LucideIcons.vote),
                      GcField(controller: TextEditingController(text: 'Збір у суботу?'), label: 'Питання'),
                      const SizedBox(height: 10),
                      GlassDropdown<String>(
                        label: 'Триває', value: picked,
                        items: const [
                          DropdownMenuItem(value: 'six', child: Text('6 годин')),
                          DropdownMenuItem(value: 'day', child: Text('добу')),
                          DropdownMenuItem(value: 'week', child: Text('тиждень')),
                        ],
                        onChanged: (v) => set(() => picked = v),
                      ),
                      const SizedBox(height: 10),
                      Wrap(spacing: 8, runSpacing: 8, children: [
                        FilterChip(label: const Text('Олег'), selected: true, onSelected: (_) {}),
                        FilterChip(label: const Text('Ірина'), onSelected: (_) {}),
                        ActionChip(label: const Text('+ варіант'), onPressed: () {}),
                        InputChip(label: const Text('Рейд'), onDeleted: () {}),
                      ]),
                      const SizedBox(height: 10),
                      SegmentedButton<bool>(
                        segments: const [ButtonSegment(value: false, label: Text('Рішення')), ButtonSegment(value: true, label: Text('Вибори'))],
                        selected: const {false}, onSelectionChanged: (_) {},
                      ),
                    ])),
                    const SizedBox(height: 10),
                    for (final on in [true, false]) ...[
                      GlassOption(selected: on, onTap: () {}, child: Padding(padding: const EdgeInsets.all(14), child: Row(children: [
                        Icon(on ? LucideIcons.globe : LucideIcons.lock, size: 20, color: ink), const SizedBox(width: 12),
                        Expanded(child: Text(on ? 'Відкрита спільнота' : 'Закрита спільнота', style: body(14.5, weight: FontWeight.w600))),
                      ]))),
                      const SizedBox(height: 8),
                    ],
                    Glass(child: Column(children: [
                      SwitchListTile(value: true, onChanged: (_) {}, title: const Text('Сповіщення')),
                      SwitchListTile(value: false, onChanged: (_) {}, title: const Text('Звук')),
                      CheckboxListTile(value: true, onChanged: (_) {}, title: const Text('Нагадати за годину')),
                      CheckboxListTile(value: false, onChanged: (_) {}, title: const Text('Лише друзям')),
                      Slider(value: .4, onChanged: (_) {}),
                    ])),
                    const SizedBox(height: 10),
                    PrimaryButton(label: 'Створити', onPressed: () {}),
                    const SizedBox(height: 8),
                    GhostButton(label: 'Скасувати', onPressed: () {}),
                  ]),
                );
              }),
            ),
          ]),
        ),
      ));
      if (out != null) {
        await tester.runAsync(() => precacheImage(const AssetImage('assets/brand/lobby.webp'), page));
      }
      expect(find.byType(FlatFrostedGlass), findsWidgets);
      await shot('page');

      await tester.tap(find.text('добу'));
      await shot('menu');
      await tester.tap(find.text('тиждень').last);
      await tester.pumpAndSettle();
      expect(picked, 'week');

      final date = pickGlassDate(context: page, firstDate: DateTime(2026, 12), lastDate: DateTime(2027, 12), initialDate: DateTime(2026, 12, 23));
      await shot('date');
      Navigator.of(page, rootNavigator: true).pop();
      await date;
      final time = pickGlassTime(context: page, initialTime: const TimeOfDay(hour: 20, minute: 0));
      await shot('time');
      Navigator.of(page, rootNavigator: true).pop();
      await time;

      final ok = confirm(page, 'Видалити голосування?', text: 'Відповіді людей теж зникнуть.');
      await shot('dialog');
      Navigator.of(page, rootNavigator: true).pop(false);
      expect(await ok, isFalse);
      await tester.pumpAndSettle();
    });
  }
}
