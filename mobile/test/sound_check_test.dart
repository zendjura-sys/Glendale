import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/sound_check.dart';
import 'package:gamecon/theme.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  test('«Вас не чути»: мова понад секунду, не клацання, не частіше разу на хвилину', () {
    final start = DateTime(2026);
    var tick = 0;
    bool any(TalkWatch w, int frames, double Function(int) level) {
      var heard = false;
      for (var i = 0; i < frames; i++) {
        heard = w.push(level(i), start.add(Duration(milliseconds: 100 * tick++))) || heard;
      }
      return heard;
    }

    final watch = TalkWatch();
    expect(any(watch, 100, (_) => .02), isFalse, reason: 'рівний шум кімнати');
    expect(any(watch, 100, (i) => i % 5 == 0 ? .5 : .02), isFalse, reason: 'клавіатура');
    expect(any(watch, 25, (i) => i % 4 == 3 ? .02 : .3), isTrue);
    expect(any(watch, 300, (i) => i % 4 == 3 ? .02 : .3), isFalse, reason: 'ще не минула хвилина');
    any(watch, 400, (_) => .02);
    expect(any(watch, 25, (i) => i % 4 == 3 ? .02 : .3), isTrue);
  });

  const recorder = MethodChannel('com.llfbandit.record/messages');
  final out = Platform.environment['SHOTS'];

  setUpAll(() async {
    if (out == null) return;
    final font = FontLoader('Onest');
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
      font.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
    }
    await font.load();
    await (FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'))).load();
  });

  test('«Вас не чутно»: раз через 10 секунд тиші й ніколи після першого звуку', () {
    final start = DateTime(2026, 12, 26);
    DateTime at(int s) => start.add(Duration(seconds: s));
    final dead = SilenceWatch();
    expect([for (final s in [0, 5, 9, 10, 30]) dead.push(0, at(s))], [false, false, false, true, false]);
    final quiet = SilenceWatch()..push(0, at(0));
    expect(quiet.push(0.02, at(3)), isFalse);
    expect(quiet.push(0, at(60)), isFalse);
  });

  test('смужка й запис', () {
    expect(barOf(0), 0);
    expect(barOf(1), 1);
    expect(barOf(0.05), inInclusiveRange(0.4, 0.8));
    final pcm = Uint8List.sublistView(Int16List.fromList([0, 16384, -8192]));
    expect(peakOfPcm(pcm), 0.5);
    final wav = wavOf(pcm, 16000);
    expect(String.fromCharCodes(wav.sublist(0, 4)), 'RIFF');
    expect(wav.length, 44 + 6);
  });

  Future<List<String>> open(WidgetTester tester, {required bool allowed, String? shot, bool record = false}) async {
    final calls = <String>[];
    final messenger = tester.binding.defaultBinaryMessenger;
    // Канал звуку має випадкову назву: відповідаємо «гаразд» усім каналам запису.
    messenger.allMessagesHandler = (channel, handler, message) async =>
        handler != null ? handler(message) : channel.startsWith('com.llfbandit.record/events') ? const StandardMethodCodec().encodeSuccessEnvelope(null) : null;
    addTearDown(() => messenger.allMessagesHandler = null);
    messenger.setMockMethodCallHandler(recorder, (call) async {
      calls.add(call.method);
      return call.method == 'hasPermission' ? allowed : null;
    });
    tester.view.physicalSize = const Size(1170, 1200);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final key = GlobalKey();
    await tester.pumpWidget(RepaintBoundary(
      key: key,
      child: MaterialApp(debugShowCheckedModeBanner: false, theme: gameConTheme(), home: Scaffold(body: Builder(builder: (context) => TextButton(onPressed: () => showSoundCheck(context), child: const Text('відкрити'))))),
    ));
    await tester.tap(find.text('відкрити'));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    if (record) {
      await tester.tap(find.text('Записати й послухати себе'));
      await tester.pump();
      expect(find.text('Говоріть, записуємо 5 с…'), findsOneWidget);
    }
    if (out != null && shot != null) {
      await tester.runAsync(() async {
        final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
        final png = await image.toByteData(format: ui.ImageByteFormat.png);
        File('$out/$shot.png').writeAsBytesSync(png!.buffer.asUint8List());
      });
    }
    return calls;
  }

  testWidgets('без дозволу каже, де його дати, і мікрофон не вмикає', (tester) async {
    final calls = await open(tester, allowed: false, shot: 'sound-denied');
    expect(find.textContaining('Мікрофон заборонено'), findsOneWidget);
    expect(find.text('Спробувати ще раз'), findsOneWidget);
    expect(calls, isNot(contains('startStream')));
  });

  testWidgets('з дозволом слухає, а після закриття відпускає мікрофон', (tester) async {
    final calls = await open(tester, allowed: true, shot: 'sound-ok', record: true);
    expect(calls, contains('startStream'));
    await tester.tapAt(const Offset(10, 10));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('Перевірити звук'), findsNothing);
    expect(calls, contains('stop'));
  });
}
