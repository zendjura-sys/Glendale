import 'nav_items.dart';
import 'player_view.dart';
import 'settings.dart' show NavEditor;
import 'sections.dart' show MoreInGameCon;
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
/// на сайті (home_layout). Кожен блок — графітова картка класичної форми з капсулою в куті, як на сайті;
/// порожній блок не показуємо. Розділи вимкнених модулів не з’являються.
class LobbyBlocks extends StatefulWidget {
  const LobbyBlocks({required this.composer, this.highlights = const {}, this.showWidgets = true, super.key});
  final Widget composer;
  final Map<String, dynamic> highlights;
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
    // Щохвилинне оновлення — лише коли лобі на екрані: не в згорнутому застосунку й не з іншої вкладки.
    timer = Timer.periodic(const Duration(minutes: 1), (_) {
      if (!mounted || WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed || !TickerMode.valuesOf(context).enabled) return;
      _load();
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final session = AppScope.read(context).session;
    if (session.token == null) return;
    // Чотири незалежні запити — паралельно: блок оновлюється за час найповільнішого, а не їх суми.
    Future<T> optional<T>(bool on, T fallback, Future<T> Function() load) async {
      if (!on) return fallback;
      try {
        return await load();
      } catch (_) {
        return fallback;
      }
    }

    try {
      final pulseFuture = session.api.get('/api/v1/me/pulse-widget');
      final weeklyFuture = optional<List<Map<String, dynamic>>>(session.modules?.contains('quests') ?? true, const [], () async => maps((await session.api.get(Api.site('/quests')))['weekly']));
      final partyFuture = optional<Map<String, dynamic>>(session.modules?.contains('party') ?? true, party, () async => mapOf((await session.api.get(Api.site('/me/now?only=party')))['party']));
      final readyFuture = optional<bool>(session.pluginOn('ready_to_play'), ready, () async => (await session.api.get(Api.site('/ready')))['mine'] is Map);
      final p = await pulseFuture;
      final w = await weeklyFuture;
      final pt = await partyFuture;
      final r = await readyFuture;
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
      LobbyHeader(highlights: widget.highlights, ready: ready, busy: busy, onToggle: _toggleReady),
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

/// Блок лобі: суцільна графітова картка, капсула-мітка всередині правого верхнього кута (як на сайті).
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
    // Одна цільна картка (NotchedCard): перший рядок блоку — на рівні мітки, без порожньої смуги зверху.
    // Одна цільна картка (NotchedCard): однорядковий блок — по центру висоти, мітка в куті.
    return NotchedCard(
      title: child,
      badge: badge == null ? null : NotchBadge(badge!, dot: dot),
      onTap: onTap,
    );
  }
}

class LobbyHeader extends StatelessWidget {
  const LobbyHeader({this.highlights = const {}, required this.ready, required this.busy, required this.onToggle, super.key});
  final Map<String, dynamic> highlights;
  final bool ready;
  final bool busy;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final layout = session.navigation;
        final links = {for (final item in layout.items.values) item.path.substring(1): item};
        final slides = [
          for (final path in layout.zones[NavZone.carousel]!)
            if (path != '/news' && path != '/posts' || highlights[path.substring(1)] is Map) path.substring(1),
        ];
        return Column(
          children: [
            if (slides.isNotEmpty) ...[
              _LobbyCarousel(highlights: highlights, key: ValueKey(slides.join(',')), slides: slides, links: links, ready: ready, busy: busy, onToggle: onToggle),
              const SizedBox(height: 12),
            ],
            LobbyShortcuts(layout: layout),
          ],
        );
      },
    );
  }
}

