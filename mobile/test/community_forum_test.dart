// Форум-канали, роль за реакцією та @ролі: дії, підказки й вузький екран.
// Знімки: SHOTS=1 flutter test test/community_forum_test.dart --update-goldens
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/community_forum.dart';
import 'package:gamecon/role_mentions.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/theme.dart';

final _topic = {
  'id': 4,
  'title': 'Як пройти рейд удвох?',
  'excerpt': 'Застрягли на другому босі. Хто проходив без цілителя?',
  'body': 'Застрягли на другому босі. Хто проходив без цілителя?',
  'user': {'name': 'Vito_Corleone', 'avatar_url': null},
  'is_pinned': true,
  'is_locked': false,
  'replies_count': 12,
  'created_at': '2026-12-22T10:00:00Z',
  'active_at': '2026-12-22T18:00:00Z',
};
final _reply = {
  'id': 9,
  'body': 'Беріть щит і більше аптечок, на другій фазі тримайтеся стіни.',
  'user': {'name': 'Peter_Clemenza', 'avatar_url': null},
  'created_at': '2026-12-22T12:00:00Z',
  'parent': {'id': 8, 'author': 'Vito_Corleone', 'body': 'А яка зброя краща?'},
};
final _picks = [
  {'emoji': '🔥', 'role_id': 1, 'name': 'Танк', 'color': '#ef4444'},
  {'emoji': '❤️', 'role_id': 2, 'name': 'Цілитель', 'color': '#22c55e'},
  {'emoji': '🎉', 'role_id': 3, 'name': 'Стрілець', 'color': '#6366f1'},
];
final _roles = [
  {'id': 1, 'name': 'Рейд 25', 'slug': 'рейд-25', 'color': '#ef4444', 'can': true},
  {'id': 2, 'name': 'Тихі', 'slug': 'тихі', 'color': null, 'can': false},
];

TextEditingValue _typed(String value) => TextEditingValue(text: value, selection: TextSelection.collapsed(offset: value.length));

Widget _app(Widget child) => MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(backgroundColor: voidColor, body: SingleChildScrollView(padding: const EdgeInsets.all(14), child: child)));

Widget _all() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      ForumTopicTile(topic: _topic, onTap: () {}),
      const SizedBox(height: 16),
      ForumEntry(entry: _reply, onReply: () {}, onDelete: () {}),
      const SizedBox(height: 16),
      RolePickButtons(items: _picks, mine: '❤️', onPick: (_) {}),
      const SizedBox(height: 16),
      RoleMentionBar(roles: roleMatches(_roles, _typed('Збір, @ре')), onPick: (_) {}),
    ]);

void main() {
  test('@роль підказується лише там, де її можна згадати', () {
    expect(roleMatches(_roles, _typed('Збір, @ре')).single['id'], 1);
    expect(roleMatches(_roles, _typed('@')).single['id'], 1);
    expect(roleMatches(_roles, _typed('пошта a@ре')), isEmpty);
    expect(roleMatches(_roles, _typed('@тих')), isEmpty);
    expect(withRole(_typed('Збір, @ре'), _roles.first).text, 'Збір, @рейд-25 ');
  });

  test('посилання на канал і тему відкриваються в застосунку', () {
    expect(appPathFor('/c/ua/channels/5?topic=7'), '/communities/ua/channels/5?topic=7');
    expect(appPathFor('/c/ua/channels'), '/communities/ua/channels');
  });

  testWidgets('кнопка ролі надсилає свою реакцію, а без права — неактивна', (tester) async {
    final sent = <String>[];
    await tester.pumpWidget(_app(RolePickButtons(items: _picks, mine: null, onPick: sent.add)));
    await tester.tap(find.text('Танк'));
    expect(sent, ['🔥']);
    await tester.pumpWidget(_app(RolePickButtons(items: _picks, mine: null)));
    await tester.tap(find.text('Танк'));
    expect(sent, ['🔥']);
  });

  testWidgets('блоки вміщуються на 320 dp зі збільшеним текстом', (tester) async {
    tester.view.physicalSize = const Size(320, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(MediaQuery(data: const MediaQueryData(size: Size(320, 1400), textScaler: TextScaler.linear(1.5)), child: _all())));
    expect(tester.takeException(), isNull);
  });

  testWidgets('знімок', (tester) async {
    final onest = FontLoader('Onest');
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
      onest.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
    }
    await onest.load();
    await (FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'))).load();
    tester.view.physicalSize = const Size(1080, 1500);
    tester.view.devicePixelRatio = 2.75;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(_all()));
    await tester.pump();
    await expectLater(find.byType(Scaffold), matchesGoldenFile('../../shots16/e32_app_forum.png'));
  }, skip: Platform.environment['SHOTS'] != '1');
}
