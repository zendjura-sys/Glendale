import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart' show whatsNewVersion;
import 'package:gamecon/chat.dart';
import 'package:gamecon/kept_tabs.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Запити на листування: окремий список, картки не відкриваються, рішення — над полем вводу.
void main() {
  final out = Platform.environment['SHOTS'];
  final key = GlobalKey();

  setUpAll(() async {
    if (out == null) return;
    final font = FontLoader('Onest');
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
      font.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
    }
    await font.load();
    await (FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'))).load();
  });

  Map<String, dynamic> chat(int id, String name) => {
        'id': id, 'type': 'direct', 'title': name, 'unread': 1, 'peer': {'id': 9, 'username': 'user$id', 'name': name},
        'last_message': {'preview': 'Привіт!', 'created_at': '2026-12-26T18:00:00Z', 'is_own': false},
      };

  testWidgets('список запитів, закриті картки й прийняття', (tester) async {
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    final calls = <String>[];
    var pending = true;
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'plugins': <String, dynamic>{}};
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/messages', routes: [
        ShellRoute(
          builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
          routes: [
            GoRoute(path: '/messages', builder: (_, state) => TabSlot.route(state, '/messages', MessagesScreen.new)),
            GoRoute(path: '/messages/:id', builder: (_, state) => ChatScreen(id: int.parse(state.pathParameters['id']!))),
          ],
        ),
      ]);
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router),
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
      expect(find.text('Олег Коваль'), findsOneWidget);
      expect(find.text('Незнайомець'), findsNothing);
      await tester.tap(find.text('Запити · 1'));
      await settle();
      expect(find.text('Олег Коваль'), findsNothing);
      await shot('requests');
      await tester.tap(find.text('Незнайомець'));
      await settle();
      await shot('request');
      await tester.tap(find.text('Кіберпанк'), warnIfMissed: false);
      await settle();
      expect(find.text('Прийміть запит, щоб відкривати посилання й файли.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
      await tester.tap(find.text('Прийняти'));
      await settle();
      expect(calls, ['POST /api/v1/site/messages/7/request']);
      expect(find.text('Прийняти'), findsNothing);
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 13));
      await tester.pump();
    }, () => MockClient((request) async {
          final path = request.url.path;
          Object data = <String, dynamic>{};
          if (path.endsWith('/request')) {
            calls.add('${request.method} $path');
            pending = false;
            data = {'ok': true};
          } else if (path == '/api/v1/messages') {
            data = {'unread': 0, 'conversations': [chat(1, 'Олег Коваль')], 'requests': pending ? [chat(7, 'Незнайомець')] : <dynamic>[]};
          } else if (path == '/api/v1/messages/7') {
            data = {
              'conversation': {...chat(7, 'Незнайомець'), 'can_write': true, 'request': pending, 'photos_from': pending ? [1] : null, 'pins': <dynamic>[], 'members': <dynamic>[]},
              'history': {
                'has_more': false,
                'messages': [
                  {
                    'id': 50, 'conversation_id': 7, 'type': 'text', 'body': 'Привіт! Глянь гру', 'user': {'id': 9, 'name': 'Незнайомець', 'username': 'user7'},
                    'created_at': '2026-12-26T18:00:00Z', 'attachments': <dynamic>[], 'reactions': <dynamic>[],
                    'card': {'kind': 'game', 'id': 3, 'title': 'Кіберпанк', 'hint': 'Гра', 'href': '/games/cyberpunk', 'image': null, 'tags': <dynamic>[]},
                  },
                ],
              },
            };
          }
          return http.Response(jsonEncode(data), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }));
  });
}
