// «Живе скло»: вікно виростає з кнопки, шапка стискається в капсулу, момент досягнення. Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/achievement_moment.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/ui/flat_glass.dart';
import 'package:gamecon/ui/header_capsule.dart';
import 'package:gamecon/ui/menu.dart';
import 'package:gamecon/widgets.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(loadTestFonts);

  Future<Session> open(WidgetTester tester, Widget page, {bool on = true, bool light = false, double text = 1, bool still = false, bool reader = false, Size size = const Size(390, 844)}) async {
    palette = light ? arcticPalette : neonPalette;
    addTearDown(() => palette = neonPalette);
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = size * 2;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'role': 'user', 'plugins': {'glass_motion': on}};
    await tester.pumpWidget(RepaintBoundary(
      key: const ValueKey('shot'),
      child: MaterialApp(
        key: UniqueKey(),
        debugShowCheckedModeBanner: false,
        theme: gameConTheme(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(text), disableAnimations: still, accessibleNavigation: reader),
          child: child!,
        ),
        home: AppScope(
          session: session,
          player: TrackPlayer(),
          child: Scaffold(
            body: Stack(fit: StackFit.expand, children: [
              Image.asset('assets/brand/lobby.webp', fit: BoxFit.cover, color: light ? Colors.white60 : Colors.black45, colorBlendMode: BlendMode.srcATop),
              page,
            ]),
          ),
        ),
      ),
    ));
    await tester.runAsync(() => precacheImage(const AssetImage('assets/brand/lobby.webp'), tester.element(find.byType(Scaffold))));
    await tester.pump(const Duration(milliseconds: 50));
    return session;
  }

  Future<void> shot(WidgetTester tester, String name, {bool readable = true}) async {
    expect(tester.takeException(), isNull);
    if (readable) await expectReadable(tester);
    if (out == null) return;
    await tester.runAsync(() async {
      final image = await tester.renderObject<RenderRepaintBoundary>(find.byKey(const ValueKey('shot'))).toImage(pixelRatio: 2);
      File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
    });
  }

  String? picked;
  Widget menu(Alignment at) => SafeArea(
        child: Align(
          alignment: at,
          child: Builder(
            builder: (button) => RoundIcon(
              icon: LucideIcons.plus,
              size: 48,
              tooltip: 'plus',
              onTap: () async => picked = await showGcSheet<String>(
                button,
                from: button,
                builder: (sheet) => Padding(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                  child: SheetActions(children: [
                    for (final (icon, label) in [(LucideIcons.search, 'Пошук у чаті'), (LucideIcons.bellOff, 'Вимкнути сповіщення'), (LucideIcons.headphones, 'Слухати музику разом'), (LucideIcons.wallpaper, 'Фон чату')])
                      SheetAction(icon: icon, label: label, onTap: () => Navigator.pop(sheet, label)),
                    SheetAction(icon: LucideIcons.trash2, label: 'Видалити', color: dangerSoft, onTap: () => Navigator.pop(sheet, 'x')),
                  ]),
                ),
              ),
            ),
          ),
        ),
      );
  final button = find.byTooltip('plus');

  for (final (name, at, light, text, size) in [
    ('morph-top', Alignment.topRight, false, 1.0, const Size(390, 844)),
    ('morph-bottom', Alignment.bottomLeft, true, 1.0, const Size(390, 844)),
    ('morph-big', Alignment.centerRight, false, 2.0, const Size(320, 640)),
  ]) {
    testWidgets('вікно виростає з кнопки й цілком на екрані: $name', (tester) async {
      await open(tester, menu(at), light: light, text: text, size: size);
      final from = tester.getRect(button);
      await tester.tap(button);
      await tester.pump();
      final glass = find.byWidgetPredicate((w) => w is FlatFrostedGlass && w.floating).last;
      expect(tester.getRect(glass).center.dx, moreOrLessEquals(from.center.dx, epsilon: 1));
      expect(tester.getSize(glass).width, moreOrLessEquals(from.width, epsilon: 1));
      await tester.pump(const Duration(milliseconds: 60));
      await shot(tester, '$name-mid', readable: false);
      await tester.pumpAndSettle();
      final box = tester.getRect(glass);
      expect((Offset.zero & size).contains(box.topLeft) && (Offset.zero & size).contains(box.bottomRight), isTrue, reason: '$box');
      await shot(tester, name);
      await tester.tap(find.text('Пошук у чаті'));
      await tester.pumpAndSettle();
      expect(picked, 'Пошук у чаті');
      expect(find.text('Пошук у чаті'), findsNothing);
    });
  }

  testWidgets('швидкі повторні дотики й поворот екрана не ламають вікно', (tester) async {
    await open(tester, menu(Alignment.topRight));
    for (var i = 0; i < 7; i++) {
      await tester.tapAt(tester.getCenter(button));
      await tester.pump(const Duration(milliseconds: 40));
    }
    expect(tester.takeException(), isNull);
    await tester.pumpAndSettle();
    if (find.text('Фон чату').evaluate().isEmpty) {
      await tester.tapAt(tester.getCenter(button));
      await tester.pumpAndSettle();
    }
    expect(find.text('Фон чату'), findsOneWidget);
    tester.view.physicalSize = const Size(844, 390) * 2;
    await tester.pump();
    await tester.pumpAndSettle();
    expect(find.text('Фон чату'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('вимкнено, зменшений рух чи TalkBack — звична шторка', (tester) async {
    for (final (on, still, reader) in [(false, false, false), (true, true, false), (true, false, true)]) {
      await open(tester, menu(Alignment.topRight), on: on, still: still, reader: reader);
      await tester.tap(button);
      await tester.pumpAndSettle();
      expect(find.byType(BottomSheet), findsOneWidget);
    }
  });

  testWidgets('шапка стискається в капсулу, дотик повертає вгору', (tester) async {
    final names = [for (var i = 0; i < 30; i++) Glass(child: SizedBox(height: 60, width: double.infinity, child: Text('Допис $i', style: body(14))))];
    await open(
      tester,
      HeaderCapsule(extent: 200, title: 'Софія Мельник', leading: const Avatar(name: 'Софія Мельник', size: 40), child: ScreenScroll(children: [const SizedBox(height: 200), ...names])),
    );
    expect(find.text('Софія Мельник'), findsNothing);
    await tester.drag(find.byType(ListView), const Offset(0, -500));
    await tester.pumpAndSettle();
    await shot(tester, 'capsule');
    await tester.tap(find.text('Софія Мельник'));
    await tester.pumpAndSettle();
    expect(find.text('Софія Мельник'), findsNothing);
    expect(find.text('Допис 0'), findsOneWidget);
  });

  final rare = {
    'level': null,
    'badges': [
      {'key': 'a', 'title': 'Легенда стрічки', 'icon': 'crown', 'rarity': 2.4},
      {'key': 'b', 'title': 'Перший запис', 'icon': 'pen-line', 'rarity': 80},
    ],
  };
  Widget moment(Map<String, dynamic> data) => Center(child: Builder(builder: (c) => TextButton(onPressed: () => showAchievements(c, data, username: 'mark'), child: const Text('го'))));

  for (final light in [false, true]) {
    testWidgets('рідкісне досягнення: медаль, кілька поспіль — разом (light=$light)', (tester) async {
      await open(tester, moment(rare), light: light);
      await tester.tap(find.text('го'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 230));
      await shot(tester, 'medal-spin-$light', readable: false);
      await tester.pump(const Duration(seconds: 2));
      expect(find.text('Легенда стрічки'), findsOneWidget);
      expect(find.textContaining('Перший запис'), findsOneWidget);
      await shot(tester, 'medal-$light');
      await tester.pump(const Duration(seconds: 4));
      await tester.pump(const Duration(seconds: 1));
      expect(find.text('Легенда стрічки'), findsNothing);
    });
  }

  testWidgets('рівень зі зменшеним рухом — одразу на місці; звичайні — одна капсула', (tester) async {
    await open(tester, moment({'level': {'level': 12, 'title': 'Ветеран'}, 'badges': []}), still: true);
    await tester.tap(find.text('го'));
    await tester.pump();
    expect(find.text('Рівень 12'), findsOneWidget);
    expect(tester.widget<ScaleTransition>(find.ancestor(of: find.text('Рівень 12'), matching: find.byType(ScaleTransition)).first).scale.value, 1);
    await tester.tap(find.text('Закрити'));
    await tester.pump();
    await tester.pump();
    expect(find.text('Рівень 12'), findsNothing);

    await open(tester, moment({'level': null, 'badges': [for (final t in ['Перший запис', 'Друг', 'Меломан']) {'key': t, 'title': t, 'icon': 'heart', 'rarity': 60}]}));
    await tester.tap(find.text('го'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Нові досягнення: Перший запис, Друг +1'), findsOneWidget);
    expect(find.byType(AchievementMoment), findsNothing);
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
  });
}
