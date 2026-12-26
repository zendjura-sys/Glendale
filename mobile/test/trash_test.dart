import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/trash.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// Кошик (T121): повернути — одним дотиком, назавжди — лише після підтвердження.
void main() {
  setUpAll(loadShotFonts);

  testWidgets('кошик показує, скільки лишилося, повертає й питає перед видаленням назавжди', (tester) async {
    final sent = <String>[];
    var items = [
      {'kind': 'post', 'id': 7, 'title': 'Збираємось о дев’ятій', 'place': null, 'image': null, 'comments_count': 2, 'likes_count': 1, 'deleted_at': DateTime.now().toIso8601String(), 'days_left': 21},
      {'kind': 'photo', 'id': 9, 'title': '', 'place': 'Літо', 'image': null, 'comments_count': 0, 'likes_count': 0, 'deleted_at': DateTime.now().toIso8601String(), 'days_left': 3},
    ];
    final client = MockClient((r) async {
      Object body = {'days': 30, 'items': items};
      if (r.method != 'GET') {
        sent.add('${r.method} ${r.url.path.split('/trash').last}');
        items = items.where((i) => !r.url.path.endsWith('/${i['id']}')).toList();
        body = {'message': 'Запис повернуто.'};
      }
      return http.Response.bytes(utf8.encode(jsonEncode(body)), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    Future<void> settle() async {
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
    }

    tester.view.physicalSize = const Size(780, 1500);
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
          child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(backgroundColor: voidColor, body: const TrashScreen())),
        ),
      ));
      await settle();
      expect(find.textContaining('21 день'), findsOneWidget);
      expect(find.textContaining('3 дні'), findsOneWidget);
      await saveShot(tester, 'trash');

      await tester.tap(find.text('Повернути').first);
      await settle();
      expect(sent, ['POST /post/7']);
      expect(find.textContaining('21 день'), findsNothing);

      await tester.tap(find.byTooltip('Видалити назавжди'));
      await settle();
      expect(sent, hasLength(1));
      await tester.tap(find.text('Видалити назавжди').last);
      await settle();
      expect(sent.last, 'DELETE /photo/9');
      expect(find.textContaining('Кошик порожній'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 10));
    }, () => client);
  });
}
