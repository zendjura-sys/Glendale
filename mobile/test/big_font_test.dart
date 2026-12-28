// Великий шрифт телефона (T76): головні екрани 360×760 з системним шрифтом 1,0 / 1,3 / 2,0 без переповнень і зрізаних написів.
import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'support/fonts.dart';
import 'support/screens.dart';

/// Усі розділи, куди людина потрапляє з меню (без «Картки дня»: там картинка з сервера); GC_PATHS=/a,/b — лише ці.
const _paths = [
  '/feed', '/messages', '/messages/16', '/hub', '/friends', '/people', '/profile', '/profile/edit', '/u/marko', '/search', '/notifications', '/settings', '/my-center', '/start',
  '/families', '/families/scaletta-family', '/clans', '/clans/kiber-sic', '/clans/league', '/communities', '/communities/anime_club', '/community-season', '/leader', '/hall-of-fame', '/events',
  '/games', '/games/albion-online', '/games/deals', '/games/trivia', '/games/awards', '/games/backlog', '/servers', '/servers/compare', '/party', '/party/match', '/tournaments', '/tournaments/1', '/playing',
  '/music', '/music/library', '/music/radio', '/music/charts', '/music/rooms', '/podcasts', '/moments', '/photos', '/screenshots', '/streams/live', '/livecast',
  '/quests', '/season', '/level', '/rewards', '/cards', '/today', '/my-week', '/day-recap', '/capsules', '/journal', '/memories', '/ideas', '/configs', '/game-nights', '/duels', '/discussions', '/tierlists', '/articles', '/articles/pershyi-reid',
  '/saved', '/later', '/archive', '/drafts', '/starred', '/invite', '/pc', '/help', '/support', '/support/1', '/status', '/alerts', '/bots', '/transparency', '/authenticator',
  '/settings/notifications', '/settings/privacy-check', '/settings/security-check', '/settings/my-look', '/settings/profile-look', '/settings/connections', '/settings/storage', '/settings/app-lock', '/settings/social', '/settings/links',
];

void main() {
  setUpAll(loadTestFonts);
  tearDownAll(saveRecorded);
  final out = Platform.environment['GC_SHOTS'];
  final only = Platform.environment['GC_PATHS']?.split(',');
  final stray = Platform.environment['GC_STRAY'];
  final report = Platform.environment['GC_REPORT'];

  for (final scale in recordFrom != null ? [1.0] : [1.0, 1.3, 2.0]) {
    testWidgets('екрани вміщаються зі шрифтом $scale', (tester) async {
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final problems = <String>[];
      var path = '';
      final before = FlutterError.onError;
      FlutterError.onError = (details) {
        final text = details.exceptionAsString();
        final where = RegExp(r'(\w+):file:\S*?/lib/(\S+?:\d+)').firstMatch(details.toString())?.group(2) ?? '';
        problems.add('$path\t${text.split('\n').first}\t$where');
      };
      // Плагінів телефона в тесті немає: їхні помилки до вигляду не стосуються.
      final finished = Completer<void>();
      runZonedGuarded(() => http.runWithClient(() async {
        final app = await pumpScreens(tester, scale: scale, path: '/status');
        try {
          for (path in only ?? _paths) {
            app.router.go(path);
            await settle(tester);
            for (final cut in cutTexts(tester)) {
              problems.add('$path\tзрізано $cut\t');
            }
            if (out != null) await saveShot(tester, app.key, '$out/${path.substring(1).replaceAll('/', '_')}-$scale.png');
          }
        } catch (error) {
          problems.add('$path\tобхід зупинився: $error\t');
        } finally {
          FlutterError.onError = before;
        }
        app.session.pausePolling();
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(minutes: 2));
        finished.complete();
      }, screensClient), (error, stack) {
        if (stray != null) File(stray).writeAsStringSync('$path\t$error\t${'$stack'.split('\n').take(6).join(' | ')}\n', mode: FileMode.append);
      });
      await finished.future;
      FlutterError.onError = before;
      final unique = problems.toSet().toList();
      if (report != null) File(report).writeAsStringSync([for (final p in unique) '$scale\t$p\n'].join(), mode: FileMode.append);
      if (report == null) expect(unique, isEmpty);
    }, timeout: const Timeout(Duration(minutes: 10)));
  }
}
