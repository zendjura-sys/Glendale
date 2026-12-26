import 'dart:convert';

import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'i18n.dart';
import 'theme.dart';

/// Групи в шторці: чати, спільноти, ігри й решта. Кожна — одним рядком із підсумком, розгортається дотиком.
///
/// Повітряна тривога й дзвінки в групи не потрапляють ніколи: вони мають бути видні одразу.
/// Підсумок прибирається разом з останнім сповіщенням групи (прочитали тут, на сайті чи на ПК).
class ShadeGroups {
  static const chats = 'gc.chats';
  static const communities = 'gc.communities';
  static const games = 'gc.games';
  static const system = 'gc.system';
  static const all = [chats, communities, games, system];

  /// Група сповіщення дзвіночка — її називає сервер (`NotifyGroups::shade`).
  static String of(Map<String, dynamic> data) => switch ('${data['shade'] ?? ''}') {
    'communities' => communities,
    'games' => games,
    _ => system,
  };

  static String title(String group) => switch (group) {
    chats => tr('Чати'),
    communities => tr('Спільноти'),
    games => tr('Ігри'),
    _ => 'GameCon',
  };

  static String summary(String group, int count) => switch (group) {
    chats => tr('Чатів із новим: {n}', {'n': count}),
    communities => tr('Нове у спільнотах: {n}', {'n': count}),
    games => tr('Нове про ігри: {n}', {'n': count}),
    _ => tr('Нових сповіщень: {n}', {'n': count}),
  };

  static int idFor(String group) => group.hashCode & 0x7fffffff;

  /// Оновити підсумок після показу [shown] чи зникнення [gone]: система повідомляє про зміни із затримкою.
  static Future<void> sum(FlutterLocalNotificationsPlugin local, String group, {String? shown, String? gone}) async {
    final List<ActiveNotification> active;
    try {
      active = await local.getActiveNotifications();
    } catch (_) {
      return;
    }
    final had = active.any((n) => n.tag == group);
    final tags = {for (final n in active) if (n.groupKey == group && n.tag != group) n.tag ?? '${n.id}', ?shown}..remove(gone);
    if (tags.isEmpty) {
      if (had) await local.cancel(id: idFor(group), tag: group);
      return;
    }
    // Одне сповіщення підсумку не потребує. А наявний підсумок не чіпаємо: разом із ним зникли б і самі сповіщення.
    if (tags.length < 2 && !had) return;
    await local.show(
      id: idFor(group),
      title: title(group),
      body: summary(group, tags.length),
      payload: jsonEncode({'url': group == chats ? '/messages' : '/notifications'}),
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          group == chats ? 'messages' : 'activity',
          group == chats ? tr('Повідомлення') : tr('Сповіщення'),
          importance: Importance.high,
          icon: 'ic_notification',
          color: primary,
          tag: group,
          groupKey: group,
          setAsGroupSummary: true,
          groupAlertBehavior: GroupAlertBehavior.children,
          onlyAlertOnce: true,
          // Заблокований екран: зміст ховається, якщо людина так налаштувала телефон.
          visibility: NotificationVisibility.private,
          styleInformation: InboxStyleInformation(const [], contentTitle: title(group), summaryText: summary(group, tags.length)),
        ),
      ),
    );
  }

  static Future<void> sumAll(FlutterLocalNotificationsPlugin local) async {
    for (final group in all) {
      await sum(local, group);
    }
  }
}
