import '../core/safe_state.dart';
import '../core/widgets/illustrated_banner.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../community_shell.dart';
import '../feed.dart';
import '../state.dart';
import '../theme.dart';
import '../ui/shared_art.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../skeletons.dart';
import 'bits.dart';

// ───────────────────────── Каталог сімей ─────────────────────────

class FamiliesScreen extends StatefulWidget {
  const FamiliesScreen({super.key});

  @override
  State<FamiliesScreen> createState() => _FamiliesScreenState();
}

class _FamiliesScreenState extends SafeState<FamiliesScreen> with FirstLoad {
  Map<String, dynamic>? page;
  final families = <Map<String, dynamic>>[];
  final query = TextEditingController();
  String server = '';
  String tab = 'all';
  bool filters = false;
  int revision = 0;
  int current = 0;
  bool more = false;
  bool loading = true;
  Timer? debounce;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load(reset: true));
  }

  @override
  void dispose() {
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Future<void> _load({bool reset = false}) async {
    final id = ++revision;
    final api = AppScope.read(context).session.api;
    if (reset) {
      setState(() => loading = true);
      current = 0;
    }
    final params = Uri(queryParameters: {if (tab == 'recruiting') 'tab': tab, if (server.isNotEmpty) 'server': server, if (query.text.trim().isNotEmpty) 'q': query.text.trim(), 'page': '${current + 1}'}).query;
    try {
      final data = await api.get(Api.site('/families?$params'));
      final listing = Listing.parse(data['families']);
      if (!mounted || revision != id) return;
      setState(() {
        page = data;
        families.addAll(listing.items);
        current = listing.current;
        more = listing.more;
      });
    } catch (e) {
      if (mounted && revision == id) loadFailed(e, first: page == null);
    } finally {
      if (mounted && revision == id) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) return firstLoad(const ScreenSkeleton(id: 'families', like: SkeletonLike.familyCatalog), () => _load(reset: true));
    final forum = AppScope.of(context).session.modules?.contains('discussions') ?? true;
    final mine = maps(data['mine']);
    final servers = maps(data['servers']);
    return ScreenScroll(
      belowHeader: true,
      onRefresh: () => _load(reset: true),
      children: [
        PageTitle(
          tr('Сім’ї'),
          back: context.canPop(),
          trailing: PrimaryButton(label: tr('Створити'), icon: LucideIcons.plus, expand: false, compact: true, onPressed: () => context.push('/families/create')),
        ),
        if (AppScope.of(context).session.pluginOn('hall_of_fame')) ...[
          GhostButton(label: tr('Зал слави'), icon: LucideIcons.medal, iconColor: gold, onPressed: () => context.push('/hall-of-fame')),
          const SizedBox(height: 10),
        ],
        FamiliesStatsCard(stats: mapOf(data['stats']), forum: forum),
        if (forum) ...[
          const SizedBox(height: 10),
          _FamilyStatsStrip(stats: mapOf(data['stats'])),
        ],
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: ChipRow(
            options: [('all', tr('Усі сім’ї')), if (mine.isNotEmpty) ('mine', tr('Мої сім’ї')), ('recruiting', tr('Іде набір'))],
            selected: tab,
            onSelect: (value) {
              if (tab == value) return;
              debounce?.cancel();
              setState(() => tab = value);
              _load(reset: true);
            },
          )),
          if (tab != 'mine')
            IconButton(
              tooltip: tr('Пошук'),
              onPressed: () => setState(() => filters = !filters),
              icon: Icon(LucideIcons.search, size: 19, color: filters || query.text.isNotEmpty || server.isNotEmpty ? accent : soft),
            ),
        ]),
        const SizedBox(height: 10),
        if (tab == 'mine' && mine.isNotEmpty) ...[
          for (final family in mine) Padding(padding: const EdgeInsets.only(bottom: 10), child: _MyFamilyCard(family: family)),
        ] else ...[
        if (filters) Glass(
          padding: const EdgeInsets.all(12),
          child: Column(children: [
            GcField(
              controller: query,
              label: tr('Назва або тег'),
              icon: LucideIcons.search,
              dense: true,
              onChanged: (_) {
                debounce?.cancel();
                debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
              },
            ),
            const SizedBox(height: 10),
            GcSelect<String>(
              value: server,
              expand: true,
              items: [('', tr('Усі сервери')), for (final s in servers) ('${s['slug']}', '${s['name']}')],
              onChanged: (value) {
                setState(() => server = value ?? '');
                _load(reset: true);
              },
            ),
          ]),
        ),
        const SizedBox(height: 12),
        if (loading && families.isEmpty)
          const ListSkeleton(id: 'families_list', like: SkeletonLike.families)
        else if (families.isEmpty)
          EmptyState(icon: LucideIcons.crown, title: tr('Сімей не знайдено'), text: tr('Спробуйте інший запит або створіть свою.'))
        else ...[
          for (final family in families) Padding(padding: const EdgeInsets.only(bottom: 10), child: FamilyCard(family: family)),
          LoadMore(more: more && !loading, onMore: _load, like: SkeletonLike.families),
        ],
        ],
      ],
    );
  }
}

class _FamilyStatsStrip extends StatelessWidget {
  const _FamilyStatsStrip({required this.stats});
  final Map<String, dynamic> stats;

