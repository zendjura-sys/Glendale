import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/live_cards.dart';
import 'package:gamecon/notify_actions.dart';
import 'package:gamecon/push.dart';
import 'package:gamecon/shade_groups.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Шторка телефону: що показано, за міткою.
final shade = <String, Map<String, dynamic>>{};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late FlutterLocalNotificationsPlugin local;

  setUp(() {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    SharedPreferences.setMockInitialValues({});
    shade.clear();
    local = FlutterLocalNotificationsPlugin();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('dexterous.com/flutter/local_notifications'), (call) async {
      final args = call.arguments is Map ? Map<String, dynamic>.from(call.arguments as Map) : const <String, dynamic>{};
      switch (call.method) {
        case 'show':
          shade['${mapOfSpecifics(args)['tag'] ?? args['id']}'] = args;
        case 'cancel':
          shade.remove('${args['tag'] ?? args['id']}');
        case 'getActiveNotifications':
          return [
            for (final n in shade.values) {'id': n['id'], 'tag': mapOfSpecifics(n)['tag'], 'groupKey': mapOfSpecifics(n)['groupKey'], 'title': n['title'], 'body': n['body']},
          ];
      }
      return null;
    });
  });
  tearDown(() => debugDefaultTargetPlatformOverride = null);

  Map<String, dynamic> notice(String tag, String shadeGroup) => {'type': 'notification', 'tag': tag, 'shade': shadeGroup, 'title': 'Олена', 'body': 'вподобала запис', 'url': '/posts/1'};

  test('однакові теми складаються в групу, підсумок зникає з останнім сповіщенням', () async {
    final notes = ActionNotifications(local);
    await notes.incoming(notice('n-1', 'system'));
    expect(shade.keys, ['n-1'], reason: 'одному сповіщенню підсумок не потрібен');
    await notes.incoming(notice('n-2', 'system'));
    await notes.incoming(notice('n-3', 'games'));
    expect(shade.keys.toSet(), {'n-1', 'n-2', 'n-3', ShadeGroups.system});
    expect(shade[ShadeGroups.system]!['body'], 'Нових сповіщень: 2');
    expect(mapOfSpecifics(shade['n-3']!)['groupKey'], ShadeGroups.games);

    // Прочитали одне на сайті.
    await clearShade(local, 'n-1');
    expect(shade.keys.toSet(), {'n-2', 'n-3', ShadeGroups.system});
    // Прочитали все — порожньо.
    await clearShade(local, null);
    expect(shade, isEmpty);
  });

  test('чати — своя група; прочитаний чат забирає й підсумок', () async {
    final chats = ChatNotifications(local, await SharedPreferences.getInstance());
    for (final id in ['5', '6']) {
      await chats.incoming({'type': 'message', 'conversation_id': id, 'author': 'Макс', 'text': 'привіт', 'title': 'Макс'});
    }
    expect(shade[ShadeGroups.chats]!['body'], 'Чатів із новим: 2');
    // Заблокований екран: система ховає зміст, коли людина так налаштувала.
    expect(mapOfSpecifics(shade['chat-5']!)['visibility'], NotificationVisibility.private.index);
    await chats.clear('5');
    await chats.clear('6');
    expect(shade, isEmpty);
  });

  test('тривога в групу не потрапляє', () async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('flutter_tts'), (_) async => 1);
    await AlertNotifications(local).incoming({'kind': 'air_alert', 'severity': 'red', 'title': 'Тривога', 'body': 'Київ'});
    await ShadeGroups.sumAll(local);
    expect(shade.keys, ['air-alert']);
    expect(mapOfSpecifics(shade['air-alert']!)['groupKey'], isNull);
  });

  group('відлік до події', () {
    final at = DateTime.now().add(const Duration(minutes: 20)).millisecondsSinceEpoch ~/ 1000;
    Map<String, dynamic> data([Map<String, dynamic> more = const {}]) => {
      'type': 'event_live', 'key': 'party-7', 'state': 'soon', 'name': 'Катка', 'where': 'CS2', 'starts_at': '$at', 'ends_at': '${at + 2700}',
      'names': 'Олена, Макс', 'others': '5', 'in_voice': '2', 'voice_type': 'party', 'voice_id': '7', 'url': '/party/7', ...more,
    };

    test('картка з відліком, людьми, рахунком і кнопкою голосу оновлюється на місці', () async {
      final prefs = await SharedPreferences.getInstance();
      await LiveCards.event(local, prefs, data());
      var card = mapOfSpecifics(shade['live-party-7']!);
      expect(shade['live-party-7']!['body'], 'CS2 · йдуть Олена, Макс +3 · у голосі 2');
      expect([card['usesChronometer'], card['chronometerCountDown'], card['ongoing'], card['when']], [true, true, false, at * 1000]);
      expect((card['actions'] as List).single['title'], 'Приєднатися до голосу');

      await prefs.setInt(LiveCards.sdkKey, 36);
      await LiveCards.event(local, prefs, data({'state': 'started', 'score': '7:5'}));
      card = mapOfSpecifics(shade['live-party-7']!);
      expect(shade.length, 1);
      expect(shade['live-party-7']!['title'], 'Катка · 7:5');
      expect([card['chronometerCountDown'], card['ongoing'], card['requestPromotedOngoing'], card['shortCriticalText']], [false, true, true, '7:5']);

      await LiveCards.event(local, prefs, {'type': 'event_live', 'key': 'party-7', 'state': 'ended'});
      expect(shade, isEmpty);
    });

    test('змахнули — для цієї події картка більше не з’являється', () async {
      final prefs = await SharedPreferences.getInstance();
      await LiveCards.event(local, prefs, data());
      shade.clear();
      await LiveCards.event(local, prefs, data({'in_voice': '3'}));
      await LiveCards.event(local, prefs, data({'state': 'started'}));
      expect(shade, isEmpty);
      await LiveCards.event(local, prefs, data({'key': 'party-8'}));
      expect(shade.keys, ['live-party-8']);
    });
  });
}

Map<String, dynamic> mapOfSpecifics(Map<String, dynamic> args) => Map<String, dynamic>.from(args['platformSpecifics'] as Map? ?? const {});
