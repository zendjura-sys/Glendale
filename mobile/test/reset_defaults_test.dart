// «Повернути типові»: кнопки немає, поки нічого не змінено; список змін; скидання лише свого розділу; «Повернути».
// Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/reset_defaults.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/theme_controller.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  testWidgets('скидає розділ і вміє повернути', (tester) async {
    final posts = <String>[];
    var changes = <Map<String, String>>[];
    final client = MockClient((request) async {
      final path = request.url.path;
      if (request.method == 'POST') {
        posts.add(path);
        changes = path.endsWith('/undo') ? [{'label': 'Тема', 'from': 'Світла', 'to': 'Як на пристрої'}] : [];
        return http.Response('{"ok":true}', 200);
      }
      if (path.contains('/settings/defaults/')) return http.Response.bytes(utf8.encode(jsonEncode({'changes': changes})), 200, headers: {'content-type': 'application/json; charset=utf-8'});
      return http.Response.bytes(utf8.encode(jsonEncode({'user': {'id': 1, 'name': 'Марко', 'username': 'marko'}})), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      ThemeController.instance.init(prefs);
      addTearDown(() => GlassStyle.current = const GlassStyle());
      final session = Session(prefs)..me = {'id': 1, 'name': 'Марко', 'username': 'marko'};
      tester.view.physicalSize = const Size(1170, 2100);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final key = GlobalKey();
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(backgroundColor: const Color(0xFF17181B), body: SafeArea(child: ListView(padding: const EdgeInsets.all(16), children: const [ResetDefaults(sections: ['appearance'])])))),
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
          File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }

      await settle();
      expect(find.text('Повернути типові'), findsNothing);

      changes = [{'label': 'Тема', 'from': 'Світла', 'to': 'Як на пристрої'}];
      ThemeController.instance.setGlass(const GlassStyle(look: GlassLook.flat));
      await settle();
      await shot('card');
      await tester.tap(find.text('Повернути типові'));
      await settle();
      expect(find.text('Тема'), findsOneWidget);
      expect(find.text('Світла → Як на пристрої', findRichText: true), findsOneWidget);
      expect(find.text('Скло'), findsOneWidget);
      await expectReadable(tester);
      await shot('dialog');

      await tester.tap(find.text('Повернути типові').last);
      await settle();
      expect(posts, ['/api/v1/site/settings/defaults/appearance']);
      expect(GlassStyle.current, const GlassStyle());
      expect(find.text('Повернути типові'), findsNothing);
      await shot('done');

      await tester.tap(find.text('Повернути'));
      await settle();
      expect(posts.last, '/api/v1/site/settings/defaults/appearance/undo');
      expect(GlassStyle.current.look, GlassLook.flat);
      expect(find.text('Повернути типові'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 1));
    }, () => client);
  });
}
