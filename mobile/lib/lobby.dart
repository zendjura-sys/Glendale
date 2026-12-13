import 'nav_items.dart';
import 'chrome.dart';
import 'presence.dart';
import 'status_emoji.dart';
import 'core/widgets/arctic_glass/animated_lucide_icon.dart';
import 'core/widgets/illustrated_banner.dart';
import 'core/widgets/notched_card.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'streamer_media.dart';
import 'theme.dart';
import 'widgets.dart';

/// Лобі на головній застосунку (#3): ті самі живі блоки й той самий порядок, що людина задала
/// на сайті (home_layout). Кожен блок — графітова картка з міткою «у вирізі» кута, як на сайті;
/// порожній блок не показуємо. Розділи вимкнених модулів не з’являються.
class LobbyBlocks extends StatefulWidget {
  const LobbyBlocks({required this.composer, this.showWidgets = true, super.key});
  final Widget composer;
  final bool showWidgets;

  @override
  State<LobbyBlocks> createState() => _LobbyBlocksState();
}

class _LobbyBlocksState extends State<LobbyBlocks> {
  Map<String, dynamic> pulse = const {};
  List<Map<String, dynamic>> weekly = const [];
  bool ready = false;
  bool busy = false;
  Map<String, dynamic> party = const {};
  Timer? timer;

