import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/app_lock.dart';
import 'package:gamecon/chat.dart';
import 'package:gamecon/chat_bubble.dart';
import 'package:gamecon/push.dart';
import 'package:gamecon/shade_groups.dart';
import 'package:gamecon/state.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  const bubbles = MethodChannel('gamecon/chat_bubbles');
  final shown = <String>[];
  final calls = <MethodCall>[];
  final bubbled = <String>{};
  String? visible;

  void mockAll() {
    shown.clear();
    calls.clear();
    bubbled.clear();
    visible = null;
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('dexterous.com/flutter/local_notifications'), (call) async {
      final args = call.arguments is Map ? Map<String, dynamic>.from(call.arguments as Map) : const <String, dynamic>{};
      final tag = '${(args['platformSpecifics'] as Map?)?['tag'] ?? args['tag'] ?? args['id']}';
      if (call.method == 'show') shown.add(tag);
      if (call.method == 'cancel') shown.remove(tag);
      if (call.method == 'getActiveNotifications') return const <Map<String, Object?>>[];
      return null;
    });
    binding.defaultBinaryMessenger.setMockMethodCallHandler(bubbles, (call) async {
      calls.add(call);
      final args = call.arguments is Map ? call.arguments as Map : const <String, dynamic>{};
      final tag = '${args['tag']}';
      return switch (call.method) {
        'visible' => visible,
        // Як у плагіні: бульбашку роблять лише з уже показаного сповіщення.
        'update' => shown.contains(tag) && bubbled.add(tag) || bubbled.contains(tag),
        'settle' => bubbled.contains(tag),
        'support' => 'selected',
        _ => null,
      };
    });
  }

  Map<String, dynamic> message(int id, String body, {String group = '0', String streamer = '0'}) => {
        'type': 'message', 'conversation_id': '7', 'message_id': '$id', 'title': 'Марта', 'author': 'Марта', 'text': body, 'group': group, 'bot': '0', 'streamer': streamer, 'url': '/messages/7',
      };

  group('сповіщення', () {
    setUp(() {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      mockAll();
    });
    tearDown(() => debugDefaultTargetPlatformOverride = null);

    test('особиста бесіда стає бульбашкою, нове оновлює її на місці, прочитане — не закриває', () async {
      SharedPreferences.setMockInitialValues({ChatBubble.prefKey: true});
      final chats = ChatNotifications(FlutterLocalNotificationsPlugin(), await SharedPreferences.getInstance());
      await chats.incoming(message(1, 'Ти де?'));
      expect(shown, ['chat-7']);
      final update = calls.lastWhere((c) => c.method == 'update').arguments as Map;
      expect(update['wait'], isTrue);
      expect(update['alert'], isFalse, reason: 'звук уже був у самого сповіщення');

      await chats.incoming(message(2, 'Заходь'));
      expect(shown, ['chat-7'], reason: 'повторний показ закрив би бульбашку');
      final next = calls.lastWhere((c) => c.method == 'update').arguments as Map;
      expect(next['alert'], isTrue);
      expect([for (final line in next['lines'] as List) (line as Map)['text']], ['Ти де?', 'Заходь']);

      await chats.clear('7');
      expect(shown, ['chat-7']);

      // Бесіду саме читають у бульбашці.
      visible = '7';
      final before = calls.where((c) => c.method == 'update').length;
      await chats.incoming(message(3, 'Бачу'));
      expect(calls.where((c) => c.method == 'update').length, before);
    });

    test('вимкнено, група, стример чи замок — звичайне сповіщення', () async {
      final local = FlutterLocalNotificationsPlugin();
      Future<void> plain(Map<String, Object> prefs, Map<String, dynamic> data) async {
        mockAll();
        SharedPreferences.setMockInitialValues(prefs);
        await ChatNotifications(local, await SharedPreferences.getInstance()).incoming(data);
        expect(shown, contains('chat-7'));
        expect(calls.where((c) => c.method == 'update'), isEmpty);
      }

      await plain({}, message(1, 'Привіт'));
      await plain({ChatBubble.prefKey: true}, message(1, 'Бот')..['bot'] = '1');
      await plain({ChatBubble.prefKey: true}, message(1, 'Чат')..remove('bot'));
      await plain({ChatBubble.prefKey: true}, message(1, 'Привіт', group: '1'));
      await plain({ChatBubble.prefKey: true}, message(1, 'Нове повідомлення', streamer: '1'));
      await plain({ChatBubble.prefKey: true, AppLock.enabledKey: true, 'lock_pin_hash': 'x'}, message(1, 'Привіт'));
      expect(ShadeGroups.all, contains(ShadeGroups.chats));
    });
  });

  testWidgets('у бульбашці — лише бесіда, решту відкриває сам GameCon', (tester) async {
    mockAll();
    ChatBubble.inside = true;
    addTearDown(() => ChatBubble.inside = false);
    binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    tester.view.physicalSize = const Size(1080, 1500);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({'token': 'x'});
      final session = Session(await SharedPreferences.getInstance(), embedded: true)
        ..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'plugins': <String, dynamic>{}}
        ..ready = true;
      await tester.pumpWidget(ChatBubbleApp(session: session, player: TrackPlayer()..session = session, conversation: 7));
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(ChatScreen), findsOneWidget);
      expect(find.textContaining('Заходь у паті', findRichText: true), findsOneWidget);
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('Марта').first);
      await tester.pump(const Duration(milliseconds: 300));
      expect((calls.last.method, (calls.last.arguments as Map)['path']), ('openApp', '/u/marta'));
      expect(find.byType(ChatScreen), findsOneWidget);
      await tester.tap(find.byTooltip('Відкрити в GameCon'));
      await tester.pump(const Duration(milliseconds: 300));
      expect((calls.last.arguments as Map)['path'], '/messages/7');

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 13));
    }, () => MockClient((request) async {
          final data = request.url.path == '/api/v1/messages/7'
              ? {
                  'conversation': {'id': 7, 'type': 'direct', 'title': 'Марта', 'peer': {'id': 9, 'username': 'marta', 'name': 'Марта'}, 'can_write': true, 'can_call': true, 'calls_enabled': true, 'pins': <dynamic>[], 'members': <dynamic>[]},
                  'history': {
                    'has_more': false,
                    'messages': [
                      {'id': 5, 'conversation_id': 7, 'type': 'text', 'body': 'Заходь у паті', 'user': {'id': 9, 'name': 'Марта', 'username': 'marta'}, 'created_at': '2026-12-26T10:00:00Z', 'attachments': <dynamic>[], 'reactions': <dynamic>[]},
                    ],
                  },
                }
              : <String, dynamic>{};
          return http.Response(jsonEncode(data), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        }));
  });
}
