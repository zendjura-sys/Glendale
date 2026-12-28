// Відмова в заявці: готова відповідь, своя — у готові, строк; що бачить кандидат. Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/decline_sheet.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/theme_controller.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  testWidgets('готова відповідь, своя відповідь і строк', (tester) async {
    final puts = <Object?>[];
    final client = MockClient((request) async {
      if (request.method == 'PUT') puts.add((jsonDecode(request.body) as Map)['replies']);
      return http.Response('{}', 200);
    });
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      ThemeController.instance.init(prefs);
      addTearDown(() => GlassStyle.current = const GlassStyle());
      final session = Session(prefs)..me = {'id': 1, 'name': 'Марко', 'username': 'marko'};
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final key = GlobalKey();
      Map<String, dynamic>? answer;
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            home: Scaffold(
              backgroundColor: const Color(0xFF17181B),
              body: SafeArea(
                child: Builder(
                  builder: (context) => Column(children: [
                    const DeclinedNote(data: {'reason': 'Потрібен мікрофон', 'retry_at': null}),
                    TextButton(
                      onPressed: () async => answer = await askDecline(context, name: 'New_Man', repliesPath: '/x', replies: const {
                        'own': ['Приходьте після вайпу'],
                        'ready': ['Зараз немає вільних місць.', 'Потрібен мікрофон і час увечері.'],
                        'max': 10,
                      }),
                      child: const Text('відхилити'),
                    ),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ));
      Future<void> settle() async {
        for (var i = 0; i < 12; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      await settle();
      expect(find.text('Можна подати знову.'), findsOneWidget);
      await tester.tap(find.text('відхилити'));
      await settle();
      expect(find.text('Зберегти як готову відповідь'), findsNothing);
      await tester.enterText(find.byType(TextField), 'Лише 18+');
      await settle();
      await tester.tap(find.text('Зберегти як готову відповідь'));
      await settle();
      expect(puts.single, ['Приходьте після вайпу', 'Лише 18+']);
      await tester.tap(find.text('Зараз немає вільних місць.').first);
      await tester.tap(find.text('Через 7 дн.'));
      await settle();
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          final data = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/decline.png').writeAsBytesSync(data!.buffer.asUint8List());
        });
      }
      await tester.ensureVisible(find.text('Відхилити'));
      await tester.tap(find.text('Відхилити'));
      await settle();
      expect(answer, {'reason': 'Зараз немає вільних місць.', 'days': 7});
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 6));
    }, () => client);
  });
}
