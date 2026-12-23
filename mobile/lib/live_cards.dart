import 'dart:async';
import 'dart:convert';

import 'package:flutter_local_notifications/flutter_local_notifications.dart';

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
