import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart' show whatsNewVersion;
import 'package:gamecon/chat.dart';
import 'package:gamecon/kept_tabs.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/ui/thumb_bar.dart';
import 'package:gamecon/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  final out = Platform.environment['SHOTS'];
  final key = GlobalKey();

  // Шрифти — лише для знімків і один раз: повторне завантаження лишає незавершений кадр.
  setUpAll(() async {
    if (out == null) return;
    final onest = FontLoader('Onest');
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
      onest.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
    }
    await onest.load();
    await (FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'))).load();
  });

  Future<void> run(WidgetTester tester, String side, Future<void> Function(Session) act, {Size size = const Size(1170, 2532), bool light = false}) => http.runWithClient(() async {
        SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion, 'thumb.side': side});
        palette = light ? arcticPalette : neonPalette;
        addTearDown(() => palette = neonPalette);
        final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'plugins': {'hub': true}};
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        final router = GoRouter(initialLocation: '/messages', routes: [
          ShellRoute(
            builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
            routes: [GoRoute(path: '/messages', builder: (_, state) => TabSlot.route(state, '/messages', MessagesScreen.new))],
          ),
        ]);
        await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
        for (var i = 0; i < 12; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        await act(session);
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 13));
        // Останній кадр анімацій, що завершувалися під час закриття.
        await tester.pump();
      }, () => MockClient((_) async => http.Response(
            jsonEncode({
              'unread': 2,
              'conversations': [
                for (final (i, name) in ['Олег Коваль', 'Марта Лис', '[SCL] Scaletta', 'Ірина Бойко', 'Рейд у неділю', 'Андрій Гнатюк', 'Софія Мельник', 'Данило Кравець', 'Клан «Вовки»', 'Остання бесіда'].indexed)
                  {'id': i + 1, 'type': i == 2 || i == 4 || i == 8 ? 'group' : 'direct', 'title': name, 'unread': i < 2 ? 1 : 0, 'peer': {'username': 'user$i', 'is_online': i.isEven}, 'last_message': {'preview': 'Збір о 20:00', 'created_at': '2026-12-26T18:00:00Z', 'is_own': false}},
              ],
            }),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          )));

  Future<void> shot(WidgetTester tester, String name) async {
    if (out == null) return;
    await tester.runAsync(() async {
      final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
      File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
    });
  }

  Finder field() => find.byType(GcField);
  Finder action() => find.byTooltip('Нове повідомлення');

  testWidgets('типово все, як раніше: пошук угорі', (tester) async {
    await run(tester, 'off', (_) async {
      
      expect(tester.getCenter(field()).dy, lessThan(300));
      expect(find.byTooltip('Хаб'), findsOneWidget);
      await shot(tester, 'thumb-off');
    });
  });

  testWidgets('капсула над доком, кнопка — під вибрану руку, останній рядок не ховається', (tester) async {
    await run(tester, 'right', (session) async {
      final dock = tester.getRect(find.byKey(const ValueKey('bottom-bar-nav')));
      expect(tester.getRect(field()).bottom, lessThan(dock.top));
      expect(tester.getCenter(field()).dy, greaterThan(600));
      expect(tester.getCenter(action()).dx, greaterThan(tester.getCenter(field()).dx));
      final hub = find.byTooltip('Хаб');
      expect(tester.getCenter(hub).dx, lessThan(tester.getCenter(field()).dx), reason: 'сервери й канали — у капсулі ліворуч');
      expect((tester.getCenter(find.text('Усі')).dy - tester.getCenter(find.byWidgetPredicate((w) => w is Text && w.data == 'Чати' && w.style?.fontSize == 24)).dy).abs(), lessThan(4), reason: 'назва й фільтри — один рядок');
      expect(tester.getCenter(hub).dy, tester.getCenter(action()).dy);
      await shot(tester, 'thumb-right');

      // Фільтри гортаються вбік і ховаються за рискою, не налазячи на назву.
      final before = tester.getTopLeft(find.text('Непрочитані')).dx;
      await tester.drag(find.text('Непрочитані'), const Offset(-600, 0));
      await tester.pump(const Duration(milliseconds: 400));
      expect(tester.getTopLeft(find.text('Непрочитані')).dx, lessThan(before));
      expect(tester.getRect(find.text('Особисті')).right, lessThan(390));
      await shot(tester, 'thumb-scrolled');

      session.setThumbSide(ThumbSide.left);
      await tester.pump(const Duration(milliseconds: 300));
      expect(tester.getCenter(action()).dx, lessThan(tester.getCenter(field()).dx));
      expect(tester.getCenter(hub).dx, greaterThan(tester.getCenter(field()).dx));
      await shot(tester, 'thumb-left');

      for (var i = 0; i < 4; i++) {
        await tester.drag(find.byType(ListView).first, const Offset(0, -500));
        await tester.pump(const Duration(milliseconds: 600));
      }
      await tester.pump(const Duration(seconds: 1));
      expect(tester.getRect(find.text('Остання бесіда')).bottom, lessThan(tester.getRect(field()).top));
    });
  });

  testWidgets('клавіатура: док ховається, капсула — просто над нею, пошук працює', (tester) async {
    await run(tester, 'right', (_) async {
      await tester.tap(find.byType(TextField));
      tester.view.viewInsets = const FakeViewPadding(bottom: 900);
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byKey(const ValueKey('bottom-bar-nav')), findsNothing);
      expect(tester.getRect(field()).bottom, lessThan(844 - 300));
      expect(tester.getRect(field()).bottom, greaterThan(844 - 300 - 40));
      expect(tester.testTextInput.isVisible, isTrue);
      await tester.enterText(find.byType(TextField), 'Марта');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('Марта Лис'), findsOneWidget);
      expect(find.text('Олег Коваль'), findsNothing);
      await shot(tester, 'thumb-keyboard');
    });
  });

  testWidgets('світла тема', (tester) async {
    await run(tester, 'right', light: true, (_) async => shot(tester, 'thumb-light'));
  });

  testWidgets('планшет без змін', (tester) async {
    await run(tester, 'right', size: const Size(2400, 3840), (_) async {
      expect(find.byType(ThumbBar).evaluate().where((e) => ThumbBar.shows(e)), isEmpty);
      expect(tester.getCenter(field()).dy, lessThan(300));
    });
  });
}
