import 'dart:async';
import 'dart:math' as math;
import 'core/safe_state.dart';
import 'nav_items.dart';
import 'player_view.dart';
import 'settings.dart' show NavEditor;
import 'sections.dart' show MoreInGameCon;
import 'presence.dart';
import 'status_emoji.dart';
import 'core/widgets/illustrated_banner.dart';
import 'core/widgets/notched_card.dart';


import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'recaps.dart';
import 'state.dart';
import 'streamer_media.dart';
import 'theme.dart';
import 'ui/flat_glass.dart';
import 'ui/menu.dart';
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

class _LobbyBlocksState extends SafeState<LobbyBlocks> {
  Map<String, dynamic> pulse = const {};
  List<Map<String, dynamic>> weekly = const [];
  bool ready = false;
  bool busy = false;
  Map<String, dynamic> party = const {};
  Map<String, dynamic> day = const {};
  DateTime? _dayAt;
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
    'leader': null,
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
    unawaited(_loadDay());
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

  /// «Підсумок дня»: лише ввечері (решту вирішує сервер) і не частіше разу на 15 хвилин.
  Future<void> _loadDay() async {
    final session = AppScope.read(context).session;
    final now = DateTime.now();
    if (session.token == null || !session.pluginOn('day_recap')) return;
    if (now.hour < 19) {
      if (day.isNotEmpty) setState(() => day = const {});
      _dayAt = null;
      return;
    }
    if (_dayAt != null && now.difference(_dayAt!).inMinutes < 15) return;
    _dayAt = now;
    try {
      final next = await session.api.get(Api.site(dayRecapPath()));
      if (mounted) setState(() => day = mapOf(next));
    } catch (_) {
      _dayAt = null;
    }
  }

