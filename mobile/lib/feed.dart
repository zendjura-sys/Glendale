import 'core/safe_state.dart';
import 'core/widgets/notched_card.dart';
import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'nav_items.dart';
import 'api.dart';
import 'app_update.dart';
import 'data_saver.dart';
import 'home_carousels.dart';
import 'people.dart';
import 'posts.dart';
import 'shell.dart';
import 'start_speed.dart';
import 'state.dart';
import 'feed_pulse.dart';
import 'newcomer_week.dart';
import 'night_feed.dart';
import 'sections.dart' show SimpleStartCard;
import 'status.dart';
import 'stories.dart';
import 'theme.dart';
import 'ui/trail_pill.dart';
import 'widgets.dart';
import 'wrapped.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'lobby.dart';
import 'media_pick.dart';

/// Сторінки записів з підвантаженням: стрічка, стіна профілю, спільнота.
class PostPager {
  PostPager(this.load);

  /// Повертає відповідь API з `posts` (пагінація Laravel) для сторінки [page].
  final Future<Map<String, dynamic>> Function(int page) load;
  final posts = <Map<String, dynamic>>[];
  Map<String, dynamic> first = {};
  int page = 0;
  bool more = true;
  bool loading = false;

  Future<void> reset() async {
    page = 0;
    more = true;
    final data = await load(1);
    first = data;
    final listing = Listing.parse(data['posts']);
    posts
      ..clear()
      ..addAll(listing.items);
    page = 1;
    more = listing.more;
  }

  Future<bool> next() async {
    if (loading || !more) return false;
    loading = true;
    try {
      final listing = Listing.parse((await load(page + 1))['posts']);
      final known = {for (final p in posts) '${p['id']}'};
      posts.addAll(listing.items.where((p) => !known.contains('${p['id']}')));
      page += 1;
      more = listing.more;
      return true;
    } finally {
      loading = false;
    }
  }
}

/// Хвіст списку: підвантажує наступну сторінку, коли доходить до низу.
/// Замість спінера — 1–2 скелетони (стрічка: картка запису; решта — рядки списку).
class LoadMore extends StatelessWidget {
  const LoadMore({required this.more, required this.onMore, this.feed = false, this.like = SkeletonLike.people, super.key});
  /// Що довантажується: скелетон внизу списку такий самий, як рядки над ним.
  final SkeletonLike like;
  final bool more;
  final VoidCallback onMore;
  /// Стрічка новин — одна картка-запис; інакше два рядки списку.
  final bool feed;

  @override
  Widget build(BuildContext context) {
    if (!more) return const SizedBox(height: 8);
    WidgetsBinding.instance.addPostFrameCallback((_) => onMore());
    return Padding(
      padding: const EdgeInsets.fromLTRB(0, 4, 0, 12),
      child: feed ? const FeedSkeleton(count: 1) : ListSkeleton(rows: like == SkeletonLike.posters || like == SkeletonLike.shots ? 3 : 2, like: like),
    );
  }
}

// ───────────────────────── Новини ─────────────────────────

class FeedScreen extends StatefulWidget {
  const FeedScreen({super.key});

  @override
  State<FeedScreen> createState() => _FeedScreenState();
}

class _FeedScreenState extends SafeState<FeedScreen> {
  String tab = 'friends';
  String? lang;
  late final pager = PostPager((page) => AppScope.read(context).session.api.get('/api/v1/feed?page=$page&tab=$tab&hour=${DateTime.now().hour}${lang == null ? '' : '&lang=$lang'}'));
  bool ready = false;
  Object? error;

  Timer? _freshTimer;
  final _scroll = ScrollController();
  final _tabs = GlobalKey();

