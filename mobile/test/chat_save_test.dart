import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat_save.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// «Зберегти листування» (T117): замовлення, очікування, готовий файл і межа на добу.
void main() {
  setUpAll(loadShotFonts);

  testWidgets('замовити, дочекатися й побачити файл', (tester) async {
    final sent = <String>[];
    var ready = false;
    Map<String, dynamic> item() => {'id': 4, 'status': ready ? 'ready' : 'pending', 'from': '2026-12-19', 'to': '2026-12-26', 'photos': true, 'size': 2500000, 'messages': 40, 'expires_at': DateTime.now().add(const Duration(hours: 23)).toUtc().toIso8601String(), 'name': 'chat.html'};
    final client = MockClient((r) async {
      if (r.method == 'POST') sent.add(r.body);
      return http.Response.bytes(utf8.encode(jsonEncode({'exports': sent.isEmpty ? [] : [item()], 'left': sent.isEmpty ? 1 : 0})), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    tester.view.physicalSize = const Size(780, 1300);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'username': 'tonny'};
      await tester.pumpWidget(RepaintBoundary(
        key: const ValueKey('shot'),
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(backgroundColor: voidColor, body: const SafeArea(child: ChatSave(conversationId: 7)))),
        ),
      ));
      Future<void> settle() async {
        for (var i = 0; i < 10; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      await settle();
      expect(find.text('Сьогодні можна ще 1 раз.'), findsOneWidget);
      await tester.tap(find.byType(GcSwitch));
      await tester.tap(find.text('Зберегти'));
      await settle();
      final body = jsonDecode(sent.single) as Map;
      expect(body['photos'], false);
      expect(DateTime.parse('${body['to']}').difference(DateTime.parse('${body['from']}')).inDays, inInclusiveRange(6, 7));
      expect(find.text('Готуємо. Можна закрити — повідомимо.'), findsOneWidget);
      ready = true;
      await tester.pump(const Duration(seconds: 3));
      await settle();
      expect(find.text('Завантажити'), findsOneWidget);
      expect(find.text('На сьогодні досить: до трьох файлів на добу.'), findsOneWidget);
      await tester.tap(find.text('Свої дні'));
      await settle();
      await saveShot(tester, 'chat_save');
      await tester.pumpWidget(const SizedBox());
    }, () => client);
  });
}
