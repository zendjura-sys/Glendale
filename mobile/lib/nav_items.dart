import 'package:flutter/widgets.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_500.dart';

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
  NavItem('/profile', tr('Сторінка'), tr('Моя сторінка'), LucideIcons.userRound, LucideIcons500.userRound),
  NavItem('/feed', tr('Головна'), tr('Головна'), LucideIcons.house, LucideIcons500.house),
  NavItem('/messages', tr('Чати'), tr('Чати'), LucideIcons.messageCircle, LucideIcons500.messageCircle),
  NavItem('/friends', tr('Друзі'), tr('Друзі'), LucideIcons.usersRound, LucideIcons500.usersRound),
  NavItem('/phone', tr('Телефон'), tr('Телефон'), LucideIcons.phone, LucideIcons500.phone),
  NavItem('/communities', tr('Спільноти'), tr('Спільноти'), LucideIcons.shield, LucideIcons500.shield),
  NavItem('/discussions', tr('Обговорення'), tr('Обговорення'), LucideIcons.messagesSquare, LucideIcons500.messagesSquare),
  NavItem('/party', tr('Паті'), tr('Пошук паті'), LucideIcons.userRoundSearch, LucideIcons500.userRoundSearch),
  NavItem('/games', tr('Ігри'), tr('Ігри'), LucideIcons.gamepad2, LucideIcons500.gamepad2),
  NavItem('/servers', tr('Сервери'), tr('Сервери GTA'), LucideIcons.server, LucideIcons500.server),
  NavItem('/families', tr('Сім’ї'), tr('Сім’ї'), LucideIcons.crown, LucideIcons500.crown),
  NavItem('/clans', tr('Клани'), tr('Клани'), LucideIcons.swords, LucideIcons500.swords),
  NavItem('/events', tr('Події'), tr('Події'), LucideIcons.calendarDays, LucideIcons500.calendarDays),
  NavItem('/quests', tr('Завдання'), tr('Завдання'), LucideIcons.target, LucideIcons500.target),
  NavItem('/cards', tr('Картки'), tr('Картки'), LucideIcons.layers, LucideIcons500.layers),
  NavItem('/music', tr('Музика'), tr('Музика'), LucideIcons.music, LucideIcons500.music),
  NavItem('/moments', tr('Моменти'), tr('Моменти'), LucideIcons.clapperboard, LucideIcons500.clapperboard),
  NavItem('/photos', tr('Фото'), tr('Фото'), LucideIcons.image, LucideIcons500.image),
  NavItem('/saved', tr('Збережене'), tr('Збережене'), LucideIcons.bookmark, LucideIcons500.bookmark),
];

/// Блоки меню — ті самі, що на сайті (config/modules.php → group).
String? navGroup(String path) => switch (path) {
  '/messages' || '/friends' || '/phone' || '/communities' || '/discussions' => tr('Спілкування'),
  '/party' || '/games' || '/servers' || '/families' || '/clans' || '/events' || '/quests' || '/cards' => tr('Ігровий світ'),
  '/music' || '/moments' || '/photos' || '/saved' => tr('Медіа'),
  _ => null,
};

/// Розділи, які є модулями сайту: їх ховає режим соцмережі («Геймер», «Мінімал»…) чи адміністратор.
const _moduleKeys = {
  'profile',
  'feed',
  'friends',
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
    if (modules == null || (item.path == '/cards'
        ? modules.contains('quests')
        : !_moduleKeys.contains(item.path.substring(1)) || modules.contains(item.path.substring(1)))) item,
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

const defaultNav = ['/feed', '/messages', '/friends', '/events'];

/// Скільки розділів поміщається у нижній панелі.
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

/// Індекс закріпленого розділу для поточного шляху; `null` — немає активної вкладки.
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
    if (cards.contains('news') && items.containsKey('/articles')) {
      items['/news'] = NavItem('/news', tr('Новини адміністрації'), tr('Новини адміністрації'), LucideIcons.newspaper, LucideIcons.newspaper);
    }
    if (cards.contains('posts') && items.containsKey('/feed')) {
      items['/posts'] = NavItem('/posts', tr('Записи з постером'), tr('Записи з постером'), LucideIcons.image, LucideIcons.image);
    }
    for (final key in cards) {
      if (items.containsKey('/$key')) eligible.add('/$key');
    }
    final used = <String>{};
    void add(NavZone zone, String path) {
      if (!items.containsKey(path) || used.contains(path)) return;
      if (zone == NavZone.carousel && !eligible.contains(path)) return;
      if (zone == NavZone.quick && zones[zone]!.length >= 5) return;
      if (carouselOnly.contains(path) && zone != NavZone.carousel) return;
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
    for (final path in ['/games', '/communities', '/music', '/families', '/tournaments', '/party',
      '/photos', '/events', '/clans', '/moments', '/discussions', '/quests', '/servers', '/articles', '/phone',
    ]) {
      add(NavZone.quick, path);
    }
    for (final path in items.keys) {
      add(NavZone.more, path);
    }
  }

  static const carouselOnly = {'/ready', '/news', '/posts'};
  final items = <String, NavItem>{};
  final eligible = <String>{};
  final zones = {for (final zone in NavZone.values) zone: <String>[]};

  bool allows(String path, NavZone zone) => switch (zone) {
    NavZone.dock => navItem(path) != null && zones[zone]!.length < maxNav,
    NavZone.carousel => eligible.contains(path),
    NavZone.quick => !carouselOnly.contains(path),
    NavZone.more => !carouselOnly.contains(path),
  };
}