  /// Скільки записів з’явилось над показаними; самі вони не вставляються — стрічка не стрибає.
  int fresh = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _reload());
    _freshTimer = Timer.periodic(const Duration(minutes: 1), (_) => unawaited(_askFresh()));
  }

  @override
  void dispose() {
    _freshTimer?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _askFresh() async {
    if (!mounted || !ready || WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed || !TickerMode.valuesOf(context).enabled) return;
    final session = AppScope.read(context).session;
    // «Рекомендації» складає алгоритм — «нових зверху» там немає.
    if (tab != 'friends' || !session.pluginOn('fresh_posts') || DataSaver.on(session.me?['prefs']) || pager.posts.isEmpty) return;
    final newest = pager.posts.map((p) => intOf(p['id'])).reduce(math.max);
    final asked = tab;
    try {
      final data = await session.api.get(Api.site('/feed/fresh?tab=$tab&after=$newest&hour=${DateTime.now().hour}${lang == null ? '' : '&lang=$lang'}'));
      if (mounted && tab == asked && intOf(data['count']) != fresh) setState(() => fresh = intOf(data['count']));
    } catch (_) {
      // Немає зв’язку — спитаємо за хвилину.
    }
  }

  Future<void> _showFresh() async {
    await _reload();
    if (!mounted || !_scroll.hasClients) return;
    _scroll.jumpTo(0);
    // Над стрічкою — блоки лобі: догортаємо до вкладок, під якими нові записи.
    for (var i = 0; i < 30; i++) {
      await WidgetsBinding.instance.endOfFrame;
      if (!mounted || !_scroll.hasClients) return;
      final tabs = _tabs.currentContext?.findRenderObject();
      final position = _scroll.position;
      if (tabs is RenderBox && tabs.attached) {
        final top = tabs.localToGlobal(Offset.zero).dy - siteHeaderInset(context) - 8;
        _scroll.jumpTo((position.pixels + top).clamp(0, position.maxScrollExtent));
        return;
      }
      if (position.pixels >= position.maxScrollExtent) return;
      _scroll.jumpTo(math.min(position.pixels + position.viewportDimension * .8, position.maxScrollExtent));
    }
  }

  final stories = GlobalKey<StoriesStripState>();
  final carousels = GlobalKey<HomeCarouselsState>();
  final pulse = GlobalKey<FeedPulseState>();

  Future<void> _reload() async {
    unawaited(stories.currentState?.reload());
    unawaited(carousels.currentState?.reload());
    unawaited(pulse.currentState?.reload());
    // «Активність друзів» — окремий список (міст /site/feed/activity), без пагінатора постів.
    if (tab == 'activity') {
      if (mounted) setState(() => ready = true);
      return;
    }
    try {
      await pager.reset();
      fresh = 0;
      error = null;
      tab = text(pager.first['tab']) ?? tab;
      if (Api.online.value) WidgetsBinding.instance.addPostFrameCallback((_) => StartSpeed.instance?.freshData());
    } catch (e) {
      error = e;
    }
    if (mounted) setState(() => ready = true);
  }

  Future<void> _more() async {
    try {
      if (await pager.next() && mounted) setState(() {});
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final online = maps(pager.first['online_friends']);
    final suggestions = maps(pager.first['suggestions']);
    // Віджети головної — ті самі, що людина обрала на сайті (за замовчуванням усі).
    final widgets = (AppScope.of(context).session.me?['home_widgets'] is List) ? {for (final w in AppScope.of(context).session.me!['home_widgets'] as List) '$w'} : null;
    bool shows(String key) => widgets == null || widgets.contains(key);
    final tomorrow = maps(pager.first['tomorrow']);
    final newcomer = pager.first['newcomer'] is Map ? mapOf(pager.first['newcomer']) : null;
    final languages = (pager.first['languages'] is List ? pager.first['languages'] as List : const []).map((l) => '$l').toList();
    // Нічна стрічка: лише друзі й сім’я, без автоплею й трохи темніше.
    final night = pager.first['night'] == true;
    DataSaver.night.value = night;
    final scroll = ScreenScroll(
      controller: _scroll,
      onRefresh: _reload,
      children: [
        const IncidentBanner(),
        const AppUpdateCard(),
        if (night) ...[NightFeedCard(onDisabled: _reload), const SizedBox(height: 12)],
        LobbyBlocks(
          highlights: mapOf(pager.first['android_highlights']),
          pulseKey: pulse,
          stories: StoriesStrip(key: stories),
          showOnline: online.isEmpty || !shows('online'),
          composer: Composer(compact: true, onPosted: _reload),
        ),
        if (newcomer != null && pager.first['simple_start'] is! Map) ...[
          NewcomerWeekCard(
            data: newcomer,
            onHide: () async {
              await hideNewcomerWeek(context);
              if (mounted) setState(() => pager.first.remove('newcomer'));
            },
          ),
          const SizedBox(height: 12),
        ],
        if (pager.first['simple_start'] is Map) ...[
          SimpleStartCard(data: mapOf(pager.first['simple_start']), newcomer: newcomer, onAll: () => setState(() => pager.first.remove('simple_start'))),
          const SizedBox(height: 12),
        ],
        if (AppScope.of(context).session.wrappedYear case final year?) ...[WrappedBanner(year: year), const SizedBox(height: 12)],
        if (tomorrow.isNotEmpty) ...[_TomorrowCard(events: tomorrow), const SizedBox(height: 12)],
        HomeCarousels(key: carousels),
        // Спільна скляна капсула вкладок: вибране перетікає.
        Segmented(
          key: _tabs,
          options: [SegmentOption('friends', tr('Друзі')), SegmentOption('discover', tr('Рекомендації')), SegmentOption('activity', tr('Активність'))],
          selected: tab,
          onSelect: (key) {
            if (tab == key) return;
            setState(() {
              fresh = 0;
              tab = key;
              ready = false;
            });
            _reload();
          },
        ),
        if (languages.isNotEmpty) ...[
          const SizedBox(height: 10),
          Row(children: [
            Icon(LucideIcons.languages, size: 16, color: muted),
            const SizedBox(width: 8),
            Text(tr('Мова записів'), style: body(12.5, color: muted)),
            const SizedBox(width: 10),
            Expanded(
              child: GcSelect<String>(
                value: lang ?? '',
                expand: true,
                items: [('', tr('Усі мови')), for (final l in languages) (l, languageName(l))],
                onChanged: (value) {
                  setState(() {
                    lang = (value == null || value.isEmpty) ? null : value;
                    ready = false;
                  });
                  _reload();
                },
              ),
            ),
          ]),
        ],
        const SizedBox(height: 12),
        if (online.isNotEmpty && shows('online')) ...[
          NotchedCard(
            title: NotchTitle(tr('Зараз онлайн'), icon: LucideIcons.radio),
            badge: NotchBadge('${online.length}', dot: const Color(0xFF3EE0A8)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                  height: 60 + MediaQuery.textScalerOf(context).scale(11.5) * 1.5,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: online.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 14),
                    itemBuilder: (_, i) => _AvatarChip(user: online[i]),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
        ],
        if (tab == 'activity')
          const FriendActivityList()
        else if (!ready)
          const FeedSkeleton(id: 'feed')
        else if (error != null)
          EmptyState(icon: LucideIcons.wifiOff, title: tr('Не вдалося завантажити'), text: '$error', action: tr('Спробувати ще раз'), onAction: _reload)
        else if (pager.posts.isEmpty)
          EmptyState(
            icon: tab == 'discover' ? LucideIcons.compass : LucideIcons.newspaper,
            title: tab == 'discover' ? tr('Тут ще нічого немає') : tr('Стрічка поки порожня'),
            text: tr('Напишіть перший запис або знайдіть друзів — і стрічка оживе.'),
            action: tr('Знайти друзів'),
            actionIcon: LucideIcons.userRoundPlus,
            onAction: () => context.push('/people'),
          )
        else ...[
          for (final post in pager.posts) PostCard(lobbyPreview: true, key: ValueKey('post-${post['id']}'), post: post, onDeleted: () {
            if (!mounted) return;
            setState(() {
              pager.posts.remove(post);
              final highlights = mapOf(pager.first['android_highlights']);
              if (mapOf(highlights['posts'])['id'] == post['id']) {
                pager.first['android_highlights'] = highlights..remove('posts');
              }
            });
          }),
          LoadMore(more: pager.more, onMore: _more, feed: true),
        ],
        if (suggestions.isNotEmpty && ready && shows('suggestions')) ...[
          const SizedBox(height: 4),
          Glass(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CardTitle(tr('Можливо, ви знайомі'), icon: LucideIcons.userRoundPlus, trailing: tr('Усі'), onTrailing: () => context.push('/people')),
                const SizedBox(height: 6),
                for (final user in suggestions)
                  UserTile(
                    user: user,
                    subtitle: intOf(user['mutual']) > 0 ? '${user['mutual']} ${plural(intOf(user['mutual']), 'спільний друг', 'спільні друзі', 'спільних друзів')}' : '@${user['username']}',
                    trailing: FriendAction(username: '${user['username']}', relation: 'none', compact: true),
                  ),
              ],
            ),
          ),
        ],
      ],
    );
    final feed = night ? NightDim(child: scroll) : scroll;
    return Stack(children: [
      Positioned.fill(child: feed),
      if (fresh > 0)
        Positioned(
          top: siteHeaderInset(context) + 8,
          left: 16,
          right: 16,
          child: Center(
            child: TrailPill(
              icon: LucideIcons.arrowUp,
              label: fresh > 99 ? tr('Понад 99 нових записів') : '$fresh ${plural(fresh, tr('новий запис'), tr('нові записи'), tr('нових записів'))}',
              onTap: () => unawaited(_showFresh()),
            ),
          ),
        ),
    ]);
  }
}

