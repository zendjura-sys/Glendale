import 'dart:async';
import 'dart:convert';

import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'i18n.dart';
import 'theme.dart';
import 'voice_room.dart' show VoiceCall;

/// «Живі» картки в шторці Android: постійна картка з таймером, поки щось триває.
///
/// - Зміна сім’ї: відлік до кінця й кнопка «Закінчив» (спрацьовує без відкриття застосунку через
///   [ActionNotifications] — ключ `gc:check_out`, той самий запит, що й на сайті).
/// - Голос (кімната, паті, дзвінок, ефір): скільки триває, хто в голосі, кнопка «Вийти».
///
/// Android сам переносить картку й кнопки на годинник.
class LiveCards {
  LiveCards._();
  static final instance = LiveCards._();

  static const shiftId = 7301;
  static const voiceId = 7302;
  static const channel = AndroidNotificationChannel('live', 'Зараз триває', description: 'Таймер зміни, паті чи ефіру', importance: Importance.low);

  FlutterLocalNotificationsPlugin? _local;
  String _voiceKey = '';

  Future<void> attach(FlutterLocalNotificationsPlugin local) async {
    _local = local;
    await local.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()?.createNotificationChannel(
          AndroidNotificationChannel(channel.id, tr('Зараз триває'), description: tr('Таймер зміни, паті чи ефіру'), importance: Importance.low),
        );
    VoiceCall.instance.addListener(_onVoice);
  }

  /// Текст картки зміни (окремо — щоб перевіряти без пристрою).
  static String shiftBody(DateTime endsAt) {
    String two(int v) => v.toString().padLeft(2, '0');
    return tr('Триває до {t} · за 10 хв нагадаємо', {'t': '${two(endsAt.hour)}:${two(endsAt.minute)}'});
  }

  /// Payload кнопки «Закінчив» у форматі [ActionNotifications].
  static Map<String, dynamic> shiftPayload(String slug, int shift) => {
        'id': 'live-shift',
        'url': '/families/$slug?tab=shifts',
        'actions': [
          {'key': 'check_out', 'label': tr('Закінчив'), 'path': '/f/$slug/shifts/$shift/check-out', 'method': 'POST', 'done': tr('Зміну завершено. Час у підсумку.')},
        ],
      };

