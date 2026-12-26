import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/connection_check.dart';
import 'package:gamecon/theme.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fonts.dart';

class _Probe extends ConnectionProbe {
  const _Probe(this.answers, {this.outside = false, this.voice = true});
  final List<Map<String, dynamic>?> answers;
  final bool outside;
  final bool voice;
  static int asked = 0;

  @override
  Future<Map<String, dynamic>> info() {
    final a = asked < answers.length ? answers[asked] : answers.last;
    asked++;
    return a == null ? Completer<Map<String, dynamic>>().future : Future.value(a);
  }

  @override
  Future<void> reach(String url) => (url.contains('gstatic') ? outside : voice) ? Future.value() : Completer<void>().future;
  @override
  Future<void> socket(String url) async {}
  @override
  Future<bool> mic() async => false;
}

const _info = {
  'took': 5,
  'trouble': false,
  'incident': null,
  'socket': {'url': 'wss://live.test', 'ok': true},
  'voice': {'url': 'https://voice.test', 'ok': true},
  'support': true,
};

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  final shot = GlobalKey();
  Future<void> save(WidgetTester tester, String name) async {
    if (out == null) return;
    await tester.runAsync(() async {
      final image = await (shot.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
      File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
    });
  }

  Future<void> open(WidgetTester tester, _Probe probe) async {
    _Probe.asked = 0;
    await tester.pumpWidget(RepaintBoundary(key: shot, child: MaterialApp(theme: gameConTheme(), home: Scaffold(backgroundColor: const Color(0xFF17181B), body: SafeArea(child: SingleChildScrollView(child: ConnectionCheckSheet(key: UniqueKey(), probe: probe)))))));
    // Найгірший випадок вкладається в 15 секунд.
    for (var i = 0; i < 15; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  testWidgets('висновок для кожної біди — до 15 секунд', (tester) async {
    tester.view.physicalSize = const Size(780, 1300);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await open(tester, const _Probe([_info]));
    await save(tester, 'connection-ok');
    expect(find.text('Зв’язок добрий'), findsOneWidget);
    expect(find.text('Перевірити звук'), findsOneWidget);
    expect(find.text('Надіслати в підтримку'), findsOneWidget);

    await open(tester, const _Probe([null]));
    expect(find.text('Немає інтернету'), findsOneWidget);
    expect(find.text('Надіслати в підтримку'), findsNothing);

    await open(tester, const _Probe([null], outside: true));
    expect(find.text('Проблема в нас: сайт не відповідає'), findsOneWidget);

    await open(tester, const _Probe([_info, null]));
    expect(find.text('Проблема у вашому інтернеті'), findsOneWidget);

    await open(tester, const _Probe([_info], voice: false));
    expect(find.text('Ваша мережа не пускає до голосового сервера'), findsOneWidget);

    await open(tester, _Probe([{..._info, 'voice': {'url': 'https://voice.test', 'ok': false}}]));
    expect(find.text('Проблема в нас: голосовий сервер не працює'), findsOneWidget);

    await open(tester, _Probe([{..._info, 'trouble': true, 'incident': 'Повільно відкриваються фото'}]));
    expect(find.text('Проблема в нас, уже знаємо'), findsOneWidget);
    expect(find.text('Повільно відкриваються фото'), findsOneWidget);
  });
}
