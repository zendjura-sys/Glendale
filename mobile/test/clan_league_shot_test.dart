// Ліга кланів: панель клану, таблиця й картки матчів (NotchedCard) — для огляду дизайну.
// Запуск знімка: SHOTS=1 flutter test test/clan_league_shot_test.dart --update-goldens
// Без SHOTS перевіряється лише, що екран будується без переповнень.
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/clan_league.dart';
import 'package:gamecon/core/widgets/notched_card.dart';
import 'package:gamecon/theme.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

Future<void> _fonts() async {
  final onest = FontLoader('Onest');
  for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
    onest.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
  }
  await onest.load();
  final lucide = FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'));
  await lucide.load();
}

Map<String, dynamic> _clan(int id, String name, String tag) => {'id': id, 'slug': tag.toLowerCase(), 'name': name, 'display_name': 'Клан «$name»', 'tag': tag};

final _season = {'id': 1, 'title': 'Зимовий сезон', 'status': 'open', 'is_live': true, 'starts_at': '2026-11-20T18:00:00Z', 'ends_at': '2026-12-31T18:00:00Z'};

Map<String, dynamic> _match(int id, String status, Map<String, dynamic> home, Map<String, dynamic> away, {int? hs, int? as, int? delta, int? reportedBy, String? note}) => {
      'id': id,
      'status': status,
      'home': home,
      'away': away,
      'home_score': hs,
      'away_score': as,
      'home_delta': delta,
      'away_delta': delta == null ? null : -delta,
      'reported_by_clan_id': reportedBy,
      'scheduled_at': status == 'challenged' ? '2026-12-02T19:00:00Z' : null,
      'note': note,
    };

Widget _screen() {
  final navi = _clan(1, 'Natus Vincere', 'NAVI');
  final vp = _clan(2, 'Virtus Pro', 'VP');
  final ast = _clan(3, 'Astralis', 'AST');
  return ListView(padding: const EdgeInsets.all(14), children: [
    NotchedCard(
      title: const NotchTitle('Таблиця', icon: LucideIcons.trophy),
      badge: NotchBadge('Триває', dot: green),
      child: LeagueTable(highlight: 1, rows: [
        {'place': 1, 'clan': navi, 'rating': 1031, 'played': 3, 'wins': 2, 'draws': 1, 'losses': 0},
        {'place': 2, 'clan': ast, 'rating': 1002, 'played': 2, 'wins': 1, 'draws': 0, 'losses': 1},
        {'place': 3, 'clan': vp, 'rating': 967, 'played': 3, 'wins': 0, 'draws': 1, 'losses': 2},
      ]),
    ),
    const SizedBox(height: 12),
    ClanLeaguePanel(
      clan: navi,
      onChanged: () async {},
      league: {
        'season': _season,
        'entry': {'place': 1, 'rating': 1031, 'played': 3, 'wins': 2, 'draws': 1, 'losses': 0},
        'can_manage': true,
        'can_join': false,
        'opponents': [
          {'id': 3, 'name': 'Клан «Astralis»', 'tag': 'AST', 'rating': 1002},
        ],
        'matches': [
          _match(11, 'challenged', ast, navi, note: 'bo3, Mirage'),
          _match(12, 'reported', navi, vp, hs: 2, as: 1, reportedBy: 2),
          _match(10, 'confirmed', navi, vp, hs: 3, as: 1, delta: 16),
        ],
      },
    ),
  ]);
}

void main() {
  final shots = Platform.environment.containsKey('SHOTS');
  testWidgets('Ліга кланів будується без переповнень', (tester) async {
    palette = neonPalette;
    tester.view.physicalSize = const Size(360 * 2, 1600 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: gameConTheme(), home: Scaffold(body: _screen())));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Прийняти'), findsOneWidget);
    expect(find.text('Підтвердити'), findsOneWidget);
    expect(find.text('Викликати на матч'), findsOneWidget);
  });
  testWidgets('Ліга кланів — знімок', skip: !shots, (tester) async {
    await _fonts();
    palette = neonPalette;
    tester.view.physicalSize = const Size(412 * 2, 1500 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: gameConTheme(),
      home: Scaffold(backgroundColor: voidColor, body: RepaintBoundary(key: const Key('shot'), child: ColoredBox(color: voidColor, child: _screen()))),
    ));
    await tester.pumpAndSettle();
    await expectLater(find.byKey(const Key('shot')), matchesGoldenFile('shots/clan_league_dark.png'));
  });
}
