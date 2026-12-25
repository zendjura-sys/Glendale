// Зручності чату: голосові підряд, подвійний дотик, нагадування, матеріали, картинка в коментарі, стікер із фото.
// Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/chat.dart';
import 'package:gamecon/chat_extras.dart';
import 'package:gamecon/chat_reminders.dart';
import 'package:gamecon/double_tap.dart';
import 'package:gamecon/extras.dart';
import 'package:gamecon/posts.dart';
import 'package:gamecon/settings.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/sticker_maker.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/voice_player.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

class _FakeVoice extends VoiceEngine {
  static final log = <String>[];
  static _FakeVoice? last;
  _FakeVoice() {
    last = this;
  }
  @override
  Future<void> open(String url, Map<String, String> headers) async => log.add('open ${url.split('/').last}');
  @override
  Future<void> play() async {
    log.add('play');
    onPlaying?.call(true);
  }

  @override
  Future<void> pause() async {
    log.add('pause');
    onPlaying?.call(false);
  }

  @override
  Future<void> seek(double part) async => log.add('seek $part');
  @override
  Future<void> speed(double value) async => log.add('speed $value');
  @override
  Future<void> ear(bool on) async {}
  @override
  Future<void> dispose() async {}
}

Map<String, dynamic> _user(int id, String name) => {'id': id, 'username': 'u$id', 'name': name, 'first_name': name.split(' ').first, 'avatar_url': null};

Map<String, dynamic> _msg(int id, String body, {String? type, int user = 2}) => {
  'id': id, 'conversation_id': 5, 'type': 'text', 'body': body.isEmpty ? null : body, 'user': _user(user, user == 1 ? 'Тоні Старк' : 'Олег Коваль'),
  'reply_to': null, 'preview': body, 'created_at': '2026-12-20T18:${10 + id % 40}:00Z', 'edited_at': null, 'reactions': <dynamic>[],
  'attachments': [
    if (type != null) {'id': id * 10, 'type': type, 'url': 'https://gamecon.online/v/$id.m4a', 'duration': 7, 'waveform': [20, 60, 90, 40, 70, 30, 80]},
  ],
};