  Future<void> _hideDay() async {
    final api = AppScope.read(context).session.api;
    final before = day;
    setState(() => day = const {});
    if (!await attempt(context, () => api.post(Api.site('/day-recap/hide'))) && mounted) setState(() => day = before);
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
    final order = layout.isEmpty ? const ['pulse', 'weekly', 'online', 'playing', 'requests', 'leader', 'clip-games'] : [for (final l in layout) '${l['key']}'];
    bool allowed(String key) => _modules.containsKey(key) && (_modules[key] == null || modules == null || modules.contains(_modules[key]));

    final blocks = <Widget>[
      LobbyHeader(highlights: widget.highlights, ready: ready, busy: busy, onToggle: _toggleReady),
      widget.composer,
      if (widget.showWidgets) ...[
        ?_partyBlock(context),
        if (DayRecapCard.visible(day))
          _LobbyCard(
            badge: tr('Підсумок дня'),
            tone: _Tone.accent,
            child: DayRecapCard(day: day, onHide: _hideDay),
          ),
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
      case 'leader':
        final waiting = maps(pulse['leader']);
        if (waiting.isEmpty) return null;
        return _LobbyCard(
          badge: tr('Чекають вас'),
          tone: _Tone.accent,
          onTap: () => context.push('/leader'),
          child: Column(children: [for (final g in waiting) _line(LucideIcons.crown, text(g['name']) ?? '', '${g['waiting']}')]),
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

class _LobbyCarouselState extends SafeState<_LobbyCarousel> {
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

/// Швидкі розділи одним рядом; решта — шторкою «Усі розділи».
class LobbyShortcuts extends StatelessWidget {
  const LobbyShortcuts({required this.layout, super.key});
  final HomeNavigation layout;

  @override
  Widget build(BuildContext context) {
    final items = layout.items;
    final top = <MenuEntry>[
      for (final key in layout.zones[NavZone.quick]!)
        if (items[key] case final item?) (label: item.label, icon: item.icon, hint: null, onTap: () => context.push(item.path)),
      (label: tr('Більше'), icon: LucideIcons.layoutGrid, hint: null, onTap: () => showDirectory(context)),
    ];
    return Glass(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
      child: MenuGrid(items: top, columns: top.length, fit: true),
    );
  }
}

/// На телефоні всі розділи видно одразу, без прокрутки. На планшеті й зі збільшеним шрифтом — групами.
bool _compactDirectory(BuildContext context) => MediaQuery.sizeOf(context).shortestSide < 600 && MediaQuery.textScalerOf(context).scale(12) <= 14;

/// Усі розділи в одній шторці: кожен відкривається одним натиском.
Future<void> showDirectory(BuildContext context) => showGcSheet<void>(
  context,
  height: _compactDirectory(context) ? null : MediaQuery.sizeOf(context).height * .82,
  builder: (_) => _Directory(page: context),
);

enum _Category {
  games,
  social,
  media,
  personal,
  tools;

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
    '/messages' || '/friends' || '/phone' || '/communities' || '/discussions' || '/invite' || '/events' || '/feed' => social,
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

Iterable<NavItem> matchingSections(HomeNavigation layout, String input) {
  final q = input.trim().toLowerCase();
  if (q.length < 2) return const [];
  return layout.items.values.where((item) => !HomeNavigation.carouselOnly.contains(item.path) &&
      [item.title, item.label, _Category.forPath(item.path).label].any((label) => label.toLowerCase().contains(q)));
}

class _Directory extends StatefulWidget {
  const _Directory({required this.page});

  /// Сторінка під шторкою: з неї відкриваємо розділ, коли шторка вже закрилася.
  final BuildContext page;

  @override
  State<_Directory> createState() => _DirectoryState();
}

class _DirectoryState extends SafeState<_Directory> {
  final query = TextEditingController();
  final pulses = <String, String>{};

  @override
  void initState() {
    super.initState();
    query.addListener(() => setState(() {}));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(loadPulse('/shows'));
      unawaited(loadPulse('/livecast'));
    });
  }

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  Future<void> loadPulse(String path) async {
    final session = AppScope.read(context).session;
    if (!session.navigation.items.containsKey(path)) return;
    try {
      final data = await session.api.get(Api.site('$path/pulse'));
      final live = intOf(data['live']);
      if (!mounted || live == 0) return;
      setState(() => pulses[path] = tr('{n} в ефірі', {'n': '$live'}));
    } catch (_) {
      // Статус може бути недоступним, але розділ усе одно відкривається.
    }
  }

  void open(void Function(BuildContext page) action) {
    Navigator.pop(context);
    if (widget.page.mounted) action(widget.page);
  }

  void edit() {
    // На телефоні в сітці немає місця для «Ще в GameCon», тож розділи, яких бракує, додають тут.
    final more = _compactDirectory(context);
    showGcSheet<void>(
      context,
      builder: (_) => SingleChildScrollView(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [const NavEditor(), if (more) const MoreInGameCon()]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final layout = session.navigation;
        MenuEntry entry(NavItem item) => (label: item.label, icon: item.icon, hint: pulses[item.path], onTap: () => open((page) => page.push(item.path)));
        final typed = query.text.trim().length > 1;
        final groups = <_Category, List<MenuEntry>>{};
        // Розділи нижньої панелі й швидкого ряду вже перед очима — тут решта.
        for (final path in layout.zones[NavZone.more]!) {
          (groups[_Category.forPath(path)] ??= []).add(entry(layout.items[path]!));
        }
        (groups[_Category.personal] ??= []).addAll([
          (label: tr('Мережевий статус'), icon: LucideIcons.circleDot, hint: null, onTap: () => open(showPresenceSheet)),
          if (session.pluginOn('status_emoji')) (label: tr('Статус'), icon: LucideIcons.smile, hint: null, onTap: () => open(showStatusEmojiSheet)),
        ]);
        final found = typed ? matchingSections(layout, query.text).map(entry).toList() : const <MenuEntry>[];
        Widget panel(List<MenuEntry> items) => FlatGlass(
          radius: 20,
          secondary: true,
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
          child: MenuGrid(items: items),
        );
        final compact = _compactDirectory(context);
        final all = [for (final category in _Category.values) ...?groups[category]];
        return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: EdgeInsets.fromLTRB(20, compact ? 0 : 4, 14, compact ? 6 : 8),
            child: Row(children: [
              Expanded(child: Text(tr('Усі розділи'), style: display(19))),
              RoundIcon(icon: LucideIcons.slidersHorizontal, size: 40, tooltip: tr('Розташування розділів'), onTap: edit),
              const SizedBox(width: 6),
              RoundIcon(icon: LucideIcons.x, size: 40, tooltip: tr('Закрити'), onTap: () => Navigator.pop(context)),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
            child: GcField(controller: query, label: tr('Знайти розділ'), icon: LucideIcons.search, dense: true, pill: true),
          ),
          Flexible(
            fit: compact ? FlexFit.loose : FlexFit.tight,
            child: _DirectoryBody(
              items: compact ? all : null,
              show: !typed,
              children: [
                if (typed && found.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 28),
                    child: Text(tr('Такого розділу немає. Спробуйте інше слово.'), textAlign: TextAlign.center, style: body(14, color: muted)),
                  )
                else if (typed)
                  panel(found)
                else ...[
                  for (final category in _Category.values)
                    if (groups[category] case final items?) ...[
                      Padding(padding: const EdgeInsets.fromLTRB(8, 6, 8, 6), child: Text(category.label, style: body(13, color: muted, weight: FontWeight.w600))),
                      panel(items),
                      const SizedBox(height: 8),
                    ],
                  const MoreInGameCon(),
                ],
              ],
            ),
          ),
        ]);
      },
    );
  }
}
/// Вміст шторки: на телефоні ([items]) — сітка, що сама підбирає висоту плиток під екран;
/// пошук займає те саме місце, тож шторка не стрибає.
class _DirectoryBody extends StatelessWidget {
  const _DirectoryBody({required this.items, required this.show, required this.children});
  final List<MenuEntry>? items;
  final bool show;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final items = this.items;
    final list = ListView(padding: const EdgeInsets.fromLTRB(12, 0, 12, 4), children: children);
    if (items == null) return list;
    return LayoutBuilder(builder: (context, box) {
      final width = box.maxWidth - 20;
      final columns = (width / 66).floor().clamp(3, 10);
      final rows = (items.length / columns).ceil();
      // Нижче за 48 px плитку вже важко влучити: тоді краще прокрутка.
      final cell = ((box.maxHeight - 10) / rows).clamp(48.0, 74.0);
      return SizedBox(
        height: math.min(rows * cell + 10, box.maxHeight),
        child: show
            ? GridView.builder(
                padding: const EdgeInsets.fromLTRB(10, 0, 10, 10),
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: columns, mainAxisExtent: cell),
                itemCount: items.length,
                itemBuilder: (context, i) => _DirectoryTile(items[i]),
              )
            : list,
      );
    });
  }
}

class _DirectoryTile extends StatelessWidget {
  const _DirectoryTile(this.item);
  final MenuEntry item;

  @override
  Widget build(BuildContext context) {
    final style = DefaultTextStyle.of(context).style.merge(body(11.5, weight: FontWeight.w500).copyWith(height: 1.15));
    final measure = TextPainter(text: TextSpan(text: item.label, style: style), textDirection: TextDirection.ltr, textScaler: MediaQuery.textScalerOf(context))..layout();
    final word = measure.minIntrinsicWidth + 1;
    measure.dispose();
    return Semantics(
      button: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: item.onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(2, 7, 2, 1),
          child: LayoutBuilder(
            builder: (context, box) => Column(children: [
              Icon(item.icon, size: 22, color: ink),
              const SizedBox(height: 4),
              Expanded(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.topCenter,
                  // Довге слово не рветься посередині, а меншає; кілька слів переносяться.
                  child: Column(children: [
                    SizedBox(width: math.max(box.maxWidth, word), child: Text(item.label, textAlign: TextAlign.center, style: style)),
                    if (item.hint case final hint?) Text(hint, style: body(10, color: green)),
                  ]),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

