// Меню на малому телефоні: шторка не виходить за екран, усі пункти досяжні, розділи видно без прокрутки.
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/lobby.dart';
import 'package:gamecon/music_ui.dart';
import 'package:gamecon/nav_items.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);

  Future<Session> page(WidgetTester tester, Size size, void Function(BuildContext) open) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final session = Session(await SharedPreferences.getInstance())
      ..me = {
        'id': 1,
        'name': 'Марк',
        'role': 'admin',
        'plugins': {'ready_to_play': true, 'server_tournaments': true, 'account_switcher': true, 'game_nights': true, 'duels': true, 'nick_generator': true, 'status_emoji': true},
      };
    await tester.pumpWidget(MaterialApp(
      theme: gameConTheme(),
      home: AppScope(
        session: session,
        player: TrackPlayer(),
        child: Scaffold(body: Builder(builder: (context) => Center(child: TextButton(onPressed: () => open(context), child: const Text('open'))))),
      ),
    ));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    return session;
  }

  for (final size in const [Size(320, 568), Size(360, 640), Size(412, 860), Size(740, 360)]) {
    final name = '${size.width.toInt()}×${size.height.toInt()}';
    testWidgets('Меню треку в межах екрана: $name', (tester) async {
      await page(tester, size, (context) => showTrackMenu(context, {
        'id': 7,
        'source': 'local',
        'user_id': 1,
        'title': 'Дуже довга назва треку, яка не вміщається в один рядок телефона',
        'artist': 'Lumen Wave',
        'album': 'Нічний драйв',
      }, onRemove: () {}));
      final sheet = tester.getRect(find.byType(BottomSheet));
      expect((Offset.zero & size).contains(sheet.topLeft), isTrue);
      expect(sheet.right, lessThanOrEqualTo(size.width));
      expect(sheet.bottom, lessThanOrEqualTo(size.height));
      expect(tester.state<ScrollableState>(find.byType(Scrollable).last).position.maxScrollExtent, size.height < 560 ? greaterThan(0) : 0, reason: 'на телефоні меню влазить без прокрутки');
      // Рідкі дії — за «Ще»; останній пункт доїжджає в межі екрана.
      await tester.ensureVisible(find.text('Ще'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ще'));
      await tester.pumpAndSettle();
      final last = find.text('Видалити з сайту');
      await tester.ensureVisible(last);
      await tester.pumpAndSettle();
      expect(tester.getRect(last).bottom, lessThanOrEqualTo(size.height));
      expect(tester.takeException(), isNull);
    });

    testWidgets('Усі розділи видно без прокрутки: $name', (tester) async {
      final session = await page(tester, size, showDirectory);
      final list = tester.state<ScrollableState>(find.descendant(of: find.byType(GridView), matching: find.byType(Scrollable))).position;
      expect(session.navigation.zones[NavZone.more]!.length, greaterThan(12));
      expect(list.maxScrollExtent, 0);
      // Слова переносяться лише цілими: рядків не більше, ніж слів.
      for (final e in find.descendant(of: find.byType(GridView), matching: find.byType(RichText)).evaluate()) {
        final p = e.renderObject! as RenderParagraph;
        final label = p.text.toPlainText();
        if (label.runes.length < 2) continue; // значок
        final lines = p.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: label.length)).map((b) => b.top.round()).toSet().length;
        expect(lines, lessThanOrEqualTo(label.split(' ').length), reason: label);
      }
      expect(tester.getRect(find.byType(BottomSheet)).top, greaterThanOrEqualTo(0));
      expect(tester.takeException(), isNull);
    });
  }
}
