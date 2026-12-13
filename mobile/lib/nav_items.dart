import 'package:flutter/widgets.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'i18n.dart';

/// Розділ, який можна закріпити в нижній панелі.
class NavItem {
  const NavItem(this.path, this.label, this.title, this.icon, this.activeIcon);
  final String path;

  /// Коротка назва під іконкою в панелі.
  final String label;

  /// Повна назва — у меню й налаштуваннях.
  final String title;
  final IconData icon;
  final IconData activeIcon;
}

final navCatalog = [
  NavItem('/profile', tr('Сторінка'), tr('Моя сторінка'), LucideIcons.userRound, LucideIcons.userRound500),
  NavItem('/feed', tr('Головна'), tr('Головна'), LucideIcons.house, LucideIcons.house500),
  NavItem('/messages', tr('Чати'), tr('Повідомлення'), LucideIcons.messageCircle, LucideIcons.messageCircle500),
  NavItem('/phone', tr('Телефон'), tr('Телефон'), LucideIcons.phone, LucideIcons.phone500),
  NavItem('/friends', tr('Друзі'), tr('Друзі'), LucideIcons.usersRound, LucideIcons.usersRound500),
  NavItem('/people', tr('Пошук'), tr('Пошук людей'), LucideIcons.search, LucideIcons.search500),
  NavItem('/communities', tr('Спільноти'), tr('Спільноти'), LucideIcons.shield, LucideIcons.shield500),
  NavItem('/photos', tr('Фото'), tr('Фотографії'), LucideIcons.image, LucideIcons.image500),
  NavItem('/servers', tr('Сервери'), tr('Сервери GTA'), LucideIcons.server, LucideIcons.server500),
  NavItem('/music', tr('Музика'), tr('Музика'), LucideIcons.music, LucideIcons.music500),
  NavItem('/families', tr('Сім’ї'), tr('Сім’ї'), LucideIcons.crown, LucideIcons.crown500),
  NavItem('/games', tr('Ігри'), tr('Каталог ігор'), LucideIcons.gamepad2, LucideIcons.gamepad2500),
  NavItem('/clans', tr('Клани'), tr('Клани й гільдії'), LucideIcons.swords, LucideIcons.swords500),
  NavItem('/events', tr('Події'), tr('Календар подій'), LucideIcons.calendarDays, LucideIcons.calendarDays500),
  NavItem('/party', tr('Паті'), tr('Пошук паті'), LucideIcons.userRoundSearch, LucideIcons.userRoundSearch500),
  NavItem('/moments', tr('Моменти'), tr('Моменти'), LucideIcons.clapperboard, LucideIcons.clapperboard500),
  NavItem('/discussions', tr('Обговорення'), tr('Обговорення'), LucideIcons.messagesSquare, LucideIcons.messagesSquare500),
  NavItem('/quests', tr('Завдання'), tr('Завдання й сезон'), LucideIcons.target, LucideIcons.target500),
  NavItem('/cards', tr('Картки'), tr('Колекційні картки'), LucideIcons.layers, LucideIcons.layers500),
  NavItem('/saved', tr('Збережене'), tr('Збережене'), LucideIcons.bookmark, LucideIcons.bookmark500),
];

/// Розділи, які є модулями сайту: їх ховає режим соцмережі («Геймер», «Мінімал»…) чи адміністратор.
const _moduleKeys = {
  'profile',
  'feed',
  'friends',
  'people',
  'messages',
  'phone',
  'communities',
  'photos',
  'servers',
  'music',
  'families',
  'games',
  'clans',
  'events',
  'quests',
  'moments',
  'party',
  'discussions',
};

/// Розділи меню з урахуванням увімкнених модулів акаунта (`modules` з /me); null — показуємо всі.
List<NavItem> visibleNav(Set<String>? modules, [List<String> order = const []]) => orderNav([
  for (final item in navCatalog)
    if (modules == null || !_moduleKeys.contains(item.path.substring(1)) || modules.contains(item.path.substring(1))) item,
], order);

/// Свій порядок розділів (той самий, що на сайті й у ПК): названі розділи стають у вибраному
/// порядку на свої місця, решта лишається там, де була.
List<NavItem> orderNav(List<NavItem> items, List<String> order) {
  if (order.isEmpty) return items;
  int rank(NavItem item) => order.indexOf(item.path.substring(1));
  final slots = [
    for (var i = 0; i < items.length; i++)
      if (rank(items[i]) >= 0) i,
  ];
  final sorted = [for (final i in slots) items[i]]..sort((a, b) => rank(a).compareTo(rank(b)));
  final out = [...items];
  for (var i = 0; i < slots.length; i++) {
    out[slots[i]] = sorted[i];
  }
  return out;
}