class _AvatarChip extends StatelessWidget {
  const _AvatarChip({required this.user});
  final Map<String, dynamic> user;

  @override
  Widget build(BuildContext context) {
    final name = text(user['first_name']) ?? text(user['name']) ?? '';
    return GestureDetector(
      onTap: () => context.push('/u/${user['username']}'),
      child: SizedBox(
        width: 58,
        child: Column(
          children: [
            Avatar(url: text(user['avatar_url']), name: text(user['name']) ?? name, size: 50, online: true),
            const SizedBox(height: 6),
            FitText(name, style: body(11.5, color: soft)),
          ],
        ),
      ),
    );
  }
}

// ───────────────────────── Один запис ─────────────────────────

class PostScreen extends StatelessWidget {
  const PostScreen({required this.id, super.key});
  final int id;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'post_screen', like: SkeletonLike.thread,
      load: () => api.get('/api/v1/posts/$id'),
      builder: (data, reload) => ScreenScroll(
        onRefresh: reload,
        children: [
          Row(
            children: [
              RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/feed')),
              const SizedBox(width: 8),
              Text(tr('Запис'), style: display(18)),
            ],
          ),
          const SizedBox(height: 10),
          PostCard(post: mapOf(data['post']), expanded: true, onDeleted: () => context.canPop() ? context.pop() : context.go('/feed')),
        ],
      ),
    );
  }
}