  @override
  Widget build(BuildContext context) {
    final metrics = [
      ('families', tr('Активні сім’ї'), LucideIcons.crown, palette.isLight ? const Color(0xff6543c4) : const Color(0xffbca9ff)),
      ('recruiting', tr('Іде набір'), LucideIcons.userRoundPlus, palette.isLight ? const Color(0xff006a50) : const Color(0xff61edc6)),
      ('players', tr('Гравці'), LucideIcons.usersRound, palette.isLight ? const Color(0xff1755a1) : const Color(0xff86caff)),
    ];
    return Glass(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 4),
      child: LayoutBuilder(builder: (context, box) {
        final stacked = box.maxWidth < 320 || MediaQuery.textScalerOf(context).scale(14) > 17;
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          for (final (i, (key, label, icon, color)) in metrics.indexed) ...[
            if (i > 0) Container(width: 1, height: stacked ? 66 : 46, color: ink.withValues(alpha: .14)),
            Expanded(
              child: Semantics(
                label: '$label, ${intOf(stats[key])}',
                excludeSemantics: true,
                child: Column(children: [
                  Flex(
                    direction: stacked ? Axis.vertical : Axis.horizontal,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(icon, size: 18, color: color),
                      SizedBox(width: 6, height: stacked ? 4 : 0),
                      if (stacked)
                        Text(compact(stats[key] ?? 0), style: display(20))
                      else
                        Flexible(child: FitText(compact(stats[key] ?? 0), style: display(20))),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(label, textAlign: TextAlign.center, style: body(12.5, weight: FontWeight.w600)),
                ]),
              ),
            ),
          ],
        ]);
      }),
    );
  }
}

/// «Активні спільноти» на місці hero: скільки сімей працює, де йде набір і скільки гравців у складах.
class FamiliesStatsCard extends StatelessWidget {
  const FamiliesStatsCard({required this.stats, this.forum = false, super.key});
  final bool forum;
  final Map<String, dynamic> stats;

  @override
  Widget build(BuildContext context) => IllustratedBanner(
    asset: 'assets/brand/families.webp',
    mark: true,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Icon(LucideIcons.crown, color: Colors.white, size: 22),
        const SizedBox(height: 6),
        Text(forum ? 'GameCon Family' : tr('Активні спільноти'), style: display(18).copyWith(color: Colors.white)),
        const SizedBox(height: 6),
        if (forum) ...[
          Text(tr('Форум сімей для взаємодопомоги та спільних подій'), style: body(12, color: const Color(0xFFE0E6FF))),
          const SizedBox(height: 10),
          PrimaryButton(label: tr('Відкрити форум'), icon: LucideIcons.messagesSquare, compact: true, expand: false, onPressed: () => context.push('/discussions/families')),
        ] else for (final (value, label) in [
          (compact(stats['families'] ?? 0), tr('Активних сімей')),
          (compact(stats['recruiting'] ?? 0), tr('Іде набір')),
          (CatalogStatsCard.players(stats['players']), tr('Гравців у складах')),
        ])
          Row(children: [
            SizedBox(width: 48, child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: body(14, weight: FontWeight.w800, color: Colors.white)))),
            Expanded(child: Text(label, style: body(12, color: const Color(0xFFD6DEFF)))),
          ]),
      ],
    ),
  );
}

class _MyFamilyCard extends StatelessWidget {
  const _MyFamilyCard({required this.family});
  final Map<String, dynamic> family;

  @override
  Widget build(BuildContext context) {
    final membership = mapOf(family['membership']);
    final pending = membership['status'] == 'pending';
    return Glass(
      padding: const EdgeInsets.all(14),
      onTap: () => context.push('/families/${family['slug']}'),
      child: Row(children: [
        SharedArt(tag: 'family:${family['slug']}', child: FamilyLogo(family: family, size: 56)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text.rich(
              TextSpan(children: [
                TextSpan(text: '[${family['tag']}] ', style: body(15, color: gold, weight: FontWeight.w800)),
                TextSpan(text: text(family['name']) ?? '', style: body(15, weight: FontWeight.w700)),
              ]),
            ),
            Text(text(membership['display']) ?? '', style: body(12, color: muted).copyWith(fontFamily: 'monospace')),
            const SizedBox(height: 6),
            Row(children: [
              if (pending) Pill(label: tr('Заявка на розгляді'), color: gold) else RankPill(rank: membership['rank'], title: text(membership['rank_title'])),
              const SizedBox(width: 8),
              if (!pending && membership['balance'] != null) Text(hryvnia(membership['balance']), style: body(13, color: green, weight: FontWeight.w700)),
            ]),
          ]),
        ),
      ]),
    );
  }
}

class FamilyCard extends StatelessWidget {
  const FamilyCard({required this.family, super.key});
  final Map<String, dynamic> family;

  @override
  Widget build(BuildContext context) {
    final server = family['server'] is Map ? mapOf(family['server']) : null;
    return Glass(
      onTap: () => context.push('/families/${family['slug']}'),
      child: Row(children: [
        SharedArt(tag: 'family:${family['slug']}', child: FamilyLogo(family: family, size: 72)),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Flexible(child: Text(text(family['name']) ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: body(16, weight: FontWeight.w800))),
            if (family['verified'] == true || family['status'] == 'verified')
              Padding(padding: const EdgeInsets.only(left: 4), child: Tooltip(message: tr('Верифіковано'), child: const Icon(LucideIcons.badgeCheck, size: 17, color: Color(0xFF539CFF)))),
          ]),
          Text([if (text(family['tag']) != null) '[${family['tag']}]', if (server != null) text(server['name']) ?? ''].join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: soft)),
          if (text(family['description']) case final String description)
            Text(description, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
          const SizedBox(height: 6),
          Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(LucideIcons.usersRound, size: 14, color: soft),
              const SizedBox(width: 5),
              Text(compact(family['members_count']), style: body(12, color: soft)),
            ]),
            if (family['is_recruiting'] == true) Pill(label: tr('Набір відкрито'), color: palette.isLight ? const Color(0xff086548) : green),
          ]),
        ])),
        Icon(LucideIcons.chevronRight, size: 16, color: muted),
      ]),
    );
  }
}
