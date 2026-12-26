// «Запустити на ПК»: видно лише коли дозволено на комп’ютері; чекає відповіді; другий комп’ютер — вибір; не в мережі — кнопка мовчить.
// Знімки — GC_SHOTS=dir.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/pc_program.dart';
import 'package:gamecon/pc_remote.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/snap.dart';

void main() {
  setUpAll(loadTestFonts);
  late List<Map<String, dynamic>> devices;
  late List<String> answers;
  late List<Map<String, dynamic>> sent;

  Map<String, dynamic> pc(String id, String name, {bool online = true, List<String> games = const ['steam:730']}) => {
        'id': id, 'name': name, 'online': online,
        'games': [for (final g in games) {'id': g, 'title': g, 'slug': 'cs2'}],
      };

  Future<void> open(WidgetTester tester, Widget child, Future<void> Function() body) => http.runWithClient(() async {
        SharedPreferences.setMockInitialValues({});
        final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Марко', 'username': 'marko'};
        tester.view.physicalSize = const Size(1170, 2100);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(RepaintBoundary(
          child: AppScope(
            session: session,
            player: TrackPlayer()..session = session,
            child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(backgroundColor: const Color(0xFF17181B), body: SafeArea(child: child))),
          ),
        ));
        for (var i = 0; i < 6; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        await body();
        // Підказка вгорі зникає сама.
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 10));
      }, () => MockClient((request) async {
        final path = request.url.path;
        Object data = {'user': {'id': 1, 'name': 'Марко'}};
        if (path.endsWith('/pc/remote')) data = {'devices': devices};
        if (path.endsWith('/pc/remote/launch')) {
          sent.add(Map<String, dynamic>.from(jsonDecode(request.body) as Map));
          data = {'id': 'c1', 'status': 'waiting'};
        }
        if (path.contains('/commands/')) data = {'status': answers.length > 1 ? answers.removeAt(0) : answers.first};
        if (path.endsWith('/site/pc')) {
          data = {
            'remote': true, 'replay': true, 'hud': true, 'fps': <Object>[], 'focus': null,
            'library': {
              'launchers': {'steam': 'Steam', 'custom': 'Своя гра'}, 'playing_now': 0,
              'games': [
                {'id': 1, 'launcher': 'steam', 'key': '730', 'title': 'Counter-Strike 2', 'game': null, 'friends_now': <Object>[], 'friends_own': 2, 'minutes': 5400},
                {'id': 2, 'launcher': 'custom', 'key': 'a1', 'title': 'Моя гра', 'game': null, 'friends_now': <Object>[], 'friends_own': 0, 'minutes': 0},
              ],
            },
          };
        }
        return http.Response.bytes(utf8.encode(jsonEncode(data)), 200, headers: {'content-type': 'application/json; charset=utf-8'});
      }));

  setUp(() {
    devices = [pc('d1', 'ДЕСКТОП')];
    answers = ['taken', 'started'];
    sent = [];
  });

  const game = Padding(padding: EdgeInsets.all(16), child: Column(children: [PcLaunchForGame(slug: 'cs2')]));

  testWidgets('просить комп’ютер один раз і каже, що вийшло', (tester) => open(tester, game, () async {
        await tester.tap(find.text('Запустити на ПК'));
        await tester.pump();
        expect(find.text('Чекаємо на комп’ютер…'), findsOneWidget);
        await tester.tap(find.text('Чекаємо на комп’ютер…'), warnIfMissed: false);
        for (var i = 0; i < 5; i++) {
          await tester.pump(const Duration(seconds: 1));
        }
        expect(sent, [{'device': 'd1', 'game': 'steam:730'}]);
        expect(find.textContaining('Гра запускається на «ДЕСКТОП»'), findsOneWidget);
        expect(find.text('Запустити на ПК'), findsOneWidget);
      }));

  testWidgets('два комп’ютери — людина вибирає', (tester) async {
    devices = [pc('d1', 'ДЕСКТОП'), pc('d2', 'Ноутбук')];
    answers = ['silent'];
    await open(tester, game, () async {
      await tester.tap(find.text('Запустити на ПК'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ноутбук'));
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(seconds: 1));
      }
      expect(sent.single['device'], 'd2');
      expect(find.textContaining('«Ноутбук» не відповів'), findsOneWidget);
    });
  });

  testWidgets('не в мережі — натиснути не можна; немає гри чи дозволу — кнопки немає', (tester) async {
    devices = [pc('d1', 'ДЕСКТОП', online: false)];
    await open(tester, game, () async {
      expect(find.text('Комп’ютер не в мережі'), findsOneWidget);
      await tester.tap(find.text('Комп’ютер не в мережі'), warnIfMissed: false);
      expect(sent, isEmpty);
    });
    devices = [pc('d1', 'ДЕСКТОП', games: [])];
    await open(tester, game, () async => expect(find.byType(PrimaryButton), findsNothing));
  });

  testWidgets('у «Мої ігри на ПК» кнопка лише біля ігор цього комп’ютера', (tester) => open(tester, const PcProgramScreen(), () async {
        await snap(tester, 'news-pc');
        expect(find.textContaining('ДЕСКТОП: у мережі'), findsOneWidget);
        expect(find.byTooltip('Запустити на ПК'), findsOneWidget);
      }));
}