  /// Ключ віджета на сайті → модуль, без якого блоку немає.
  static const _modules = <String, String?>{
    'pulse': 'quests',
    'weekly': 'quests',
    'online': 'friends',
    'playing': 'friends',
    'requests': 'friends',
    'season': 'quests',
    'clip-games': 'moments',
  };

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    timer = Timer.periodic(const Duration(minutes: 1), (_) => _load());
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final session = AppScope.read(context).session;
    if (session.token == null) return;
    try {
      final p = await session.api.get('/api/v1/me/pulse-widget');
      List<Map<String, dynamic>> w = const [];
      if (session.modules?.contains('quests') ?? true) {
        try {
          w = maps((await session.api.get(Api.site('/quests')))['weekly']);
        } catch (_) {}
      }
      var pt = party;
      if (session.modules?.contains('party') ?? true) {
        try {
          pt = mapOf((await session.api.get('/api/v1/me/now'))['party']);
        } catch (_) {}
      }
      bool r = ready;
      if (session.pluginOn('ready_to_play')) {
        try {
          r = (await session.api.get(Api.site('/ready')))['mine'] is Map;
        } catch (_) {}
      }
      if (mounted) {
        setState(() {
          pulse = p;
          weekly = w;
          ready = r;
          party = pt;
        });
      }
    } catch (_) {
      // Немає мережі — оновимо за хвилину.
    }
  }

  Future<void> _toggleReady() async {
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    try {
      ready ? await api.delete(Api.site('/ready')) : await api.put(Api.site('/ready'), {'minutes': 60});
      if (mounted) setState(() => ready = !ready);
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  int _int(String key) => intOf(pulse[key]);

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final modules = session.modules;
    final layout = maps(session.me?['home_layout']);
    final order = layout.isEmpty ? const ['pulse', 'weekly', 'online', 'playing', 'requests', 'clip-games'] : [for (final l in layout) '${l['key']}'];
    bool allowed(String key) => _modules.containsKey(key) && (_modules[key] == null || modules == null || modules.contains(_modules[key]));

    final blocks = <Widget>[
      LobbyHeader(ready: ready, busy: busy, onToggle: _toggleReady),
      widget.composer,
      if (widget.showWidgets) ...[
        ?_partyBlock(context),
        ...[
          for (final key in order)
            if (allowed(key)) _block(context, key),
        ].whereType<Widget>(),
      ],
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final block in blocks) ...[block, const SizedBox(height: 10)],
      ],
    );
  }

  Widget? _block(BuildContext context, String key) {
    switch (key) {
      case 'pulse':
        final quests = pulse['quests'] is Map ? mapOf(pulse['quests']) : null;
        if (quests == null || intOf(quests['total']) == 0) return null;
        return _LobbyCard(
          badge: tr('Завдання'),
          tone: _Tone.accent,
          onTap: () => context.push('/quests'),
          child: _line(LucideIcons.target, tr('Завдання дня'), '${quests['done']}/${quests['total']}'),
        );
      case 'weekly':
        final open = weekly.where((c) => c['claimed'] != true).toList();
        if (open.isEmpty) return null;
        return _LobbyCard(
          badge: tr('Тиждень'),
          tone: _Tone.accent,
          onTap: () => context.push('/quests'),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [for (final c in open) _line(LucideIcons.flame, '${c['title']}', '${c['progress']}/${c['target']}')],
          ),
        );
      case 'online':
        if (_int('friends_online') == 0) return null;
        return _LobbyCard(
          badge: tr('Онлайн'),
          tone: _Tone.live,
          onTap: () => context.push('/friends?tab=online'),
          child: _line(LucideIcons.usersRound, tr('Друзі онлайн'), '${_int('friends_online')}'),
        );
      case 'playing':
        final playing = pulse['playing'] is List ? pulse['playing'] as List : const [];
        if (playing.isEmpty) return null;
        return _LobbyCard(
          badge: tr('У грі'),
          tone: _Tone.live,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final p in playing.take(4))
                if (p is Map) _line(LucideIcons.gamepad2, '${p['name']}', '${p['label']}'),
            ],
          ),
        );
      case 'requests':
        if (_int('friend_requests') == 0) return null;
        return _LobbyCard(
          badge: tr('Заявки'),
          tone: _Tone.alert,
          onTap: () => context.push('/friends?tab=requests'),
          child: _line(LucideIcons.userPlus, tr('Заявки в друзі'), '${_int('friend_requests')}'),
        );
      case 'season':
        final season = pulse['season'] is Map ? mapOf(pulse['season']) : null;
        if (season == null) return null;
        return _LobbyCard(
          badge: tr('Сезон'),
          onTap: () => context.push('/season'),
          child: _line(LucideIcons.ticket, tr('Сезонний пропуск'), tr('рівень {v} з {v2}', {'v': season['level'], 'v2': season['max']})),
        );
      case 'clip-games':
        final clips = maps(pulse['clip_games']);
        if (clips.isEmpty || !AppScope.read(context).session.pluginOn('clip_of_week_games')) return null;
        return _LobbyCard(
          badge: tr('Кліп тижня'),
          tone: _Tone.accent,
          onTap: () => context.push('/moments'),
          child: LobbyClipGames(items: clips),
        );
    }

    return null;
  }

  Widget _line(IconData icon, String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      children: [
        Icon(icon, size: 18, color: soft),
        const SizedBox(width: 10),
        // Назва бере все вільне місце, значення — свою ширину (не більше половини рядка):
        // «Сезонний пропуск · рівень 0 з 30» вміщається повністю, а не ділить рядок навпіл.
        Expanded(
          child: Text(
            label,
            style: body(14, weight: FontWeight.w600),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        const SizedBox(width: 8),
        ConstrainedBox(
          constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.38),
          child: Text(
            value,
            style: body(13.5, color: accent, weight: FontWeight.w700),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    ),
  );
}

enum _Tone { live, accent, alert }

/// Блок лобі: суцільна графітова картка, мітка «у вирізі» правого верхнього кута (як на сайті).
extension on _LobbyBlocksState {
  /// «Паті»: пошук «Хочу грати зараз», тренування сьогодні, виклик, друзі в грі.
  Widget? _partyBlock(BuildContext context) {
    final play = mapOf(party['play_now']);
    final training = mapOf(party['training']);
    final challenge = mapOf(party['challenge']);
    final friends = mapOf(party['friends_playing']);
    if (play.isEmpty && training.isEmpty && challenge.isEmpty && friends.isEmpty) return null;
    final ready = mapOf(play['party']);
    return _LobbyCard(
      badge: play.isNotEmpty ? (ready.isNotEmpty ? tr('Паті готове') : tr('Шукаємо')) : (training.isNotEmpty ? tr('Тренування') : tr('Паті')),
      tone: play.isNotEmpty || training.isNotEmpty ? _Tone.live : _Tone.accent,
      onTap: () => context.push(ready.isNotEmpty ? (text(ready['href']) ?? '/party/hub') : '/party/hub'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (play.isNotEmpty) _line(LucideIcons.zap, tr('Хочу грати зараз'), text(mapOf(play['game'])['name']) ?? ''),
          if (training.isNotEmpty) _line(LucideIcons.dumbbell, text(training['title']) ?? tr('Тренування'), '🔥 ${intOf(training['streak'])}'),
          if (challenge.isNotEmpty) _line(LucideIcons.trophy, text(challenge['title']) ?? tr('Виклик'), ''),
          if (friends.isNotEmpty) _line(LucideIcons.gamepad2, tr('Друзі грають'), text(mapOf(friends['game'])['name']) ?? ''),
        ],
      ),
    );
  }
}

class _LobbyCard extends StatelessWidget {
  const _LobbyCard({required this.child, this.badge, this.tone, this.onTap});
  final Widget child;
  final String? badge;
  final _Tone? tone;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final dot = switch (tone) {
      _Tone.live => const Color(0xFF3EE0A8),
      _Tone.alert => const Color(0xFFFF7A55),
      _Tone.accent => primary,
      null => null,
    };
    // Одна фігура з вирізом (NotchedCard): перший рядок блоку — на рівні мітки, без порожньої смуги зверху.
    // Одна фігура з вирізом (NotchedCard): однорядковий блок — по центру висоти, мітка в куті.
    return NotchedCard(
      title: child,
      badge: badge == null ? null : NotchBadge(badge!, dot: dot),
      onTap: onTap,
    );
  }
}

