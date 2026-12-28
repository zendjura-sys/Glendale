import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'alerts.dart';
import 'alert_widget.dart';
import 'live_cards.dart';
import 'package:gc_chat_bubbles/gc_chat_bubbles.dart';
import 'api.dart';
import 'chat_bubble.dart';
import 'offline.dart';
import 'shade_groups.dart';
import 'shell.dart';
import 'state.dart';
import 'theme.dart';
import 'voice_room.dart';
import 'widgets.dart' show mapOf;
import 'i18n.dart';
import 'notify_actions.dart';

final _messages = AndroidNotificationChannel(
  'messages',
  tr('Повідомлення'),
  description: tr('Нові повідомлення в особистих і групових чатах'),
  importance: Importance.high,
);
final _activity = AndroidNotificationChannel(
  'activity',
  tr('Сповіщення'),
  description: tr('Вподобання, коментарі, заявки в друзі, події сімей і спільнот'),
  importance: Importance.high,
);

/// Вхідні дзвінки: максимальна важливість, мелодія дзвінка телефону, показ поверх екрана блокування.
final _calls = AndroidNotificationChannel(
  'calls',
  tr('Дзвінки'),
  description: tr('Вхідні особисті й групові дзвінки'),
  importance: Importance.max,
  sound: UriAndroidNotificationSound('content://settings/system/ringtone'),
  audioAttributesUsage: AudioAttributesUsage.notificationRingtone,
);

/// Повітряна тривога: як будильник (звук будильника, поверх «Не турбувати»); звук можна змінити
/// в системних налаштуваннях каналу — кнопка «Звук push у системі» на мапі тривог.
final _alerts = AndroidNotificationChannel(
  'air_alerts',
  tr('Повітряна тривога'),
  description: tr('Початок і відбій тривоги в обраній області'),
  importance: Importance.max,
  sound: UriAndroidNotificationSound('content://settings/system/alarm_alert'),
  audioAttributesUsage: AudioAttributesUsage.alarm,
  enableVibration: true,
);

const _initSettings = InitializationSettings(
  android: AndroidInitializationSettings('ic_notification'),
  iOS: DarwinInitializationSettings(requestAlertPermission: false, requestBadgePermission: false, requestSoundPermission: false),
);

/// Чати приходять як data-повідомлення (див. `PushDevice::local_render`), тож показуємо їх самі:
/// і коли застосунок у фоні, і коли процес уже вивантажено.
@pragma('vm:entry-point')
Future<void> firebaseBackgroundHandler(RemoteMessage message) async {
  DartPluginRegistrant.ensureInitialized();
  await Firebase.initializeApp();
  final type = message.data['type'];
  final alert = '${message.data['kind'] ?? ''}'.startsWith('air_alert');
  final notice = type == 'notification' && !alert;
  final live = type == 'event_live';
  if (message.notification == null && type == 'read') return clearShade(FlutterLocalNotificationsPlugin(), text(message.data['tag']));
  if (message.notification != null || (!['message', 'call', 'call_ended'].contains(type) && !alert && !notice && !live)) return;
  final local = FlutterLocalNotificationsPlugin();
  await local.initialize(settings: _initSettings, onDidReceiveBackgroundNotificationResponse: notificationActionInBackground);
  if (live) {
    await LiveCards.event(local, await SharedPreferences.getInstance(), message.data);
  } else if (notice) {
    await ActionNotifications(local).incoming(message.data);
  } else if (alert) {
    await AlertNotifications(local).incoming(message.data);
    // Віджет «Тривога» — одразу свіжий статус.
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString('token');
    if (token != null) await AlertWidget.refresh(Api(() => token)).catchError((_) {});
  } else if (type == 'message') {
    await ChatNotifications(local, await SharedPreferences.getInstance()).incoming(message.data);
  } else {
    await CallNotifications(local).incoming(message.data);
  }
}

