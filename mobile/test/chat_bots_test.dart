// Боти в чаті: картки, кнопки, рядок команди й меню «/» будуються без переповнень на вузькому екрані.
// Знімок для огляду: SHOTS=/шлях/до/теки flutter test test/chat_bots_test.dart --update-goldens
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat_bots.dart';
import 'package:gamecon/theme.dart';

Future<void> _fonts() async {
  final onest = FontLoader('Onest');
  for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
    onest.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
  }
  await onest.load();
  final lucide = FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'));
  await lucide.load();
}

final _message = <String, dynamic>{
  'id': 4,
  'body': '📢 Збір сім’ї сьогодні о 20:00',
  'bot': {'name': 'Кубик', 'app_id': 3, 'avatar': null},
  'embeds': [
    {
      'title': 'Сімейний збір',
      'description': 'Місце: офіс на Вайнвуд\nДрес-код: **чорні костюми**',
      'color': 0xF59E0B,
      'fields': [
        {'name': 'Коли', 'value': '20:00', 'inline': true},
        {'name': 'Хто', 'value': 'Усі ранги', 'inline': true},
      ],
      'footer': {'text': 'Кубик · нагадування'},
    },
  ],
  'components': [
    {
      'type': 1,
      'components': [
        {'type': 2, 'style': 3, 'label': 'Буду', 'custom_id': 'yes'},
        {'type': 2, 'style': 4, 'label': 'Не зможу', 'custom_id': 'no'},
        {'type': 2, 'style': 5, 'label': 'Карта', 'url': 'https://gamecon.online'},
      ],
    },
  ],
};

final _commands = <Map<String, dynamic>>[
  {'id': 1, 'name': 'roll', 'description': 'Кинути кубик', 'bot': {'name': 'Кубик'}, 'options': [{'name': 'sides', 'type': 4}]},
  {'id': 2, 'name': 'rules', 'description': 'Правила сервера', 'bot': {'name': 'Кубик'}, 'options': []},
  {'id': 3, 'name': 'help', 'description': 'Що вміє бот', 'bot': {'name': 'Кубик'}, 'options': []},
];

Widget _bubble(List<Widget> children) => Align(
      alignment: Alignment.centerLeft,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 320),
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        decoration: BoxDecoration(color: card, borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: children),
      ),
    );

Widget _screen() => ListView(padding: const EdgeInsets.all(12), children: [
      _bubble([
        Text('Кубик', style: body(12.5, color: ink, weight: FontWeight.w700)),
        const SizedBox(height: 3),
        Text(_message['body'] as String, style: body(15, color: ink)),
        BotEmbeds(embeds: [for (final e in _message['embeds'] as List) Map<String, dynamic>.from(e as Map)]),
        BotComponents(message: _message, onResult: (_) {}),
      ]),
      _bubble([
        Text('Кубик · Бачите лише ви', style: body(12.5, color: ink, weight: FontWeight.w700)),
        const BotInteractionLine(interaction: {'name': 'roll', 'user': 'Олег Коваль'}),
        Text('🎲 Олег кидає кубик…', style: body(15, color: ink)),
        const BotEmbeds(embeds: [
          {'title': 'Результат', 'description': 'Випало **17**', 'color': 0x6366F1},
        ]),
      ]),
      _bubble([const BotThinking(name: 'Кубик')]),
      const SizedBox(height: 12),
      BotSlashMenu(commands: slashMatches(_commands, '/'), onPick: (_) {}),
    ]);

void main() {
  test('Меню «/» підбирає команди за початком назви', () {
    expect(slashMatches(_commands, '/r').map((c) => c['name']), ['roll', 'rules']);
    expect(slashMatches(_commands, '/roll 20').map((c) => c['name']), ['roll']);
    expect(slashMatches(_commands, 'roll'), isEmpty);
    expect(slashMatches(_commands, '/xyz'), isEmpty);
  });

  testWidgets('Картки й кнопки бота будуються без переповнень', (tester) async {
    palette = neonPalette;
    tester.view.physicalSize = const Size(360 * 2, 1400 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: gameConTheme(), home: Scaffold(body: _screen())));
    await tester.pump();
    expect(tester.takeException(), isNull);
    expect(find.text('Буду'), findsOneWidget);
    expect(find.text('Сімейний збір'), findsOneWidget);
    expect(find.text('/rules'), findsOneWidget);
  });

  final shots = Platform.environment['SHOTS'];
  testWidgets('Боти в чаті — знімок', skip: shots == null, (tester) async {
    await _fonts();
    palette = neonPalette;
    tester.view.physicalSize = const Size(412 * 2, 900 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: gameConTheme(),
      home: Scaffold(backgroundColor: voidColor, body: RepaintBoundary(key: const Key('shot'), child: ColoredBox(color: voidColor, child: _screen()))),
    ));
    await tester.pump();
    await expectLater(find.byKey(const Key('shot')), matchesGoldenFile('${shots ?? '.'}/android_bots.png'));
  });
}
