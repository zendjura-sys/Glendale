import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/back_swipe.dart';
import 'package:gamecon/kept_tabs.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

/// Системний жест «назад» Android 14+ (рушій надсилає його каналом flutter/backgesture).
Future<void> _send(WidgetTester tester, String method, [double progress = 0]) async {
  final start = method == 'startBackGesture' || method == 'updateBackGestureProgress';
  await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
    'flutter/backgesture',
    const StandardMethodCodec().encodeMethodCall(MethodCall(method, start ? {'touchOffset': [5.0, 300.0], 'progress': progress, 'swipeEdge': 0} : null)),
    (_) {},
  );
  await tester.pump();
}

void main() {
  final tabs = <String, Widget Function()>{'/a': () => const Center(child: Text('вкладка'))};
  GoRouter router({bool typed = false}) => GoRouter(
    initialLocation: '/a',
    routes: [
      ShellRoute(
        builder: (_, state, child) => KeptTabs(location: state.uri, tabs: const ['/a'], screens: tabs, child: child),
        routes: [
          GoRoute(path: '/a', builder: (_, state) => TabSlot.route(state, '/a', tabs['/a']!)),
          GoRoute(path: '/post', builder: (_, _) => const Center(child: Text('допис'))),
          GoRoute(path: '/edit', builder: (_, _) => PopScope(canPop: !typed, child: const Center(child: Text('чернетка')))),
        ],
      ),
    ],
  );

  Future<GoRouter> open(WidgetTester tester, List<String> path, {bool typed = false}) async {
    final r = router(typed: typed);
    await tester.pumpWidget(MaterialApp.router(theme: gameConTheme(), routerConfig: r));
    await tester.pumpAndSettle();
    for (final p in path) {
      r.push(p);
      await tester.pumpAndSettle();
    }
    return r;
  }

  const width = 800.0;
  double x(WidgetTester tester, String label) => tester.getCenter(find.text(label)).dx - width / 2;

  testWidgets('палець веде екран, поруч видно вкладку; скасування лишає все на місці', (tester) async {
    final r = await open(tester, ['/post']);
    await _send(tester, 'startBackGesture');
    // Повернули палець до самого краю й повели знову — екран усе ще за пальцем.
    await _send(tester, 'updateBackGestureProgress', .2);
    await _send(tester, 'updateBackGestureProgress');
    await _send(tester, 'updateBackGestureProgress', .4);
    expect(x(tester, 'допис'), closeTo(width * .4, 1));
    expect(x(tester, 'вкладка'), closeTo(-width * .6, 1));
    await _send(tester, 'cancelBackGesture');
    await tester.pumpAndSettle();
    expect(x(tester, 'допис'), closeTo(0, .1));
    expect(r.state.matchedLocation, '/post');
    expect(BackSwipe.instance.active, isFalse);
  });

  testWidgets('відпустили — екран доїжджає з того ж місця й відкривається попередній', (tester) async {
    final r = await open(tester, ['/post', '/edit']);
    await _send(tester, 'startBackGesture');
    await _send(tester, 'updateBackGestureProgress', .5);
    expect(x(tester, 'допис'), closeTo(-width * .5, 1));
    await _send(tester, 'commitBackGesture');
    // Без стрибка назад: екран не повертається під палець.
    await tester.pump(const Duration(milliseconds: 16));
    expect(x(tester, 'чернетка'), greaterThanOrEqualTo(width * .5 - 1));
    await tester.pumpAndSettle();
    expect(find.text('чернетка'), findsNothing);
    expect(x(tester, 'допис'), closeTo(0, .1));
    expect(r.state.matchedLocation, '/post');
    expect(BackSwipe.instance.active, isFalse);
  });

  testWidgets('незбережений текст: жест екран не веде й нічого не закриває', (tester) async {
    final r = await open(tester, ['/edit'], typed: true);
    await _send(tester, 'startBackGesture');
    await _send(tester, 'updateBackGestureProgress', .6);
    expect(BackSwipe.instance.active, isFalse);
    expect(x(tester, 'чернетка'), closeTo(0, .1));
    await _send(tester, 'commitBackGesture');
    await tester.pumpAndSettle();
    expect(r.state.matchedLocation, '/edit');
  });

  testWidgets('відкритий діалог: жест закриває його, екран під ним не рухається', (tester) async {
    await open(tester, ['/post']);
    showDialog<void>(context: tester.element(find.text('допис')), builder: (_) => const Center(child: Text('діалог')));
    await tester.pumpAndSettle();
    await _send(tester, 'startBackGesture');
    await _send(tester, 'updateBackGestureProgress', .5);
    expect(BackSwipe.instance.active, isFalse);
    expect(x(tester, 'допис'), closeTo(0, .1));
    await _send(tester, 'commitBackGesture');
    await tester.pumpAndSettle();
    expect(find.text('діалог'), findsNothing);
    expect(find.text('допис'), findsOneWidget);
  });
}