// ───────────────────────── Пошук ─────────────────────────

/// Пошук людей і спільнот із шапки (як випадаючий пошук сайту).
/// Дії командного пошуку: лише з розділів поточного режиму (сервер, `QuickActions`).
class SearchActions extends StatelessWidget {
  const SearchActions({required this.actions, super.key});
  final List<Map<String, dynamic>> actions;

  static IconData iconFor(String? name) => switch (name) {
        'pen' => LucideIcons.squarePen,
        'radio' => LucideIcons.radio,
        'swords' => LucideIcons.swords,
        'users' => LucideIcons.usersRound,
        'message' => LucideIcons.messageCircle,
        'shield' => LucideIcons.shield,
        'calendar' => LucideIcons.calendarDays,
        'camera' => LucideIcons.camera,
        'film' => LucideIcons.clapperboard,
        'music' => LucideIcons.music,
        'server' => LucideIcons.server,
        'settings' => LucideIcons.settings,
        _ => LucideIcons.zap,
      };

  @override
  Widget build(BuildContext context) {
    return Glass(
      padding: const EdgeInsets.fromLTRB(12, 14, 12, 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.only(left: 4), child: CardTitle(tr('Дії'), icon: LucideIcons.zap)),
        const SizedBox(height: 6),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final a in actions)
            ActionChip(
              avatar: Icon(iconFor(text(a['icon'])), size: 16, color: primary),
              label: Text(tr(text(a['label']) ?? ''), style: body(13, weight: FontWeight.w600)),
              onPressed: () => context.push(appPathFor(text(a['href']))),
            ),
        ]),
      ]),
    );
  }
}

