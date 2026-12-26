// Увесь застосунок за справжніми маршрутами на записаних відповідях сервера (fixtures/screens.json).
// Записати заново: GC_RECORD=http://127.0.0.1:8123 GC_TOKEN=… flutter test test/big_font_test.dart
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/main.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/account.dart' show whatsNewVersion;
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

final recordFrom = Platform.environment['GC_RECORD'];
final _file = File('test/fixtures/screens.json');
final Map<String, dynamic> _saved = _file.existsSync() ? jsonDecode(_file.readAsStringSync()) as Map<String, dynamic> : {};

String _key(Uri uri) => uri.hasQuery ? '${uri.path}?${uri.query}' : uri.path;

/// Відповіді з файла; під час запису — зі справжнього сервера з демоданими.
http.Client screensClient() {
  // Картинки не вантажимо: у тесті замість них лишається тло.
  final never = Completer<http.Response>().future;
  final server = recordFrom;
  if (server == null) {
    return MockClient((request) async {
      if (!request.url.path.startsWith('/api/')) return never;
      final body = request.method == 'GET' ? _saved[_key(request.url)] ?? _saved[request.url.path] ?? _saved[_saved.keys.firstWhere((k) => k.startsWith('${request.url.path}?'), orElse: () => '')] : null;
      return http.Response.bytes(utf8.encode(jsonEncode(body ?? const <String, dynamic>{})), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
  }
  final real = HttpOverrides.runWithHttpOverrides(HttpClient.new, _Real());
  final io = IOClient(real);
  return MockClient((request) async {
    if (!request.url.path.startsWith('/api/')) return never;
    if (request.method != 'GET') return http.Response('{}', 200, headers: {'content-type': 'application/json'});
    final from = Uri.parse(server);
    final response = await io.get(request.url.replace(scheme: from.scheme, host: from.host, port: from.port), headers: {'Accept': 'application/json', 'Authorization': 'Bearer ${Platform.environment['GC_TOKEN']}'});
    if (response.statusCode == 200 && (response.headers['content-type'] ?? '').contains('json')) _saved[_key(request.url)] = jsonDecode(response.body);
    return response;
  });
}

class _Real extends HttpOverrides {}

void saveRecorded() {
  if (recordFrom == null) return;
  _file.parent.createSync(recursive: true);
  _file.writeAsStringSync(jsonEncode({for (final key in _saved.keys.toList()..sort()) key: _saved[key]}));
}

class ScreensApp {
  ScreensApp(this.router, this.key, this.session);
  final GoRouter router;
  final GlobalKey key;
  final Session session;
}

Future<void> settle(WidgetTester tester, [int turns = 6]) async {
  for (var i = 0; i < turns; i++) {
    if (recordFrom != null) await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 220)));
    await tester.pump(const Duration(milliseconds: 250));
  }
}

/// Застосунок на телефоні 360×760 з системним шрифтом [scale]. Викликати всередині http.runWithClient.
Future<ScreensApp> pumpScreens(WidgetTester tester, {required double scale, required String path}) async {
  SharedPreferences.setMockInitialValues({'token': 'token', 'whats_new': whatsNewVersion});
  tester.view.physicalSize = const Size(720, 1520);
  tester.view.devicePixelRatio = 2;
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  final session = Session(await SharedPreferences.getInstance(), embedded: true);
  final player = TrackPlayer()..session = session;
  final booting = session.boot();
  await settle(tester, recordFrom == null ? 1 : 4);
  await booting;
  final router = buildRouter(session: session, player: player, initialLocation: path);
  final key = GlobalKey();
  await tester.pumpWidget(RepaintBoundary(key: key, child: AppScope(session: session, player: player, child: GameConApp(router: router, session: session, overlay: true))));
  await settle(tester);
  return ScreensApp(router, key, session);
}

/// Написи, яким забракло місця: низ літер зрізано або слово розірвано посередині. Однорядкові з «…» — навмисні й сюди не входять.
List<String> cutTexts(WidgetTester tester) {
  final cut = <String>{};
  // Список, який саме перебудовується, не вміє перелічити видиме — тоді дивимося все дерево.
  List<Element> texts;
  try {
    texts = find.byType(RichText).evaluate().toList();
  } catch (_) {
    texts = find.byType(RichText, skipOffstage: false).evaluate().toList();
  }
  for (final element in texts) {
    final box = element.renderObject;
    if (box is! RenderParagraph || !box.attached || !box.hasSize || box.size.width < 1) continue;
    final text = box.text.toPlainText(includePlaceholders: false).trim();
    if (text.isEmpty || !text.contains(RegExp(r'[\p{L}\p{N}]', unicode: true))) continue;
    final need = box.getMaxIntrinsicHeight(box.size.width);
    // Слово, розірване посередині («Гравц-ів»): його частини лежать на різних рядках.
    if (box.maxLines != 1) {
      final plain = box.text.toPlainText();
      for (final word in RegExp(r"[\p{L}’']{4,}", unicode: true).allMatches(plain)) {
        final tops = {for (final part in box.getBoxesForSelection(TextSelection(baseOffset: word.start, extentOffset: word.end))) part.top.round()};
        if (tops.length > 1) cut.add('слово «${word[0]}»: розірвано');
      }
    }
    if (box.size.height + 1.5 < need && box.maxLines == null) cut.add('«$text»: ${box.size.height.round()} із ${need.round()}');
  }
  return cut.toList();
}

Future<void> saveShot(WidgetTester tester, GlobalKey key, String file) async {
  await tester.runAsync(() async {
    final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 1);
    File(file).writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
  });
}
