// Особиста бесіда з ботом: смужка «це бот» і кнопка вимкнення. Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/chat.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  final out = Platform.environment['GC_SHOTS'];

  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    if (out == null) return;
    await loadTestFonts();
  });

  for (final light in [false, true]) {
    final label = 'bot-dm-${light ? 'light' : 'dark'}';
    testWidgets('бесіда з ботом: вимкнути й увімкнути — $label', (tester) async {
      var enabled = true;
      final calls = <String>[];
      Map<String, dynamic> respond(http.Request request) {
        final p = request.url.path;
        calls.add('${request.method} $p ${request.body}');
        if (request.method == 'PUT' && p.endsWith('/messages/5/bot')) {
          enabled = (jsonDecode(request.body) as Map)['enabled'] == true;
          return {'ok': true, 'enabled': enabled, 'message': enabled ? 'Бота «Кубик» знову ввімкнено.' : 'Бота «Кубик» вимкнено: він більше не писатиме вам.'};
        }
        if (p.endsWith('/api/v1/messages/5')) {
          return {
            'conversation': {
              'id': 5, 'type': 'group', 'title': 'Кубик', 'avatar_url': null, 'peer': null, 'can_write': true, 'is_muted': false, 'read_up_to': 0, 'members_count': 1,
              'bot': {'app_id': 2, 'name': 'Кубик', 'avatar': null, 'enabled': enabled},
            },
            'history': {
              'has_more': false,
              'messages': [
                {'id': 1, 'conversation_id': 5, 'type': 'text', 'body': 'Привіт! Я нагадаю про збір сім’ї о 20:00.', 'user': null, 'bot': {'name': 'Кубик', 'app_id': 2}, 'reply_to': null, 'preview': 'Привіт!', 'attachments': [], 'created_at': '2026-12-19T18:00:00Z', 'edited_at': null, 'reactions': []},
              ],
            },
          };
        }
        return {'ok': true};
      }

      await http.runWithClient(() async {
        SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
        final prefs = await SharedPreferences.getInstance();
        palette = light ? arcticPalette : neonPalette;
        addTearDown(() => palette = neonPalette);
        final session = Session(prefs)..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'user', 'plugins': {'gc_bots': true}};
        tester.view.physicalSize = const Size(1170, 2532);
        tester.view.devicePixelRatio = 3;
        tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
        addTearDown(tester.view.reset);
        final router = GoRouter(initialLocation: '/messages/5', routes: [
          ShellRoute(
            builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
            routes: [GoRoute(path: '/messages/5', builder: (_, _) => const ChatScreen(id: 5))],
          ),
        ]);
        final key = GlobalKey();
        await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
        Future<void> settle() async {
          for (var i = 0; i < 8; i++) {
            await tester.pump(const Duration(milliseconds: 100));
          }
        }

        Future<void> shot(String name) async {
          if (out == null) return;
          await tester.runAsync(() async {
            final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 1);
            final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
            File('$out/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
          });
        }

        await settle();
        expect(find.text('Це бот «Кубик». Він може писати вам і надсилати сповіщення.'), findsOneWidget);
        await shot(label);
        await tester.tap(find.text('Вимкнути бота'));
        await settle();
        expect(calls, contains('PUT /api/v1/site/messages/5/bot {"enabled":false}'));
        expect(find.text('Ви вимкнули бота «Кубик»: він не пише вам і не надсилає сповіщень.'), findsOneWidget);
        expect(find.text('Увімкнути'), findsOneWidget);
        await shot('$label-off');
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 5));
      }, () => MockClient((request) async => http.Response(jsonEncode(respond(request)), 200, headers: {'content-type': 'application/json; charset=utf-8'})));
    });
  }
}