bool _filmResult(Map<String, dynamic> item) =>
    const {'movie','cinema','series','anime','watch'}.contains(item['kind']) ||
    RegExp(r'^/(cinema|watch)(/|$)').hasMatch(Uri.tryParse('${item['href'] ?? item['url'] ?? item['path']}')?.path ?? '');

class SearchScreen extends StatefulWidget {
  const SearchScreen({this.initial = '', super.key});
  final String initial;

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends SafeState<SearchScreen> {
  late final query = TextEditingController(text: widget.initial);
  List<Map<String, dynamic>> users = [];
  List<Map<String, dynamic>> communities = [];
  List<Map<String, dynamic>> hits = [];
  bool loading = false;
  Timer? debounce;
  // Історія й популярні запити — як на сайті (/search/quick без запиту).
  List<String> recent = [];
  List<String> popular = [];
  // Дії режиму («Почати ефір», «Знайти паті»…) — той самий список, що в Ctrl+K на сайті й ПК.
  List<Map<String, dynamic>> actions = [];
  String? assistedTerm;
  int requestId = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (widget.initial.isNotEmpty) _search();
      _history();
    });
  }

  List<String> _words(dynamic v) => [
        for (final x in (v is List ? v : const []))
          if (x is String) x else if (x is Map && (x['q'] ?? x['query'] ?? x['title']) != null) '${x['q'] ?? x['query'] ?? x['title']}',
      ];

  Future<void> _history() async {
    try {
      final r = await AppScope.read(context).session.api.get(Api.site('/search/quick?q='));
      if (mounted) {
        setState(() {
          recent = _words(r['recent']);
          popular = _words(r['trending']).isNotEmpty ? _words(r['trending']) : _words(r['popular']);
          actions = maps(r['actions']).where((a) => !_filmResult(a)).toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _remember(String q) async {
    try {
      final r = await AppScope.read(context).session.api.post(Api.site('/search/recent'), {'q': q});
      if (mounted) setState(() => recent = _words(r['recent']));
    } catch (_) {}
  }

  Future<void> _forget([String? q]) async {
    try {
      final r = await AppScope.read(context).session.api.delete(Api.site('/search/recent'), q == null ? null : {'q': q});
      if (mounted) setState(() => recent = _words(r['recent']));
    } catch (_) {}
  }

  void _pick(String q) {
    query.text = q;
    setState(() {});
    _search();
    _remember(q);
  }

  bool shotBusy = false;

  /// Пошук за скріншотом: ШІ впізнає гру, сервер чи фільм і відкриває сторінку.
  Future<void> _byScreenshot() async {
    final api = AppScope.read(context).session.api;
    final picked = await MediaPick.images(imageQuality: 85, limit: 1);
    if (picked.isEmpty || !mounted) return;
    setState(() => shotBusy = true);
    try {
      final file = await http.MultipartFile.fromPath('image', picked.first.path, filename: picked.first.name);
      final r = await api.upload(Api.site('/search/screenshot'), {}, [file]);
      if (!mounted) return;
      if (_filmResult(r)) return;
      toast(context, tr(text(r['message']) ?? ''));
      final href = text(r['href']);
      if (href != null) {
        context.push(appPathFor(href));
      } else if (r['found'] == true && text(r['name']) != null) {
        query.text = text(r['name'])!;
        _search();
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => shotBusy = false);
    }
  }

  @override
  void dispose() {
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Future<void> _search({bool assisted = false}) async {
    debounce?.cancel();
    final id = ++requestId;
    assistedTerm = null;
    final q = query.text.trim();
    if (q.length < 2) {
      setState(() {
        users = [];
        communities = [];
        hits = [];
        loading = false;
      });
      return;
    }
    final api = AppScope.read(context).session.api;
    setState(() => loading = true);
    try {
      if (assisted) {
        final response = await api.post(Api.site('/search/assisted'), {'q': q});
        if (!mounted || id != requestId) return;
        setState(() {
          assistedTerm = text(response['term']);
          final seen = <Object?>{};
          hits = [...maps(response['hits']), ...hits].where((h) =>
              !_filmResult(h) && h['kind'] != 'user' && h['kind'] != 'community' && seen.add(h['href'])).toList();
        });
        return;
      }
      final encoded = Uri.encodeQueryComponent(q);
      final results = await Future.wait([
        api.get('/api/v1/search?q=$encoded'),
        api.get('/api/v1/communities?tab=all&q=$encoded').catchError((_) => <String, dynamic>{}),
        api.get(Api.site('/search/quick?q=$encoded')).catchError((_) => <String, dynamic>{}),
      ]);
      if (!mounted || id != requestId || query.text.trim() != q) return;
      setState(() {
        users = maps(results[0]['users']);
        communities = Listing.parse(results[1]['communities']).items.take(6).toList();
        // Кіно, музика, ігри, сервери, клани, сім'ї — з того самого пошуку, що й на сайті.
        hits = maps(results[2]['hits']).where((h) => !_filmResult(h) && h['kind'] != 'user' && h['kind'] != 'community').toList();
        actions = maps(results[2]['actions']).where((a) => !_filmResult(a)).toList();
      });
    } catch (e) {
      if (mounted && id == requestId) toast(context, e);
    } finally {
      if (mounted && id == requestId) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = query.text.trim();
    final layout = AppScope.of(context).session.navigation;
    final sections = <String, NavItem>{
      for (final term in [q, ?assistedTerm])
        for (final item in matchingSections(layout, term)) item.path: item,
    };
    return ScreenScroll(
      children: [
        Row(
          children: [
            RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/feed')),
            const SizedBox(width: 8),
            Expanded(
              child: GcField(
                controller: query,
                label: tr('Пошук: люди, музика, ігри…'),
                icon: LucideIcons.search,
                autofocus: widget.initial.isEmpty,
                dense: true,
                onChanged: (value) {
                  debounce?.cancel();
                  debounce = Timer(const Duration(milliseconds: 300), _search);
                  setState(() {
                    requestId++;
                    assistedTerm = null;
                    hits = [];
                    users = [];
                    communities = [];
                    loading = value.trim().length >= 2;
                  });
                },
                onSubmit: () {
                  _search();
                  if (query.text.trim().length >= 2) _remember(query.text.trim());
                },
              ),
            ),
            if (AppScope.read(context).session.pluginOn('screenshot_search')) ...[
              const SizedBox(width: 8),
              RoundIcon(icon: shotBusy ? LucideIcons.loader : LucideIcons.imageUp, onTap: shotBusy ? null : _byScreenshot),
            ],
          ],
        ),
        const SizedBox(height: 14),
        if (actions.isNotEmpty) ...[SearchActions(actions: actions), const SizedBox(height: 12)],
        if (sections.isNotEmpty) ...[
          CardTitle(tr('Розділи'), icon: LucideIcons.layoutGrid),
          Wrap(spacing: 8, children: [
            for (final item in sections.values)
              ActionChip(avatar: Icon(item.icon, size: 16), label: Text(item.title), onPressed: () => context.push(item.path)),
          ]),
          const SizedBox(height: 12),
        ],
        if (q.length >= 2 && q.length <= 80) ...[
          Glass(
            padding: EdgeInsets.zero,
            child: ListTile(
              leading: Icon(LucideIcons.bot, color: primary),
              title: Text(tr('Знайти за допомогою ШІ'), style: body(14, weight: FontWeight.w600)),
              subtitle: Text(assistedTerm ?? q, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12.5, color: muted)),
              onTap: loading ? null : () => _search(assisted: true),
            ),
          ),
          const SizedBox(height: 12),
        ],
        if (loading && users.isEmpty && communities.isEmpty)
          const ListSkeleton(id: 'search', like: SkeletonLike.people, rows: 5)
        else if (q.length < 2 && (recent.isNotEmpty || popular.isNotEmpty))
          Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (recent.isNotEmpty) ...[
                CardTitle(tr('Нещодавні'), icon: LucideIcons.history, trailing: tr('Очистити'), onTrailing: () => _forget()),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  for (final r in recent) InputChip(label: Text(r, style: body(13)), onPressed: () => _pick(r), onDeleted: () => _forget(r), deleteIcon: Icon(LucideIcons.x, size: 14, color: muted)),
                ]),
              ],
              if (popular.isNotEmpty) ...[
                if (recent.isNotEmpty) const SizedBox(height: 12),
                CardTitle(tr('Популярне'), icon: LucideIcons.trendingUp),
                Wrap(spacing: 6, runSpacing: 6, children: [for (final p in popular.take(10)) ActionChip(label: Text(p, style: body(13)), onPressed: () => _pick(p))]),
              ],
            ]),
          )
        else if (q.length < 2)
          QuietEmpty(icon: LucideIcons.search, text: tr('Введіть щонайменше 2 символи'))
        else if (sections.isEmpty && users.isEmpty && communities.isEmpty && hits.isEmpty)
          QuietEmpty(icon: LucideIcons.userRoundSearch, text: tr('За запитом «{q}» нічого не знайдено', {'q': q}))
        else ...[
          if (users.isNotEmpty)
            Glass(
              padding: const EdgeInsets.fromLTRB(12, 14, 12, 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(padding: EdgeInsets.only(left: 4), child: CardTitle(tr('Люди'), icon: LucideIcons.usersRound)),
                  const SizedBox(height: 4),
                  for (final user in users) UserTile(user: user, trailing: FriendAction(username: '${user['username']}', relation: text(user['relation']) ?? 'none', compact: true)),
                ],
              ),
            ),
          if (communities.isNotEmpty) ...[
            const SizedBox(height: 12),
            Glass(
              padding: const EdgeInsets.fromLTRB(12, 14, 12, 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(padding: EdgeInsets.only(left: 4), child: CardTitle(tr('Спільноти'), icon: LucideIcons.usersRound)),
                  const SizedBox(height: 4),
                  for (final community in communities)
                    ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                      leading: Avatar(url: text(community['avatar_url']), name: text(community['name']) ?? '?', size: 44, square: true),
                      title: Text(text(community['name']) ?? '', style: body(15, weight: FontWeight.w600)),
                      subtitle: Text('${compact(community['members_count'])} ${plural(intOf(community['members_count']), 'учасник', 'учасники', 'учасників')}', style: body(12.5, color: muted)),
                      onTap: () => context.push('/communities/${community['slug']}'),
                    ),
                ],
              ),
            ),
          ],
          if (hits.isNotEmpty) ...[
            const SizedBox(height: 12),
            Glass(
              padding: const EdgeInsets.fromLTRB(12, 14, 12, 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(padding: EdgeInsets.only(left: 4), child: CardTitle(tr('На сайті'), icon: LucideIcons.layoutGrid)),
                  const SizedBox(height: 4),
                  for (final hit in hits)
                    ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                      leading: Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
                        child: Icon(
                          switch ('${hit['kind']}') {
                            'track' => LucideIcons.music,
                            'game' => LucideIcons.gamepad2,
                            'server' => LucideIcons.server,
                            'clan' => LucideIcons.swords,
                            'family' => LucideIcons.crown,
                            _ => LucideIcons.search,
                          },
                          size: 18,
                          color: primary,
                        ),
                      ),
                      title: FitText(text(hit['title']) ?? '', style: body(15, weight: FontWeight.w600)),
                      subtitle: Text(tr(text(hit['hint']) ?? ''), style: body(12.5, color: muted)),
                      onTap: () => context.push(appPathFor(text(hit['href']))),
                    ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 12),
          // Той самий запит — одразу в розділах.
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final (icon, label, path) in [
              (LucideIcons.music, tr('«{q}» у музиці', {'q': q}), '/music/search?q='),
            ])
              GestureDetector(onTap: () => context.push('$path${Uri.encodeQueryComponent(q)}'), child: Pill(label: label, icon: icon, color: primary)),
          ]),
          const SizedBox(height: 12),
          GhostButton(label: tr('Розширений пошук людей'), icon: LucideIcons.slidersHorizontal, onPressed: () => context.push('/people?q=${Uri.encodeQueryComponent(q)}')),
        ],
      ],
    );
  }
}


