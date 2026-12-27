// Правка запису: позначка «змінено», пункт меню й історія версій. Знімки — GC_SHOTS=dir.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/posts.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';
import 'support/shots.dart';

void main() {
  setUpAll(loadTestFonts);

  for (final (name, width, scale) in [('phone', 393.0, 1.0), ('big320', 320.0, 1.5)]) {
    testWidgets('після правки видно «змінено», а автор відкриває попередні версії: $name', (tester) async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())
        ..me = {'id': 1, 'name': 'Марко', 'username': 'marko', 'plugins': {'post_history': true, 'post_edit': true}};
      tester.view.physicalSize = Size(width * 2, 1700);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      final player = TrackPlayer()..session = session;
      Future<void> settle() async {
        for (var i = 0; i < 12; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      final post = <String, dynamic>{
        'id': 5,
        'body': 'Збираємось о 20:00',
        'visibility': 'public',
        'created_at': DateTime.now().toIso8601String(),
        'edited_at': null,
        'author': {'id': 1, 'name': 'Марко', 'username': 'marko'},
        'likes_count': 0,
        'comments_count': 0,
        'attachments': const <Object>[],
        'comments': const <Object>[],
        'can': {'edit': true, 'delete': true, 'quote': true, 'history': false},
      };
      final sent = <String>[];
      final now = DateTime.now().toIso8601String();
      await http.runWithClient(() async {
        await tester.pumpWidget(RepaintBoundary(
          key: const ValueKey('shot'),
          child: AppScope(
            session: session,
            player: player,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: gameConTheme(),
              builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale), disableAnimations: true), child: child!),
              home: Scaffold(backgroundColor: const Color(0xFF16233C), body: ListView(children: [PostCard(post: post)])),
            ),
          ),
        ));
        await settle();
        expect(find.textContaining('змінено'), findsNothing);
        await tester.tap(find.byTooltip('Дії з записом'));
        await settle();
        expect(find.text('Історія правок'), findsNothing);
        await tester.tap(find.text('Редагувати'));
        await settle();
        await tester.enterText(find.byType(TextField).last, 'Збираємось о 21:30');
        await tester.tap(find.text('Зберегти').last);
        await settle();
        expect(sent, ['PATCH /api/v1/site/posts/5']);
        expect(find.textContaining('змінено'), findsOneWidget);
        await tester.tap(find.byTooltip('Дії з записом'));
        await settle();
        await tester.ensureVisible(find.text('Історія правок'));
        await tester.tap(find.text('Історія правок'));
        await settle();
        expect(find.text('Збираємось о 20:00'), findsOneWidget);
        await expectReadable(tester);
        await saveShot(tester, 'history-$name', images: false);
      }, () => MockClient((request) async {
            if (request.method == 'PATCH') sent.add('PATCH ${request.url.path}');
            final data = request.url.path.endsWith('/history')
                ? {
                    'versions': [
                      {'id': 0, 'body': 'Збираємось о 21:30', 'at': now},
                      {'id': 1, 'body': 'Збираємось о 20:00', 'at': now},
                    ],
                  }
                : {'ok': true};
            return http.Response(jsonEncode(data), 200, headers: {'content-type': 'application/json; charset=utf-8'});
          }));
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 11));
      player.dispose();
      session.dispose();
    });
  }
}
