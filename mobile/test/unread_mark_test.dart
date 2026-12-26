import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart' show whatsNewVersion;
import 'package:gamecon/chat.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Чат відкривається на рисці «Нові повідомлення» і позначає прочитаним лише побачене.
void main() {
  final out = Platform.environment['SHOTS'];
  final key = GlobalKey();
  final posts = <(String, Object?)>[];

  setUpAll(() async {
    if (out == null) return;
    final font = FontLoader('Onest');
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
      font.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
    }
    await font.load();
    await (FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'))).load();
  });

  Map<String, dynamic> message(int id) => {
        'id': id, 'conversation_id': 7, 'type': 'text', 'body': 'Рядок $id${id % 5 == 0 ? ' — довший, щоб перенісся й мав іншу висоту, ніж сусідні' : ''}',
        'user': {'id': 9, 'name': 'Марта', 'username': 'marta'}, 'created_at': '2026-12-26T18:00:00Z', 'attachments': <dynamic>[], 'reactions': <dynamic>[],
      };

  Future<void> run(WidgetTester tester, Map<String, dynamic>? mark, Future<void> Function(List<int> reads, void Function(int) add, Future<void> Function([int]) settle, Future<void> Function(String) shot) act) async {
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    final reads = <int>[];
    var last = 60;
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'plugins': <String, dynamic>{}};
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/messages/7', routes: [
        ShellRoute(
          builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
          routes: [GoRoute(path: '/messages/7', builder: (_, _) => const ChatScreen(id: 7))],
        ),
      ]);
      await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
      Future<void> settle([int ticks = 12]) async {
        for (var i = 0; i < ticks; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      await settle();
      await act(reads, (n) => last += n, settle, (name) async {
        if (out == null) return;
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      });
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 13));
      await tester.pump();
    }, () => MockClient((request) async {
          Object data = <String, dynamic>{};
          if (request.method == 'POST') posts.add((request.url.path, request.body.isEmpty ? null : jsonDecode(request.body)));
          if (request.url.path == '/api/v1/messages/7/read') reads.add((jsonDecode(request.body) as Map)['message_id'] as int);
          if (request.url.path == '/api/v1/messages/7') {
            data = {
              'conversation': {'id': 7, 'type': 'direct', 'title': 'Марта', 'peer': {'id': 9, 'username': 'marta', 'name': 'Марта'}, 'can_write': true, 'unread_mark': mark, 'pins': <dynamic>[], 'members': <dynamic>[]},
              'history': {'has_more': false, 'messages': [for (var i = 1; i <= last; i++) message(i)]},
            };
          }
          return http.Response(jsonEncode(data), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }));
  }

  testWidgets('відкриття на рисці, лічильник і прочитане лише до видимого', (tester) async {
    await run(tester, {'after': 20, 'first_id': 21, 'count': 40, 'far': false}, (reads, add, settle, shot) async {
      expect(find.text('Нові повідомлення · 40'), findsOneWidget);
      expect(tester.getCenter(find.text('Нові повідомлення · 40')).dy, lessThan(260));
      expect(reads.single, inInclusiveRange(22, 45));
      expect(find.text('${60 - reads.single}'), findsOneWidget);
      await shot('app');

      // Нове під час читання: рядок лишається на місці, лічильник росте.
      final row = find.text('Рядок 23', findRichText: true);
      final top = tester.getTopLeft(row).dy;
      add(3);
      await settle(50);
      expect(tester.getTopLeft(row).dy, closeTo(top, 1));
      expect(find.text('${63 - reads.single}'), findsOneWidget);

      await tester.tap(find.text('${63 - reads.single}'));
      await settle();
      expect(reads.last, 63);
      expect(find.byTooltip('Меню бесіди'), findsOneWidget);
    });
  });

  testWidgets('без непрочитаного — кінець чату; понад 200 — кінець і кнопка вгору', (tester) async {
    await run(tester, null, (reads, _, _, _) async {
      expect(find.textContaining('Нові повідомлення'), findsNothing);
      expect(find.textContaining('Рядок 60', findRichText: true), findsOneWidget);
      expect(reads, [60]);
    });
    await run(tester, {'after': 0, 'first_id': 1, 'count': 201, 'far': true}, (_, _, _, shot) async {
      expect(find.textContaining('Рядок 60', findRichText: true), findsOneWidget);
      expect(find.text('До першого непрочитаного'), findsOneWidget);
      await shot('far');
    });
  });

  testWidgets('вибір кількох: порядок чату, копіювання й вихід кнопкою «Назад»', (tester) async {
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String;
      return null;
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    await run(tester, null, (_, _, settle, shot) async {
      Finder row(int id) => find.textContaining('Рядок $id', findRichText: true);
      Future<void> start() async {
        await tester.longPress(row(59));
        await settle();
        await tester.tap(find.text('Вибрати'));
        await settle();
      }

      await start();
      await tester.tap(row(57), warnIfMissed: false);
      await settle(3);
      expect(find.text('Вибрано: 2'), findsOneWidget);
      await shot('select');
      await tester.tap(find.byTooltip('Копіювати'));
      await settle(3);
      expect(copied, 'Марта: Рядок 57\nМарта: Рядок 59');
      expect(find.textContaining('Вибрано'), findsNothing);

      await tester.pump(const Duration(seconds: 6));
      await start();
      await tester.binding.handlePopRoute();
      await settle(3);
      expect(find.textContaining('Вибрано'), findsNothing);
      expect(row(59), findsOneWidget);
      // Чужі повідомлення не видалити: кнопка неактивна, запитів не було.
      expect(posts.where((p) => p.$1.endsWith('/delete')), isEmpty);
    });
  });
}