class _LobbyCarousel extends StatefulWidget {
  const _LobbyCarousel({required this.highlights, required this.slides, required this.links, required this.ready, required this.busy, required this.onToggle, super.key});
  final Map<String, dynamic> highlights;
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
    final firstDot = (index - 3).clamp(0, count > 7 ? count - 7 : 0);
    final minHeight = 164 + (MediaQuery.textScalerOf(context).scale(16) - 16).clamp(0, 40) * 5;
    return LayoutBuilder(builder: (_, box) => SizedBox(
      height: (box.maxWidth * 600 / 1320).clamp(minHeight, double.infinity).toDouble(),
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
              if (key == 'music') return const _MusicSlide();
              final highlight = mapOf(widget.highlights[key]);
              if (highlight.isNotEmpty && const {'news', 'articles', 'posts'}.contains(key)) {
                final path = key == 'posts' ? '/posts/${intOf(highlight['id'])}' : '/articles/${Uri.encodeComponent('${highlight['slug']}')}';
                return _PosterSlide(data: highlight, label: item!.label, onTap: () => context.push(path));
              }
              final session = AppScope.of(context).session;
              final (asset, subtitle) = switch (key) {
                'families' => ('brand/families', tr('Знайдіть сім’ю або відкрийте форум.')),
                'messages' => ('family_sections/chat', tr('Непрочитаних чатів: {n}', {'n': '${session.unreadChats}'})),
                'photos' => ('family_sections/photos', tr('Переглянути альбоми')),
                'friends' || 'people' || 'invite' => ('family_sections/members', tr('Знайдіть друзів у GameCon')),
                'articles' => ('family_sections/news', tr('Читайте нові публікації')),
                'quests' || 'cards' => ('family_sections/rating', tr('Ваші досягнення')),
                'ready' => ('brand/lobby', tr('Друзі побачать, що ви шукаєте компанію.')),
                'events' => ('family_sections/events', tr('Календар зустрічей і подій.')),
                'tournaments' => ('family_sections/league', tr('Змагання й челенджі серверів.')),
                'communities' => ('family_sections/chat', tr('Спілкуйтеся у своїх каналах.')),
                'discussions' => ('family_sections/talk', tr('Нові теми та відповіді.')),
                'party' => ('family_sections/voice', tr('Знайдіть команду для гри.')),
                'clans' => ('family_sections/hero', tr('Клани та гільдії гравців.')),
                'servers' => ('family_sections/queue', tr('Оберіть сервер для гри.')),
                'games' => ('family_sections/rating', tr('Відкрийте каталог ігор.')),
                _ => switch (_Category.forPath('/$key')) {
                  _Category.games => ('family_sections/league', tr('Ігровий простір')),
                  _Category.media => ('family_sections/listen', tr('Медіа')),
                  _Category.personal => ('family_sections/history', tr('Особисте')),
                  _Category.social => ('family_sections/talk', tr('Спілкування')),
                  _Category.tools => ('family_sections/settings', tr('Інструменти')),
                },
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
                for (int i = firstDot; i < count && i < firstDot + 7; i++)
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
    ));
  }
}

class _PosterSlide extends StatelessWidget {
  const _PosterSlide({required this.label, required this.data, required this.onTap});
  final String label;
  final Map<String, dynamic> data;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: GestureDetector(
      onTap: onTap,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: Stack(fit: StackFit.expand, children: [
          if (text(data['poster']) case final poster?) NetImage(poster) else const ColoredBox(color: Color(0xff252832), child: Align(alignment: Alignment.topRight, child: Icon(LucideIcons.newspaper, size: 96, color: Colors.white12))),
          const DecoratedBox(decoration: BoxDecoration(
            gradient: LinearGradient(begin: Alignment.bottomCenter, end: Alignment.topCenter, colors: [Colors.black87, Colors.black54, Colors.transparent]),
          )),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.end, children: [
              Text(label, style: body(12, color: Colors.white, weight: FontWeight.w600)),
              const SizedBox(height: 4),
              Row(children: [
                Expanded(child: Text(text(data['title']) ?? tr('Відкрити запис'), maxLines: 2, overflow: TextOverflow.ellipsis, style: display(19).copyWith(color: Colors.white))),
                const Icon(LucideIcons.arrowRight, color: Colors.white),
              ]),
            ]),
          ),
        ]),
      ),
    ),
  );
}

class _MusicSlide extends StatelessWidget {
  const _MusicSlide();

