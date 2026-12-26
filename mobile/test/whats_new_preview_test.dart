// «Що нового» — картками з прокруткою. Знімок — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

final shot = GlobalKey();

void main() {
  final out = Platform.environment['GC_SHOTS'];

  setUpAll(() async {
    await loadTestFonts();
  });

  final news = {
    'entries': [
      {
        'id': '2026-12-25',
        'date': '2026-12-25',
        'title': 'Менше зайвого, більше свого',
        'cards': [
          {'title': 'Лобі підлаштовується під вас', 'text': 'Те, чим ви користуєтесь, — вище.', 'image': null, 'href': null},
        ],
        'more': [
          for (var i = 1; i <= 9; i++) {'text': 'Зміна номер $i'},
        ],
      },
    ],
  };

  Future<void> open(WidgetTester tester, Map<String, Object> saved, http.Response Function() answer) async {
    SharedPreferences.setMockInitialValues(saved);
    final prefs = await SharedPreferences.getInstance();
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      await tester.pumpWidget(RepaintBoundary(
        key: shot,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          home: AppScope(
            session: Session(prefs),
            player: TrackPlayer(),
            child: Builder(builder: (context) => Scaffold(body: Center(child: TextButton(onPressed: () => showWhatsNew(context, prefs), child: const Text('open'))))),
          ),
        ),
      ));
      await tester.tap(find.text('open'));
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }, () => MockClient((_) async => answer()));
  }

  http.Response ok() => http.Response(jsonEncode(news), 200, headers: {'content-type': 'application/json; charset=utf-8'});

  testWidgets('Після оновлення «Що нового» показує історію з сервера', (tester) async {
    await open(tester, {'whats_new': '1.0.0'}, ok);
    expect(find.text('Менше зайвого, більше свого'), findsOneWidget);
    expect(find.text('Лобі підлаштовується під вас'), findsOneWidget);
    expect(find.text('Зміна номер 9'), findsNothing);
    await expectReadable(tester);
    if (out != null) {
      await tester.runAsync(() async {
        final boundary = shot.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final image = await boundary.toImage(pixelRatio: 1);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/whats-new.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    }
    await tester.tap(find.text('Показати ще 3'));
    await tester.pump();
    expect(find.text('Зміна номер 9', skipOffstage: false), findsOneWidget);
  });

  testWidgets('Без мережі — коротко про цю версію, без помилки', (tester) async {
    await open(tester, {'whats_new': '1.0.0'}, () => http.Response('', 503));
    expect(find.byType(ListView), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Перше встановлення: нічого «нового» не показуємо', (tester) async {
    await open(tester, {}, ok);
    expect(find.text('Що нового'), findsNothing);
  });
}
