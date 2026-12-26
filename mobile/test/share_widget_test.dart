// «Поділитися» з інших застосунків (T49) і пам’ять віджета музики (T25). Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/app_lock.dart';
import 'package:gamecon/music_widget.dart';
import 'package:gamecon/share_in.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

class _Api extends Api {
  _Api() : super(() => 'token');
  final calls = <String>[];

  @override
  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) async => path == '/api/v1/messages'
      ? {
          'conversations': [
            for (final (i, n) in ['Софія Мельник', 'Сім’я Вайнвуд', 'Олег Коваль'].indexed) {'id': i + 1, 'title': n, 'type': i == 1 ? 'group' : 'direct', 'avatar_url': null},
          ],
        }
      : {};

  @override
  Future<Map<String, dynamic>> post(String path, [Object? body]) async {
    calls.add('POST $path');
    return {'favorite': true};
  }
}

class _Session extends Session {
  _Session(super.prefs);
  final home = _Api();

  @override
  Api get api => home;
}

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];
  final native = <MethodCall>[];

  setUp(() {
    native.clear();
    for (final name in ['gamecon/share', 'home_widget']) {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(MethodChannel(name), (call) async {
        native.add(call);
        return name == 'home_widget' ? true : null;
      });
    }
  });

  test('надіслане: текст, файли, вибрана бесіда; порожнє відкидаємо', () {
    final share = Shared.from({
      'text': ' https://example.com ', 'chat': 7, 'skipped': 2,
      'files': [{'path': '/a.jpg', 'name': 'a.jpg', 'type': 'image/jpeg'}, {'path': '/b.mp4', 'name': 'b.mp4', 'type': 'video/mp4'}],
    })!;
    expect([share.text, share.chat, share.skipped, share.files.last.video, share.canStory], ['https://example.com', 7, 2, true, false]);
    expect(Shared.from({'text': ' ', 'files': const [], 'skipped': 0}), isNull);
    ShareIn.instance.toChat(7, share);
    expect(ShareIn.instance.takeFor(8), isNull);
    expect(ShareIn.instance.takeFor(7), share);
    expect(ShareIn.instance.takeFor(7), isNull, reason: 'надіслане лягає в поле один раз');
  });

  test('близькі чати в системному меню зникають із замком PIN і після виходу', () async {
    SharedPreferences.setMockInitialValues({'token': 'token'});
    final prefs = await SharedPreferences.getInstance();
    final session = _Session(prefs);
    final chats = maps((await session.api.get('/api/v1/messages'))['conversations']);
    await ShareIn.showChats(session, chats);
    await ShareIn.showChats(session, chats);
    expect(native.length, 1, reason: 'без змін систему не турбуємо');
    expect((native.single.arguments as List).map((c) => (c as Map)['name']), ['Софія Мельник', 'Сім’я Вайнвуд', 'Олег Коваль']);
    await AppLock.setPin(prefs, '1234');
    await prefs.setBool(AppLock.enabledKey, true);
    await ShareIn.showChats(session, chats);
    expect(native.last.arguments, isEmpty);
    session.dispose();
  });

  for (final (name, light, width, scale) in [('dark', false, 393.0, 1.0), ('light', true, 393.0, 1.0), ('big320', false, 320.0, 1.5)]) {
    testWidgets('куди надіслати: $name', (tester) async {
      palette = light ? arcticPalette : neonPalette;
      addTearDown(() => palette = neonPalette);
      SharedPreferences.setMockInitialValues({'token': 'token'});
      tester.view.physicalSize = Size(width * 2, 1700);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      final photo = File('${Directory.systemTemp.path}/gc-share.png')..writeAsBytesSync(File('assets/brand/logo-mark.png').readAsBytesSync());
      ShareIn.instance.pending = Shared(text: 'Дивись, що вийшло вчора в рейді', files: [(path: photo.path, name: 'a.png', video: false)], skipped: 1);
      final session = _Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Марк', 'username': 'mark', 'modules': null};
      final key = GlobalKey();
      String? opened;
      final router = GoRouter(initialLocation: '/share-in', routes: [
        GoRoute(path: '/share-in', builder: (_, _) => const Scaffold(backgroundColor: Colors.transparent, body: ShareInScreen())),
        GoRoute(path: '/messages/:id', builder: (_, s) {
          opened = s.pathParameters['id'];
          return const SizedBox();
        }),
      ]);
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: AppScope(
          session: session,
          player: TrackPlayer(),
          child: MaterialApp.router(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            routerConfig: router,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale), disableAnimations: true),
              child: ColoredBox(color: light ? const Color(0xFFDCE4F0) : const Color(0xFF16233C), child: child!),
            ),
          ),
        ),
      ));
      for (var i = 0; i < 6; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await tester.pump(const Duration(milliseconds: 200));
      }
      expect(tester.takeException(), isNull);
      await expectReadable(tester);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/share-$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }
      expect(ShareIn.instance.pending, isNull);
      await tester.tap(find.text('Софія Мельник'));
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pump(const Duration(milliseconds: 400));
      expect(opened, '1');
      expect(ShareIn.instance.takeFor(1)!.files.single.path, photo.path);
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 11));
    });
  }

  test('віджет музики: зірочка без застосунку й остання черга з того самого місця', () async {
    final queue = [for (final i in [1, 2]) {'id': i, 'key': 'local:$i', 'source': 'local', 'url': 'https://gamecon.online/$i.mp3', 'title': 'Трек $i', 'artist': 'Kyiv Echo', 'favorite': false, 'duration': 200}];
    SharedPreferences.setMockInitialValues({MusicWidget.lastKey: jsonEncode({'queue': queue, 'index': 1, 'at': 42000})});
    final prefs = await SharedPreferences.getInstance();
    final player = TrackPlayer();
    expect(MusicWidget.restore(player, prefs), isTrue);
    expect([player.current!.title, player.position], ['Трек 2', const Duration(seconds: 42)]);

    final api = _Api();
    await MusicWidget.likeInBackground(api, prefs);
    expect(api.calls.single, endsWith('/music/tracks/2/favorite'));
    expect(jsonDecode(prefs.getString(MusicWidget.lastKey)!)['queue'][1]['favorite'], true);
    expect(native.where((c) => c.method == 'updateWidget').length, 2);

    await prefs.setString(MusicWidget.lastKey, 'зламано');
    expect(MusicWidget.restore(TrackPlayer(), prefs), isFalse);
  });
}