/// Прочитали на сайті чи на ПК — прибираємо зі шторки й тут. [tag] null — усе з дзвіночка (мітки `n-…`).
Future<void> clearShade(FlutterLocalNotificationsPlugin local, String? tag) async {
  for (final shown in await local.getActiveNotifications()) {
    final id = shown.id, mark = shown.tag;
    if (id == null || mark == null) continue;
    if (tag != null ? mark == tag : mark.startsWith('n-')) {
      if (await GcChatBubbles.settle(id: id, tag: mark)) continue;
      await local.cancel(id: id, tag: mark);
      if (shown.groupKey case final group? when ShadeGroups.all.contains(group)) await ShadeGroups.sum(local, group, gone: mark);
    }
  }
}

/// «Відповісти» / «Прочитано» з шторки, коли інтерфейс застосунку не запущено.
@pragma('vm:entry-point')
Future<void> notificationActionInBackground(NotificationResponse response) async {
  DartPluginRegistrant.ensureInitialized();
  final local = FlutterLocalNotificationsPlugin();
  await local.initialize(settings: _initSettings);
  if (await CallNotifications(local).act(response)) return;
  if (await AlertNotifications(local).act(response)) return;
  if (await ActionNotifications(local).act(response)) return;
  await ChatNotifications(local, await SharedPreferences.getInstance()).act(response);
}

/// Тривога з кнопкою «Я в укритті»: статус ставиться просто з шторки, без відкриття застосунку.
/// Приходить data-повідомленням (див. `PushNotifier`), колір — за типом тривоги.
class AlertNotifications {
  AlertNotifications(this.local);
  final FlutterLocalNotificationsPlugin local;

  static const _id = 0x0A1E27;

  Future<void> incoming(Map<String, dynamic> data) async {
    final hex = int.tryParse('${data['accent'] ?? ''}'.replaceFirst('#', ''), radix: 16);
    final severity = data['severity'];
    final started = data['kind'] == 'air_alert';
    await local.show(
      id: _id,
      title: text(data['title']) ?? 'GameCon',
      body: text(data['body']),
      payload: jsonEncode({'url': text(data['url']) ?? '/alerts', 'kind': 'air_alert'}),
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          _alerts.id,
          _alerts.name,
          channelDescription: _alerts.description,
          importance: severity == 'red' ? Importance.max : Importance.high,
          priority: severity == 'red' ? Priority.max : Priority.high,
          icon: 'ic_notification',
          color: hex != null ? Color(0xFF000000 | hex) : const Color(0xFFEF4444),
          tag: 'air-alert',
          category: AndroidNotificationCategory.alarm,
          styleInformation: BigTextStyleInformation(text(data['body']) ?? ''),
          actions: [
            if (started) AndroidNotificationAction('shelter', tr('Я в укритті')),
          ],
        ),
      ),
    );
    await speak(data);
  }

  /// Ключ налаштування «Озвучувати тривоги» (типово вимкнено).
  static const speakPref = 'speak_alerts';

  /// Озвучення тривоги й відбою (№263): голосом поверх музики — як підказки навігатора, тож в
  /// Android Auto й навушниках музика на цей час притихає. Лише якщо людина ввімкнула.
  static Future<void> speak(Map<String, dynamic> data) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.reload();
      if (prefs.getBool(speakPref) != true) return;
      final phrase = [text(data['title']), text(data['body'])].whereType<String>().join('. ');
      if (phrase.isEmpty) return;
      final tts = FlutterTts();
      await tts.setLanguage('uk-UA');
      await tts.setSpeechRate(0.48);
      await tts.setAudioAttributesForNavigation();
      await tts.awaitSpeakCompletion(true);
      await tts.speak(phrase);
    } catch (_) {
      // Немає голосового рушія чи мови — лишається звичайне сповіщення зі звуком тривоги.
    }
  }

  /// «Я в укритті» з шторки. Повертає true, якщо це була ця дія.
  Future<bool> act(NotificationResponse response) async {
    if (response.actionId != 'shelter') return false;
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final token = prefs.getString('token');
    if (token != null) {
      await Api(() => token).put(Api.site('/alerts/preferences'), {'shelter': true}).catchError((_) => <String, dynamic>{});
    }
    await local.cancel(id: _id, tag: 'air-alert');
    return true;
  }
}