final navMenu = NavItem('/menu', tr('Меню'), tr('Меню'), LucideIcons.layoutGrid, LucideIcons.layoutGrid500);

const defaultNav = ['/feed', '/messages', '/friends', '/events'];

/// Скільки розділів поміщається поруч із «Меню».
const maxNav = 4;

NavItem? navItem(String path) {
  for (final item in navCatalog) {
    if (item.path == path) return item;
  }
  return null;
}

/// Відкидає невідомі й повторні шляхи та обрізає до [maxNav].
List<String> cleanNav(Iterable<String> paths) {
  final out = <String>[];
  for (final path in paths) {
    if (path != '/profile' && navItem(path) != null && !out.contains(path)) out.add(path);
    if (out.length == maxNav) break;
  }
  return out;
}

/// Індекс закріпленого розділу для поточного шляху; `null` — підсвічується «Меню».
int? navIndexFor(List<String> tabs, String path, {String? username}) {
  for (var i = 0; i < tabs.length; i++) {
    final tab = tabs[i];
    final hit = switch (tab) {
      '/profile' => path == '/profile' || (username != null && path == '/u/$username'),
      '/feed' => path == '/feed',
      _ => path == tab || path.startsWith('$tab/'),
    };
    if (hit) return i;
  }
  return null;
}

/// Partition visible destinations once. The dock has precedence over locally
/// saved placements, and server restrictions have precedence over both.
enum NavZone { dock, carousel, quick, more }

class HomeNavigation {
  HomeNavigation({
    required List<NavItem> visible,
    required List<String> tabs,
    required List<String> cards,
    required bool ready,
    required bool tournaments,
    required List<String> preferences,
  }) {
    for (final item in visible) {
      if (item.path != '/profile') items[item.path] = item;
    }
    if (tournaments && items.containsKey('/servers')) {
      items['/tournaments'] = NavItem('/tournaments', tr('Турніри'), tr('Турніри'), LucideIcons.trophy, LucideIcons.trophy);
    }
    if (ready && items.containsKey('/games') && cards.contains('ready')) {
      items['/ready'] = NavItem('/ready', tr('Пограємо?'), tr('Пограємо?'), LucideIcons.gamepad2, LucideIcons.gamepad2);
    }
    const known = {'games', 'families', 'music', 'communities', 'tournaments', 'events', 'party', 'servers', 'clans', 'discussions', 'ready'};
    for (final key in cards) {
      if (known.contains(key) && items.containsKey('/$key')) eligible.add('/$key');
    }
    final used = <String>{};
    void add(NavZone zone, String path) {
      if (!items.containsKey(path) || used.contains(path)) return;
      if (zone == NavZone.carousel && !eligible.contains(path)) return;
      if (zone == NavZone.quick && zones[zone]!.length >= 5) return;
      if (path == '/ready' && zone != NavZone.carousel) return;
      zones[zone]!.add(path);
      used.add(path);
    }

    for (final path in tabs) {
      add(NavZone.dock, path);
    }
    for (final entry in preferences) {
      final (name, path) = (entry.split(':').first, entry.split(':').last);
      for (final zone in [NavZone.quick, NavZone.carousel, NavZone.more]) {
        if (zone.name == name) add(zone, path);
      }
    }
    for (final path in eligible) {
      add(NavZone.carousel, path);
    }
    for (final path in ['/games', '/communities', '/music', '/families', '/tournaments', '/party']) {
      add(NavZone.quick, path);
    }
    for (final path in items.keys) {
      add(NavZone.more, path);
    }
  }

  final items = <String, NavItem>{};
  final eligible = <String>{};
  final zones = {for (final zone in NavZone.values) zone: <String>[]};

  bool allows(String path, NavZone zone) => switch (zone) {
    NavZone.dock => navItem(path) != null && zones[zone]!.length < maxNav,
    NavZone.carousel => eligible.contains(path),
    NavZone.quick => path != '/ready' && zones[zone]!.length < 5,
    NavZone.more => path != '/ready',
  };
}
