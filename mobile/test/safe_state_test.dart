// Запит завершився, коли екран уже закрито: ані setState, ані context, ані вікно не роняють застосунок.
import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/safe_state.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Page extends StatefulWidget {
  const _Page(this.answer, this.log);
  final Future<void> answer;
  final List<Object?> log;

  @override
  State<_Page> createState() => _PageState();
}

class _PageState extends SafeState<_Page> {
  Session get session => AppScope.read(context).session;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      session;
      await widget.answer;
      setState(() => widget.log.add('setState'));
      widget.log.add(context.mounted);
      widget.log.add(session.myId);
      // Навмисне без перевірки: помічники самі знають, що екрана вже немає.
      // ignore: use_build_context_synchronously
      toast(context, 'Готово');
      // ignore: use_build_context_synchronously
      widget.log.add(await confirm(context, 'Видалити?'));
      // ignore: use_build_context_synchronously
      widget.log.add(await askText(context, 'Назва'));
    } catch (e) {
      widget.log.add(e);
    }
  }

  @override
  Widget build(BuildContext context) => const SizedBox();
}

void main() {
  testWidgets('відповідь після виходу з екрана нічого не ламає', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())..me = {'id': 7};
    final answer = Completer<void>();
    final log = <Object?>[];
    Widget app(Widget child) => MaterialApp(home: AppScope(session: session, player: TrackPlayer(), child: child));
    await tester.pumpWidget(app(_Page(answer.future, log)));
    await tester.pumpWidget(app(const SizedBox()));
    answer.complete();
    await tester.pump();
    expect(log, [false, 7, false, null]);
    expect(tester.takeException(), isNull);
  });

  test('усі екрани стоять на SafeState', () {
    final bad = [
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>())
        if (f.path.endsWith('.dart') && !f.path.endsWith('safe_state.dart') && f.readAsStringSync().contains(RegExp(r'\bextends State<'))) f.path,
    ];
    expect(bad, isEmpty);
  });
}
