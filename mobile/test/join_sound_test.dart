// Звук входу: набір, вибір надсилається на сервер, свій звук видаляється. Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/voice_live.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  setUpAll(loadTestFonts);

  for (final light in [false, true]) {
    testWidgets('вибір звуку входу: ${light ? 'світла' : 'темна'}', (tester) async {
      final sent = <String>[];
      String? choice = 'own';
      var own = true;
      await http.runWithClient(() async {
        SharedPreferences.setMockInitialValues({});
        palette = light ? arcticPalette : neonPalette;
        addTearDown(() => palette = neonPalette);
        final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Марко'};
        final key = GlobalKey();
        await tester.pumpWidget(RepaintBoundary(
          key: key,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            home: AppScope(session: session, player: TrackPlayer()..session = session, child: Scaffold(body: Builder(builder: (c) => Center(child: TextButton(onPressed: () => showJoinSound(c), child: const Text('Відкрити')))))),
          ),
        ));
        await tester.tap(find.text('Відкрити'));
        await tester.pumpAndSettle();
        await expectReadable(tester);
        final out = Platform.environment['GC_SHOTS'];
        if (out != null) {
          await tester.runAsync(() async {
            final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 1.5);
            File('$out/join-${light ? 'light' : 'dark'}.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
          });
        }
        await tester.tap(find.text('Видалити'));
        await tester.pumpAndSettle();
        expect(find.textContaining('Свій звук'), findsNothing);
        await tester.tap(find.textContaining('Дзвіночок'));
        await tester.pump(const Duration(milliseconds: 300));
        expect(sent, ['DELETE', 'PUT ding']);
      }, () => MockClient((request) async {
        if (request.url.path.endsWith('/voice/join-sound')) {
          if (request.method == 'DELETE') {
            (own, choice) = (false, null);
            sent.add('DELETE');
          } else if (request.method == 'PUT') {
            choice = (jsonDecode(request.body) as Map)['choice'] as String?;
            sent.add('PUT $choice');
          }
          return http.Response(jsonEncode({
            'choice': choice,
            'own': own ? {'id': 5, 'url': 'https://gamecon.test/own.mp3'} : null,
            'can_upload': true,
            'sounds': [
              for (final (id, name, emoji) in [('airhorn', 'Гудок', '📯'), ('applause', 'Оплески', '👏'), ('victory', 'Перемога', '🏆'), ('ding', 'Дзвіночок', '🔔')]) {'id': id, 'name': name, 'emoji': emoji, 'url': 'https://gamecon.test/$id.mp3'},
            ],
          }), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }
        return http.Response('{}', 200, headers: {'content-type': 'application/json'});
      }));
    });
  }
}
