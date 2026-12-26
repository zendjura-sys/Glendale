import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/best_hours.dart';
import 'package:gamecon/people/wishlist.dart';
import 'package:gamecon/photo_sign.dart';
import 'package:gamecon/slideshow.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// Показ альбому (T111), підпис на фото (T112), таємний подарунок (T113), найкращі години (T122).
void main() {
  setUpAll(loadShotFonts);
  late List<String> sent;

  Future<void> show(WidgetTester tester, Widget child, Future<void> Function() then, {Map<String, dynamic> Function(http.Request r)? reply, int status = 200, Map<String, Object> prefs = const {}}) async {
    sent = [];
    final client = MockClient((r) async {
      sent.add('${r.method} ${r.url.path.split('/site').last} ${r.body}');
      return http.Response.bytes(utf8.encode(jsonEncode(reply?.call(r) ?? {'message': 'Готово.'})), r.method == 'GET' ? 200 : status, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    tester.view.physicalSize = const Size(780, 1700);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues(prefs);
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'username': 'tonny', 'plugins': {'best_time': true}};
      await tester.pumpWidget(RepaintBoundary(
        key: const ValueKey('shot'),
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: child),
        ),
      ));
      await settle(tester);
      await then();
    }, () => client);
  }

  Widget page(Widget child) => Scaffold(backgroundColor: voidColor, body: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(14, 40, 14, 40), child: child));

  final pixel = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
  final slides = [
    for (var i = 1; i <= 3; i++) {'id': i, 'url': 'https://gamecon.test/storage/$i.webp', 'alt': null},
  ];

  testWidgets('показ: пауза дотиком, по колу, екран не гасне лише під час показу', (tester) async {
    final awake = <Object?>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('gamecon/app'), (call) async {
      if (call.method == 'keepScreenOn') awake.add(call.arguments);
      return null;
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('gamecon/app'), null));
    await show(tester, SlideshowScreen(slides: slides, image: (_) => MemoryImage(pixel)), () async {
      expect(awake, [true]);
      // Фото справді відкрилося — тоді й іде відлік (5 секунд типово).
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
      await tester.pump();
      await tester.pump(const Duration(seconds: 6));
      expect(find.text('1 / 3'), findsNothing);
      await tester.tapAt(const Offset(195, 300));
      await tester.pump();
      await tester.tap(find.byTooltip('Попереднє фото'));
      await tester.pump(const Duration(milliseconds: 600));
      await tester.tap(find.byTooltip('Далі'));
      await tester.pump();
      expect(find.text('1 / 3'), findsOneWidget);
      // Дотик до фото — пауза, кнопки лишаються.
      await tester.tapAt(const Offset(195, 300));
      await tester.pump();
      expect(find.byTooltip('Далі'), findsOneWidget);
      expect(awake.last, false);
      await saveShot(tester, 'slideshow', images: false);
      await tester.tap(find.byTooltip('Попереднє фото'));
      await tester.pump(const Duration(milliseconds: 600));
      expect(find.text('3 / 3'), findsOneWidget);
      // Без кола показ на краю спиняється, а не біжить спочатку.
      await tester.tap(find.byTooltip('По колу'));
      await tester.pump();
      await tester.tap(find.byTooltip('Наступне фото'));
      await tester.pump();
      expect(find.text('3 / 3'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      expect(awake.last, false);
    });
  });

  testWidgets('альбом з одного фото — без кнопок гортання', (tester) async {
    await show(tester, SlideshowScreen(slides: slides.take(1).toList(), image: (_) => MemoryImage(pixel)), () async {
      expect(find.text('1 / 1'), findsOneWidget);
      expect(find.byTooltip('Наступне фото'), findsNothing);
      expect(find.byTooltip('Закрити'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });
  });

  testWidgets('підпис: вмикається, кут і вигляд зберігаються', (tester) async {
    await show(tester, page(const PhotoSignButton(value: {'on': false, 'corner': 'br', 'bold': false, 'text': '@tonny'})), () async {
      await tester.tap(find.text('Підпис на фото'));
      await settle(tester);
      expect(find.text('@tonny'), findsNothing);
      await tester.tap(find.byType(Switch));
      await settle(tester);
      expect(find.text('@tonny'), findsOneWidget);
      await tester.tap(find.text('Виразний'));
      await settle(tester);
      await tester.tap(find.text('Угорі ліворуч'));
      await settle(tester);
      expect(sent.last, 'PUT /photos/signature {"on":true,"corner":"tl","bold":true}');
      await saveShot(tester, 'photo-sign');
    });
  });

  testWidgets('подарунок: свій можна зняти, чужий — без імені, зайнятий поки натискали', (tester) async {
    final games = [
      {'id': 1, 'name': 'Celeste', 'slug': 'celeste', 'cover': null, 'gift': 'free'},
      {'id': 2, 'name': 'Hades', 'slug': 'hades', 'cover': null, 'gift': 'mine'},
      {'id': 3, 'name': 'Stray', 'slug': 'stray', 'cover': null, 'gift': 'taken'},
    ];
    await show(tester, Scaffold(backgroundColor: voidColor, body: const WishlistScreen(username: 'olena')), () async {
      expect(find.text('Уже дарують'), findsOneWidget);
      await saveShot(tester, 'wishlist');
      await tester.tap(find.text('Подарую я'));
      await settle(tester);
      expect(sent.last, startsWith('PUT /gifts/olena/celeste'));
      expect(find.text('Уже дарують'), findsNWidgets(2));
      await tester.pump(const Duration(seconds: 6));
    }, reply: (r) => r.method == 'GET' ? {'games': games} : {'message': 'Цю гру вже хтось дарує.'}, status: 409);
  });

  testWidgets('найкращі години: дотик ставить час, без даних — порожньо', (tester) async {
    DateTime? picked;
    final at = DateTime(2026, 12, 27, 19);
    await show(tester, page(BestHours(onPick: (v) => picked = v)), () async {
      await tester.tap(find.text('19:00'));
      expect(picked, at);
    }, reply: (_) => {'hours': [{'hour': '19:00', 'at': at.toUtc().toIso8601String()}], 'enough': true});
    await show(tester, page(BestHours(key: UniqueKey())), () async {
      expect(find.text('Вас найбільше читають'), findsNothing);
    }, reply: (_) => {'hours': [], 'enough': false});
  });
}

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}