List<NavItem> personalLinks(Set<String>? modules, bool Function(String) pluginOn) {
  NavItem link(String path, String label, IconData icon) => NavItem(path, label, label, icon, icon);
  return [
    link('/today', tr('Зведення дня'), LucideIcons.sparkles),
    link('/later', tr('Прочитати пізніше'), LucideIcons.clock),
    link('/archive', tr('Архів записів'), LucideIcons.archive),
    link('/drafts', tr('Чернетки'), LucideIcons.filePen),
    if (modules?.contains('messages') ?? true) link('/starred', tr('Обрані повідомлення'), LucideIcons.star),
    link('/keyword-alerts', tr('Сповіщення за словами'), LucideIcons.bellRing),
    if (pluginOn('game_backlog')) link('/games/backlog', tr('Мій беклог'), LucideIcons.listChecks),
    if (pluginOn('steam_patch_news')) link('/games/news', tr('Новини моїх ігор'), LucideIcons.newspaper),
    if (pluginOn('pc_library')) link('/pc', tr('Мої ігри на ПК'), LucideIcons.monitor),
    if (pluginOn('phone_games')) link('/phone-games', tr('Ігри на телефоні'), LucideIcons.smartphone),
    if (pluginOn('memories')) link('/memories', tr('Цього дня'), LucideIcons.history),
  ];
}

List<NavItem> extraSections(Set<String>? modules, bool Function(String) pluginOn) {
  NavItem go(IconData icon, String label, String path) => NavItem(path, label, label, icon, icon);
  return [
    if (pluginOn('game_deals') || pluginOn('game_giveaways'))
      go(LucideIcons.badgePercent, tr('Знижки й роздачі'), '/games/deals'),
    if (pluginOn('tier_lists')) go(LucideIcons.listOrdered, tr('Тір-листи'), '/tierlists'),
    if (pluginOn('duels')) go(LucideIcons.swords, tr('Дуелі'), '/duels'),
    if (pluginOn('game_configs')) go(LucideIcons.crosshair, tr('Конфіги й приціли'), '/configs'),
    if (pluginOn('game_nights')) go(LucideIcons.calendarClock, tr('Ігровий вечір'), '/game-nights'),
    if (pluginOn('game_awards')) go(LucideIcons.crown, tr('Гра року'), '/games/awards'),
    if (pluginOn('game_trailers')) go(LucideIcons.clapperboard, tr('Трейлери'), '/games/trailers'),
    if (pluginOn('game_trivia')) go(LucideIcons.trophy, tr('Вікторина дня'), '/games/trivia'),
    if (pluginOn('game_journal')) go(LucideIcons.bookOpen, tr('Ігровий щоденник'), '/journal'),
    if (pluginOn('music_quiz')) go(LucideIcons.music2, tr('Вгадай пісню'), '/music/quiz'),
    if (pluginOn('players_map')) go(LucideIcons.globe, tr('Карта гравців'), '/map'),
    if (pluginOn('nick_generator')) go(LucideIcons.wandSparkles, tr('Генератор ніків'), '/tools/nicknames'),
    if (modules?.contains('articles') ?? false) go(LucideIcons.bookOpen, tr('Статті'), '/articles'),
    go(LucideIcons.mic, tr('Подкасти'), '/podcasts'),
    if (pluginOn('ideas_board')) go(LucideIcons.lightbulb, tr('Дошка ідей'), '/ideas'),
    go(LucideIcons.userPlus, tr('Запросити друзів'), '/invite'),

    if (pluginOn('live_shows')) go(LucideIcons.radio, 'GameCast', '/shows'),
    if (pluginOn('livecast')) go(LucideIcons.video, 'LiveCast', '/livecast'),
  ];
}