/// Що відкрити при натисканні: локальні сповіщення несуть JSON, старі — просто шлях.
String? _urlOf(String? payload) {
  if (payload == null || payload.isEmpty) return null;
  if (!payload.startsWith('{')) return payload;
  try {
    return pushTarget(Map<String, dynamic>.from(jsonDecode(payload) as Map));
  } catch (_) {
    return null;
  }
}

/// Куди веде push: шлях сайту з `url`, а запит на вхід {type: 'app_login', id} — на екран підтвердження.
String? pushTarget(Map<String, dynamic> data) {
  final url = text(data['url']);
  if (url != null) return url;
  final login = text(data['id']);
  if (data['type'] == 'app_login' && login != null) return '/app-login/$login';
  return null;
}

/// Вхідний дзвінок у шторці: «Відповісти» відкриває застосунок і підключає розмову,
/// «Відхилити» спрацьовує без відкриття. Дзвонить, доки не відповіли, або 45 секунд.
class CallNotifications {
  CallNotifications(this.local);
  final FlutterLocalNotificationsPlugin local;

  static int idFor(String call) => 'call-$call'.hashCode & 0x7fffffff;

  Future<void> incoming(Map<String, dynamic> data) async {
    final call = text(data['call_id']);
    if (call == null) return;
    if (data['type'] == 'call_ended') {
      await local.cancel(id: idFor(call), tag: 'call-$call');
      return;
    }
    final group = data['group'] == '1';
    await local.show(
      id: idFor(call),
      title: text(data['title']) ?? text(data['caller']) ?? tr('Дзвінок'),
      body: text(data['body']) ?? (group ? tr('Груповий дзвінок') : tr('Вхідний дзвінок')),
      payload: jsonEncode({...data, 'kind': 'call'}),
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          _calls.id,
          _calls.name,
          channelDescription: _calls.description,
          importance: Importance.max,
          priority: Priority.max,
          category: AndroidNotificationCategory.call,
          fullScreenIntent: true,
          ongoing: true,
          autoCancel: false,
          timeoutAfter: 45000,
          // FLAG_INSISTENT: мелодія повторюється, доки дзвінок не прийняли чи не відхилили.
          additionalFlags: Int32List.fromList([4]),
          audioAttributesUsage: AudioAttributesUsage.notificationRingtone,
          icon: 'ic_notification',
          color: primary,
          tag: 'call-$call',
          actions: [
            AndroidNotificationAction('call_decline', tr('Відхилити'), titleColor: danger),
            AndroidNotificationAction('call_accept', tr('Відповісти'), titleColor: green, showsUserInterface: true),
          ],
        ),
      ),
    );
  }

  /// Дані дзвінка з натиснутого сповіщення (null — це не дзвінок).
  static Map<String, dynamic>? payloadOf(NotificationResponse response) {
    try {
      final data = Map<String, dynamic>.from(jsonDecode(response.payload ?? '') as Map);
      return data['kind'] == 'call' ? data : null;
    } catch (_) {
      return null;
    }
  }

  /// «Відхилити» без відкриття застосунку. Повертає true, якщо дію оброблено.
  Future<bool> act(NotificationResponse response) async {
    final data = payloadOf(response);
    if (data == null || response.actionId != 'call_decline') return false;
    final call = text(data['call_id']);
    if (call == null) return true;
    await local.cancel(id: idFor(call), tag: 'call-$call');
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final token = prefs.getString('token');
    if (token != null) await Api(() => token).post('/api/v1/calls/$call/decline').catchError((_) => <String, dynamic>{});
    return true;
  }
}

/// Сповіщення бесід у стилі месенджера: історія останніх реплік, відповідь просто з шторки.
/// Прапорець режиму стримера для фонових сповіщень (пише `Session` після кожного оновлення акаунта).
const streamerPrefKey = 'streamer.active';

class ChatNotifications {
  ChatNotifications(this.local, this.prefs);
  final FlutterLocalNotificationsPlugin local;
  final SharedPreferences prefs;

