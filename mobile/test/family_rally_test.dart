// Терміновий збір: смужки немає, поки нема збору; «Їду» показує відповідь; виклик з міткою мапи.
// Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/family_rally.dart';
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

  test('хвилини округлюються вгору й не бувають від’ємними', () {
    final now = DateTime.utc(2026, 12, 26, 12);
    expect(rallyMinutes('2026-12-26T12:14:10Z', now), 15);
    expect(rallyMinutes('2026-12-26T11:59:00Z', now), 0);
    expect(rallyMinutes(null, now), 0);
  });

  testWidgets('виклик, відповідь і завершення', (tester) async {
    final posts = <(String, Object?)>[];
    Map<String, dynamic>? rally;
    final client = MockClient((request) async {
      final path = request.url.path;
      final sent = request.body.isEmpty ? null : jsonDecode(request.body);
      if (request.method == 'POST') {
        posts.add((path, sent));
        if (path.endsWith('/reply')) rally!['my'] = (sent as Map)['going'] == true ? 'going' : 'cant';
      }
      return http.Response.bytes(
        utf8.encode(jsonEncode({'rally': rally, 'can_call': true, 'wait_until': null, 'places': [{'id': 4, 'title': 'Склад у порту'}, {'id': 6, 'title': 'Банк на Легіоні'}], 'called': 3})),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    });
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      ThemeController.instance.init(prefs);
      addTearDown(() => GlassStyle.current = const GlassStyle());
      final session = Session(prefs)..me = {'id': 1, 'name': 'Марко', 'username': 'marko'};
      tester.view.physicalSize = const Size(1080, 1900);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final key = GlobalKey();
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
                    const RallyBar(slug: 'crl', padding: EdgeInsets.all(12)),
                    TextButton(onPressed: () => askRally(context, 'crl'), child: const Text('кликати')),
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

      Future<void> shot(String name) async {
        if (out == null) return;
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          final data = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/$name.png').writeAsBytesSync(data!.buffer.asUint8List());
        });
      }

      await settle();
      expect(find.text('Їду'), findsNothing);

      await tester.tap(find.text('кликати'));
      await settle();
      await tester.tap(find.text('Банк на Легіоні'));
      await settle();
      await shot('rally-form');
      rally = {
        'id': 9, 'place': 'Банк на Легіоні', 'note': 'Троє на двох авто', 'author': 'Vito Corleone', 'href': '/f/crl/map?mark=6', 'on_map': true,
        'expires_at': DateTime.now().add(const Duration(minutes: 12)).toUtc().toIso8601String(), 'my': null, 'own': false, 'can_close': true,
        'going': [{'id': 1, 'name': 'Vito', 'avatar_url': null}, {'id': 2, 'name': 'Rocco', 'avatar_url': null}], 'cant': 0,
      };
      await tester.tap(find.text('Покликати'));
      await settle();
      expect(posts.single.$1, endsWith('/f/crl/rally'));
      expect((posts.single.$2! as Map)['mark'], 6);
      expect(find.text('Їдуть: 2'), findsOneWidget);
      // Підказка «Покликали» зникає сама.
      await tester.pump(const Duration(seconds: 6));
      await settle();
      await shot('rally-bar');

      await tester.tap(find.text('Їду'));
      await settle();
      expect(posts.last.$1, endsWith('/rally/9/reply'));
      expect(find.text('Ви їдете'), findsOneWidget);
      await tester.tap(find.byTooltip('Завершити'));
      await settle();
      expect(posts.last.$1, endsWith('/rally/9/close'));
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 6));
    }, () => client);
  });
}
