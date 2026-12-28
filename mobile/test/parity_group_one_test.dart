import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/group_stickers.dart';
import 'package:gamecon/posts.dart';
import 'package:gamecon/state.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

/// Функції, які раніше були лише на сайті (група 1: «сайт і Android»).
void main() {
  setUpAll(loadTestFonts);

  Future<Widget> app(Widget child) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    return AppScope(session: Session(prefs), player: TrackPlayer(), child: MaterialApp(home: Scaffold(body: SingleChildScrollView(child: child))));
  }

  http.Response reply(Object body) => http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json; charset=utf-8'});

  testWidgets('прихований коментар і спойлер згорнуті, доки їх не торкнуться', (tester) async {
    Map<String, dynamic> comment(int id, String body, Map<String, dynamic> more) => {'id': id, 'body': body, 'user': {'id': id, 'name': 'Гравець $id', 'username': 'g$id'}, 'created_at': '2026-12-25T10:00:00Z', ...more};
    await http.runWithClient(() async {
      await tester.pumpWidget(await app(CommentsThread(
        endpoint: '/x',
        total: 2,
        canComment: false,
        onCount: (_) {},
        initial: [
          comment(1, 'Образа', {'hidden': {'reason': 'Образа'}}),
          comment(2, 'Герой гине', {'spoiler': true}),
        ],
      )));
      await tester.pumpAndSettle();
      expect(find.textContaining('Герой гине', findRichText: true), findsNothing);
      await tester.tap(find.textContaining('Спойлер'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Герой гине', findRichText: true), findsOneWidget);
      expect(find.textContaining('Коментар приховано'), findsOneWidget);
    }, () => MockClient((_) async => reply({})));
  });

  testWidgets('роль команди важливіша за власну роль', (tester) async {
    await tester.pumpWidget(await app(const UserTitle(user: {'staff_title': {'name': 'Модератор', 'color': 'rose'}, 'title': {'name': 'Снайпер', 'color': 'sky'}})));
    expect(find.text('Модератор'), findsOneWidget);
    expect(find.text('Снайпер'), findsNothing);
  });

  testWidgets('стікери групи: керівник бачить кнопку й місце, що лишилося', (tester) async {
    for (final manage in [true, false]) {
      await http.runWithClient(() async {
        await tester.pumpWidget(await app(Builder(builder: (c) => TextButton(onPressed: () => showGroupStickers(c, type: 'clan', id: 7), child: const Text('go')))));
        await tester.tap(find.text('go'));
        await tester.pumpAndSettle();
        expect(find.text('Додати стікери'), manage ? findsOneWidget : findsNothing);
        expect(find.textContaining('Лишилося місць: 50'), manage ? findsOneWidget : findsNothing);
      }, () => MockClient((r) async {
        expect(r.url.path, endsWith('/site/stickers/group/clan/7'));
        return reply({'group': {'name': 'Вовки'}, 'pack': null, 'can_manage': manage, 'limit': 50});
      }));
      await tester.pumpWidget(const SizedBox());
    }
  });
}
