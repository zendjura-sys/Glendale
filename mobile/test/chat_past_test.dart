import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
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

/// «Перейти до дати»: вікно навколо дня, жива стрічка під ним не рухається й не стає прочитаною.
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

  // 300 рядків, по десять на день: 26 грудня — рядки 291–300.
  Map<String, dynamic> message(int id) => {
        'id': id, 'conversation_id': 7, 'type': 'text', 'body': 'Рядок $id${id % 7 == 0 ? ' — довший, щоб перенісся й мав іншу висоту, ніж сусідні' : ''}',
        'user': {'id': 9, 'name': 'Марта', 'username': 'marta'}, 'created_at': DateTime.utc(2026, 12, 26, 12).subtract(Duration(days: (300 - id) ~/ 10)).toIso8601String(),
        'attachments': <dynamic>[], 'reactions': <dynamic>[],
      };
  Finder row(int id) => find.textContaining(RegExp('^Рядок $id(?!\\d)'), findRichText: true);

  testWidgets('дата відкриває вікно, гортання довантажує в обидва боки, «До останніх» повертає', (tester) async {
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    final reads = <int>[];
    final asked = <String>[];
    var last = 300;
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
      expect(row(300), findsOneWidget);
      final read = reads.length;

      final chat = tester.state(find.byType(ChatScreen)) as dynamic;
      await chat.openDay(DateTime(2026, 12, 7));
      await settle();
      expect(asked.last, contains('date=2026-12-07'));
      expect(row(101), findsOneWidget);
      final top = tester.getTopLeft(row(101)).dy;
      expect(top, lessThan(330));
      expect(find.text('До останніх'), findsOneWidget);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/past.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }

      // Дотик до мітки дня відкриває календар.
      await tester.tap(find.byWidgetPredicate((w) => w is Semantics && (w.properties.label ?? '').contains('Перейти до дати')).first);
      await settle();
      expect(find.byType(CalendarDatePicker), findsOneWidget);
      tester.state<NavigatorState>(find.byType(Navigator).first).pop();
      await settle();

      // Нове в чаті: рядок на місці, прочитаним нічого не стало, лічильник на кнопці.
      last = 303;
      await settle(50);
      expect(tester.getTopLeft(row(101)).dy, closeTo(top, 1));
      expect(reads.length, read);
      expect(find.text('До останніх · 3'), findsOneWidget);

      final list = find.byType(CustomScrollView).last;
      await tester.drag(list, const Offset(0, 900));
      await settle();
      expect(asked.any((q) => q.contains('before=')), isTrue);
      for (var i = 0; i < 4; i++) {
        await tester.drag(list, const Offset(0, -1800));
        await settle();
      }
      expect(asked.any((q) => q.contains('after=')), isTrue);

      await tester.tap(find.text('До останніх · 3'));
      await settle();
      expect(row(303), findsOneWidget);
      expect(reads.last, 303);
      expect(find.textContaining('До останніх'), findsNothing);

      // Недавній день уже в стрічці — окреме вікно не потрібне.
      unawaited(chat.openDay(DateTime(2026, 12, 25)) as Future<void>);
      await settle(30);
      expect(row(281), findsOneWidget);
      expect(find.textContaining('До останніх'), findsNothing);

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 13));
      await tester.pump();
    }, () => MockClient((request) async {
          List<Map<String, dynamic>> rows(int from, int to) => [for (var i = math.max(1, from); i <= math.min(last, to); i++) message(i)];
          final q = request.url.queryParameters;
          Object data = <String, dynamic>{};
          if (request.url.path == '/api/v1/messages/7/read') reads.add((jsonDecode(request.body) as Map)['message_id'] as int);
          if (request.url.path == '/api/v1/messages/7') {
            data = {
              'conversation': {'id': 7, 'type': 'direct', 'title': 'Марта', 'peer': {'id': 9, 'username': 'marta', 'name': 'Марта'}, 'can_write': true, 'pins': <dynamic>[], 'members': <dynamic>[]},
              'history': {'has_more': true, 'messages': rows(last - 39, last)},
            };
          }
          if (request.url.path == '/api/v1/site/messages/7/day') {
            asked.add(request.url.query);
            final id = 291 - 10 * DateTime.utc(2026, 12, 26).difference(DateTime.parse('${q['date']}T00:00:00Z')).inDays;
            data = {'message_id': id, 'messages': rows(id - 10, id + 39), 'has_more': true, 'has_newer': id + 39 < last};
          }
          if (request.url.path == '/api/v1/site/messages/7/history') {
            asked.add(request.url.query);
            final before = int.tryParse(q['before'] ?? '');
            final after = int.tryParse(q['after'] ?? '');
            data = before != null ? {'messages': rows(before - 40, before - 1), 'has_more': before > 41} : {'messages': rows(after! + 1, after + 40), 'has_newer': after + 40 < last};
          }
          return http.Response(jsonEncode(data), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }));
  });
}
