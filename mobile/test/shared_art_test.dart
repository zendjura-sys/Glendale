// Обкладинка «переїжджає» з картки на сторінку ще до відповіді сервера й повертається тим самим шляхом.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/ui/shared_art.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

const _card = ValueKey('card-2'), _page = ValueKey('page');

class _Cover extends StatefulWidget {
  const _Cover(this.data);
  final Future<bool> data;
  @override
  State<_Cover> createState() => _CoverState();
}

class _CoverState extends State<_Cover> {
  bool ready = false;
  @override
  void initState() {
    super.initState();
    widget.data.then((_) => mounted ? setState(() => ready = true) : null);
  }

  @override
  Widget build(BuildContext context) => ArtLanding(tag: 'u:same', builder: (_, art) {
        const picture = ColoredBox(key: _page, color: Colors.red, child: SizedBox.expand());
        if (!ready && art == null) return const Text('скелет');
        return Align(alignment: Alignment.topCenter, child: SizedBox.square(dimension: 240, child: ready ? (art?.call(picture) ?? picture) : art!(null)));
      });
}

void main() {
  late Completer<bool> data;

  Future<GoRouter> open(WidgetTester tester, {bool still = false}) async {
    data = Completer();
    tester.view.physicalSize = const Size(400, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = GoRouter(routes: [
      ShellRoute(builder: (_, _, child) => Scaffold(body: child), routes: [
        GoRoute(
          path: '/',
          // Той самий автор тричі поспіль, як у стрічці.
          builder: (context, _) => ListView(children: [
            for (var i = 0; i < 3; i++)
              GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => context.push('/page'),
                child: SizedBox(
                  height: 200,
                  child: Align(alignment: Alignment.centerLeft, child: SharedArt(tag: 'u:same', child: SizedBox.square(dimension: 48, child: ColoredBox(key: ValueKey('card-$i'), color: Colors.blue)))),
                ),
              ),
          ]),
        ),
        GoRoute(path: '/page', builder: (_, _) => _Cover(data.future)),
      ]),
    ]);
    await tester.pumpWidget(MaterialApp.router(theme: gameConTheme(), routerConfig: router, builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(disableAnimations: still), child: child!)));
    return router;
  }

  testWidgets('летить саме торкнута картка, дані приходять під час польоту, назад — у неї ж', (tester) async {
    final router = await open(tester);
    await tester.tapAt(const Offset(300, 500));
    await tester.pump();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 60));
    final flying = tester.getRect(find.byKey(_card).last);
    expect(flying.top, lessThan(470));
    expect(flying.width, greaterThan(48));
    expect(find.text('скелет'), findsNothing);
    data.complete(true);
    await tester.pump();
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(tester.getSize(find.byKey(_page)), const Size(240, 240));

    router.pop();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 60));
    expect(tester.takeException(), isNull);
    await tester.pumpAndSettle();
    expect(tester.getRect(find.byKey(_card)), const Rect.fromLTWH(0, 476, 48, 48));
    expect(find.byKey(const ValueKey('card-0')), findsOneWidget);
  });

  testWidgets('зменшений рух і перехід за посиланням — звичайний скелет', (tester) async {
    await open(tester, still: true);
    await tester.tapAt(const Offset(300, 500));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 20));
    expect(find.text('скелет'), findsOneWidget);
    await tester.pumpAndSettle();

    final router = await open(tester);
    unawaited(router.push('/page'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 60));
    expect(find.text('скелет'), findsOneWidget);
    data.complete(true);
    await tester.pumpAndSettle();
    expect(find.byKey(_page), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
