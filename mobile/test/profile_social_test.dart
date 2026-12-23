import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/profile_social.dart';

Widget _wrap(Widget child) => MaterialApp(
  home: Scaffold(
    body: Center(child: SizedBox(width: 520, child: child)),
  ),
);

void main() {
  testWidgets('рядок статусу: «дивлюся» з кнопкою «Дивитися разом»', (tester) async {
    await tester.pumpWidget(
      _wrap(
        const StatusChip(
          item: {
            'kind': 'watching',
            'sub': 'Дивиться',
            'label': 'Дюна',
            'action': {'label': 'Дивитися разом', 'href': '/cinema/party/ABC'},
          },
        ),
      ),
    );
    expect(find.text('Дюна'), findsOneWidget);
    expect(find.text('Дивитися разом'), findsOneWidget);
  });

  testWidgets('картка гравця: рівень, кількість, ім’я', (tester) async {
    await tester.pumpWidget(
      _wrap(
        SizedBox(
          width: 120,
          child: PlayerCardTile(
            card: const {
              'rarity': 'legend',
              'level': 42,
              'count': 2,
              'player': {'name': 'Nova'},
            },
          ),
        ),
      ),
    );
    expect(find.text('42'), findsOneWidget);
    expect(find.text('×2'), findsOneWidget);
    expect(find.text('Nova'), findsOneWidget);
    expect(rarityLabels['legend'], 'Легендарна');
  });
}
