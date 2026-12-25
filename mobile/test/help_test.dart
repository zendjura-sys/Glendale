import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/support.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

const _article = {
  'article': {
    'title': 'Лобі — головна сторінка',
    'summary': 'Живі блоки замість нескінченної стрічки.',
    'blocks': [
      {'type': 'steps', 'items': ['Відкрийте лобі.', 'Оберіть, що показувати.']},
      {
        'type': 'shot',
        'shot': 'home-pc',
        'alt': 'Лобі на комп’ютері',
        'pins': [
          {'at': 'ready', 'text': '«Готовий грати» — друзі побачать, що ви вільні.'},
        ],
      },
    ],
  },
  'related': <Object>[],
  'version': '3.0.0',
  'updated': '2026-12-25',
};

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(loadTestFonts);

  testWidgets('стаття довідки: картинка з підписами й версія довідки', (tester) async {
    // Картинки кешуються в тимчасовій папці — у тестах її дає сам тест.
    final cache = Directory.systemTemp.createTempSync('gc_help');
    addTearDown(() => cache.deleteSync(recursive: true));
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('plugins.flutter.io/path_provider'), (_) async => cache.path);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'role': 'user'};
      final player = TrackPlayer()..session = session;
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/help/start/lobby', routes: [
        ShellRoute(
          builder: (_, _, child) => AppShell(session: session, player: player, child: child),
          routes: [GoRoute(path: '/help/start/lobby', builder: (_, _) => const HelpArticleScreen(category: 'start', slug: 'lobby'))],
        ),
      ]);
      final key = GlobalKey();
      await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text('• «Готовий грати» — друзі побачать, що ви вільні.'), findsOneWidget);
      expect(find.text('Версія довідки 3.0.0 · 25.12.2026'), findsOneWidget);
      expect(find.byWidgetPredicate((w) => w is CachedNetworkImage && w.imageUrl == '${Api.root}/images/help/home-pc.webp'), findsOneWidget);
      await expectReadable(tester);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/help.png').writeAsBytesSync(bytes!.buffer.asUint8List());
        });
      }
      await tester.pumpWidget(const SizedBox());
      // Кеш картинок прибирає за собою за 10 секунд.
      await tester.pump(const Duration(seconds: 11));
    }, () => MockClient((request) async => http.Response(jsonEncode(request.url.path == '/api/v1/help/start/lobby' ? _article : <String, Object>{}), 200, headers: {'content-type': 'application/json; charset=utf-8'})));
  });
}