  Future<void> shift({required String slug, required int id, required String title, required DateTime endsAt}) async {
    final local = _local;
    if (local == null) return;
    final payload = shiftPayload(slug, id);
    await local.show(
      id: shiftId,
      title: tr('Зміна «{title}»', {'title': title}),
      body: shiftBody(endsAt.toLocal()),
      payload: jsonEncode(payload),
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          tr('Зараз триває'),
          importance: Importance.low,
          priority: Priority.low,
          ongoing: true,
          autoCancel: false,
          onlyAlertOnce: true,
          silent: true,
          icon: 'ic_notification',
          color: primary,
          category: AndroidNotificationCategory.progress,
          showWhen: true,
          when: endsAt.millisecondsSinceEpoch,
          usesChronometer: true,
          chronometerCountDown: true,
          timeoutAfter: endsAt.difference(DateTime.now()).inMilliseconds.clamp(60000, 24 * 3600 * 1000),
          actions: [AndroidNotificationAction('gc:check_out', tr('Закінчив'))],
        ),
      ),
    );
  }

  static const voiceAction = 'live_voice';

  static int eventId(String key) => 'live-$key'.hashCode & 0x7fffffff;

  /// Рядок картки події: де, хто йде, скільки вже в голосі.
  static String eventBody(Map<String, dynamic> data) {
    final others = int.tryParse('${data['others']}') ?? 0, voice = int.tryParse('${data['in_voice']}') ?? 0;
    final names = text(data['names']);
    final rest = others - (names == null ? 0 : names.split(', ').length);
    return [
      ?text(data['where']),
      if (names != null) tr('йдуть {names}', {'names': rest > 0 ? '$names +$rest' : names}) else if (others > 0) tr('йдуть ще {n}', {'n': others}),
      if (voice > 0) tr('у голосі {n}', {'n': voice}),
    ].join(' · ');
  }

  /// Подія, на яку людина йде (`LiveEvents` на сервері). Відлік рахує система, тож застосунок не прокидається щосекунди.
  /// Працює і у фоні, без інтерфейсу. Змахнули картку — для цієї події її більше немає.
  static Future<void> event(FlutterLocalNotificationsPlugin local, SharedPreferences prefs, Map<String, dynamic> data) async {
    final key = text(data['key']);
    if (key == null) return;
    await prefs.reload();
    final id = eventId(key), tag = 'live-$key', memory = 'live.event.$key';
    final now = DateTime.now();
    final starts = int.tryParse('${data['starts_at']}'), ends = int.tryParse('${data['ends_at']}');
    if (data['state'] == 'ended' || starts == null || ends == null || ends * 1000 <= now.millisecondsSinceEpoch) {
      await local.cancel(id: id, tag: tag);
      return;
    }
    final seen = prefs.getString(memory);
    if (seen == 'gone') return;
    if (seen != null && !(await local.getActiveNotifications()).any((n) => n.tag == tag)) {
      await prefs.setString(memory, 'gone');
      return;
    }
    if (seen == null) {
      // Картки минулих подій пам’ятати вже не треба.
      for (final old in prefs.getKeys().where((k) => k.startsWith('live.event.')).toList()) {
        final at = int.tryParse(prefs.getString('live.until.${old.substring(11)}') ?? '') ?? 0;
        if (at < now.millisecondsSinceEpoch) {
          await prefs.remove(old);
          await prefs.remove('live.until.${old.substring(11)}');
        }
      }
      await prefs.setString('live.until.$key', '${(ends + 86400) * 1000}');
      await prefs.setString(memory, 'shown');
    }
    final started = data['state'] == 'started';
    final name = text(data['name']) ?? 'GameCon', score = text(data['score']);
    final body = eventBody(data);
    await local.show(
      id: id,
      title: score == null ? name : '$name · $score',
      body: body,
      payload: jsonEncode({'url': text(data['url']) ?? '/events', 'name': name, 'voice_type': text(data['voice_type']), 'voice_id': text(data['voice_id'])}),
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          tr('Зараз триває'),
          importance: Importance.low,
          priority: Priority.low,
          tag: tag,
          // Рядок стану Android 16 бере лише постійні картки; змахнути їх там можна, а на старих — ні, тож там картка звичайна.
          ongoing: (prefs.getInt(sdkKey) ?? 0) >= 36,
          requestPromotedOngoing: true,
          shortCriticalText: score,
          autoCancel: false,
          onlyAlertOnce: true,
          silent: true,
          icon: 'ic_notification',
          color: primary,
          category: AndroidNotificationCategory.event,
          visibility: NotificationVisibility.private,
          showWhen: true,
          when: starts * 1000,
          usesChronometer: true,
          chronometerCountDown: !started,
          timeoutAfter: ends * 1000 - now.millisecondsSinceEpoch,
          styleInformation: BigTextStyleInformation(body, summaryText: started ? tr('Уже почалося') : tr('Скоро початок')),
          actions: [
            if (text(data['voice_id']) != null) AndroidNotificationAction(voiceAction, tr('Приєднатися до голосу'), showsUserInterface: true, cancelNotification: false),
          ],
        ),
      ),
    );
  }

  /// Версія Android (число SDK), яку записує запуск застосунку: у фоні її спитати ні в кого.
  static const sdkKey = 'android.sdk';

  Future<void> cancelShift() async => _local?.cancel(id: shiftId);

  /// Хто в голосі — до трьох імен і «+N».
  static String people(List<String> names) {
    if (names.isEmpty) return tr('Поки нікого, крім вас');
    final head = names.take(3).join(', ');
    return names.length > 3 ? '$head +${names.length - 3}' : head;
  }

  void _onVoice() {
    final v = VoiceCall.instance;
    final names = v.remotePeople.map((p) => p.name).toList();
    final key = v.status == 'connected' && v.connectedAt != null ? '${v.label}|${names.join(',')}|${v.micOn}' : '';
    if (key == _voiceKey) return;
    _voiceKey = key;
    unawaited(key.isEmpty ? (_local?.cancel(id: voiceId) ?? Future<void>.value()) : _showVoice(v, names));
  }

  Future<void> _showVoice(VoiceCall v, List<String> names) async {
    final local = _local;
    final since = v.connectedAt;
    if (local == null || since == null) return;
    final what = switch (v.kind) {
      'call' => tr('Дзвінок'),
      'broadcast' => tr('Ефір'),
      'show' => tr('Ефір'),
      _ => tr('Голос'),
    };
    await local.show(
      id: voiceId,
      title: '$what · ${v.label.isEmpty ? 'GameCon' : v.label}',
      body: '${v.micOn ? '🎙' : '🔇'} ${people(names)}',
      payload: jsonEncode({'url': v.route.isEmpty ? null : v.route, 'kind': 'live_voice'}),
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          tr('Зараз триває'),
          importance: Importance.low,
          priority: Priority.low,
          ongoing: true,
          autoCancel: false,
          onlyAlertOnce: true,
          silent: true,
          icon: 'ic_notification',
          color: primary,
          category: AndroidNotificationCategory.call,
          showWhen: true,
          when: since.millisecondsSinceEpoch,
          usesChronometer: true,
          actions: [AndroidNotificationAction('live_leave', tr('Вийти'), titleColor: danger, showsUserInterface: true, cancelNotification: true)],
        ),
      ),
    );
  }

  /// Кнопка «Вийти» з картки голосу. Повертає true, якщо дію оброблено.
  Future<bool> act(NotificationResponse response) async {
    if (response.actionId != 'live_leave') return false;
    await VoiceCall.instance.leave();
    await _local?.cancel(id: voiceId);
    return true;
  }
}
