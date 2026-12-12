// Превʼю нового скла (макети застосунку): шапка, заголовок з «назад», чипи, картки, док.
// Знімки лише локально: GC_SHOTS=dir flutter test test/glass_design_preview_test.dart
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

class _Families extends StatefulWidget {
  const _Families();

  @override
  State<_Families> createState() => _FamiliesState();
}

class _FamiliesState extends State<_Families> {
  String tab = 'all';

  @override
  Widget build(BuildContext context) {
    return ScreenScroll(children: [
      PageTitle('Сім’ї', subtitle: 'Об’єднуйся. Розвивайся. Перемагай.', back: true, trailing: PrimaryButton(label: 'Створити', icon: LucideIcons.plus, expand: false, compact: true, onPressed: () {})),
      HeroCard(title: 'GameCon', accent: 'Family', badge: 'Прем’єра', text: 'Велика родина гравців з тими ж цінностями!', children: [PrimaryButton(label: 'Приєднатися', expand: false, onPressed: () {})]),
      const SizedBox(height: 14),
      ChipRow(options: const [('all', 'Усі сім’ї'), ('my', 'Мої сім’ї'), ('inv', 'Запрошення'), ('top', 'Рейтинг')], selected: tab, onSelect: (v) => setState(() => tab = v)),
      const SizedBox(height: 14),
      for (final (name, meta) in [('Black Family', 'GTA RP • 24/7'), ('Los Santos Family', 'GTA RP • Дружня сім’я'), ('Vortex Family', 'Клан • Кіберкоманда')])
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Glass(
            padding: const EdgeInsets.all(14),
            onTap: () {},
            child: Row(children: [
              Avatar(name: name, size: 64),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(name, style: display(17)),
                  const SizedBox(height: 2),
                  Text(meta, style: body(13, color: muted)),
                  const SizedBox(height: 8),
                  Pill(label: 'Лідери: NikitaBlack', color: accent),
                ]),
              ),
              RoundIcon(icon: LucideIcons.chevronRight, onTap: () {}, size: 36),
            ]),
          ),
        ),
    ]);
  }
}

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    if (out != null) await loadTestFonts();
  });

  for (final light in [false, true]) {
    testWidgets('нове скло будується: ${light ? 'light' : 'dark'}', (tester) async {
      SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
      final prefs = await SharedPreferences.getInstance();
      palette = light ? arcticPalette : neonPalette;
      addTearDown(() => palette = neonPalette);
      final session = Session(prefs)
        ..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'admin', 'email': 'tony@example.com'}
        ..unreadChats = 3
        ..unreadNotifications = 12;
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3.0;
      tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/families', routes: [
        ShellRoute(
          builder: (_, _, child) => AppShell(session: session, player: TrackPlayer(), child: child),
          routes: [GoRoute(path: '/families', builder: (_, _) => const _Families())],
        ),
      ]);
      final key = GlobalKey();
      await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pump(const Duration(seconds: 2));
      expect(find.text('Усі сім’ї'), findsOneWidget);
      expect(find.byTooltip('Назад'), findsWidgets);
      if (out != null) {
        await tester.runAsync(() async {
          final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
          final image = await boundary.toImage(pixelRatio: 1);
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/glass-${light ? 'light' : 'dark'}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
        });
      }
      await tester.pumpWidget(const SizedBox());
    });
  }
}
