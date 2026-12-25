// Сім’ї й клани: завдання дня, випробувальний термін і скріми — тексти, дії та вузький екран.
// Знімки: SHOTS=1 flutter test test/group_features_test.dart --update-goldens
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/group_features.dart';
import 'package:gamecon/theme.dart';

Map<String, dynamic> _clan(int id, String tag, String name) => {'id': id, 'tag': tag, 'name': name, 'slug': tag.toLowerCase(), 'logo_url': null};

Map<String, dynamic> _scrim(String status, {bool turn = false, bool started = false, List<int>? score}) => {
  'id': 7,
  'status': status,
  'home': _clan(1, 'VOVK', 'Вовки'),
  'away': _clan(2, 'SOKIL', 'Сокіл'),
  'my_clan_id': 2,
  'starts_at': '2026-12-24T18:00:00Z',
  'started': started,
  'note': 'bo3, Mirage',
  'score': score,
  'my_turn': turn,
  'can_manage': true,
};

final _daily = {
  'tasks': [
    {'key': 'online', 'target': 3, 'progress': 3, 'done': true, 'mine': 1},
    {'key': 'messages', 'target': 20, 'progress': 7, 'done': false, 'mine': 2},
  ],
  'done': false,
  'streak': 4,
  'xp': 15,
  'min_contributors': 3,
};

Widget _app(Widget child) => MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(backgroundColor: voidColor, body: SingleChildScrollView(padding: const EdgeInsets.all(14), child: child)));

void main() {
  test('статус скріму залежить від сторони й рахунку', () {
    expect(scrimStatus(_scrim('pending', turn: true)), 'Чекає на вашу відповідь');
    expect(scrimStatus(_scrim('pending')), 'Чекаємо на суперника');
    expect(scrimStatus(_scrim('accepted', started: true)), 'Внесіть рахунок');
    // Мій клан — гість: 13:7 господарям означає поразку.
    expect(scrimStatus(_scrim('finished', score: [13, 7])), 'Поразка');
    expect(scrimStatus(_scrim('finished', score: [7, 13])), 'Перемога');
    expect(scrimStatus(_scrim('finished', score: [9, 9])), 'Нічия');
    expect(monthTitle('2026-11'), 'Листопад 2026');
  });

  testWidgets('картка скріму показує лише доречні дії', (tester) async {
    final sent = <String>[];
    await tester.pumpWidget(_app(ScrimCard(scrim: _scrim('pending', turn: true), act: (path, [_]) async {
        sent.add(path);
        return true;
      })));
    expect(find.text('Погодитись'), findsOneWidget);
    expect(find.text('Скасувати'), findsNothing);
    await tester.tap(find.text('Погодитись'));
    expect(sent, ['/7/accept']);

    await tester.pumpWidget(_app(ScrimCard(scrim: _scrim('finished', score: [13, 7]), act: (path, [_]) async => true)));
    expect(find.text('Інший час'), findsNothing);
    expect(find.text('13:7'), findsOneWidget);
  });

  testWidgets('блоки вміщуються на 320 dp зі збільшеним текстом', (tester) async {
    tester.view.physicalSize = const Size(320, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      _app(
        MediaQuery(
          data: const MediaQueryData(size: Size(320, 1400), textScaler: TextScaler.linear(1.5)),
          child: Column(children: [
            DailyTasksCard(_daily),
            const ProbationCard({'until': '2026-12-30T10:00:00Z', 'days_left': 4, 'due': false, 'mentor': 'Peter_Clemenza'}),
            ScrimCard(scrim: _scrim('reported', turn: true, score: [13, 10]), act: (path, [_]) async => true),
          ]),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('Днів поспіль: 4'), findsOneWidget);
    expect(find.text('Рахунок не той'), findsOneWidget);
  });

  testWidgets('знімок', (tester) async {
    final onest = FontLoader('Onest');
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
      onest.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
    }
    await onest.load();
    await (FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'))).load();
    tester.view.physicalSize = const Size(1080, 2760);
    tester.view.devicePixelRatio = 2.75;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      _app(
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          DailyTasksCard(_daily),
          const SizedBox(height: 12),
          const ProbationCard({'until': '2026-12-30T10:00:00Z', 'days_left': 4, 'due': false, 'mentor': 'Peter_Clemenza'}),
          const SizedBox(height: 12),
          ClanScrimsPanel(
            slug: 'sokil',
            onChanged: () async {},
            board: {
              'can_manage': true,
              'record': {'wins': 3, 'draws': 1, 'losses': 2},
              'items': [_scrim('pending', turn: true), _scrim('finished', score: [7, 13])],
            },
          ),
        ]),
      ),
    );
    await tester.pump();
    await expectLater(find.byType(Scaffold), matchesGoldenFile('../../shots16/e31_app_groups.png'));
  }, skip: Platform.environment['SHOTS'] != '1');
}
