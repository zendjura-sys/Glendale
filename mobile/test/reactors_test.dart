// Хто поставив реакцію: вкладки, «Показати ще» і помилка сервера. Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/core/theme/glass_theme.dart';
import 'package:gamecon/reactors.dart';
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

  testWidgets('вкладки фільтрують, сторінки додаються', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    ThemeController.instance.init(prefs);
    addTearDown(() => GlassStyle.current = const GlassStyle());
    final session = Session(prefs)..me = {'id': 1, 'name': 'Марко', 'username': 'marko'};
    tester.view.physicalSize = const Size(1080, 2300);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final key = GlobalKey();
    final asked = <String>[];
    Map<String, dynamic> person(int id, String name, String emoji, {bool friend = false}) => {'id': id, 'username': 'u$id', 'name': name, 'avatar_url': null, 'reaction': emoji, 'friend': friend};
    Future<void> settle() async {
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await http.runWithClient(() async {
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
              body: Builder(builder: (context) => Center(child: TextButton(onPressed: () => showReactors(context, '/posts/5/reactions'), child: const Text('далі')))),
            ),
          ),
        ),
      ));
      await settle();
      await tester.tap(find.text('далі'));
      await settle();
      expect(find.text('Марта'), findsOneWidget);
      expect(find.text('Друг'), findsOneWidget);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          final data = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/reactors.png').writeAsBytesSync(data!.buffer.asUint8List());
        });
      }
      await tester.tap(find.text('Показати ще'));
      await settle();
      expect(find.text('Ігор'), findsOneWidget);
      expect(find.text('Марта'), findsOneWidget);
      expect(find.text('Показати ще'), findsNothing);

      await tester.tap(find.text('😢 1'));
      await settle();
      expect(find.text('Немає доступу'), findsOneWidget);
      expect(asked, ['page=1', 'page=2', 'page=1&reaction=sad']);
    }, () => MockClient((request) async {
          asked.add(request.url.query);
          final q = request.url.queryParameters;
          final Object data = q['reaction'] != null
              ? {'message': 'Немає доступу'}
              : q['page'] == '1'
                  ? {'groups': [{'key': 'fire', 'count': 2}, {'key': 'sad', 'count': 1}], 'people': [person(1, 'Марта', 'fire', friend: true), person(2, 'Олег', 'sad')], 'next': 2}
                  : {'groups': const <Object>[], 'people': [person(3, 'Ігор', 'fire')], 'next': null};
          return http.Response.bytes(utf8.encode(jsonEncode(data)), q['reaction'] != null ? 403 : 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }));
  });
}