/// Картка в стрічці: завтра подія клану чи сім’ї.
class _TomorrowCard extends StatelessWidget {
  const _TomorrowCard({required this.events});
  final List<Map<String, dynamic>> events;

  @override
  Widget build(BuildContext context) {
    return Glass(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Завтра'), icon: LucideIcons.calendarClock),
        const SizedBox(height: 8),
        for (final e in events)
          InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => context.push(appPathFor(text(mapOf(e['where'])['url']) ?? '/events')),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(children: [
                Container(
                  width: 52,
                  height: 44,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
                  child: Text(clock(e['starts_at']), style: body(13.5, color: const Color(0xFF9DD8FF), weight: FontWeight.w700)),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    FitText(text(e['title']) ?? '', style: body(14, weight: FontWeight.w600)),
                    FitText(text(mapOf(e['where'])['name']) ?? text(e['type_label']) ?? '', style: body(12, color: muted)),
                  ]),
                ),
              ]),
            ),
          ),
      ]),
    );
  }
}

/// «Активність друзів» — як вкладка на сайті: відгуки, добірки кіно, беклог ігор (хто що пройшов чи почав).
class FriendActivityList extends StatefulWidget {
  const FriendActivityList({super.key});

  @override
  State<FriendActivityList> createState() => _FriendActivityListState();
}

