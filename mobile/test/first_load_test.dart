// Дані не завантажилися: замість вічного скелетона — причина й «Спробувати ще раз»; показане раніше не зникає.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/safe_state.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Page extends StatefulWidget {
  const _Page(this.load);
  final Future<String> Function() load;

  @override
  State<_Page> createState() => _PageState();
}

class _PageState extends SafeState<_Page> with FirstLoad {
  String? data;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final next = await widget.load();
      setState(() => data = next);
    } catch (e) {
      loadFailed(e, first: data == null);
    }
  }

  @override
  Widget build(BuildContext context) => data == null ? firstLoad(const Text('скелетон'), _load) : Text(data!);
}

Future<void> _pump(WidgetTester tester, Widget child) async {
  SharedPreferences.setMockInitialValues({});
  final session = Session(await SharedPreferences.getInstance());
  await tester.pumpWidget(MaterialApp(home: AppScope(session: session, player: TrackPlayer(), child: Scaffold(body: child))));
}

void main() {
  testWidgets('перше завантаження не вдалося — пояснення й повтор', (tester) async {
    var calls = 0;
    await _pump(tester, _Page(() async => ++calls == 1 ? throw 'Немає мережі' : 'вміст'));
    await tester.pump();
    expect(find.text('скелетон'), findsNothing);
    expect(find.text('Немає мережі'), findsOneWidget);
    await tester.tap(find.text('Спробувати ще раз'));
    await tester.pumpAndSettle();
    expect(find.text('вміст'), findsOneWidget);
  });

  testWidgets('оновлення не вдалося — показане лишається', (tester) async {
    var calls = 0;
    late Future<void> Function() again;
    await _pump(
      tester,
      Remote(
        id: 'test',
        load: () async => ++calls == 1 ? {'v': 'вміст'} : throw 'Немає мережі',
        builder: (d, reload) {
          again = reload;
          return Text('${d['v']}');
        },
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('вміст'), findsOneWidget);
    await again();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('вміст'), findsOneWidget);
    expect(find.text('Не вдалося завантажити'), findsNothing);
    await tester.pumpAndSettle(const Duration(seconds: 6));
  });

  testWidgets('пізня відповідь на старий фільтр не підміняє нову', (tester) async {
    final old = Completer<Map<String, dynamic>>();
    Widget page(String f) => Remote(id: 'test', watch: f, load: () async => f == 'старий' ? old.future : {'v': f}, builder: (d, _) => Text('${d['v']}'));
    await _pump(tester, page('старий'));
    await _pump(tester, page('новий'));
    await tester.pumpAndSettle();
    old.complete({'v': 'старий'});
    await tester.pumpAndSettle();
    expect(find.text('новий'), findsOneWidget);
  });
}