  static final _historyLimit = 8;

  static int idFor(String conversation) => 'chat-$conversation'.hashCode & 0x7fffffff;

  String _key(String conversation) => 'push.chat.$conversation';

  /// Найновіше повідомлення бесіди: бульбашка оновлюється на місці, і її кнопки пам’ятають перше.
  String _lastKey(String conversation) => 'push.last.$conversation';

  List<Map<String, dynamic>> _history(String conversation) {
    try {
      return maps(jsonDecode(prefs.getString(_key(conversation)) ?? '[]'));
    } catch (_) {
      return [];
    }
  }

  Future<void> _remember(String conversation, Map<String, dynamic> line) async {
    final history = [..._history(conversation), line];
    await prefs.setString(_key(conversation), jsonEncode(history.length > _historyLimit ? history.sublist(history.length - _historyLimit) : history));
  }

  Future<void> incoming(Map<String, dynamic> data) async {
    final conversation = text(data['conversation_id']);
    if (conversation == null) return;
    // Бесіду саме читають у бульбашці — вона й покаже, і позначить прочитаним.
    if (await GcChatBubbles.visible() == conversation) return;
    await prefs.reload();
    if (text(data['message_id']) case final id?) await prefs.setString(_lastKey(conversation), id);
    await _remember(conversation, {
      'author': text(data['author']) ?? text(data['title']) ?? 'GameCon',
      'text': text(data['text']) ?? text(data['body']) ?? '',
      'at': DateTime.now().millisecondsSinceEpoch,
    });
    // «Без звуку»: сповіщення з’являється, але телефон мовчить.
    await _render(conversation, data, alert: '${data['quiet'] ?? ''}' != '1');
  }

