// Довге натискання: картка чітка, тло розмите, меню поруч. Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/chat.dart';
import 'package:gamecon/music_ui.dart';
import 'package:gamecon/people.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

Map<String, dynamic> _chat(int id, String title, String preview) => {
      'id': id, 'type': 'direct', 'title': title, 'unread': id == 1 ? 3 : 0, 'peer': {'id': id + 10, 'is_online': true},
      'last_message': {'preview': preview, 'author': title, 'is_own': false, 'created_at': DateTime.now().toIso8601String()},
    };

class _Api extends Api {
  _Api() : super(() => 'token');
  final calls = <String>[];

  @override
  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) async {
    calls.add('GET $path');
    if (path == '/api/v1/messages') {
      return {'conversations': [for (final (i, n) in ['Софія Мельник', 'Олег Коваль', 'Юлія Мороз', 'Андрій Лис', 'Марія Бойко', 'Тарас Гай', 'Ірина Кріт', 'Денис Рак'].indexed) _chat(i + 1, n, 'Йдемо сьогодні в рейд?')]};
    }
    if (path.endsWith('/history')) {
      return {'messages': [for (final (i, t) in ['Привіт!', 'Ти сьогодні граєш?', 'Збираємося о восьмій, ще потрібен один танк.', 'Йдемо сьогодні в рейд?', 'Чекаю на відповідь'].indexed) {'id': i, 'preview': t, 'user': {'id': i.isEven ? 1 : 11, 'first_name': 'Софія'}}]};
    }
    return {};
  }

  @override
  Future<Map<String, dynamic>> post(String path, [Object? data, String? key]) async {
    calls.add('POST $path');
    return {};
  }
}

class _Session extends Session {
  _Session(super.prefs, this.fake);
  final _Api fake;

  @override
  Api get api => fake;

  @override
  bool pluginOn(String key) => true;
}

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(loadTestFonts);

  Future<_Api> open(WidgetTester tester, Widget Function() page, {bool light = false, double text = 1, Size size = const Size(390, 844), bool still = false, bool reader = false}) async {
    palette = light ? arcticPalette : neonPalette;
    addTearDown(() => palette = neonPalette);
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = size * 2;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final api = _Api();
    final session = _Session(await SharedPreferences.getInstance(), api)..me = {'id': 1, 'name': 'Марк', 'username': 'mark'};
    await tester.pumpWidget(RepaintBoundary(
      key: const ValueKey('shot'),
      child: AppScope(
        session: session,
        player: TrackPlayer(),
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(text), disableAnimations: still, accessibleNavigation: reader),
            child: child!,
          ),
          home: Scaffold(
            body: Stack(fit: StackFit.expand, children: [
              Image.asset('assets/brand/lobby.webp', fit: BoxFit.cover, color: light ? Colors.white60 : Colors.black45, colorBlendMode: BlendMode.srcATop),
              Builder(builder: (_) => page()),
            ]),
          ),
        ),
      ),
    ));
    await tester.runAsync(() => precacheImage(const AssetImage('assets/brand/lobby.webp'), tester.element(find.byType(Scaffold).first)));
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump(const Duration(seconds: 1));
    return api;
  }

  Future<void> shot(WidgetTester tester, String name) async {
    expect(tester.takeException(), isNull);
    await expectReadable(tester);
    if (out == null) return;
    await tester.runAsync(() async {
      final image = await tester.renderObject<RenderRepaintBoundary>(find.byKey(const ValueKey('shot'))).toImage(pixelRatio: 2);
      File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
    });
  }

  Widget chats() => const MessagesScreen();
  Widget people() => ScreenScroll(children: [
        for (final (i, n) in ['Софія Мельник', 'Олег Коваль', 'Юлія Мороз', 'Андрій Лис', 'Марія Бойко', 'Тарас Гай', 'Ірина Кріт', 'Денис Рак', 'Олена Сич'].indexed)
          Padding(padding: const EdgeInsets.only(bottom: 8), child: FriendListRow(user: {'id': i, 'name': n, 'username': 'user$i', 'relation': 'friends', 'city': 'Київ'})),
      ]);
  final tracks = [for (final (i, n) in ['Нічна зміна', 'Світанок', 'Місто', 'Дощ', 'Тиша'].indexed) {'id': i + 1, 'title': n, 'artist': 'Kyiv Echo', 'album': 'Вулиці', 'source': 'local', 'duration': 180}];
  Widget music() => ScreenScroll(children: [for (var i = 0; i < tracks.length; i++) SongRow(tracks: tracks, index: i)]);

  for (final (name, light, text, size) in [('chat-dark', false, 1.0, const Size(390, 844)), ('chat-light', true, 1.0, const Size(390, 844)), ('chat-big', false, 2.0, const Size(320, 640))]) {
    testWidgets('чат: останні повідомлення без «прочитано», $name', (tester) async {
      final api = await open(tester, chats, light: light, text: text, size: size);
      await tester.longPress(find.text('Олег Коваль').first);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pump(const Duration(seconds: 1));
      expect(find.text('Закріпити'), findsOneWidget);
      if (text == 1) {
        expect(find.textContaining('Чекаю на відповідь', findRichText: true), findsWidgets);
        expect(api.calls, contains('GET /api/v1/messages/2/history'));
      }
      expect(api.calls.where((c) => c.contains('read')), isEmpty);
      await shot(tester, name);
      await tester.ensureVisible(find.text('Закріпити'));
      await tester.tap(find.text('Закріпити'));
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 1));
      expect(api.calls, contains('POST ${Api.site('/messages/2/pin')}'));
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 11));
    });
  }

  testWidgets('друг біля нижнього краю: меню цілком на екрані', (tester) async {
    await open(tester, people);
    await tester.longPress(find.text('Денис Рак'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    final screen = Offset.zero & const Size(390, 844);
    for (final label in ['Відкрити профіль', 'Написати', 'Нотатка й список', 'Видалити з друзів']) {
      final box = tester.getRect(find.text(label));
      expect(screen.contains(box.topLeft) && screen.contains(box.bottomRight), isTrue, reason: '$label: $box');
    }
    await shot(tester, 'friend-edge');
    await tester.tapAt(const Offset(195, 60));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Відкрити профіль'), findsNothing);
  });

  testWidgets('трек і зменшений рух', (tester) async {
    await open(tester, music, still: true);
    await tester.longPress(find.text('Світанок'));
    await tester.pump();
    await tester.pump();
    expect(find.text('Наступним'), findsOneWidget);
    await shot(tester, 'track');
  });

  testWidgets('TalkBack отримує звичну шторку', (tester) async {
    await open(tester, people, reader: true);
    await tester.longPress(find.text('Олег Коваль'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.byType(BottomSheet), findsOneWidget);
    expect(find.text('Написати'), findsOneWidget);
  });
}
