// Інструменти чату: папки, дії над бесідою, пересилання, правила групи, сумісність. Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/chat.dart';
import 'package:gamecon/chat_tools.dart';
import 'package:gamecon/compatibility.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

Map<String, dynamic> _chat(int id, String title, {String? folder, bool pinned = false}) => {
  'id': id, 'type': 'group', 'title': title, 'avatar_url': null, 'peer': null, 'unread': 0, 'folder': folder, 'pinned': pinned, 'is_muted': false,
  'last_message': {'preview': 'Збір о 20:00', 'author': 'Олег', 'is_own': false, 'created_at': '2026-12-23T18:00:00Z'},
};

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    if (out != null) await loadTestFonts();
  });

  test('папки без повторів, за абеткою; причини сумісності', () {
    expect(chatFolders([_chat(1, 'А', folder: 'робота'), _chat(2, 'Б', folder: 'Ігри'), _chat(3, 'В', folder: 'Ігри'), _chat(4, 'Г')]), ['Ігри', 'робота']);
    expect(compatibilityReason({'type': 'games', 'count': 5, 'names': ['CS2', 'Dota 2']}), 'Спільні ігри: CS2, Dota 2 +3');
    expect(compatibilityReason({'type': 'time'}), 'Граєте в той самий час');
  });

  testWidgets('список: папка фільтрує, довгий дотик закріплює; правила групи зберігаються', (tester) async {
    final calls = <String>[];
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
      final session = Session(await SharedPreferences.getInstance())
        ..me = {'id': 1, 'name': 'Тоні Старк', 'username': 'tonny', 'role': 'user', 'plugins': {'chat_folders': true, 'mark_unread': true, 'slow_mode': true, 'group_automod': true}};
      tester.view.physicalSize = const Size(1080, 2340);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/messages', routes: [
        ShellRoute(
          builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
          routes: [GoRoute(path: '/messages', builder: (_, _) => const SizedBox())],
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
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }

      await settle();
      expect(find.text('Рейд у п’ятницю'), findsOneWidget);
      await tester.ensureVisible(find.text('Ігри'));
      await tester.tap(find.text('Ігри'));
      await settle();
      expect(find.text('Рейд у п’ятницю'), findsOneWidget);
      expect(find.text('Родина'), findsNothing);

      await tester.longPress(find.text('Рейд у п’ятницю'));
      await settle();
      await shot('chat-actions');
      expect(find.text('Папка: Ігри'), findsOneWidget);
      await tester.tap(find.text('Закріпити'));
      await settle();
      expect(calls, contains('POST /api/v1/site/messages/5/pin'));

      showModalBottomSheet<void>(
        context: tester.element(find.byType(MessagesScreen)),
        builder: (_) => AppScope(session: session, player: TrackPlayer(), child: GroupRules(conversation: {'id': 5, 'slow_seconds': 10, 'automod': {'links': true, 'words': ['спам']}}, onChanged: () async {})),
      );
      await settle();
      await shot('chat-rules');
      await tester.tap(find.text('30 с'));
      await settle();
      expect(calls, contains('POST /api/v1/site/messages/5/slow'));
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    }, () => MockClient((request) async {
      calls.add('${request.method} ${request.url.path}');
      final data = request.url.path == '/api/v1/messages' ? {'conversations': [_chat(5, 'Рейд у п’ятницю', folder: 'Ігри'), _chat(6, 'Родина')], 'unread': 0} : {'ok': true};
      return http.Response(jsonEncode(data), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    }));
  });
}