  @override
  Widget build(BuildContext context) {
    final player = AppScope.of(context).player;
    return ListenableBuilder(
      listenable: player,
      builder: (context, _) {
        final track = player.current;
        if (track == null) {
          return IllustratedBanner(
            asset: 'assets/family_sections/listen.webp',
            child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('Музика'), style: display(22).copyWith(color: Colors.white)),
              const SizedBox(height: 10),
              Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: PrimaryButton(
                label: tr('Обрати трек'), icon: LucideIcons.music, compact: true, expand: false, onPressed: () => context.push('/music'),
              ))),
            ]),
          );
        }
        final duration = player.duration.inMilliseconds;
        return ClipRRect(
          borderRadius: BorderRadius.circular(22),
          child: Stack(fit: StackFit.expand, children: [
            Image.asset('assets/family_sections/listen.webp', fit: BoxFit.cover, excludeFromSemantics: true),
            const ColoredBox(color: Colors.black54),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 10, 10, 19),
              child: Column(children: [
                Expanded(child: Row(children: [
                  Expanded(child: InkWell(
                    onTap: () => showFullPlayer(context, player),
                    child: Row(children: [
                      TrackCover(url: track.cover, seed: track.key, size: 56, radius: 14),
                      const SizedBox(width: 12),
                      Expanded(child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(track.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: display(17).copyWith(color: Colors.white)),
                        Text(track.artist, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, color: Colors.white)),
                      ])),
                    ]),
                  )),
                  IconButton(tooltip: tr('Музика'), color: Colors.white, icon: const Icon(LucideIcons.library), onPressed: () => context.push('/music')),
                ])),
                if (!track.live) LinearProgressIndicator(
                  value: duration <= 0 ? 0 : (player.position.inMilliseconds / duration).clamp(0.0, 1.0),
                  minHeight: 3, color: Colors.white, backgroundColor: Colors.white30,
                ),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  IconButton(tooltip: tr('Попередній трек'), color: Colors.white, icon: const Icon(LucideIcons.skipBack), onPressed: player.prev),
                  IconButton.filled(
                    tooltip: player.playing ? tr('Пауза') : tr('Відтворити'),
                    style: IconButton.styleFrom(backgroundColor: Colors.white, foregroundColor: Colors.black),
                    icon: Icon(player.playing ? LucideIcons.pause : LucideIcons.play), onPressed: player.toggle,
                  ),
                  IconButton(tooltip: tr('Наступний трек'), color: Colors.white, icon: const Icon(LucideIcons.skipForward), onPressed: player.next),
                ]),
              ]),
            ),
          ]),
        );
      },
    );
  }
}

class LobbyShortcuts extends StatefulWidget {
  const LobbyShortcuts({required this.layout, super.key});
  final HomeNavigation layout;
  @override
  State<LobbyShortcuts> createState() => _LobbyShortcutsState();
}

class _LobbyShortcutsState extends State<LobbyShortcuts> {
  bool open = false;
  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final items = widget.layout.items;
    final primary = widget.layout.zones[NavZone.quick]!;
    HomeAction action(NavItem item) => (label: item.label, icon: item.icon, onTap: () => context.push(item.path));
    final extra = <String, HomeAction>{
      for (final path in widget.layout.zones[NavZone.more]!) path: action(items[path]!),
      '/presence': (label: tr('Мережевий статус'), icon: LucideIcons.circleDot, onTap: () => showPresenceSheet(context)),
      if (session.pluginOn('status_emoji'))
        '/status': (label: tr('Статус'), icon: LucideIcons.smile, onTap: () => showStatusEmojiSheet(context)),
    };
    final top = <HomeAction>[
      for (final key in primary)
        if (items[key] case final item?) action(item),
      if (extra.isNotEmpty)
        (
          label: open ? tr('Згорнути') : tr('Більше'),
          icon: open ? LucideIcons.chevronUp : LucideIcons.layoutGrid,
          onTap: () => setState(() => open = !open),
        ),
    ];
    final scale = MediaQuery.textScalerOf(context).scale(12) / 12;
    Widget tile(HomeAction item, {bool small = false}) => Glass(
      radius: 17,
      padding: const EdgeInsets.symmetric(horizontal: 3),
      onTap: item.onTap,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: small ? 66 : 42 + 32 * scale),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedLucideIcon(child: Icon(item.icon, size: small ? 21 : 19, color: ink)),
            const SizedBox(height: 6),
            if (small)
              SizedBox(
                height: 16,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(item.label, style: body(10, weight: FontWeight.w600)),
                ),
              )
            else
              Text(item.label, textAlign: TextAlign.center, style: body(12, weight: FontWeight.w600)),
          ],
        ),
      ),
    );
    return LayoutBuilder(
      builder: (context, box) {
        final wideLabels = scale > 1.1 || box.maxWidth < 320;
        final columns = (box.maxWidth / (88 * scale)).floor().clamp(1, 3);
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
            if (top.isNotEmpty) grid(top, wideLabels ? columns : top.length, small: !wideLabels),
            AnimatedSize(
              duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 270),
              alignment: Alignment.topCenter,
              curve: Curves.easeInOutCubic,
              child: open
                  ? Padding(
                      padding: const EdgeInsets.only(top: 7),
                      child: _Directory(actions: extra, close: () => setState(() => open = false)),
                    )
                  : Padding(
                      padding: const EdgeInsets.only(top: 10),
                      child: Glass(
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
                    ),
            ),
          ],
        );
      },
    );
  }
}