class _FriendActivityListState extends SafeState<FriendActivityList> {
  List<Map<String, dynamic>>? items;
  Object? error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final r = await AppScope.read(context).session.api.get(Api.site('/feed/activity'));
        if (mounted) setState(() => items = maps(r['items']).where((e) => e['movie'] == null && !'${e['kind']}'.startsWith('movie_')).toList());
      } catch (e) {
        if (mounted) setState(() => error = e);
      }
    });
  }

  String _verb(String kind) => switch (kind) {
        'game_review' => tr('оцінює гру'),
        'movie_review' => tr('пише відгук'),
        'movie_list' => tr('створює добірку'),
        'backlog.done' => tr('проходить'),
        'backlog.playing' => tr('починає грати'),
        _ => tr('оновлює профіль'),
      };

  @override
  Widget build(BuildContext context) {
    final list = items;
    if (error != null) return EmptyState(icon: LucideIcons.wifiOff, title: tr('Не вдалося завантажити'), text: '$error');
    if (list == null) return const ListSkeleton(id: 'friend_activity', like: SkeletonLike.activity);
    if (list.isEmpty) return EmptyState(icon: LucideIcons.activity, title: tr('Поки тихо'), text: tr('Тут з’являться відгуки, добірки й ігри друзів.'));
    return Column(children: [
      for (final it in list) ...[
        Builder(builder: (context) {
          final target = mapOf(it['game']).isNotEmpty ? mapOf(it['game']) : (mapOf(it['movie']).isNotEmpty ? mapOf(it['movie']) : mapOf(it['list']));
          final user = mapOf(it['user']);
          return Glass(
            padding: const EdgeInsets.all(12),
            onTap: text(target['href']) != null ? () => context.push(appPathFor(text(target['href']))) : null,
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Avatar(name: text(user['name']) ?? '', url: text(user['avatar_url']), size: 40),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text.rich(TextSpan(children: [
                    TextSpan(text: '${text(user['name']) ?? ''} ', style: body(13.5, weight: FontWeight.w700)),
                    TextSpan(text: '${_verb(text(it['kind']) ?? '')} ', style: body(13.5, color: muted)),
                    TextSpan(text: text(target['title']) ?? '', style: body(13.5, weight: FontWeight.w600)),
                    if (it['score'] != null) TextSpan(text: ' · ${it['score']}/10', style: body(13.5, color: primary, weight: FontWeight.w700)),
                  ])),
                  if (text(it['excerpt']) != null) ...[
                    const SizedBox(height: 4),
                    Text(text(it['excerpt'])!, maxLines: 3, overflow: TextOverflow.fade, style: body(12.5, color: soft)),
                  ],
                  const SizedBox(height: 4),
                  Text(ago(it['at']), style: body(11.5, color: faint)),
                ]),
              ),
              if (text(target['cover']) != null) ...[const SizedBox(width: 10), NetImage(text(target['cover']), width: 54, height: 54, radius: 12)],
            ]),
          );
        }),
        const SizedBox(height: 8),
      ],
    ]);
  }
}
