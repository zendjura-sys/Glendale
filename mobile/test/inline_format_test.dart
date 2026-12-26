import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/inline_format.dart';
import 'package:gamecon/parity.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _PreviewApi extends Api {
  _PreviewApi() : super(() => null);

  @override
  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body]) async {
    expect(path, Api.site('/articles/preview/render'));
    expect(body, {'body': '[b]Гра[/b]'});
    return {'html': '<p><strong>Гра</strong></p>'};
  }
}

class _Session extends Session {
  _Session(super.prefs);
  @override
  Api get api => _preview;
  final _preview = _PreviewApi();
}

void main() {
  test('Nested formatting preserves code and unknown tags', () {
    final spans = formattedSpans('**[i]Гра[/i]** <u>текст</u> `[b]код[/b]` <img>');
    expect(TextSpan(children: spans).toPlainText(), 'Гра текст [b]код[/b] <img>');
    expect(spans.first.style?.fontWeight, FontWeight.w700);
    expect((spans.first as TextSpan).children!.first.style?.fontStyle, FontStyle.italic);
  });

  testWidgets('Article preview displays the server result without changing the draft', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = _Session(await SharedPreferences.getInstance());
    await tester.pumpWidget(MaterialApp(
      theme: gameConTheme(),
      home: Scaffold(body: AppScope(session: session, player: TrackPlayer(), child: const ArticleEditScreen())),
    ));
    final input = find.byType(TextField).at(2);
    await tester.enterText(input, '[b]Гра[/b]');
    tester.testTextInput.hide();
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pump();
    final preview = find.text('Попередній перегляд');
    await tester.ensureVisible(preview);
    await tester.pumpAndSettle();
    await tester.tap(preview);
    await tester.pumpAndSettle();
    expect(find.text('Гра'), findsOneWidget);
    Navigator.pop(tester.element(find.byType(HtmlBlocks)));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(input).controller!.text, '[b]Гра[/b]');
  });

  testWidgets('Spoiler stays hidden until tapped', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: Text.rich(TextSpan(children: formattedSpans('||фінал||'))))));
    expect(find.text('фінал'), findsNothing);
    await tester.tap(find.text('Показати спойлер'));
    await tester.pump();
    expect(find.text('фінал'), findsOneWidget);
  });
}