typedef HomeAction = ({String label, IconData icon, VoidCallback onTap});

enum _Category {
  games(LucideIcons.swords, 'league'),
  social(LucideIcons.usersRound, 'talk'),
  media(LucideIcons.radio, 'listen'),
  personal(LucideIcons.bookmark, 'history'),
  tools(LucideIcons.wandSparkles, 'settings');

  const _Category(this.icon, this.art);
  final IconData icon;
  final String art;

  String get label => switch (this) {
    games => tr('Ігровий простір'),
    social => tr('Спілкування'),
    media => tr('Медіа'),
    personal => tr('Особисте'),
    tools => tr('Інструменти'),
  };

  static _Category forPath(String path) => switch (path) {
    '/configs' || '/tools/nicknames' || '/map' || '/ideas' => tools,
    '/music' || '/photos' || '/shows' || '/livecast' || '/podcasts' || '/articles' || '/moments' || '/games/trailers' || '/music/quiz' => media,
    '/messages' || '/friends' || '/people' || '/phone' || '/communities' || '/discussions' || '/invite' || '/events' || '/feed' => social,
    '/today' ||
    '/saved' ||
    '/later' ||
    '/archive' ||
    '/drafts' ||
    '/starred' ||
    '/keyword-alerts' ||
    '/memories' ||
    '/presence' ||
    '/status' => personal,
    _ => games,
  };
}

class _Directory extends StatefulWidget {
  const _Directory({required this.actions, required this.close});
  final VoidCallback close;
  final Map<String, HomeAction> actions;

  @override
  State<_Directory> createState() => _DirectoryState();
}

class _DirectoryState extends State<_Directory> {
  final search = TextEditingController();
  _Category? selected;
  final pulses = <String, String>{};

