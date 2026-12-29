import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../chat_bots.dart';
import '../profile_social.dart';
import '../discussions.dart';
import '../community_shell.dart';
import '../family_chat_card.dart';
import '../family_extras.dart';
import '../family_leave.dart';
import '../family_map.dart';
import '../family_rally.dart';
import '../family_cards.dart';
import '../family_tabs.dart';
import '../shell.dart';
import '../state.dart';
import '../theme.dart';
import '../voice_room.dart';
import '../listen_rooms.dart';
import '../ui/shared_art.dart';
import '../widgets.dart';
import '../group_features.dart';
import '../i18n.dart';
import '../skeletons.dart';
import 'bits.dart';
import 'public.dart';
import 'overview.dart';
import 'reports.dart';
import 'tab_promotions.dart';
import 'tab_tasks.dart';

// ───────────────────────── Сторінка сім’ї ─────────────────────────

final familySections = [
  ('overview', tr('Огляд'), LucideIcons.layoutGrid),
  ('reports', tr('Звіти'), LucideIcons.fileText),
  ('queue', tr('Перевірка'), LucideIcons.listChecks),
  ('bank', tr('Банк'), LucideIcons.wallet),
  ('warehouse', tr('Склад'), LucideIcons.package),
  ('members', tr('Учасники'), LucideIcons.usersRound),
  ('tasks', tr('Справи'), LucideIcons.clipboardList),
  ('promotions', tr('Підвищення'), LucideIcons.chevronsUp),
  ('discipline', tr('Дисципліна'), LucideIcons.gavel),
  ('events', tr('Події'), LucideIcons.calendarDays),
  ('shifts', tr('Зміни'), LucideIcons.calendarClock),
  ('charter', tr('Статут'), LucideIcons.scale),
  ('wiki', tr('Вікі'), LucideIcons.bookOpen),
  ('polls', tr('Голосування'), LucideIcons.vote),
  ('assets', tr('Майно'), LucideIcons.keyRound),
  ('map', tr('Мапа'), LucideIcons.map),
  ('relations', tr('Союзи й війни'), LucideIcons.handshake),
  ('history', tr('Історія'), LucideIcons.history),
  ('rating', tr('Рейтинг'), LucideIcons.chartNoAxesColumnIncreasing),
  ('audit', tr('Аудит'), LucideIcons.receipt),
  ('settings', tr('Налаштування'), LucideIcons.settings),
];

class FamilyScreen extends StatefulWidget {
  const FamilyScreen({required this.slug, this.tab, this.mark, super.key});
  final String slug;
  final String? tab;

  /// Мітка на мапі, яку відкрити одразу (з події чи чату).
  final int? mark;

  @override
  State<FamilyScreen> createState() => _FamilyScreenState();
}

