// Превʼю каталогів у стилі сімей: клани/гільдії й спільноти-«сервери».
// Знімки лише локально: GC_SHOTS=dir flutter test test/catalogs_preview_test.dart
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/clans.dart';
import 'package:gamecon/communities.dart';
import 'package:gamecon/community_shell.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

class _Catalogs extends StatelessWidget {
  const _Catalogs();

  @override
  Widget build(BuildContext context) => ScreenScroll(children: [
        PageTitle('Клани й гільдії'),
        const CatalogStatsCard(title: 'Грайте командою', text: 'Знайдіть клан для своєї гри або зберіть власний склад.', tiles: [('128', 'Кланів і гільдій'), ('37', 'Іде набір'), ('2.4K+', 'Гравців у складах')]),
        const SizedBox(height: 12),
        const ClanTile({'slug': 'navi', 'tag': 'NAVI', 'name': 'Natus Vincere', 'type_label': 'Клан', 'members_count': 24, 'pending': true, 'game': {'name': 'Counter-Strike 2'}}),
        const SizedBox(height: 10),
        const ClanCard({'slug': 'raid', 'tag': 'WOLF', 'name': 'Iron Wolves', 'type_label': 'Гільдія', 'members_count': 312, 'is_recruiting': true, 'verified': true, 'description': 'Рейди щочетверга, DKP, дружня атмосфера й голосові кімнати.', 'game': {'name': 'World of Warcraft'}}),
        const SizedBox(height: 10),
        CommunityCard(community: const {'slug': 'retro', 'name': 'Ретро ігри', 'type': 'group', 'privacy': 'open', 'category_label': 'Ігри', 'status': 'Говоримо про класику 90-х і 2000-х', 'members_count': 5400, 'online_count': 213, 'is_verified': true}),
      ]);
}

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    await loadTestFonts();
  });

  for (final light in [false, true]) {
    testWidgets('каталоги кланів і спільнот: ${light ? 'light' : 'dark'}', (tester) async {
      SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
      final prefs = await SharedPreferences.getInstance();
      palette = light ? arcticPalette : neonPalette;
      addTearDown(() => palette = neonPalette);
      final session = Session(prefs)..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'user'};
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3.0;
      tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/catalog-preview', routes: [
        ShellRoute(
          builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
          routes: [GoRoute(path: '/catalog-preview', builder: (_, _) => const _Catalogs())],
        ),
      ]);
      final key = GlobalKey();
      await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pump(const Duration(seconds: 2));
      expect(find.text('213 онлайн'), findsOneWidget);
      expect(find.text('Набір відкрито'), findsOneWidget);
      await expectReadable(tester);
      if (out != null) {
        await tester.runAsync(() async {
          final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
          final image = await boundary.toImage(pixelRatio: 1);
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/catalogs-${light ? 'light' : 'dark'}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
        });
      }
      await tester.pumpWidget(const SizedBox());
    });
  }
}