  Future<void> loadPulse(String path) async {
    if (!widget.actions.containsKey(path) || pulses.containsKey(path)) return;
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('$path/pulse'));
      final live = intOf(data['live']);
      if (!mounted || live == 0) return;
      final audience = intOf(data[path == '/shows' ? 'listeners' : 'viewers']);
      setState(() {
        pulses[path] = path == '/shows'
            ? tr('{rooms} в ефірі · {people} слухають', {'rooms': '$live', 'people': '$audience'})
            : tr('{streams} наживо · {people} дивляться', {'streams': '$live', 'people': '$audience'});
      });
    } catch (_) {
      // Статус може бути недоступним, але розділ усе одно відкривається.
    }
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  void select(_Category? category) {
    FocusScope.of(context).unfocus();
    setState(() => selected = category);
    if (category == _Category.media) {
      unawaited(loadPulse('/shows'));
      unawaited(loadPulse('/livecast'));
    }
  }

  void edit() {
    final scope = AppScope.read(context);
    showModalBottomSheet<void>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheet) => AppScope(
        session: scope.session,
        player: scope.player,
        child: SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(sheet).height * .83),
            child: const SingleChildScrollView(padding: EdgeInsets.all(12), child: NavEditor()),
          ),
        ),
      ),
    );
  }

  Widget row(IconData icon, String title, VoidCallback onTap, {String? hint}) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(16),
    child: ConstrainedBox(
      constraints: BoxConstraints(minHeight: hint == null ? 48 : 59),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 7),
        child: Row(
          children: [
            Icon(icon, size: 21, color: ink),
            const SizedBox(width: 13),
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: body(15, weight: FontWeight.w700)),
                  if (hint != null)
                    Text(
                      hint,
                      style: body(12, color: muted),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                ],
              ),
            ),
            const SizedBox(width: 6),
            Icon(LucideIcons.chevronRight, color: muted, size: 18),
          ],
        ),
      ),
    ),
  );

  Widget feature(_Category category, HomeAction item) => Padding(
    padding: const EdgeInsets.only(bottom: 5),
    child: InkWell(
      onTap: item.onTap,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: Stack(
          alignment: Alignment.centerLeft,
          children: [
            Positioned.fill(child: Image.asset('assets/family_sections/${category.art}.webp', fit: BoxFit.cover, excludeFromSemantics: true)),
            const Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(gradient: LinearGradient(colors: [Colors.black87, Colors.black54, Colors.black26])),
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 22),
              child: Row(
                children: [
                  Expanded(
                    child: Text(item.label, style: display(17).copyWith(color: Colors.white)),
                  ),
                  const Icon(LucideIcons.arrowRight, color: Colors.white, size: 20),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final groups = <_Category, Map<String, HomeAction>>{};
    for (final entry in widget.actions.entries) {
      (groups[_Category.forPath(entry.key)] ??= {})[entry.key] = entry.value;
    }
    final category = groups.containsKey(selected) ? selected : null;
    final query = search.text.trim().toLowerCase();
    final matches = <_Category, List<HomeAction>>{};
    if (query.isNotEmpty) {
      for (final group in _Category.values) {
        final items = groups[group]?.values;
        if (items == null) continue;
        final includeAll = group.label.toLowerCase().contains(query);
        final found = items.where((item) => includeAll || item.label.toLowerCase().contains(query)).toList();
        if (found.isNotEmpty) matches[group] = found;
      }
    }
    final entries = groups[category];
    final hero = entries == null ? null : entries['/game-nights'] ?? entries.values.first;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        if (category != null) {
          select(null);
        } else if (search.text.isNotEmpty) {
          setState(search.clear);
        } else {
          widget.close();
        }
      },
      child: Glass(
        padding: const EdgeInsets.fromLTRB(10, 5, 10, 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AnimatedSwitcher(
              duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 180),
              child: Column(
                key: ValueKey(category),
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      if (category != null)
                        IconButton(tooltip: tr('Усі розділи'), icon: const Icon(LucideIcons.chevronLeft), onPressed: () => select(null))
                      else
                        const SizedBox(width: 6),
                      Expanded(child: Text(category?.label ?? tr('Усі розділи'), style: display(18))),
                      IconButton(
                        tooltip: tr('Розташування розділів'),
                        onPressed: edit,
                        icon: Icon(category == null ? LucideIcons.slidersHorizontal : LucideIcons.pencil, size: 19),
                      ),
                    ],
                  ),
                  if (category == null) ...[
                    GcField(
                      controller: search,
                      label: tr('Знайти розділ або категорію'),
                      suffixIcon: search.text.isEmpty
                          ? null
                          : IconButton(
                              tooltip: tr('Очистити пошук'),
                              onPressed: () => setState(search.clear),
                              icon: Icon(LucideIcons.x, size: 18, color: muted),
                            ),
                      icon: LucideIcons.search,
                      dense: true,
                      pill: true,
                      onSubmit: () => FocusScope.of(context).unfocus(),
                      onChanged: (_) => setState(() {}),
                    ),
                    const SizedBox(height: 4),
                    if (query.isEmpty) ...[
                      for (final group in _Category.values)
                        if (groups[group] case final entries?)
                          row(group.icon, group.label, () => select(group), hint: entries.values.take(2).map((e) => e.label).join(' · ')),
                    ] else ...[
                      if (matches.isEmpty)
                        Padding(
                          padding: const EdgeInsets.all(16),
                          child: Text(tr('Нічого не знайдено'), style: body(14, color: muted)),
                        ),
                      for (final match in matches.entries) ...[
                        Padding(
                          padding: const EdgeInsets.fromLTRB(7, 10, 7, 2),
                          child: Semantics(header: true, child: Text(match.key.label, style: body(13, color: muted, weight: FontWeight.w600))),
                        ),
                        for (final item in match.value) row(item.icon, item.label, item.onTap),
                      ],
                    ],
                  ] else if (entries != null && hero != null) ...[
                    feature(category, hero),
                    for (final entry in entries.entries)
                      if (entry.value != hero) row(entry.value.icon, entry.value.label, entry.value.onTap, hint: pulses[entry.key]),
                  ],
                ],
              ),
            ),
            // Пошук і зміна категорії не мають повторно завантажувати каталог.
            Offstage(offstage: category != null || query.isNotEmpty, child: const MoreInGameCon()),
          ],
        ),
      ),
    );
  }
}