class _FamilyScreenState extends SafeState<FamilyScreen> {
  late String section = widget.tab ?? 'overview';
  String? pending;
  Map<String, String> params = {};
  Map<String, dynamic>? data;
  /// Обкладинка огляду (цифри тижня) — лишається й коли розкрито розділ.
  Map<String, dynamic>? hero;
  Map<String, dynamic>? chatPreview;
  /// Розкрита жива картка (чат, голос, музика разом): вміст уже є, без завантаження розділу.
  String? live;
  Object? error;
  bool loading = false;
  /// Готові розділи (без фільтрів) на хвилину: повторне відкриття — миттєве.
  final Map<String, (DateTime, Map<String, dynamic>)> _cache = {};
  final Map<String, Future<Map<String, dynamic>>> _inflight = {};
  bool _prefetched = false;
  /// Номер останнього переходу: запізніла відповідь попереднього розділу не перекриває новий.
  int _run = 0;
  Map<String, String>? _going;
  final scroll = ScrollController();

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => load());
  }

  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  Future<Map<String, dynamic>> _get(String key, Map<String, String> query) async {
    final path = familyPath(widget.slug, key);
    // Дія в розділі (збереження, фільтр) — готові розділи застаріли.
    _cache.clear();
    final result = mapOf(await api.get(query.isEmpty ? path : '$path?${Uri(queryParameters: query).query}'));
    if (query.isEmpty) _cache[key] = (DateTime.now(), result);
    return result;
  }

  /// Розділ із кешу (свіжий — до хвилини) або з мережі; повторні виклики — один запит.
  Future<Map<String, dynamic>> _fetch(String key) {
    final hit = _cache[key];
    if (hit != null && DateTime.now().difference(hit.$1) < const Duration(minutes: 1)) return Future.value(hit.$2);
    return _inflight[key] ??= api.get(familyPath(widget.slug, key)).then((r) {
      final result = mapOf(r);
      _cache[key] = (DateTime.now(), result);
      return result;
    }).whenComplete(() {
      // Без повернення значення: remove() віддає цей самий запит, і він вічно чекав би сам на себе.
      _inflight.remove(key);
    });
  }

  /// Поки людина дивиться на огляд — тихо довантажуємо щоденні й «гарячі» розділи.
  Future<void> _prefetch(List<String> keys) async {
    if (_prefetched) return;
    _prefetched = true;
    await Future<void>.delayed(const Duration(milliseconds: 1200));
    for (final key in keys.take(6)) {
      if (!mounted) return;
      try {
        await _fetch(key);
      } catch (_) {
        // Не вдалось — завантажиться під час відкриття.
      }
    }
  }

  /// Завантажує розділ; [extra] — фільтри розділу (status, scope, tab, period, action…).
  Future<void> load({String? to, Map<String, String>? extra}) async {
    final run = ++_run;
    final next = to ?? pending ?? section;
    final query = extra ?? (next == section ? (to == null ? params : <String, String>{}) : <String, String>{});
    setState(() {
      loading = true;
      pending = next == section ? null : next;
      _going = next == section ? extra : null;
    });
    try {
      final result = query.isEmpty && to != null ? await _fetch(next) : await _get(next, query);
      if (!mounted || run != _run) return;
      setState(() {
        // Зберігаємо family/me/can/badges з попереднього розділу, якщо відповідь без оболонки
        // (захист від «голого» JSON без page() — вкладка інакше падає в FamilyPublic).
        final prev = data;
        if (prev != null && prev['me'] != null && result['me'] == null) {
          data = {
            ...prev,
            ...result,
            'family': prev['family'],
            'me': prev['me'],
            'can': prev['can'],
            'badges': result['badges'] ?? prev['badges'],
            'section': result['section'] ?? next,
          };
        } else {
          data = result;
        }
        if (result['hero'] is Map) hero = mapOf(result['hero']);
        if (result['chat'] is Map) chatPreview = mapOf(result['chat']);
        section = next;
        params = query;
        error = null;
      });
    } catch (e) {
      if (!mounted || run != _run) return;
      if (data == null) {
        setState(() => error = e);
      } else {
        toast(context, e);
      }
    } finally {
      if (mounted && run == _run) {
        setState(() {
          loading = false;
          pending = null;
          _going = null;
        });
      }
    }
  }

  Future<void> _chat() async {
    try {
      final result = await api.get(familyPath(widget.slug, 'chat'));
      if (mounted) context.push(appPathFor(text(result['redirect'])));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Widget _liveBody(String key, Map<String, dynamic> family) => switch (key) {
        'chat' => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (chatPreview != null) FamilyChatCard(chat: chatPreview!, tag: text(family['tag']) ?? ''),
            const SizedBox(height: 8),
            PrimaryButton(label: tr('Відкрити чат'), icon: LucideIcons.messagesSquare, onPressed: _chat),
          ]),
        'voice' => VoiceRoomsPanel(
            key: ValueKey('voice-family-${family['id']}'),
            type: 'family',
            id: intOf(family['id']),
            label: '[${text(family['tag']) ?? ''}] ${text(family['name']) ?? ''}',
            route: '/families/${widget.slug}',
          ),
        _ => ListenRoomPanel(key: ValueKey('listen-family-${family['id']}'), type: 'family', id: intOf(family['id'])),
      };

  Future<void> _report() async {
    final sent = await showReportSheet(context, widget.slug);
    if (sent == true) load();
  }

  /// Після закриття оновлюємо завжди: у чернетці могли прибрати кадр.
  Future<void> _openDraft(Map<String, dynamic> draft) async {
    await showReportSheet(context, widget.slug, draft: draft);
    if (mounted) load();
  }

  @override
  Widget build(BuildContext context) => ArtLanding(tag: 'family:${widget.slug}', builder: _page);

  Widget _page(BuildContext context, Widget Function(Widget? child)? art) {
    final page = data;
    if (page == null) {
      if (error == null && art != null) {
        return ScreenScroll(children: [
          Glass(
            padding: const EdgeInsets.fromLTRB(12, 90, 6, 14),
            radius: 24,
            child: Align(alignment: Alignment.centerLeft, child: SizedBox.square(dimension: 52, child: art(null))),
          ),
          const SizedBox(height: 12),
          const LoadingSkeleton(like: SkeletonLike.group),
        ]);
      }
      return error == null
          ? const ScreenSkeleton(id: 'family', like: SkeletonLike.group)
          : Center(child: Padding(padding: const EdgeInsets.all(20), child: EmptyState(icon: LucideIcons.crown, title: tr('Сім’я недоступна'), text: '$error', action: tr('Спробувати ще раз'), onAction: load)));
    }
    if (page['me'] == null) return FamilyPublic(slug: widget.slug, data: page, onChanged: load);

    final family = mapOf(page['family']);
    final me = mapOf(page['me']);
    final can = mapOf(page['can']);
    final badges = mapOf(page['badges']);
    final visible = familySections.where((s) => switch (s.$1) {
          'queue' => can['reports.review'] == true || can['treasury.manage'] == true,
          'audit' => can['audit.view'] == true,
          'settings' => can['settings.manage'] == true,
          'shifts' => mapOf(family['sections'])['shifts'] == true || family['shifts_enabled'] == true,
          'assets' => family['assets_enabled'] == true,
          'map' => mapOf(family['sections'])['map'] == true,
          'tasks' => mapOf(family['sections'])['tasks'] == true,
          'promotions' => mapOf(family['sections'])['promotions'] == true,
          _ => true,
        });
    if (section == 'overview' && !_prefetched) {
      final pulse = mapOf(page['pulse']);
      final keys = [
        for (final s in visible)
          if (s.$1 != 'overview' && (const ['reports', 'queue', 'bank', 'shifts', 'events'].contains(s.$1) || sectionLive(s.$1, family, badges, pulse).hot)) s.$1,
      ];
      WidgetsBinding.instance.addPostFrameCallback((_) => _prefetch(keys));
    }
    final ctx = FamilyContext(slug: widget.slug, data: page, can: can, going: _going, reload: ({Map<String, String>? extra}) => load(extra: extra), api: api, open: (section, extra) => load(to: section, extra: extra));

    final List<Widget> sectionBody = switch (section) {
      'reports' => reportsTab(ctx, onReport: _report, onDraft: _openDraft),
      'queue' => [QueueTab(ctx: ctx)],
      'bank' => [BankTab(ctx: ctx)],
      'warehouse' => [WarehouseTab(ctx: ctx)],
      'members' => [MembersTab(ctx: ctx)],
      'tasks' => [TasksTab(ctx: ctx)],
      'promotions' => [PromotionsTab(ctx: ctx)],
      'discipline' => [DisciplineTab(ctx: ctx)],
      'events' => [EventsTab(ctx: ctx)],
      'shifts' => [ShiftsTab(ctx: ctx)],
      'charter' => [CharterTab(ctx: ctx)],
      'wiki' => [WikiTab(ctx: ctx)],
      'polls' => [PollsTab(ctx: ctx)],
      'assets' => [AssetsTab(ctx: ctx)],
      'map' => [MapTab(ctx: ctx, focus: widget.mark)],
      'relations' => [RelationsTab(ctx: ctx)],
      'history' => [HistoryTab(ctx: ctx)],
      'rating' => ratingTab(ctx),
      'audit' => auditTab(ctx),
      'settings' => [SettingsTab(ctx: ctx)],
      _ => const <Widget>[],
    };

    // «Лобі v2»: 4 вкладки з підрозділами замість стіни з плиток; головна дія — перша швидка.
    final pulse = mapOf(page['pulse']);
    final allowed = {for (final s in visible) s.$1: s};
    List<SubSection> pick(List<String> keys) => [
          for (final k in keys)
            if (allowed[k] != null)
              (k, allowed[k]!.$2, allowed[k]!.$3, switch (k) {
                'queue' => intOf(badges['queue']),
                'members' => intOf(badges['applications']),
                'warehouse' => intOf(badges['alerts']),
                'polls' => intOf(pulse['polls']),
                'tasks' => intOf(pulse['tasks']),
                'promotions' => intOf(pulse['promotions']),
                _ => 0,
              }),
        ];
    final groups = <String, (String, List<SubSection>)>{
      'overview': (tr('Огляд'), const []),
      'economy': (tr('Економіка'), pick(['reports', 'queue', 'bank', 'warehouse', 'assets', 'shifts'])),
      'team': (tr('Команда'), pick(['members', 'tasks', 'promotions', 'events', 'discipline', 'map', 'polls', 'rating', 'relations'])),
      'base': (tr('База'), pick(['charter', 'wiki', 'history', 'audit', 'settings'])),
    };
    // Вкладка й чип підсвічуються одразу від дотику (pending), не чекаючи мережі — інакше здається,
    // що дотик не спрацював, і людина тисне вдруге.
    final shown = pending ?? section;
    final group = groups.entries.firstWhere((g) => g.value.$2.any((sub) => sub.$1 == shown), orElse: () => groups.entries.first).key;

    final home = shown == 'overview';
    final shift = pulse['shift'] is Map ? mapOf(pulse['shift']) : null;
    final onShift = shift != null && (DateTime.tryParse(text(shift['starts_at']) ?? '')?.isBefore(DateTime.now()) ?? false);
    final hasChat = family['conversation_id'] != null;
    final rally = mapOf(family['sections'])['rally'] == true;

    return ScreenScroll(
      belowHeader: true,
      controller: scroll,
      onRefresh: load,
      padding: const EdgeInsets.fromLTRB(14, 6, 14, 110),
      children: [
        // Повна шапка — в огляді; у розділі — один рядок, щоб вміст був видно одразу.
        FamilyIdentityBanner(family: family, slug: widget.slug, member: true, slim: !home, onSettings: allowed['settings'] != null ? () => load(to: 'settings') : null),
        const SizedBox(height: 10),
        if (home) ...[CommunityPersonalPanel(
          nick: text(me['display']) ?? '',
          rank: RankPill(rank: me['rank'], title: text(me['rank_title'])),
          balance: hryvniaShort(me['balance']),
          status: allowed['shifts'] != null ? (onShift ? tr('На зміні') : tr('Поза зміною')) : null,
          statusLive: onShift,
          onChat: hasChat ? _chat : null,
        ),
        const SizedBox(height: 10),
        ],
        if (rally) RallyBar(slug: widget.slug, padding: const EdgeInsets.only(bottom: 10)),
        if (home) ...[QuickActionsRow(actions: [
          QuickAction(tr('Звіт'), LucideIcons.filePlus, _report, count: intOf(badges['my_pending'])),
          if (hasChat) QuickAction(tr('Чат'), LucideIcons.messagesSquare, () => setState(() => live = live == 'chat' ? null : 'chat'), count: intOf(chatPreview?['today'])),
          QuickAction(tr('Голос'), LucideIcons.mic, () => setState(() => live = live == 'voice' ? null : 'voice')),
          if (allowed['shifts'] != null)
            QuickAction(tr('Зміна'), LucideIcons.calendarClock, () => load(to: 'shifts', extra: const {}), hint: onShift ? tr('йде') : null)
          else
            QuickAction(tr('Події'), LucideIcons.calendarDays, () => load(to: 'events', extra: const {})),
          if (rally && ctx.allowed('rally.call')) QuickAction(tr('Збір'), LucideIcons.megaphone, () => askRally(context, widget.slug)),
        ]),
        if (live != null) ...[
          const SizedBox(height: 10),
          Swap(id: live!, child: _liveBody(live!, family)),
        ],
        const SizedBox(height: 14),
        ],
        Segmented(
          options: [for (final g in groups.entries) SegmentOption(g.key, g.value.$1)],
          selected: group,
          onSelect: (g) {
            if (g == group) return;
            final first = groups[g]!.$2;
            load(to: first.isEmpty ? 'overview' : first.first.$1, extra: const {});
          },
        ),
        if (groups[group]!.$2.length > 1) ...[
          const SizedBox(height: 10),
          SubSectionChips(items: groups[group]!.$2, selected: shown, onSelect: (k) => load(to: k, extra: const {})),
        ],
        const SizedBox(height: 4),
        if (loading && pending == null) LinearProgressIndicator(minHeight: 2, color: primary, backgroundColor: Colors.transparent) else const SizedBox(height: 2),
        const SizedBox(height: 8),
        if (family['status'] == 'suspended') ...[
          Glass(
            border: danger,
            child: Text(tr('Сім’ю призупинено платформою{v}. Зміни недоступні.', {'v': text(family['status_reason']) != null ? ': ${family['status_reason']}' : ''}), style: body(13.5, color: dangerSoft)),
          ),
          const SizedBox(height: 10),
        ],
        // Розділ відкривається одразу від дотику: поки дані в дорозі — заготовка, а не старий вміст.
        if (pending != null)
          const LoadingSkeleton(like: SkeletonLike.group)
        else if (section == 'overview') ...[
          if (hero != null) ...[
            FamilyHeroCard(family: family, hero: hero!),
            const SizedBox(height: 10),
          ],
          ...overviewTab(ctx, onReport: _report, go: (s) => load(to: s, extra: const {})),
          const SizedBox(height: 10),
          DiscussionsButton(type: 'family', id: intOf(family['id']), title: text(family['name'])),
          const SizedBox(height: 10),
          GroupPlaylistsCard(scope: 'family', id: intOf(family['id'])),
          SharedCollectionsCard(scope: 'family', id: intOf(family['id'])),
          if (data?['leave_reasons'] is Map) Padding(padding: const EdgeInsets.only(top: 10), child: LeaveReasonsCard(data: mapOf(data!['leave_reasons']))),
        ] else ...[
          if (section == 'settings' && intOf(family['owner_id']) == AppScope.read(context).session.myId)
            CommunityVerificationCard(type: 'family', id: intOf(family['id'])),
          Swap(id: section, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: sectionBody)),
          if (section == 'settings') ...[const SizedBox(height: 10), GroupBotsCard(type: 'family', id: intOf(family['id']))],
        ],
      ],
    );
  }
}
