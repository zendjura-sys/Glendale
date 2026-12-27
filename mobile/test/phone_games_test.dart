import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/phone_games.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/snap.dart';

void main() {
  setUpAll(loadTestFonts);
  const apps = [
    {'package': 'com.bank', 'title': 'Банк', 'game': false},
    {'package': 'com.supercell.brawlstars', 'title': 'Brawl Stars', 'game': true},
    {'package': 'com.tencent.ig', 'title': 'PUBG MOBILE', 'game': false},
  ];

  test('ігри Android і каталогу; прибране лишається прибраним, додане — доданим', () {
    List<Object?> names({Set<String> added = const {}, Set<String> hidden = const {}}) =>
        [for (final g in pickPhoneGames(apps, known: {'com.tencent.ig'}, added: added, hidden: hidden)) g['title']];
    expect(names(), ['Brawl Stars', 'PUBG MOBILE']);
    expect(names(added: {'com.bank'}, hidden: {'com.tencent.ig'}), ['Банк', 'Brawl Stars']);
  });

  testWidgets('без згоди нічого не читаємо; друзям іде лише обране', (tester) async {
    const channel = MethodChannel('gamecon/app');
    final native = <String>[], sent = <String>[];
    var broken = false;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      native.add(call.method);
      return switch (call.method) {
        'phoneApps' => broken ? throw PlatformException(code: 'apps') : apps,
        'phoneAppOpen' => call.arguments != 'com.tencent.ig',
        _ => null,
      };
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, null));
    var shared = false;
    final client = MockClient((request) async {
      sent.add('${request.method} ${request.body}');
      if (request.method != 'GET') shared = request.method == 'PUT';
      return http.Response(
        jsonEncode({
          'known': ['com.tencent.ig'],
          'shared': shared,
          'friends': shared
              ? {
                  'com.supercell.brawlstars': [
                    {'id': 7, 'name': 'Марко'},
                  ],
                }
              : <String, Object>{},
        }),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    });
    Future<void> settle() async {
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Я'};
      tester.view.physicalSize = const Size(1080, 2340);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(AppScope(session: session, player: TrackPlayer(), child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: const Scaffold(backgroundColor: Color(0xFF17181B), body: SafeArea(child: PhoneGamesScreen())))));
      await settle();
      expect([native, sent], [<String>[], <String>[]]);
      await snap(tester, 'phone-games-ask');

      await tester.tap(find.text('Дозволити й знайти ігри'));
      await settle();
      expect(find.text('Brawl Stars'), findsOneWidget);
      expect(find.text('PUBG MOBILE'), findsOneWidget);
      expect(find.text('Банк'), findsNothing);
      expect(sent, ['GET ']);

      await tester.tap(find.byType(Switch));
      await settle();
      expect(jsonDecode(sent.last.substring(4)), {'packages': ['com.supercell.brawlstars', 'com.tencent.ig']});
      expect(find.text('Є в друзів: Марко'), findsOneWidget);
      await snap(tester, 'phone-games');

      await tester.tap(find.byIcon(LucideIcons.listChecks));
      await settle();
      await tester.tap(find.text('Банк'));
      await settle();
      expect(session.prefs.getStringList('phone_games.added'), ['com.bank']);
      await tester.tapAt(const Offset(180, 20));
      await settle();
      expect(jsonDecode(sent.last.substring(4)), {'packages': ['com.bank', 'com.supercell.brawlstars', 'com.tencent.ig']});

      // Гру щойно видалили, а новий список телефон не віддав: у друзів лишається попередній.
      broken = true;
      await tester.tap(find.text('PUBG MOBILE'));
      await settle();
      expect(find.text('Цієї гри вже немає на телефоні'), findsOneWidget);
      expect(sent.last, startsWith('GET'));
      expect(find.text('Brawl Stars'), findsOneWidget);

      await tester.scrollUntilVisible(find.text('Забути ігри цього телефона'), 200);
      await tester.tap(find.text('Забути ігри цього телефона'));
      await settle();
      await tester.tap(find.text('Забути'));
      await settle();
      expect(sent.last, startsWith('DELETE'));
      expect(session.prefs.getBool('phone_games.on'), isNull);
      expect(find.text('Дозволити й знайти ігри'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
    }, () => client);
  });
}
