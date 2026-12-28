import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/family_map.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/widgets.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  test('мітка з події чи чату відкривається на мапі', () {
    expect(appPathFor('/f/corleone/map?mark=5'), '/families/corleone?tab=map&mark=5');
    expect(appPathFor('/f/corleone/map'), '/families/corleone?tab=map');
  });

  testWidgets('мапа: два пальці збільшують, дотик вибирає й ставить мітку', (tester) async {
    int? picked;
    Offset? placed;
    Offset? placing;
    late StateSetter refresh;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: ListView(children: [
          StatefulBuilder(builder: (_, set) {
            refresh = set;
            return FamilyMapCanvas(
              image: const ColoredBox(color: Colors.green),
              ratio: 2,
              marks: const [
                {'id': 1, 'kind': 'meet', 'title': 'Збір', 'x': 0.25, 'y': 0.5},
              ],
              selected: picked,
              onSelect: (id) => picked = id,
              placing: placing,
              onPlace: (at) => placed = at,
            );
          }),
          const SizedBox(height: 2000),
        ]),
      ),
    ));
    await tester.pump();
    final box = tester.getRect(find.byType(FamilyMapCanvas));
    await tester.tap(find.byType(MarkDot));
    expect(picked, 1);

    final before = tester.getCenter(find.byType(MarkDot));
    final center = box.center;
    final a = await tester.startGesture(center - const Offset(20, 0));
    final b = await tester.startGesture(center + const Offset(20, 0));
    for (var i = 1; i <= 6; i++) {
      await a.moveTo(center - Offset(20.0 + i * 10, 0));
      await b.moveTo(center + Offset(20.0 + i * 10, 0));
      await tester.pump();
    }
    await a.up();
    await b.up();
    await tester.pumpAndSettle();
    // Мітка від’їхала від центра, але сама не виросла.
    expect(tester.getCenter(find.byType(MarkDot)).dx, lessThan(before.dx - 40));
    expect(tester.getSize(find.byType(MarkDot).first).width, 30);

    for (var i = 0; i < 6; i++) {
      await tester.tap(find.byIcon(LucideIcons.minus), warnIfMissed: false);
      await tester.pump();
    }
    refresh(() => placing = const Offset(.5, .5));
    await tester.pump();
    await tester.tapAt(box.topLeft + Offset(box.width * .75, box.height * .25));
    await tester.pump(const Duration(milliseconds: 400));
    expect(placed!.dx, closeTo(.75, .01));
    expect(placed!.dy, closeTo(.25, .01));
    expect(find.byType(RoundIcon), findsNWidgets(2));
  });
}