class LobbyHeader extends StatelessWidget {
  const LobbyHeader({required this.ready, required this.busy, required this.onToggle, super.key});
  final bool ready;
  final bool busy;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final items = visibleNav(session.modules, session.menuOrder);
    final links = {for (final item in items) item.path.substring(1): item};
    if (links.containsKey('servers') && session.pluginOn('server_tournaments')) {
      links['tournaments'] = NavItem('/tournaments', tr('Турніри'), tr('Турніри'), LucideIcons.trophy, LucideIcons.trophy);
    }
    final configured = session.me?['android_carousel'];
    final keys = configured is List ? configured.whereType<String>() : const ['ready', 'families', 'games', 'music'];
    final slides = <String>[
      for (final key in keys.toSet())
        if (key == 'ready'
            ? links.containsKey('games') && session.pluginOn('ready_to_play')
            : const {'games', 'families', 'music', 'communities', 'tournaments', 'events', 'party', 'servers', 'clans', 'discussions'}.contains(key) &&
                  links.containsKey(key))
          key,
    ];
    return Column(
      children: [
        if (slides.isNotEmpty) ...[
          _LobbyCarousel(key: ValueKey(slides.join(',')), slides: slides, links: links, ready: ready, busy: busy, onToggle: onToggle),
          const SizedBox(height: 12),
        ],
        LobbyShortcuts(items: links),
        const SizedBox(height: 10),
        Glass(
          radius: 24,
          padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 13),
          onTap: () => context.push('/search'),
          child: Row(
            children: [
              Icon(LucideIcons.search, size: 19, color: muted),
              const SizedBox(width: 10),
              Expanded(
                child: Text(tr('Пошук у GameCon'), style: body(14, color: muted)),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _LobbyCarousel extends StatefulWidget {
  const _LobbyCarousel({required this.slides, required this.links, required this.ready, required this.busy, required this.onToggle, super.key});
  final List<String> slides;
  final Map<String, NavItem> links;
  final bool ready, busy;
  final VoidCallback onToggle;
  @override
  State<_LobbyCarousel> createState() => _LobbyCarouselState();
}

class _LobbyCarouselState extends State<_LobbyCarousel> {
  int index = 0;
  final controller = PageController(keepPage: false);

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final count = widget.slides.length;
    final still = MediaQuery.disableAnimationsOf(context);
    return SizedBox(
      height: 164 + (MediaQuery.textScalerOf(context).scale(16) - 16).clamp(0, 40) * 5,
      child: Stack(
        alignment: Alignment.bottomCenter,
        children: [
          PageView.builder(
            controller: controller,
            itemCount: count,
            onPageChanged: (i) => setState(() => index = i),
            itemBuilder: (context, i) {
              final key = widget.slides[i];
              final item = widget.links[key];
              final ready = key == 'ready';
              final (asset, subtitle) = switch (key) {
                'families' => ('brand/families', tr('Знайдіть сім’ю або відкрийте форум.')),
                'music' => ('family_sections/listen', tr('Чарти, плейлисти й нові треки.')),
                'events' => ('family_sections/events', tr('Календар зустрічей і подій.')),
                'tournaments' => ('family_sections/league', tr('Змагання й челенджі серверів.')),
                'communities' => ('family_sections/chat', tr('Спілкуйтеся у своїх каналах.')),
                'discussions' => ('family_sections/talk', tr('Нові теми та відповіді.')),
                'party' => ('family_sections/voice', tr('Знайдіть команду для гри.')),
                'clans' => ('family_sections/hero', tr('Клани та гільдії гравців.')),
                'servers' => ('family_sections/queue', tr('Оберіть сервер для гри.')),
                'games' => ('family_sections/rating', tr('Відкрийте каталог ігор.')),
                _ => ('brand/lobby', tr('Друзі побачать, що ви шукаєте компанію.')),
              };
              return IllustratedBanner(
                asset: 'assets/$asset.webp',
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        ready ? (widget.ready ? tr('Ви готові грати') : tr('Пограємо?')) : item!.label,
                        style: display(22).copyWith(color: Colors.white),
                      ),
                    ),
                    const SizedBox(height: 5),
                    Flexible(
                      child: Text(
                        subtitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: body(13, color: const Color(0xFFE3EBFF)),
                      ),
                    ),
                    const SizedBox(height: 12),
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: PrimaryButton(
                        label: ready ? (widget.ready ? tr('Зняти') : tr('Готовий грати')) : tr('Перейти'),
                        compact: true,
                        expand: false,
                        busy: ready && widget.busy,
                        icon: ready ? (widget.ready ? LucideIcons.circlePause : LucideIcons.gamepad2) : LucideIcons.arrowRight,
                        onPressed: ready ? (widget.busy ? null : widget.onToggle) : () => context.push(item!.path),
                      ),
                    ),
                    if (count > 1) const SizedBox(height: 8),
                  ],
                ),
              );
            },
          ),
          if (count > 1)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (int i = 0; i < count; i++)
                  Semantics(
                    selected: i == index,
                    button: true,
                    label: '${i + 1} / $count',
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => still
                          ? controller.jumpToPage(i)
                          : controller.animateToPage(i, duration: const Duration(milliseconds: 260), curve: Curves.easeOutCubic),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 9, horizontal: 4),
                        child: AnimatedContainer(
                          duration: still ? Duration.zero : const Duration(milliseconds: 180),
                          height: 6,
                          width: i == index ? 18 : 6,
                          decoration: BoxDecoration(color: i == index ? Colors.white : Colors.white54, borderRadius: BorderRadius.circular(4)),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

class LobbyShortcuts extends StatefulWidget {
  const LobbyShortcuts({required this.items, super.key});
  final Map<String, NavItem> items;
  @override
  State<LobbyShortcuts> createState() => _LobbyShortcutsState();
}

class _LobbyShortcutsState extends State<LobbyShortcuts> {
  bool open = false;
  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final personal = personalLinks(session);
    final excluded = {'/profile', '/feed', ...session.navTabs, ...personal.map((item) => item.path)};
    final primary = ['games', 'communities', 'music', 'families', widget.items.containsKey('tournaments') ? 'tournaments' : 'party'];
    HomeAction action(NavItem item) => (label: item.label, icon: item.icon, onTap: () => context.push(item.path));
    final extra = <HomeAction>[
      for (final e in widget.items.entries)
        if (!primary.contains(e.key) && !excluded.contains(e.value.path)) action(e.value),
      ...moreHomeActions(context, session, [...widget.items.values, ...personal]),
      for (final item in personal)
        if (!session.navTabs.contains(item.path)) action(item),
      (label: tr('Мережевий статус'), icon: LucideIcons.circleDot, onTap: () => showPresenceSheet(context)),
      if (session.pluginOn('status_emoji')) (label: tr('Статус'), icon: LucideIcons.smile, onTap: () => showStatusEmojiSheet(context)),
    ];
    final top = <HomeAction>[
      for (final key in primary)
        if (widget.items[key] case final item?) action(item),
      if (extra.isNotEmpty)
        (
          label: open ? tr('Згорнути') : tr('Більше'),
          icon: open ? LucideIcons.chevronUp : LucideIcons.layoutGrid,
          onTap: () => setState(() => open = !open),
        ),
    ];
    Widget tile(HomeAction item, {bool small = false}) => Glass(
      radius: 17,
      padding: const EdgeInsets.symmetric(horizontal: 3),
      onTap: item.onTap,
      child: SizedBox(
        height: small ? 66 : 72,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedLucideIcon(
              child: Icon(item.icon, size: small ? 21 : 19, color: ink),
            ),
            const SizedBox(height: 6),
            SizedBox(
              height: small ? 16 : 30,
              child: Center(
                child: item.label.length <= 12 && MediaQuery.textScalerOf(context).scale(10) <= 11
                    ? FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(item.label, style: body(small ? 10 : 12, weight: FontWeight.w600)),
                      )
                    : Text(
                        item.label,
                        textAlign: TextAlign.center,
                        maxLines: small ? 1 : 2,
                        overflow: TextOverflow.ellipsis,
                        style: body(small ? 10 : 12, weight: FontWeight.w600),
                      ),
              ),
            ),
          ],
        ),
      ),
    );
    return LayoutBuilder(
      builder: (context, box) {
        final wideLabels = MediaQuery.textScalerOf(context).scale(10) > 11 || box.maxWidth < 320;
        Widget grid(List<HomeAction> list, int columns, {bool small = false}) => Wrap(
          spacing: 6,
          runSpacing: 7,
          children: [
            for (final item in list)
              SizedBox(
                width: (box.maxWidth + 6) / columns - 6.01,
                child: tile(item, small: small),
              ),
          ],
        );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (top.isNotEmpty) grid(top, wideLabels ? 3 : top.length, small: !wideLabels),
            AnimatedSize(
              duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 270),
              alignment: Alignment.topCenter,
              curve: Curves.easeInOutCubic,
              child: open
                  ? Padding(
                      padding: const EdgeInsets.only(top: 7),
                      child: grid(
                        extra,
                        box.maxWidth >= 520
                            ? 5
                            : wideLabels
                            ? 3
                            : 4,
                      ),
                    )
                  : const SizedBox(width: double.infinity),
            ),
          ],
        );
      },
    );
  }
}
