import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/kept_tabs.dart';
import 'package:go_router/go_router.dart';

/// Екран із лічильником: стан живий, поки живий елемент.
class _Counter extends StatefulWidget {
  const _Counter(this.name);
  final String name;

  static final created = <String>[];

  @override
  State<_Counter> createState() => _CounterState();
}

class _CounterState extends State<_Counter> {
  int taps = 0;

  @override
  void initState() {
    super.initState();
    _Counter.created.add(widget.name);
  }

  @override
  Widget build(BuildContext context) => Center(
        child: TextButton(
          onPressed: () => setState(() => taps++),
          child: Text('${widget.name}:$taps ticker:${TickerMode.valuesOf(context).enabled}'),
        ),
      );
}

void main() {
  final screens = <String, Widget Function()>{
    '/a': () => const _Counter('a'),
    '/b': () => const _Counter('b'),
  };

  GoRouter router() => GoRouter(
        initialLocation: '/a',
        routes: [
          ShellRoute(
            builder: (_, state, child) => KeptTabs(location: state.uri, tabs: const ['/a', '/b'], screens: screens, child: child),
            routes: [
              GoRoute(path: '/a', builder: (_, state) => TabSlot.route(state, '/a', screens['/a']!)),
              GoRoute(path: '/b', builder: (_, state) => TabSlot.route(state, '/b', screens['/b']!)),
              GoRoute(path: '/post', builder: (_, _) => const Center(child: Text('post'))),
            ],
          ),
        ],
      );

  testWidgets('вкладка зберігає стан і зупиняє тикери, коли неактивна', (tester) async {
    _Counter.created.clear();
    final r = router();
    await tester.pumpWidget(MaterialApp.router(routerConfig: r));
    await tester.pumpAndSettle();

    await tester.tap(find.textContaining('a:0'));
    await tester.pump();
    await tester.tap(find.textContaining('a:1'));
    await tester.pump();
    expect(find.text('a:2 ticker:true'), findsOneWidget);

    r.go('/b');
    await tester.pumpAndSettle();
    expect(find.text('b:0 ticker:true'), findsOneWidget);
    // Вкладка «a» жива, але не малюється й без тикерів.
    expect(find.text('a:2 ticker:false', skipOffstage: false), findsOneWidget);

    r.go('/a');
    await tester.pumpAndSettle();
    expect(find.text('a:2 ticker:true'), findsOneWidget);
    expect(_Counter.created, ['a', 'b'], reason: 'екрани вкладок не створюються вдруге');

    // Інший екран поверх: вкладка прихована й не приймає дотиків, після повернення — той самий стан.
    r.push('/post');
    await tester.pumpAndSettle();
    expect(find.text('post'), findsOneWidget);
    r.pop();
    await tester.pumpAndSettle();
    expect(find.text('a:2 ticker:true'), findsOneWidget);
    expect(_Counter.created, ['a', 'b']);
  });

  testWidgets('адреса з параметрами будує екран наново', (tester) async {
    _Counter.created.clear();
    final r = router();
    await tester.pumpWidget(MaterialApp.router(routerConfig: r));
    await tester.pumpAndSettle();
    r.go('/b?x=1');
    await tester.pumpAndSettle();
    expect(find.text('b:0 ticker:true'), findsOneWidget);
    expect(_Counter.created, ['a', 'b']);
    r.go('/b');
    await tester.pumpAndSettle();
    // Корінь без параметрів — окремий живий екран вкладки.
    expect(_Counter.created, ['a', 'b', 'b']);
  });
}
