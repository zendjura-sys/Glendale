// Підписи TalkBack: у lib немає кнопок зі значками без назви, а помічники TapLabel і ControlLabel
// справді дають назву, роль і стан.
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';

/// Вміст дужок, що відкриваються в [start] (рядки з дужками всередині пропускаємо).
String argumentsAt(String source, int start) {
  var depth = 0;
  String? quote;
  for (var i = start; i < source.length; i++) {
    final char = source[i];
    if (quote != null) {
      if (char == r'\') {
        i++;
      } else if (char == quote) {
        quote = null;
      }
    } else if (char == "'" || char == '"') {
      quote = char;
    } else if ('([{'.contains(char)) {
      depth++;
    } else if (')]}'.contains(char) && --depth == 0) {
      return source.substring(start, i + 1);
    }
  }
  return source.substring(start);
}

void main() {
  test('кожна IconButton має назву для TalkBack', () {
    final missing = <String>[];
    for (final file in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'))) {
      final source = file.readAsStringSync();
      for (final match in RegExp(r'\bIconButton(\.filled|\.filledTonal|\.outlined)?\(').allMatches(source)) {
        final args = argumentsAt(source, match.end - 1);
        if (!RegExp('tooltip:|semanticLabel:').hasMatch(args)) {
          missing.add('${file.path}:${'\n'.allMatches(source.substring(0, match.start)).length + 1}');
        }
      }
    }
    expect(missing, isEmpty, reason: 'Додайте tooltip: tr(…)');
  });

  Future<void> pump(WidgetTester tester, Widget child) => tester.pumpWidget(
        MaterialApp(theme: gameConTheme(), home: Scaffold(body: Center(child: child))),
      );

  testWidgets('TapLabel називає кнопку й читає стан', (tester) async {
    final handle = tester.ensureSemantics();
    var taps = 0;
    await pump(tester, TapLabel('Колір', selected: true, child: GestureDetector(onTap: () => taps++, child: const SizedBox.square(dimension: 48, child: ColoredBox(color: Colors.red)))));
    expect(tester.getSemantics(find.bySemanticsLabel('Колір')), isSemantics(label: 'Колір', isButton: true, isSelected: true, hasTapAction: true));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await tester.tap(find.byType(TapLabel));
    expect(taps, 1);
    handle.dispose();
  });

  testWidgets('ControlLabel дає назву перемикачу', (tester) async {
    final handle = tester.ensureSemantics();
    await pump(tester, ControlLabel('Анкета', child: Switch(value: true, onChanged: (_) {})));
    expect(tester.getSemantics(find.bySemanticsLabel('Анкета')), isSemantics(label: 'Анкета', hasToggledState: true, isToggled: true, hasTapAction: true));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    handle.dispose();
  });

  testWidgets('Сегменти: вибраний позначено', (tester) async {
    final handle = tester.ensureSemantics();
    await pump(tester, Segmented(options: [SegmentOption('a', 'Нове'), SegmentOption('b', 'Чарти')], selected: 'a', onSelect: (_) {}));
    expect(tester.getSemantics(find.bySemanticsLabel('Нове')), isSemantics(isButton: true, isSelected: true));
    expect(tester.getSemantics(find.bySemanticsLabel('Чарти')), isSemantics(isButton: true, isSelected: false));
    handle.dispose();
  });
}