  Future<void> _render(String conversation, Map<String, dynamic> data, {required bool alert}) async {
    final history = _history(conversation);
    if (history.isEmpty) return;
    final group = data['group'] == '1' || data['group'] == true;
    // Лише підтверджені приватні діалоги отримують формат Android Auto.
    bool disabled(Object? value) => value == '0' || value == 0 || value == false;
    final direct = disabled(data['group']) && disabled(data['bot']);
    // Режим стримера (сам вмикається під час ефіру): на шторці — без імен і текстів.
    final hide = prefs.getBool(streamerPrefKey) == true;
    final channel = chatSoundChannel(data['chat_sound']) ?? _messages;
    final title = hide ? 'GameCon' : (text(data['title']) ?? 'GameCon');
    final me = Person(name: tr('Ви'), key: 'me');
    final payload = jsonEncode({
      'url': text(data['url']) ?? '/messages/$conversation',
      'conversation_id': conversation,
      'message_id': text(data['message_id']),
      'title': title,
      'avatar': text(data['avatar']),
      'group': data['group'],
      'bot': data['bot'],
    });
    // Особиста бесіда бульбашкою: наявну оновлюємо на місці, нову робимо зі щойно показаного сповіщення.
    final tag = 'chat-$conversation';
    final bubble = direct && !hide && data['streamer'] != '1' && ChatBubble.wanted(prefs);
    final icon = bubble ? await ChatBubble.avatar(data['avatar']) : null;
    Future<bool> asBubble({bool wait = false}) async =>
        bubble && await GcChatBubbles.update(conversation: conversation, id: idFor(conversation), tag: tag, title: title, me: tr('Ви'), lines: history, icon: icon, alert: alert && !wait, wait: wait);
    if (await asBubble()) return;
    await local.show(
      id: idFor(conversation),
      title: title,
      body: hide ? tr('Нове повідомлення') : text(history.last['text']),
      payload: payload,
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          channel.name,
          channelDescription: channel.description,
          sound: channel.sound,
          importance: Importance.high,
          priority: Priority.high,
          icon: 'ic_notification',
          color: primary,
          tag: 'chat-$conversation',
          groupKey: ShadeGroups.chats,
          groupAlertBehavior: GroupAlertBehavior.children,
          visibility: NotificationVisibility.private,
          category: direct ? AndroidNotificationCategory.message : null,
          onlyAlertOnce: !alert,
          silent: !alert,
          styleInformation: direct
              ? MessagingStyleInformation(
                  me,
                  groupConversation: false,
                  messages: [
                    for (final line in history)
                      Message(
                        hide ? tr('Нове повідомлення') : '${line['text']}',
                        DateTime.fromMillisecondsSinceEpoch((line['at'] as num?)?.toInt() ?? 0),
                        line['me'] == true ? me : (hide ? Person(name: 'GameCon', key: 'hidden') : Person(name: '${line['author']}', key: '${line['author']}')),
                      ),
                  ],
                )
              : InboxStyleInformation([
                  for (final line in history)
                    hide ? tr('Нове повідомлення') : (group ? "${line['author']}: ${line['text']}" : "${line['text']}"),
                ]),
          actions: [
            AndroidNotificationAction(
              'reply',
              tr('Відповісти'),
              inputs: [AndroidNotificationActionInput(label: tr('Повідомлення'))],
              allowGeneratedReplies: true,
              cancelNotification: false,
              semanticAction: direct ? SemanticAction.reply : SemanticAction.none,
            ),
            AndroidNotificationAction('read', tr('Прочитано'), semanticAction: direct ? SemanticAction.markAsRead : SemanticAction.none),
          ],
        ),
      ),
    );
    await ShadeGroups.sum(local, ShadeGroups.chats, shown: 'chat-$conversation');
    // Бульбашка в групу «Чати» не входить: підсумок рахуємо без неї.
    if (await asBubble(wait: true)) await ShadeGroups.sum(local, ShadeGroups.chats, gone: tag);
  }

  Future<void> clear(String conversation) async {
    await prefs.remove(_key(conversation));
    await prefs.remove(_lastKey(conversation));
    // Відкриту бульбашку не чіпаємо: прочитане прибирає лише рядок у шторці.
    if (await GcChatBubbles.settle(id: idFor(conversation), tag: 'chat-$conversation')) return;
    await local.cancel(id: idFor(conversation), tag: 'chat-$conversation');
    await ShadeGroups.sum(local, ShadeGroups.chats, gone: 'chat-$conversation');
  }

  /// Обробляє кнопки сповіщення. Повертає true, якщо це була дія без відкриття застосунку.
  Future<bool> act(NotificationResponse response) async {
    final action = response.actionId;
    if (action != 'reply' && action != 'read') return false;
    final Map<String, dynamic> data;
    try {
      data = Map<String, dynamic>.from(jsonDecode(response.payload ?? '{}') as Map);
    } catch (_) {
      return true;
    }
    final conversation = text(data['conversation_id']);
    await prefs.reload();
    final token = prefs.getString('token');
    if (conversation == null || token == null) return true;
    final api = Api(() => token);
    final messageId = int.tryParse(prefs.getString(_lastKey(conversation)) ?? '${data['message_id']}');

    if (action == 'read') {
      if (messageId != null) await api.post('/api/v1/messages/$conversation/read', {'message_id': messageId}).catchError((_) => <String, dynamic>{});
      await clear(conversation);
      return true;
    }

    final reply = response.input?.trim() ?? '';
    if (reply.isEmpty) return true;
    final fields = {'body': reply, 'client_key': Outbox.clientKey()};
    try {
      await api.post('/api/v1/messages/$conversation', fields);
      if (messageId != null) unawaited(api.post('/api/v1/messages/$conversation/read', {'message_id': messageId}).catchError((_) => <String, dynamic>{}));
      await _remember(conversation, {'author': tr('Ви'), 'text': reply, 'me': true, 'at': DateTime.now().millisecondsSinceEpoch});
    } on ApiException catch (e) {
      if (Outbox.waits(e)) {
        // Немає мережі — у чергу застосунку: піде саме, щойно з’явиться зв’язок.
        await Outbox.enqueueStored(prefs, token: token, path: '/api/v1/messages/$conversation', fields: fields, label: reply);
        await _remember(conversation, {'author': tr('Ви'), 'text': tr('{reply} · очікує мережі', {'reply': reply}), 'me': true, 'at': DateTime.now().millisecondsSinceEpoch});
      } else {
        await _remember(conversation, {'author': 'GameCon', 'text': tr('Не надіслано: {reply}', {'reply': reply}), 'at': DateTime.now().millisecondsSinceEpoch});
      }
    } catch (e) {
      await _remember(conversation, {'author': 'GameCon', 'text': tr('Не надіслано: {reply}', {'reply': reply}), 'at': DateTime.now().millisecondsSinceEpoch});
    }
    await _render(conversation, data, alert: false);
    return true;
  }
}

