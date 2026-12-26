// Ключові віджети без мережі: картка з вирізом (лобі, дописи, події), статус «Грає в…» і
// «Приєднатися до гри». Перевіряємо поведінку й розкладку, а не пікселі (знімки — notched_card_shot_test).
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/widgets/notched_card.dart';
import 'package:gamecon/playing.dart';
import 'package:gamecon/theme.dart';

Widget _app(Widget child) => MaterialApp(
      theme: ThemeData.dark(),
      home: Scaffold(body: Center(child: SizedBox(width: 360, child: child))),
    );

void main() {
  group('NotchedCard (блок лобі)', () {
    testWidgets('заголовок, мітка й вміст; мітка не наїжджає на заголовок', (tester) async {
      await tester.pumpWidget(_app(NotchedCard(
        title: const NotchTitle('Дуже довга назва блоку лобі, яка не вміщується в один рядок', icon: Icons.bolt),
        badge: const NotchBadge('LIVE', dot: Colors.green),
        child: const Text('Вміст блоку'),
      )));
      expect(find.text('LIVE'), findsOneWidget);
      expect(find.text('Вміст блоку'), findsOneWidget);
      final title = tester.getRect(find.byType(NotchTitle));
      final badge = tester.getRect(find.byType(NotchBadge));
      expect(title.right, lessThanOrEqualTo(badge.left));
      expect(tester.takeException(), isNull);
    });

    testWidgets('натискання спрацьовує, без мітки — звичайна картка', (tester) async {
      var taps = 0;
      await tester.pumpWidget(_app(NotchedCard(title: const NotchTitle('Події'), onTap: () => taps++, child: const Text('Сьогодні о 20:00'))));
      expect(find.byType(NotchBadge), findsNothing);
      await tester.tap(find.text('Сьогодні о 20:00'));
      expect(taps, 1);
    });

    test('контур з вирізом: без мітки — заокруглений прямокутник, з міткою — виріз у куті', () {
      const rect = Rect.fromLTWH(0, 0, 300, 120);
      final plain = notchedCardPath(rect, notch: Size.zero, radius: 16);
      expect(plain.contains(const Offset(295, 8)), isTrue);
      final notched = notchedCardPath(rect, notch: const Size(80, 30), radius: 16);
      expect(notched.contains(const Offset(290, 10)), isFalse, reason: 'кут під міткою вирізано');
      expect(notched.contains(const Offset(150, 60)), isTrue);
      expect(notched.contains(const Offset(290, 60)), isTrue);
    });
  });

  group('«Грає в…» і «Приєднатися»', () {
    testWidgets('бейдж показує гру й нотатку', (tester) async {
      await tester.pumpWidget(_app(const PlayingBadge({'kind': 'game', 'label': 'Counter-Strike 2', 'note': 'Mirage'})));
      expect(find.textContaining('Counter-Strike 2'), findsOneWidget);
      expect(find.textContaining('Mirage'), findsOneWidget);
    });

    testWidgets('без посилання підключення кнопки немає', (tester) async {
      await tester.pumpWidget(_app(const JoinGameButton({'kind': 'game', 'label': 'CS2'})));
      expect(find.textContaining('Приєднатися'), findsNothing);
    });

    testWidgets('адреса сервера копіюється в буфер', (tester) async {
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));

      await tester.pumpWidget(_app(const JoinGameButton({'kind': 'server', 'label': 'Majestic RP', 'join': '51.1.2.3:22005'})));
      expect(find.text('Приєднатися'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'^Приєднатися до гри')), findsOneWidget);
      await tester.tap(find.text('Приєднатися'));
      await tester.pump();
      expect(copied, '51.1.2.3:22005');
      // Тост ховається сам — даємо йому зникнути, щоб не лишилося таймерів.
      await tester.pump(const Duration(seconds: 6));
      await tester.pumpAndSettle();
    });

    testWidgets('кнопка помітна: колір акценту теми GameCon', (tester) async {
      await tester.pumpWidget(_app(const JoinGameButton({'join': 'steam://connect/1.2.3.4:27015'})));
      final box = tester.widget<Container>(find.ancestor(of: find.text('Приєднатися'), matching: find.byType(Container)).first);
      expect((box.decoration as BoxDecoration).color, green);
    });
  });
}
