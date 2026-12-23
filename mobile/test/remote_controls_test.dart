import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/studio_remote.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart' show Stage;
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

const token = '0123456789abcdef0123456789abcdef';
const link = 'http://192.168.1.42:47800/?t=$token';

http.Response state() => http.Response.bytes(
  utf8.encode(
    jsonEncode({
      'state': {
        'scenes': [
          {'name': 'Гра', 'active': true},
          {'name': 'Перерва'},
          {'name': 'Заставка'},
        ],
        'mic': {'enabled': true},
        'desktop': {'enabled': true, 'muted': true},
        'studioMode': true,
        'replay': true,
        'live': true,
      },
      'chat': [
        {'author': 'Марк', 'text': 'Звук чудовий!'},
        {'author': 'Олена', 'text': 'Коли наступний раунд?'},
      ],
    }),
  ),
  200,
);

void main() {
  setUpAll(loadTestFonts);
  final key = GlobalKey();
  Future<void> open(WidgetTester tester, Future<http.Response> Function(http.Request) handler) async {
    SharedPreferences.setMockInitialValues({'studio_remote_link': link});
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: gameConTheme(),
        home: RepaintBoundary(
          key: key,
          child: Stage(child: StudioRemoteScreen(createClient: () => MockClient(handler))),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 650));
  }

  Future<void> shot(WidgetTester tester, String name) async {
    final dir = Platform.environment['GC_SHOTS'];
    if (dir == null) return;
    await tester.runAsync(() async {
      final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final image = await boundary.toImage(pixelRatio: 1.5);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      File('$dir/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      image.dispose();
    });
  }

  test('пульт приймає тільки однозначні адреси ПК', () {
    for (final raw in [
      link.replaceFirst('192', '0192'),
      link.replaceFirst('47800', '65536'),
      link.replaceFirst('47800', '0'),
      link.replaceFirst('192', 'name@192'),
      link.replaceFirst('/?', '/other?'),
      '$link&t=$token',
      '$link#other',
    ]) {
      expect(studioRemoteUri(raw), isNull);
    }
  });

  testWidgets('пульт надсилає одну команду та ховає керування після 403', (tester) async {
    final commands = <String>[];
    final result = Completer<http.Response>();
    await open(tester, (request) async {
      expect(request.url.queryParameters['t'], token);
      expect(request.followRedirects, isFalse);
      if (request.method == 'GET') {
        expect(request.url.path, '/state');
        return state();
      }
      expect(request.url.path, '/action');
      commands.add(request.body);
      return result.future;
    });
    expect(find.text('Гра'), findsOneWidget);
    await shot(tester, 'remote-connected');
    await tester.tap(find.text('Перерва'));
    await tester.pump();
    await tester.tap(find.text('Перерва'));
    await tester.pump();
    expect(commands, ['scene:2']);
    result.complete(http.Response('', 403));
    await tester.pump();
    await tester.pump(const Duration(seconds: 2));
    expect(find.text('Гра'), findsNothing);
    expect(find.text('Без підключення'), findsOneWidget);
    expect(find.text('Вставити посилання'), findsOneWidget);
    await shot(tester, 'remote-expired');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('світла тема, втрата зв’язку та автоматичне відновлення', (tester) async {
    final old = palette;
    palette = arcticPalette;
    addTearDown(() => palette = old);
    var online = true;
    await open(tester, (_) async => online ? state() : http.Response('', 503));
    expect(find.text('Гра'), findsOneWidget);
    await shot(tester, 'remote-light');
    online = false;
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(find.text('Гра'), findsNothing);
    expect(find.text('Без підключення'), findsOneWidget);
    online = true;
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(find.text('Гра'), findsOneWidget);
    expect(find.text('Без підключення'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('повільний запит не дублюється й не повертає стан після відключення', (tester) async {
    final response = Completer<http.Response>();
    var requests = 0;
    await open(tester, (_) {
      requests++;
      return response.future;
    });
    await tester.pump(const Duration(seconds: 2));
    expect(requests, 1);
    await tester.tap(find.byTooltip('Відключити'));
    await tester.pump();
    response.complete(state());
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Гра'), findsNothing);
    expect(find.text('Сканувати QR'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