void main() {
  final out = Platform.environment['GC_SHOTS'];
  final calls = <String>[];
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    final cache = Directory.systemTemp.createTempSync('gc-chat');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('plugins.flutter.io/path_provider'), (_) async => cache.path);
    await loadTestFonts();
  });
  setUp(() {
    calls.clear();
    _FakeVoice.log.clear();
    VoicePlayer.create = _FakeVoice.new;
  });

  Map<String, dynamic> respond(http.Request request) {
    final path = request.url.path;
    calls.add('${request.method} $path ${request.method == 'GET' ? request.url.query : request.body.length > 300 ? '' : request.body}');
    if (path.endsWith('/shared')) {
      final kind = request.url.queryParameters['kind'];
      return {
        'items': [
          if (kind == 'videos') {'id': 1, 'message_id': 3, 'type': 'video_note', 'url': 'https://gamecon.online/n.mp4', 'duration': 12, 'created_at': '2026-12-20T18:00:00Z'},
          if (kind == 'files') ...[
            {'id': 2, 'message_id': 3, 'name': 'тактика-рейду.pdf', 'size': 240000, 'author': 'Олег', 'url': 'https://gamecon.online/a.pdf', 'created_at': '2026-12-20T18:00:00Z'},
            {'id': 3, 'message_id': 1, 'name': 'склад.xlsx', 'size': 90000, 'author': 'Марта', 'url': 'https://gamecon.online/b.xlsx', 'created_at': '2026-11-02T18:00:00Z'},
          ],
        ],
        'next': null,
        'counts': {'photos': 0, 'videos': 1, 'files': 2, 'voice': 2, 'links': 0},
      };
    }
    if (path.endsWith('/remind')) return {'reminder': {'id': 1, 'remind_at': DateTime.now().add(const Duration(hours: 1)).toUtc().toIso8601String()}};
    if (path.endsWith('/messages/reminders')) {
      return {'items': [{'id': 7, 'message_id': 3, 'conversation_id': 5, 'remind_at': '2026-12-31T17:00:00Z', 'author': 'Олег', 'preview': 'Збір о 20:00, беріть аптечки', 'url': '/messages/5?m=3'}]};
    }
    if (path.contains('/around/')) return {'messages': [_msg(1, 'Хто танк?'), _msg(2, 'Збір біля вежі о восьмій'), _msg(3, 'Буду')]};
    if (path.endsWith('/react') && path.contains('/messages/')) return {'message': {..._msg(20, 'Хто в рейд?'), 'reactions': [{'emoji': '🔥', 'count': 1, 'user_ids': [1]}]}};
    if (path.endsWith('/api/v1/messages/5')) {
      return {
        'conversation': {'id': 5, 'type': 'direct', 'title': 'Олег Коваль', 'avatar_url': null, 'peer': _user(2, 'Олег Коваль'), 'can_write': true, 'is_muted': false, 'read_up_to': 0},
        'history': {'has_more': false, 'messages': [_msg(20, 'Хто в рейд?'), _msg(21, '', type: 'voice'), _msg(22, 'Слухаю'), _msg(23, '', type: 'voice')]},
      };
    }
    if (path.endsWith('/starred')) return {'items': [], 'next': null};
    if (path.endsWith('/settings/reaction')) return {'emoji': '🎉'};
    if (path.contains('/stickers/group/user/1')) return {'manage': true, 'limit': 60, 'stickers': [], 'emoji': []};
    return {'ok': true};
  }

  final key = GlobalKey();
  Future<void> settle(WidgetTester tester, [int n = 8]) async {
    for (var i = 0; i < n; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> shot(WidgetTester tester, String name) async {
    if (out == null) return;
    await tester.runAsync(() async {
      final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
      File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
    });
  }

  Future<void> run(WidgetTester tester, Widget Function() screen, Future<void> Function(Session session) act, {bool light = false}) => http.runWithClient(() async {
    SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
    palette = light ? arcticPalette : neonPalette;
    addTearDown(() => palette = neonPalette);
    final session = Session(await SharedPreferences.getInstance())
      ..me = {
        'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'user', 'quick_reaction': '🔥',
        'plugins': {'message_reactions': true, 'message_reminders': true, 'comment_images': true, 'personal_stickers': true, 'chat_media_panel': true},
      };
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final router = GoRouter(initialLocation: '/messages/5', routes: [
      ShellRoute(
        builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
        routes: [GoRoute(path: '/messages/5', builder: (_, _) => screen())],
      ),
    ]);
    await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
    await settle(tester);
    await act(session);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 11));
  }, () => MockClient((request) async => http.Response(jsonEncode(respond(request)), 200, headers: {'content-type': 'application/json; charset=utf-8'})));

  testWidgets('голосові: підряд, швидкість пам’ятається, музика повертається', (tester) async {
    await run(tester, () => const ChatScreen(id: 5), (session) async {
      final voice = VoicePlayer.instance;
      var music = 0;
      voice
        ..pauseMusic = (() => music++ == 0)
        ..resumeMusic = () => music = 100;
      expect(find.text('1×'), findsNWidgets(2));
      await tester.tap(find.byIcon(LucideIcons.play).last);
      await settle(tester, 3);
      expect(voice.current, 21);
      expect(voice.playing, isTrue);
      await tester.tap(find.text('1×').first);
      await settle(tester, 2);
      expect(find.text('1,5×'), findsNWidgets(2));
      expect(session.prefs.getDouble('voice.speed'), 1.5);
      await shot(tester, 'voice');
      _FakeVoice.last!.onDone!();
      await settle(tester, 3);
      expect(voice.current, 23, reason: 'наступне голосове вмикається саме');
      expect(_FakeVoice.log.where((l) => l == 'speed 1.5').length, greaterThanOrEqualTo(2));
      expect(music, lessThan(100));
      _FakeVoice.last!.onDone!();
      await settle(tester, 3);
      expect(voice.current, isNull);
      expect(music, 100, reason: 'черга скінчилась — музика грає далі');
    });
  });

  testWidgets('вихід із чату зупиняє голосове', (tester) async {
    await run(tester, () => const ChatScreen(id: 5), (_) async {
      await tester.tap(find.byIcon(LucideIcons.play).last);
      await settle(tester, 3);
      expect(VoicePlayer.instance.current, 21);
    });
    expect(VoicePlayer.instance.current, isNull);
    expect(VoicePlayer.instance.next, isNull);
  });

  testWidgets('подвійний дотик ставить улюблену реакцію, один — ні; нагадування з меню', (tester) async {
    await run(tester, () => const ChatScreen(id: 5), (_) async {
      await tester.tap(find.text('Хто в рейд?'));
      await settle(tester, 6);
      expect(calls.where((c) => c.contains('/react')), isEmpty);
      await tester.tap(find.text('Хто в рейд?'));
      await tester.pump(const Duration(milliseconds: 60));
      await tester.tap(find.text('Хто в рейд?'));
      await settle(tester, 4);
      expect(calls.where((c) => c.contains('/react') && c.contains('🔥')).length, 1);
      expect(find.text('🔥'), findsOneWidget);

      await tester.longPress(find.text('Хто в рейд?'));
      await settle(tester);
      await tester.ensureVisible(find.text('Нагадати'));
      await tester.tap(find.text('Нагадати'));
      await settle(tester);
      await expectReadable(tester);
      await shot(tester, 'remind');
      await tester.tap(find.text('Через годину'));
      await settle(tester, 6);
      expect(calls.any((c) => c.contains('/messages/20/remind') && c.contains('hour')), isTrue);
      expect(find.textContaining('Нагадаємо '), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  testWidgets('посилання на далеке повідомлення відкриває розмову навколо нього', (tester) async {
    await run(tester, () => const ChatScreen(id: 5, message: 2), (_) async {
      await settle(tester, 20);
      expect(calls.any((c) => c.contains('/around/2')), isTrue);
      expect(find.text('Збір біля вежі о восьмій'), findsOneWidget);
      await expectReadable(tester);
      await shot(tester, 'around');
    });
  });

  for (final light in [false, true]) {
    testWidgets('матеріали чату: вкладки й місяці, ${light ? 'світла' : 'темна'}', (tester) async {
      await run(tester, () => Builder(builder: (context) => Center(child: TextButton(onPressed: () => showChatShared(context, conversationId: 5, onJump: (_) {}), child: const Text('відкрити')))), light: light, (_) async {
        await tester.tap(find.text('відкрити'));
        await settle(tester);
        await tester.tap(find.textContaining('Файли'));
        await settle(tester);
        expect(find.text('Грудень 2026'), findsOneWidget);
        expect(find.text('Листопад 2026'), findsOneWidget);
        await shot(tester, 'shared-${light ? 'light' : 'dark'}');
        // Крайня вкладка навмисно тане біля краю — лічильник на ній не міряємо.
        await expectReadable(tester, allow: {'2'});
        await tester.tap(find.textContaining('Відео'));
        await settle(tester);
        await shot(tester, 'shared-video-${light ? 'light' : 'dark'}');
      });
    });
  }

  testWidgets('обране: мої нагадування можна скасувати', (tester) async {
    await run(tester, () => const SavedMessagesScreen(), (_) async {
      expect(find.text('Мої нагадування'), findsOneWidget);
      await expectReadable(tester);
      await shot(tester, 'saved');
      await tester.tap(find.byTooltip('Скасувати нагадування'));
      await settle(tester, 3);
      expect(calls.any((c) => c.startsWith('DELETE') && c.contains('/messages/reminders/7')), isTrue);
      expect(find.text('Мої нагадування'), findsNothing);
    });
  });

  testWidgets('налаштування реакції', (tester) async {
    await run(tester, () => const Center(child: Padding(padding: EdgeInsets.all(16), child: QuickReactionPicker())), light: true, (session) async {
      await expectReadable(tester);
      await shot(tester, 'reaction-settings');
      await tester.tap(find.text('🎉'));
      await settle(tester, 3);
      expect(session.quickReaction, '🎉');
      expect(calls.any((c) => c.startsWith('PUT') && c.contains('/settings/reaction')), isTrue);
    });
  });

  testWidgets('коментарі: картинка показується, прихована — ні', (tester) async {
    Map<String, dynamic> comment(int id, String? body, {bool spoiler = false}) => {
      'id': id, 'body': body, 'parent_id': null, 'user': _user(2, 'Олег Коваль'), 'created_at': '2026-12-20T18:00:00Z', 'likes_count': 0, 'spoiler': spoiler,
      'image': {'url': 'https://gamecon.online/storage/c$id.webp', 'width': 800, 'height': 600},
    };
    await run(tester, () => SingleChildScrollView(padding: const EdgeInsets.all(16), child: CommentsThread(endpoint: '/api/v1/posts/1/comments', initial: [comment(1, null), comment(2, 'секрет', spoiler: true)], total: 2, canComment: true, onCount: (_) {})), (_) async {
      expect(find.bySemanticsLabel('Картинка до коментаря'), findsOneWidget);
      expect(find.byTooltip('Картинка або GIF'), findsOneWidget);
      await shot(tester, 'comments');
    });
  });

  testWidgets('подвійний дотик не краде натискань у кнопок усередині', (tester) async {
    var inner = 0, reacted = 0;
    await tester.pumpWidget(MaterialApp(home: Center(child: DoubleTapReact(emoji: '🔥', onReact: () => reacted++, child: SizedBox(width: 200, height: 200, child: Align(alignment: Alignment.topLeft, child: TextButton(onPressed: () => inner++, child: const Text('дія'))))))));
    await tester.tap(find.text('дія'));
    await tester.pump(const Duration(milliseconds: 50));
    await tester.tap(find.text('дія'));
    await tester.pump(const Duration(milliseconds: 400));
    expect((inner, reacted), (2, 0));
  });

  test('час нагадування словами; реакції дописів', () {
    final now = DateTime(2026, 12, 31, 12);
    expect(remindTime(DateTime(2026, 12, 31, 19).toIso8601String(), now: now), 'сьогодні о 19:00');
    expect(remindTime(DateTime(2027, 1, 1, 9).toIso8601String(), now: now), 'завтра о 09:00');
    expect(remindTime(DateTime(2027, 1, 5, 9, 5).toIso8601String(), now: now), '05.01 о 09:05');
    expect(postReactionFor('❤️'), 'like');
    expect(postReactionFor('👎'), isNull);
    expect(postReactionFor(''), isNull);
  });

  testWidgets('стікер із фото: обводка, підпис, розмір; без вирізання теж працює', (tester) async {
    final file = File('${Directory.systemTemp.createTempSync('gc-sticker').path}/photo.png');
    late ui.Image subject;
    await tester.runAsync(() async {
      final recorder = ui.PictureRecorder();
      Canvas(recorder).drawCircle(const Offset(200, 200), 150, Paint()..color = const Color(0xFFE0662F));
      subject = await recorder.endRecording().toImage(400, 400);
      file.writeAsBytesSync((await subject.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
      final bytes = await renderSticker(subject, outline: true, caption: 'Го в рейд');
      expect(bytes.length, lessThanOrEqualTo(stickerBytes));
      final image = (await (await ui.instantiateImageCodec(bytes)).getNextFrame()).image;
      expect((image.width, image.height), (512, 512));
      final pixels = (await image.toByteData())!;
      int at(int x, int y, int c) => pixels.getUint8((y * 512 + x) * 4 + c);
      expect(at(2, 2, 3), 0, reason: 'кут прозорий');
      expect(at(256, 200, 0), greaterThan(200), reason: 'сам предмет на місці');
      // Ідемо зліва до предмета: перший непрозорий піксель — біла обводка.
      var x = 0;
      while (at(x, 256, 3) < 250) {
        x++;
      }
      expect([at(x + 2, 256, 0), at(x + 2, 256, 1), at(x + 2, 256, 2)], everyElement(greaterThan(240)));
      final small = await renderSticker(subject, outline: true, limit: 4000);
      expect((await (await ui.instantiateImageCodec(small)).getNextFrame()).image.width, lessThan(512));
    });

    var cut = true;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('gamecon/app'), (call) async {
      if (call.method != 'photoCutout' || !cut) return null;
      return file.copySync('${file.path}.cut.png').path;
    });
    addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('gamecon/app'), null));
    for (final found in [true, false]) {
      cut = found;
      await run(tester, () => StickerMakerScreen(key: ValueKey(found), photo: file.path), (_) async {
        for (var i = 0; i < 25; i++) {
          await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
          await tester.pump(const Duration(milliseconds: 100));
        }
        await tester.enterText(find.byType(TextField), 'Го в рейд');
        await settle(tester, 3);
        expect(find.text('Вирізане'), found ? findsOneWidget : findsNothing);
        expect(find.text('Вирізати ще раз'), found ? findsNothing : findsOneWidget);
        await expectReadable(tester);
        await shot(tester, 'sticker-${found ? 'cut' : 'whole'}');
      });
    }
  });
}
