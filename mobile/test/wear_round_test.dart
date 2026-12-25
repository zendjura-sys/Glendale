// Круглий екран годинника: рядки не виходять за дугу, кнопки дзвінка й плеєра — теж, на малому й великому корпусі.
import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/wear.dart';
import 'package:gamecon/wear_round.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);

  Future<Session> open(WidgetTester tester, double side, Map<String, dynamic> demo, {double scale = 1}) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = Size(side, side);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final session = Session(await SharedPreferences.getInstance());
    await tester.pumpWidget(MaterialApp(
      theme: gameConTheme(),
      home: MediaQuery(
        data: MediaQueryData(size: Size(side, side), textScaler: TextScaler.linear(scale), disableAnimations: true),
        child: WearHome(session: session, demo: demo),
      ),
    ));
    await tester.pump(const Duration(milliseconds: 200));
    return session;
  }

  /// Найдальша точка елемента від центра екрана не далі за його край; [corner] — радіус кутів.
  void inside(WidgetTester tester, Finder finder, double side, {double corner = 24}) {
    for (final element in finder.evaluate()) {
      final box = element.renderObject! as RenderBox;
      final a = box.localToGlobal(Offset.zero), b = box.localToGlobal(box.size.bottomRight(Offset.zero));
      if (b.dy < 0 || a.dy > side) continue;
      final c = math.min(corner * (b.dx - a.dx) / box.size.width, (b.dy - a.dy) / 2);
      for (final x in [a.dx + c, b.dx - c]) {
        for (final y in [a.dy + c, b.dy - c]) {
          // Рядок, що саме йде за край, обрізає вже сам екран.
          if ((y - side / 2).abs() > side * 0.36) continue;
          expect((Offset(x, y) - Offset(side / 2, side / 2)).distance + c, lessThanOrEqualTo(side / 2 + 1), reason: '${element.widget} на $side');
        }
      }
    }
  }

  const list = {
    'name': 'Марк',
    'pulse': {'friends_online': 5, 'quests': {'done': 3, 'total': 4}, 'season': {'level': 12}},
    'chats': [
      {'id': 1, 'title': 'Олена', 'unread': 2, 'last_message': {'preview': 'Заходиш на рейд о 21:00?'}},
      {'id': 2, 'title': 'Scaletta Family', 'unread': 5, 'last_message': {'preview': 'Збір біля мерії'}},
    ],
    'ready': {},
  };

  for (final side in [192.0, 227.0, 240.0]) {
    testWidgets('Рядки списку лишаються в колі під час прокрутки: $side', (tester) async {
      await open(tester, side, list);
      final position = tester.state<ScrollableState>(find.byType(Scrollable).first).position;
      expect(position.maxScrollExtent, greaterThan(100));
      for (var at = 0.0; at <= position.maxScrollExtent; at += 17) {
        position.jumpTo(at);
        await tester.pump();
        inside(tester, find.byType(WearCard), side);
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('Дзвінок і плеєр на весь екран: $side', (tester) async {
      await open(tester, side, const {
        'calls': [
          {'id': 1, 'conversation_id': 1, 'caller': {'name': 'Олександра Константинопольська'}},
        ],
      });
      expect(find.text('Вхідний дзвінок'), findsOneWidget);
      inside(tester, find.byType(WearRoundButton), side, corner: 99);
      await open(tester, side, const {
        'player': true,
        'music': {'device': 'Pixel 9 · GameCon', 'title': 'Дуже довга назва треку, що не влазить', 'artist': 'Lumen Wave', 'playing': true, 'volume': 0.7},
      }, scale: 1.15);
      expect(find.byType(WearRoundButton), findsNWidgets(5));
      inside(tester, find.byType(WearRoundButton), side, corner: 99);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('Стиснутий рядок натискається там, де його видно', (tester) async {
    await open(tester, 227, list);
    final tile = find.widgetWithText(WearTile, 'Олена');
    final box = tester.renderObject<RenderBox>(tile);
    expect(tester.getCenter(tile).dx, closeTo(113.5, 1));
    final left = box.localToGlobal(Offset(1, box.size.height / 2));
    expect(tester.hitTestOnBinding(left).path.any((e) => e.target == box), isTrue);
  });
}