/// Push-сповіщення: ті самі події, що й дзвіночок сайту, плюс нові повідомлення чатів.
///
/// - Сервер шле через FCM HTTP v1 (`PushNotifier`), токен пристрою реєструється в `/api/v1/push/devices`
///   після входу; вихід видаляє API-токен, а разом із ним і пристрій.
/// - Сповіщення малює сам застосунок і складає їх у групи (ShadeGroups); на старому сервері — система.
/// - Натискання відкриває той екран, звідки сповіщення (бесіда, допис, сім’я…).
class Push {
  Push(this.session, this.router);

  final Session session;
  final GoRouter router;

  final _local = FlutterLocalNotificationsPlugin();
  late final _chats = ChatNotifications(_local, session.prefs);
  late final _callNotes = CallNotifications(_local);
  bool _ready = false;
  String? _registeredFor;
  StreamSubscription<String>? _refresh;

  static Push? instance;

  Future<void> start() async {
    if (kIsWeb || !(Platform.isAndroid || Platform.isIOS)) return;
    try {
      await Firebase.initializeApp();
    } catch (e) {
      debugPrint('Firebase недоступний: $e');
      return;
    }
    instance = this;
    _ready = true;
    FirebaseMessaging.onBackgroundMessage(firebaseBackgroundHandler);

    await _local.initialize(
      settings: _initSettings,
      onDidReceiveNotificationResponse: (response) async {
        if (await _callNotes.act(response)) return;
        if (await LiveCards.instance.act(response)) return;
        if (_joinVoice(response)) return;
        if (await AlertNotifications(_local).act(response)) return;
        if (await ActionNotifications(_local).act(response)) return;
        if (_answer(response)) return;
        if (await _chats.act(response)) return;
        _open(response.payload);
      },
      onDidReceiveBackgroundNotificationResponse: notificationActionInBackground,
    );
    final android = _local.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    await android?.createNotificationChannel(_messages);
    await android?.createNotificationChannel(_activity);
    await android?.createNotificationChannel(_calls);
    await android?.createNotificationChannel(_alerts);
    await LiveCards.instance.attach(_local);
    for (final channel in notifyChannels.values) {
      await android?.createNotificationChannel(channel);
    }

    await FirebaseMessaging.instance.setForegroundNotificationPresentationOptions(alert: false, badge: true, sound: false);
    FirebaseMessaging.onMessage.listen(_foreground);
    FirebaseMessaging.onMessageOpenedApp.listen((message) => _open(pushTarget(message.data)));

    // Застосунок запущено натисканням на push або локальне сповіщення.
    final initial = await FirebaseMessaging.instance.getInitialMessage();
    final launch = await _local.getNotificationAppLaunchDetails();
    final response = launch?.didNotificationLaunchApp == true ? launch?.notificationResponse : null;
    if (response != null && response.actionId == 'call_accept') {
      WidgetsBinding.instance.addPostFrameCallback((_) => _answer(response));
    }
    if (response != null && response.actionId == LiveCards.voiceAction) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _joinVoice(response));
    }
    final url = (initial == null ? null : pushTarget(initial.data)) ?? (response != null && response.actionId == null ? response.payload : null);
    if (url != null) WidgetsBinding.instance.addPostFrameCallback((_) => _open(url));

    unawaited(ChatBubble.attachMain(session, (path) {
      if (_location != path) unawaited(router.push(path));
    }));
    session.addListener(_sync);
    await _sync();
  }

  /// Бесіду відкрито — прибираємо її сповіщення й історію.
  Future<void> seenChat(int conversation) async {
    if (_ready) await _chats.clear('$conversation');
  }

  /// Реєструє пристрій для поточного акаунта (і повторно — після входу в інший).
  Future<void> _sync() async {
    if (!_ready) return;
    final user = session.token == null ? null : session.username;
    if (user == null) {
      _registeredFor = null;
      await _refresh?.cancel();
      _refresh = null;
      return;
    }
    if (_registeredFor == user) return;
    _registeredFor = user;
    try {
      final settings = await FirebaseMessaging.instance.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;
      // register()/onRegistered дають інший ідентифікатор (FID): перейдемо, коли сервер навчиться слати на нього.
      // ignore: deprecated_member_use
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) await _register(token);
      await _refresh?.cancel();
      // ignore: deprecated_member_use
      _refresh = FirebaseMessaging.instance.onTokenRefresh.listen(_register);
    } catch (e) {
      _registeredFor = null;
      debugPrint('Push-реєстрація не вдалася: $e');
    }
  }

  Future<void> _register(String token) async {
    if (session.token == null) return;
    await session.api.post('/api/v1/push/devices', {'token': token, 'platform': Platform.isIOS ? 'ios' : 'android', 'local_render': Platform.isAndroid, 'alert_render': Platform.isAndroid, 'action_render': Platform.isAndroid, 'group_render': Platform.isAndroid});
  }

  String get _location => router.routerDelegate.currentConfiguration.uri.path;

  Future<void> _foreground(RemoteMessage message) async {
    unawaited(session.refreshCounters());
    final data = message.data;
    final url = data['url'];
    if (data['type'] == 'call' || data['type'] == 'call_ended') {
      // Уже в цій розмові — не дзвонимо.
      if (data['type'] == 'call' && VoiceCall.instance.callId == int.tryParse('${data['call_id']}')) return;
      await _callNotes.incoming(data);
      return;
    }
    // Запит на вхід на сайт: застосунок відкритий — одразу показуємо екран підтвердження.
    if (data['type'] == 'app_login') {
      _open(pushTarget(data));
      return;
    }
    final chat = data['type'] == 'message';
    // Бесіда вже відкрита — повідомлення й так з’явиться на екрані.
    if (chat && url != null && _location == url) return;

    final note = message.notification;
    if (note == null && data['type'] == 'read') {
      await clearShade(_local, text(data['tag']));
      return;
    }
    if (chat && note == null) {
      await _chats.incoming(data);
      return;
    }
    // Тривога data-повідомленням (з кнопкою «Я в укритті»).
    if (note == null && '${data['kind'] ?? ''}'.startsWith('air_alert')) {
      unawaited(AlertSound.play(session.prefs));
      await AlertNotifications(_local).incoming(data);
      unawaited(AlertWidget.refresh(session.api).catchError((_) {}));
      return;
    }
    // Відлік до події — тиха картка, що оновлюється на місці.
    if (note == null && data['type'] == 'event_live') {
      await LiveCards.event(_local, session.prefs, data);
      return;
    }
    // Сповіщення дзвіночка (зокрема з кнопками «Відповісти», «Піду», «Підмінити») — свій звук категорії й без системного.
    if (note == null && data['type'] == 'notification') {
      unawaited(NotifySounds.play(mapOf(session.me?['prefs']), text(data['sound'])));
      await ActionNotifications(_local).incoming(data, silent: true);
      return;
    }
    if (note == null) return;
    final alert = '${data['kind'] ?? ''}'.startsWith('air_alert');
    // Застосунок відкритий — свій звук категорії (друг у грі, сім’я, дзвінок) замість системного.
    if (!chat && !alert) unawaited(NotifySounds.play(mapOf(session.me?['prefs']), text(data['sound'])));
    // Тривога при відкритому застосунку — ще й свій звук з файлу, якщо обрано.
    if (alert) unawaited(AlertSound.play(session.prefs));
    final channel = chat ? _messages : (alert ? _alerts : (notifyChannels[text(data['sound'])] ?? _activity));
    // Тривога — один «слот»: відбій замінює тривогу, а не складається в пачку.
    final tag = chat ? 'chat-${data['conversation_id']}' : (alert ? 'air-alert' : text(data['tag']));
    final yellow = data['severity'] == 'yellow';
    final clear = data['severity'] == 'clear';
    await _local.show(
      id: (tag ?? message.messageId ?? '${DateTime.now().millisecondsSinceEpoch}').hashCode & 0x7fffffff,
      title: note.title,
      body: note.body,
      payload: url,
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          channel.name,
          channelDescription: channel.description,
          importance: alert && !yellow && !clear ? Importance.max : Importance.high,
          priority: alert && !yellow && !clear ? Priority.max : Priority.high,
          icon: 'ic_notification',
          // Червона тривога — червоний акцент, жовта — бурштиновий.
          color: alert ? (_accent(data['accent']) ?? (clear ? const Color(0xFF10B981) : (yellow ? const Color(0xFFF59E0B) : const Color(0xFFEF4444)))) : primary,
          tag: tag,
          silent: !chat && !alert,
          styleInformation: BigTextStyleInformation(note.body ?? ''),
        ),
        iOS: const DarwinNotificationDetails(presentAlert: true, presentSound: true, threadIdentifier: 'gamecon'),
      ),
    );
  }

  /// «Відповісти» на вхідний дзвінок: відкриваємо бесіду й підключаємо розмову.
  bool _answer(NotificationResponse response) {
    final data = CallNotifications.payloadOf(response);
    if (data == null) return false;
    final call = int.tryParse('${data['call_id']}');
    final conversation = int.tryParse('${data['conversation_id']}');
    if (call == null || conversation == null || session.token == null) return true;
    unawaited(_local.cancel(id: CallNotifications.idFor('$call'), tag: 'call-$call'));
    final target = '/messages/$conversation';
    if (_location != target) router.push(target);
    if (response.actionId == 'call_accept') {
      final title = text(data['title']) ?? text(data['caller']) ?? tr('Дзвінок');
      unawaited(VoiceCall.instance.answer(session.api, call, conversation, title));
    }
    return true;
  }

  /// «Увійти в голос» на картці події: відкриваємо її місце й одразу заходимо в першу кімнату.
  bool _joinVoice(NotificationResponse response) {
    if (response.actionId != LiveCards.voiceAction) return false;
    _open(response.payload);
    unawaited(_enterRoom(response.payload));
    return true;
  }

  Future<void> _enterRoom(String? payload) async {
    try {
      final data = Map<String, dynamic>.from(jsonDecode(payload ?? '') as Map);
      final room = maps((await session.api.get('/api/v1/voice/${data['voice_type']}/${data['voice_id']}'))['rooms']).firstOrNull;
      if (room == null) return;
      await VoiceCall.instance.join(session.api, room, label: text(data['name']) ?? 'GameCon', route: appPathFor(text(data['url'])));
    } catch (e) {
      debugPrint('Голос події: $e');
    }
  }

  void _open(String? payload) {
    final url = _urlOf(payload);
    if (url == null || url.isEmpty || session.token == null) return;
    // Торкнулися останнього сповіщення групи — підсумок не лишається сам.
    unawaited(ShadeGroups.sumAll(_local));
    unawaited(session.refreshCounters());
    final target = appPathFor(url);
    final chat = RegExp(r'^/messages/(\d+)').firstMatch(target);
    if (chat != null) unawaited(seenChat(int.parse(chat.group(1)!)));
    if (_location == target) return;
    router.push(target);
  }
}

/// Колір тривоги з пушу («#F97316» → Color), щоб значок сповіщення мав колір типу.
Color? _accent(Object? hex) {
  final v = int.tryParse('${hex ?? ''}'.replaceFirst('#', ''), radix: 16);
  return v == null ? null : Color(0xFF000000 | v);
}
