import 'core/safe_state.dart';
import 'core/widgets/illustrated_banner.dart';
import 'dart:math' as math;
import 'dart:async';
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'chat_bots.dart';
import 'offline.dart';
import 'profile_social.dart';
import 'discussions.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'collage.dart';
import 'community_shell.dart';
import 'family_chat_card.dart';
import 'family_extras.dart';
import 'decline_sheet.dart';
import 'family_leave.dart';
import 'family_map.dart';
import 'family_rally.dart';
import 'family_cards.dart';
import 'family_tabs.dart';
import 'feed.dart';
import 'posts.dart';
import 'shell.dart';
import 'state.dart';
import 'theme.dart';
import 'voice_room.dart';
import 'listen_rooms.dart';
import 'ui/shared_art.dart';
import 'widgets.dart';
import 'group_features.dart';
import 'leader.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'media_pick.dart';
import 'ui/glass_controls.dart';

/// Шлях сторінки сім’ї на мосту сайту: `/api/v1/site/f/{slug}/{section}`.
String familyPath(String slug, [String section = '']) => Api.site('/f/$slug${section.isEmpty || section == 'overview' ? '' : '/$section'}');

const rankColors = {10: gold, 9: Color(0xFFB79CFF), 8: Color(0xFF9AA6FF)};

class RankPill extends StatelessWidget {
  const RankPill({required this.rank, this.title, super.key});
  final dynamic rank;
  final String? title;

  @override
  Widget build(BuildContext context) {
    final r = intOf(rank);
    final color = palette.isLight && rankColors.containsKey(r)
        ? (r == 10 ? const Color(0xff864600) : const Color(0xff533899))
        : rankColors[r] ?? soft;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(8)),
      child: Text('$r ${title ?? ''}'.trim(), style: body(11, color: color, weight: FontWeight.w700)),
    );
  }
}

class FamilyLogo extends StatelessWidget {
  const FamilyLogo({required this.family, this.size = 56, super.key});
  final Map<String, dynamic> family;
  final double size;

  @override
  Widget build(BuildContext context) {
    final logo = text(family['logo_url']);
    if (logo != null) return SizedBox(width: size, height: size, child: NetImage(logo, radius: size * 0.24));
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.24),
        gradient: const LinearGradient(
          begin: Alignment.topLeft, end: Alignment.bottomRight,
          colors: [Color(0xff6657df), Color(0xff233370), Color(0xff121a39)],
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(4),
        child: FittedBox(child: Text('${family['tag'] ?? '?'}'.toUpperCase(), style: display(size * 0.3).copyWith(color: Colors.white))),
      ),
    );
  }
}

/// Зображення з авторизацією (докази звітів, підтвердження виплат) — йдуть через міст.
class AuthImage extends StatefulWidget {
  const AuthImage({required this.path, this.fit = BoxFit.cover, this.radius = 10, super.key});
  final String path;
  final BoxFit fit;
  final double radius;

  @override
  State<AuthImage> createState() => _AuthImageState();
}

class _AuthImageState extends SafeState<AuthImage> {
  static final _cache = <String, Uint8List>{};
  Future<Uint8List>? future;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    future ??= _load();
  }

  Future<Uint8List> _load() async {
    final cached = _cache[widget.path];
    if (cached != null) return cached;
    final bytes = Uint8List.fromList(await AppScope.read(context).session.api.bytes(widget.path));
    _cache[widget.path] = bytes;
    return bytes;
  }

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(widget.radius),
      child: FutureBuilder<Uint8List>(
        future: future,
        builder: (context, snapshot) {
          if (snapshot.hasData) return Image.memory(snapshot.data!, fit: widget.fit);
          return Container(
            color: raised,
            alignment: Alignment.center,
            child: snapshot.hasError ? Icon(LucideIcons.imageOff, color: faint) : const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
          );
        },
      ),
    );
  }
}

/// `/f/black/proofs/3` → `/api/v1/site/f/black/proofs/3`.
String sitePathOf(String url) => url.startsWith('/api/') ? url : Api.site(url);

void openAuthImages(BuildContext context, List<String> paths, int index) {
  Navigator.of(context).push(MaterialPageRoute<void>(
    fullscreenDialog: true,
    builder: (_) => Scaffold(
      backgroundColor: Colors.black,
      extendBodyBehindAppBar: true,
      appBar: const ArcticGlassAppBar(),
      body: PageView(
        controller: PageController(initialPage: index),
        children: [for (final p in paths) InteractiveViewer(maxScale: 5, child: Center(child: AuthImage(path: p, fit: BoxFit.contain, radius: 0)))],
      ),
    ),
  ));
}

// ───────────────────────── Каталог сімей ─────────────────────────

class FamiliesScreen extends StatefulWidget {
  const FamiliesScreen({super.key});

  @override
  State<FamiliesScreen> createState() => _FamiliesScreenState();
}

class _FamiliesScreenState extends SafeState<FamiliesScreen> {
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
      if (mounted && revision == id) toast(context, e);
    } finally {
      if (mounted && revision == id) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) return const ScreenSkeleton(id: 'families', like: SkeletonLike.familyCatalog);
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

// ───────────────────────── Створення ─────────────────────────

class CreateFamilyScreen extends StatefulWidget {
  const CreateFamilyScreen({this.server, super.key});
  final String? server;

  @override
  State<CreateFamilyScreen> createState() => _CreateFamilyScreenState();
}

class _CreateFamilyScreenState extends SafeState<CreateFamilyScreen> {
  List<Map<String, dynamic>> servers = [];
  int? serverId;
  final name = TextEditingController();
  final tag = TextEditingController();
  final description = TextEditingController();
  final nickname = TextEditingController();
  final staticId = TextEditingController();
  XFile? logo;
  bool busy = false;
  // Крок 2 — шаблон рангів і правил: вбудовані + сім’ї обраного сервера.
  List<Map<String, dynamic>> builtinTemplates = [];
  Map<String, dynamic> serverTemplates = {};
  String template = '';
  // Крок 3 — після створення: посилання-запрошення й текст оголошення (на цьому ж екрані).
  ({String slug, String invite, String announcement})? welcome;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await AppScope.read(context).session.api.get(Api.site('/families/create${widget.server != null ? '?server=${widget.server}' : ''}'));
        if (!mounted) return;
        setState(() {
          servers = maps(data['servers']);
          final templates = data['templates'];
          if (templates is Map) {
            builtinTemplates = maps(templates['builtin']);
            serverTemplates = templates['servers'] is Map ? Map<String, dynamic>.from(templates['servers'] as Map) : {};
          }
          final preset = servers.where((s) => s['slug'] == data['server']).firstOrNull;
          serverId = preset == null ? null : intOf(preset['id']);
        });
      } catch (e) {
        if (mounted) toast(context, e);
      }
    });
  }

  @override
  void dispose() {
    for (final c in [name, tag, description, nickname, staticId]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    try {
      final files = [if (logo != null) await http.MultipartFile.fromPath('logo', logo!.path, filename: logo!.name)];
      final result = await session.api.upload(Api.site('/families'), {
        'server_id': '$serverId',
        'name': name.text.trim(),
        'tag': tag.text.trim().toUpperCase(),
        'description': description.text.trim(),
        'rp_nickname': nickname.text.trim(),
        'static_id': staticId.text.trim(),
        if (template.isNotEmpty) 'template': template,
      }, files);
      if (!mounted) return;
      toast(context, text(result['message']) ?? tr('Сім’ю створено!'));
      final redirect = text(result['redirect']);
      final segments = Uri.tryParse(redirect ?? '')?.pathSegments ?? const <String>[];
      final slug = segments.length >= 2 && segments.first == 'f' ? segments[1] : null;
      if (slug == null) {
        context.go(appPathFor(redirect));
        return;
      }
      try {
        final link = await session.api.post(Api.site('/f/$slug/invite-link'));
        if (!mounted) return;
        setState(() => welcome = (slug: slug, invite: text(link['url']) ?? '', announcement: text(link['announcement']) ?? ''));
      } catch (_) {
        if (mounted) context.go('/families/$slug');
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  List<Map<String, dynamic>> get _templates => [...builtinTemplates, ...maps(serverTemplates['$serverId'])];

  void _copy(String value, String done) {
    Clipboard.setData(ClipboardData(text: value));
    toast(context, done);
  }

  Widget _welcome(({String slug, String invite, String announcement}) w) {
    return ScreenScroll(
      belowHeader: true,
      children: [
        Text(tr('Запросіть склад'), style: display(19)),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Посилання-запрошення'), icon: LucideIcons.link2),
            const SizedBox(height: 6),
            Text(tr('Сім’я готова. Надішліть посилання гравцям — вони вступлять за ніком і static ID, без анкет.'), style: body(12.5, color: muted)),
            const SizedBox(height: 10),
            SelectableText(w.invite, style: body(13.5)),
            const SizedBox(height: 10),
            PrimaryButton(label: tr('Копіювати'), icon: LucideIcons.copy, onPressed: () => _copy(w.invite, tr('Посилання скопійовано'))),
          ]),
        ),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Текст оголошення'), icon: LucideIcons.megaphone),
            const SizedBox(height: 10),
            SelectableText(w.announcement, style: body(13.5)),
            const SizedBox(height: 10),
            GhostButton(label: tr('Копіювати оголошення'), icon: LucideIcons.copy, onPressed: () => _copy(w.announcement, tr('Оголошення скопійовано'))),
          ]),
        ),
        const SizedBox(height: 14),
        PrimaryButton(label: tr('До сім’ї'), icon: LucideIcons.arrowRight, onPressed: () => context.go('/families/${w.slug}')),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final w = welcome;
    if (w != null) return _welcome(w);
    final ready = serverId != null && name.text.trim().length >= 2 && tag.text.trim().length >= 2 && nickname.text.trim().isNotEmpty && staticId.text.trim().isNotEmpty;
    return ScreenScroll(
      belowHeader: true,
      children: [
        Row(children: [
          RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/families')),
          const SizedBox(width: 8),
          Text(tr('Нова сім’я'), style: display(19)),
        ]),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Сервер і назва'), icon: LucideIcons.server),
            const SizedBox(height: 12),
            LabeledField(
              label: tr('Сервер'),
              child: GcSelect<int>(value: serverId, hint: tr('Оберіть сервер'), expand: true, items: [for (final s in servers) (intOf(s['id']), '${s['name']}')], onChanged: (v) => setState(() => serverId = v)),
            ),
            const SizedBox(height: 10),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              TapLabel(tr('Обрати логотип'), child: GestureDetector(
                onTap: () async {
                  final picked = await MediaPick.image(maxWidth: 1000, imageQuality: 90);
                  if (picked != null) setState(() => logo = picked);
                },
                child: SizedBox(
                  width: 76,
                  height: 76,
                  child: logo == null
                      ? Container(
                          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(18)),
                          child: Icon(LucideIcons.imagePlus, color: muted),
                        )
                      : ClipRRect(borderRadius: BorderRadius.circular(18), child: Image(image: XFileImage(logo!), fit: BoxFit.cover)),
                ),
              )),
              SizedBox(width: 12),
              Expanded(
                child: Column(children: [
                  GcField(controller: name, label: tr('Назва, напр. BlackRock'), dense: true, onChanged: (_) => setState(() {})),
                  SizedBox(height: 8),
                  GcField(controller: tag, label: tr('Тег, напр. BLACK'), dense: true, onChanged: (_) => setState(() {})),
                ]),
              ),
            ]),
            SizedBox(height: 10),
            LabeledField(label: tr('Опис'), child: GcField(controller: description, label: tr('Чим живе ваша сім’я'), maxLines: 5, minLines: 3)),
          ]),
        ),
        SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Ваш персонаж'), icon: LucideIcons.idCard),
            SizedBox(height: 6),
            Text(tr('Так вас бачитимуть у сім’ї, звітах і чаті.'), style: body(12.5, color: muted)),
            SizedBox(height: 12),
            GcField(controller: nickname, label: tr('Нік: Ім’я_Прізвище'), dense: true, onChanged: (_) => setState(() {})),
            SizedBox(height: 8),
            GcField(controller: staticId, label: 'Static ID', dense: true, keyboard: TextInputType.number, onChanged: (_) => setState(() {})),
          ]),
        ),
        SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Шаблон рангів і правил'), icon: LucideIcons.layoutTemplate),
            SizedBox(height: 10),
            GcSelect<String>(
              value: template,
              expand: true,
              items: [('', tr('Без шаблону')), for (final t in _templates) (text(t['key']) ?? '', text(t['name']) ?? '')],
              onChanged: (v) => setState(() => template = v ?? ''),
            ),
            if (_templates.where((t) => t['key'] == template).firstOrNull case final t?) ...[
              SizedBox(height: 6),
              Text('${text(t['note']) ?? ''}\n${(t['ranks'] is List ? (t['ranks'] as List).take(4).join(' · ') : '')}', style: body(12.5, color: muted)),
            ],
          ]),
        ),
        SizedBox(height: 14),
        Text(tr('Одразу після створення отримаєте посилання-запрошення для складу.'), style: body(12.5, color: muted)),
        SizedBox(height: 10),
        PrimaryButton(label: tr('Створити сім’ю'), icon: LucideIcons.check, busy: busy, onPressed: ready ? _submit : null),
      ],
    );
  }
}

// ───────────────────────── Сторінка сім’ї ─────────────────────────

final familySections = [
  ('overview', tr('Огляд'), LucideIcons.layoutGrid),
  ('reports', tr('Звіти'), LucideIcons.fileText),
  ('queue', tr('Перевірка'), LucideIcons.listChecks),
  ('bank', tr('Банк'), LucideIcons.wallet),
  ('warehouse', tr('Склад'), LucideIcons.package),
  ('members', tr('Учасники'), LucideIcons.usersRound),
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
    }).whenComplete(() => _inflight.remove(key));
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
    final next = to ?? section;
    final query = extra ?? (to == null ? params : <String, String>{});
    setState(() {
      loading = true;
      if (next != section) pending = next;
    });
    try {
      final result = query.isEmpty && to != null ? await _fetch(next) : await _get(next, query);
      if (!mounted) return;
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
      if (!mounted) return;
      if (data == null) {
        setState(() => error = e);
      } else {
        toast(context, e);
      }
    } finally {
      if (mounted) {
        setState(() {
          loading = false;
          pending = null;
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
    final ctx = FamilyContext(slug: widget.slug, data: page, can: can, reload: ({Map<String, String>? extra}) => load(extra: extra), api: api, open: (section, extra) => load(to: section, extra: extra));

    final List<Widget> sectionBody = switch (section) {
      'reports' => reportsTab(ctx, onReport: _report, onDraft: _openDraft),
      'queue' => [QueueTab(ctx: ctx)],
      'bank' => [BankTab(ctx: ctx)],
      'warehouse' => [WarehouseTab(ctx: ctx)],
      'members' => [MembersTab(ctx: ctx)],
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
                _ => 0,
              }),
        ];
    final groups = <String, (String, List<SubSection>)>{
      'overview': (tr('Огляд'), const []),
      'economy': (tr('Економіка'), pick(['reports', 'queue', 'bank', 'warehouse', 'assets', 'shifts'])),
      'team': (tr('Команда'), pick(['members', 'events', 'discipline', 'map', 'polls', 'rating', 'relations'])),
      'base': (tr('База'), pick(['charter', 'wiki', 'history', 'audit', 'settings'])),
    };
    // Вкладка й чип підсвічуються одразу від дотику (pending), не чекаючи мережі — інакше здається,
    // що дотик не спрацював, і людина тисне вдруге.
    final shown = pending ?? section;
    final group = groups.entries.firstWhere((g) => g.value.$2.any((sub) => sub.$1 == shown), orElse: () => groups.entries.first).key;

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
        FamilyIdentityBanner(family: family, slug: widget.slug, member: true, onSettings: allowed['settings'] != null ? () => load(to: 'settings') : null),
        const SizedBox(height: 10),
        CommunityPersonalPanel(
          nick: text(me['display']) ?? '',
          rank: RankPill(rank: me['rank'], title: text(me['rank_title'])),
          balance: hryvniaShort(me['balance']),
          status: allowed['shifts'] != null ? (onShift ? tr('На зміні') : tr('Поза зміною')) : null,
          statusLive: onShift,
          onChat: hasChat ? _chat : null,
        ),
        const SizedBox(height: 10),
        if (rally) RallyBar(slug: widget.slug, padding: const EdgeInsets.only(bottom: 10)),
        QuickActionsRow(actions: [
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
          SubSectionChips(items: groups[group]!.$2, selected: shown, loading: pending, onSelect: (k) => load(to: k, extra: const {})),
        ],
        const SizedBox(height: 4),
        if (loading) LinearProgressIndicator(minHeight: 2, color: primary, backgroundColor: Colors.transparent) else const SizedBox(height: 2),
        const SizedBox(height: 8),
        if (family['status'] == 'suspended') ...[
          Glass(
            border: danger,
            child: Text(tr('Сім’ю призупинено платформою{v}. Зміни недоступні.', {'v': text(family['status_reason']) != null ? ': ${family['status_reason']}' : ''}), style: body(13.5, color: dangerSoft)),
          ),
          const SizedBox(height: 10),
        ],
        if (section == 'overview') ...[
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
          if (group == 'base' && intOf(family['owner_id']) == AppScope.read(context).session.myId)
            CommunityVerificationCard(type: 'family', id: intOf(family['id'])),
          if (group == 'base') ...[const SizedBox(height: 10), GroupBotsCard(type: 'family', id: intOf(family['id'])), const SizedBox(height: 10)],
          Swap(id: section, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: sectionBody)),
        ],
      ],
    );
  }
}

// ───────────────────────── Публічна сторінка й заявка ─────────────────────────

class FamilyIdentityBanner extends StatelessWidget {
  const FamilyIdentityBanner({required this.family, required this.slug, this.onSettings, this.member = false, super.key});
  final Map<String, dynamic> family;
  final String slug;
  final VoidCallback? onSettings;
  final bool member;

  @override
  Widget build(BuildContext context) {
    final server = text(mapOf(family['server'])['name']);
    final count = intOf(family['members_count']);
    final verified = family['verified'] == true || family['status'] == 'verified';
    return Glass(
      radius: 24,
      padding: EdgeInsets.zero,
      child: Column(children: [
        ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          child: Stack(children: [
            // Обкладинка сама тане до прозорості й переходить у скло картки — без суцільної заливки,
            // тож на межі з рядком статистики немає лінії (у світлій і темній темах).
            Positioned.fill(child: ShaderMask(
              blendMode: BlendMode.dstIn,
              shaderCallback: (rect) => const LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Colors.black, Colors.black, Colors.transparent],
                stops: [0, .35, 1],
              ).createShader(rect),
              child: text(family['cover_url']) != null
                  ? NetImage(text(family['cover_url']))
                  : Image.asset('assets/brand/families.webp', fit: BoxFit.cover),
            )),
            // М’яка підкладка під назвою: найщільніша посередині, до низу знову прозора.
            Positioned.fill(child: DecoratedBox(decoration: BoxDecoration(
              gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter,
                colors: palette.isLight
                    ? const [Color(0x00edf3ff), Color(0x8cedf3ff), Color(0x00edf3ff)]
                    : const [Color(0x00090f22), Color(0x99090f22), Color(0x00090f22)],
                stops: const [.1, .6, 1]),
            ))),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 90, 6, 14),
              child: CommunityIdentity(
                logo: ArtLanding.place(context, FamilyLogo(family: family, size: 52)),
                tag: null,
                name: text(family['name']) ?? '',
                verified: verified,
                meta: [if (text(family['tag']) != null) '[${family['tag']}]', server ?? tr('Сім’я')].join(' · '),
                shareUrl: '${Api.root}/families/$slug',
                onSettings: onSettings,
              ),
            ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 8),
          child: Row(children: [
            // Закрита сім’я не каже, скільки людей у складі.
            if (family['members_count'] != null) StatColumn(compact(count), plural(count, 'учасник', 'учасники', 'учасників'), icon: LucideIcons.usersRound),
            if (member && family['treasury'] != null)
              StatColumn(hryvniaShort(family['treasury']), tr('Скарбниця'), icon: LucideIcons.wallet)
            else if (family['is_recruiting'] == true && family['status'] != 'suspended')
              Expanded(child: Center(child: Pill(label: tr('Набір відкрито'), color: palette.isLight ? const Color(0xff086548) : green))),
          ]),
        ),
      ]),
    );
  }
}

class FamilyPublic extends StatelessWidget {
  const FamilyPublic({required this.slug, required this.data, required this.onChanged, super.key});
  final String slug;
  final Map<String, dynamic> data;
  final Future<void> Function() onChanged;

  Future<void> _apply(BuildContext context) async {
    final nickname = TextEditingController();
    final staticId = TextEditingController();
    final note = TextEditingController();
    // Тест за статутом: відповіді — індекси варіантів, сервер перевіряє й не пустить без проходження.
    final quiz = maps(mapOf(data['charter'])['quiz']);
    final pass = intOf(mapOf(data['charter'])['pass'], 80);
    final answers = List<int?>.filled(quiz.length, null);
    final sent = await showGcSheet<bool>(
      context,
      title: tr('Заявка на вступ'),
      subtitle: tr('Офіцери сім’ї побачать ваш RP-нік і Static ID.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (quiz.isNotEmpty) ...[
            Text(tr('Тест за статутом'), style: body(15, weight: FontWeight.w700)),
            Text(tr('Потрібно {pass}% правильних відповідей. Статут — у вкладці «Статут» сім’ї.', {'pass': pass}), style: body(12, color: muted)),
            const SizedBox(height: 8),
            for (var i = 0; i < quiz.length; i++) ...[
              Text('${i + 1}. ${text(quiz[i]['q']) ?? ''}', style: body(13.5, weight: FontWeight.w600)),
              RadioGroup<int>(
                groupValue: answers[i],
                onChanged: (v) => setSheet(() => answers[i] = v),
                child: Column(children: [
                  for (final (j, option) in (quiz[i]['options'] is List ? quiz[i]['options'] as List : const []).indexed)
                    RadioListTile<int>(value: j, dense: true, contentPadding: EdgeInsets.zero, title: Text('$option', style: body(13))),
                ]),
              ),
            ],
            const SizedBox(height: 10),
          ],
          GcField(controller: nickname, label: tr('Нік: Ім’я_Прізвище')),
          const SizedBox(height: 10),
          GcField(controller: staticId, label: 'Static ID', keyboard: TextInputType.number),
          const SizedBox(height: 10),
          GcField(controller: note, label: tr('Кілька слів про себе (необов’язково)'), maxLines: 4, minLines: 2),
          const SizedBox(height: 16),
          PrimaryButton(
            label: tr('Надіслати заявку'),
            onPressed: () async {
              final ok = await attempt(sheet, () => AppScope.read(sheet).session.api.post(familyPath(slug, 'apply'), {
                    'rp_nickname': nickname.text.trim(),
                    'static_id': staticId.text.trim(),
                    'note': note.text.trim(),
                    if (quiz.isNotEmpty) 'quiz': [for (final a in answers) a],
                  }));
              if (ok && sheet.mounted) Navigator.pop(sheet, true);
            },
          ),
        ]),
      ),
      ),
    );
    if (sent == true) await onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final family = mapOf(data['family']);
    final leaders = maps(data['leaders']);
    final application = data['application'] is Map ? mapOf(data['application']) : null;
    final status = text(application?['status']);
    final decline = application?['decline'] is Map ? mapOf(application!['decline']) : null;
    return ScreenScroll(
      belowHeader: true,
      onRefresh: onChanged,
      children: [
        FamilyIdentityBanner(family: family, slug: slug),
        const SizedBox(height: 12),
        if (data['minimal'] == true)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: EmptyState(icon: LucideIcons.lock, title: tr('Це закрита сім’я'), text: tr('Склад, опис і справи бачать лише свої. Вступити можна за запрошенням від керівництва.')),
          )
        else if (status != 'pending')
          JoinGuide(kind: 'family', mode: family['is_recruiting'] == true && family['status'] != 'suspended' ? 'request' : 'closed'),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Про сім’ю'), icon: LucideIcons.bookOpen),
            const SizedBox(height: 10),
            if (text(family['description']) != null) ...[
              Text(text(family['description'])!, style: body(14, color: soft).copyWith(height: 1.5)),
              const SizedBox(height: 12),
            ],
            Text(tr('Створена {v}', {'v': fullDate(family['created_at'])}), style: body(12.5, color: muted)),
            const SizedBox(height: 14),
            if (status == 'pending') ...[
              Text(tr('Заявку надіслано як {v}. Офіцери розглянуть її найближчим часом.', {'v': application!['display']}), style: body(13.5, color: gold)),
              const SizedBox(height: 10),
              GhostButton(
                label: tr('Відкликати заявку'),
                icon: LucideIcons.undo2,
                onPressed: () async {
                  if (await attempt(context, () => AppScope.read(context).session.api.delete(familyPath(slug, 'apply')))) await onChanged();
                },
              ),
            ] else if (family['status'] == 'suspended')
              Text(tr('Сім’ю призупинено.'), style: body(13.5, color: muted))
            else if (family['is_recruiting'] == true) ...[
              if (decline != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: DeclinedNote(data: decline)) else if (status == 'declined' || status == 'kicked' || status == 'left') Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(status == 'declined' ? tr('Попередню заявку відхилено.') : tr('Ви вже були в цій сім’ї.'), style: body(12.5, color: muted))),
              if (text(decline?['retry_at']) == null) PrimaryButton(label: tr('Подати заявку'), icon: LucideIcons.userRoundCheck, onPressed: () => _apply(context)),
            ] else ...[
              if (decline != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: DeclinedNote(data: decline)),
              Text(tr('Набір зараз закрито.'), style: body(13.5, color: muted)),
            ],
          ]),
        ),
        if (leaders.isNotEmpty) ...[
          const SizedBox(height: 12),
          Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CardTitle(tr('Керівництво'), icon: LucideIcons.crown),
              const SizedBox(height: 10),
              LayoutBuilder(builder: (context, box) {
                final columns = box.maxWidth >= 310 && MediaQuery.textScalerOf(context).scale(14) < 17 ? 2 : 1;
                return Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final m in leaders)
                    SizedBox(width: (box.maxWidth - (columns - 1) * 8) / columns, child: MemberTile(member: m)),
                ]);
              }),
            ]),
          ),
        ],
      ],
    );
  }
}

class MemberTile extends StatelessWidget {
  const MemberTile({required this.member, this.trailing, this.subtitle, super.key});
  final Map<String, dynamic> member;
  final Widget? trailing;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: text(member['username']) == null ? null : () => context.push('/u/${member['username']}'),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
        child: Row(children: [
          Avatar(url: text(member['avatar_url']), name: text(member['nickname']) ?? '?', size: 42, online: member['is_online'] == true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FitText(text(member['display']) ?? '', style: body(14, weight: FontWeight.w600).copyWith(fontFamily: 'monospace')),
              const SizedBox(height: 3),
              Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                if (member['is_owner'] == true) const Icon(LucideIcons.crown, size: 14, color: gold),
                RankPill(rank: member['rank'], title: text(member['rank_title'])),
                if (text(member['duties']) != null) Text(text(member['duties'])!, style: body(11.5, color: muted)),
                if (subtitle != null) Text(subtitle!, style: body(11.5, color: muted)),
              ]),
            ]),
          ),
          ?trailing,
        ]),
      ),
    );
  }
}

// ───────────────────────── Огляд ─────────────────────────

List<Widget> overviewTab(FamilyContext ctx, {required VoidCallback onReport, required ValueChanged<String> go}) {
  final data = ctx.data;
  final stats = mapOf(data['stats']);
  final leaders = maps(data['leaders']);
  final events = maps(data['events']);
  final transactions = maps(data['transactions']);
  final lowStock = maps(data['low_stock']);
  final activity = maps(data['activity']);
  return [
    LeadershipCard(state: data['leadership'], onChanged: ctx.reload),
    Row(children: [
      Expanded(child: MetricTile(caps: true, label: tr('Заробив за тиждень'), value: hryvniaShort(stats['week_earned']), icon: LucideIcons.trendingUp, color: green)),
      const SizedBox(width: 8),
      Expanded(child: MetricTile(caps: true, label: tr('Виплати сім’ї (тиждень)'), value: hryvniaShort(stats['week_total']), icon: LucideIcons.banknote)),
    ]),
    const SizedBox(height: 8),
    Row(children: [
      Expanded(child: MetricTile(caps: true, label: tr('Мої звіти на перевірці'), value: '${stats['pending_reports'] ?? 0}', icon: LucideIcons.clock, color: gold)),
      const SizedBox(width: 8),
      Expanded(child: MetricTile(caps: true, label: tr('Попередження'), value: '${stats['warns'] ?? 0}/${stats['warn_limit'] ?? 3}', icon: LucideIcons.triangleAlert, color: intOf(stats['warns']) > 0 ? dangerSoft : ink)),
    ]),
    const SizedBox(height: 12),
    Glass(
      onTap: onReport,
      child: Row(children: [
        Container(
          width: 52,
          height: 52,
          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
          child: const Icon(LucideIcons.filePlus, color: Color(0xFFFBBF24)),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('Подати звіт'), style: display(16)),
            const SizedBox(height: 2),
            Text(tr('Бізвар, контракти, інвестиція — за себе чи за друга'), style: body(12.5, color: muted)),
          ]),
        ),
      ]),
    ),
    if (data['probation'] is Map) ...[const SizedBox(height: 12), ProbationCard(mapOf(data['probation']))],
    if (data['daily'] is Map && maps(mapOf(data['daily'])['tasks']).isNotEmpty) ...[const SizedBox(height: 12), DailyTasksCard(mapOf(data['daily']))],
    if (data['newbie'] is Map) ...[const SizedBox(height: 12), _NewbieCard(mapOf(data['newbie']))],
    const SizedBox(height: 12),
    // Тижневі завдання сім’ї: прогрес рахується сам зі звітів, балів і подій.
    _OverviewCard(
      title: tr('Завдання тижня'),
      icon: LucideIcons.target,
      empty: (LucideIcons.target, tr('Лідер ще не поставив завдань на тиждень')),
      children: [
        for (final g in maps(data['goals']))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text(text(g['label']) ?? '', style: body(13.5))),
                Text('${g['progress'] ?? 0} / ${g['target']}', style: body(12.5, color: g['done'] == true ? green : muted, weight: FontWeight.w700)),
              ]),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(99),
                child: LinearProgressIndicator(
                  minHeight: 6,
                  value: (intOf(g['target']) > 0 ? intOf(g['progress']) / intOf(g['target']) : 0).clamp(0, 1).toDouble(),
                  color: g['done'] == true ? green : accent,
                  backgroundColor: fg.withValues(alpha: 0.08),
                ),
              ),
              if (g['mine'] != null || maps(g['top']).isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  [
                    if (g['mine'] != null) tr('Ваш внесок: {n}', {'n': g['mine']}),
                    if (maps(g['top']).isNotEmpty) tr('найбільше: {list}', {'list': maps(g['top']).map((t) => '${t['name']} (${t['value']})').join(', ')}),
                  ].join(' · '),
                  style: body(12, color: muted),
                ),
              ],
              if (text(g['reward']) != null) ...[
                const SizedBox(height: 4),
                Text(tr('Нагорода: {reward}', {'reward': text(g['reward'])}), style: body(12, color: muted)),
              ],
            ]),
          ),
      ],
    ),
    const SizedBox(height: 12),
    _OverviewCard(
      title: tr('Лідери тижня'),
      icon: LucideIcons.chartNoAxesColumnIncreasing,
      action: tr('Увесь рейтинг'),
      onAction: () => go('rating'),
      empty: (LucideIcons.chartColumn, tr('Схвалених звітів цього тижня ще немає')),
      children: [
        for (final l in leaders)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Row(children: [
              SizedBox(width: 22, child: Text('${l['place']}', style: body(13, color: intOf(l['place']) <= 3 ? gold : muted, weight: FontWeight.w800))),
              Expanded(child: FitText(text(l['display']) ?? '', style: body(13.5).copyWith(fontFamily: 'monospace'))),
              Text(tr('{v} балів', {'v': l['points']}), style: body(12.5, color: accent, weight: FontWeight.w700)),
            ]),
          ),
      ],
    ),
    const SizedBox(height: 12),
    _OverviewCard(
      title: tr('Мої операції'),
      icon: LucideIcons.wallet,
      action: tr('Банк'),
      onAction: () => go('bank'),
      empty: (LucideIcons.wallet, tr('Операцій ще не було')),
      children: [for (final t in transactions) TransactionRow(tx: t)],
    ),
    const SizedBox(height: 12),
    _OverviewCard(
      title: tr('Найближчі події'),
      icon: LucideIcons.calendarDays,
      action: tr('Усі'),
      onAction: () => go('events'),
      empty: (LucideIcons.calendarDays, tr('Запланованих подій немає')),
      children: [
        for (final e in events)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            leading: Icon(LucideIcons.calendarDays, color: accent),
            title: Text(text(e['title']) ?? '', style: body(14, weight: FontWeight.w600)),
            subtitle: Text('${e['type_label']} · ${shortStamp(e['starts_at'])} ${clock(e['starts_at'])}', style: body(12, color: muted)),
          ),
      ],
    ),
    if (lowStock.isNotEmpty) ...[
      const SizedBox(height: 12),
      _OverviewCard(
        title: tr('Закінчується на складі'),
        icon: LucideIcons.package,
        action: tr('Склад'),
        onAction: () => go('warehouse'),
        empty: (LucideIcons.package, ''),
        children: [
          for (final i in lowStock)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                Expanded(child: Text(text(i['name']) ?? '', style: body(13.5))),
                Text('${i['quantity']} ${i['unit'] ?? 'шт'}', style: body(13, color: dangerSoft, weight: FontWeight.w700)),
              ]),
            ),
        ],
      ),
    ],
    if (activity.isNotEmpty) ...[
      const SizedBox(height: 12),
      _OverviewCard(
        title: tr('Остання активність'),
        icon: LucideIcons.receipt,
        action: tr('Журнал'),
        onAction: () => go('audit'),
        empty: (LucideIcons.receipt, ''),
        children: [for (final a in activity) AuditRow(entry: a, compact: true)],
      ),
    ],
  ];
}

class _OverviewCard extends StatelessWidget {
  const _OverviewCard({required this.title, required this.icon, required this.children, required this.empty, this.action, this.onAction});
  final String title;
  final IconData icon;
  final List<Widget> children;
  final (IconData, String) empty;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(title, icon: icon, caps: false, trailing: action, onTrailing: onAction),
        SizedBox(height: 8),
        if (children.isEmpty) QuietEmpty(icon: empty.$1, text: empty.$2) else ...children,
      ]),
    );
  }
}

// ───────────────────────── Звіти ─────────────────────────

final reportStatus = {
  'pending': (tr('Очікує'), gold),
  'approved': (tr('Схвалено'), green),
  'rejected': (tr('Відхилено'), dangerSoft),
};

List<Widget> reportsTab(FamilyContext ctx, {required VoidCallback onReport, required void Function(Map<String, dynamic> draft) onDraft}) {
  final drafts = maps(ctx.data['drafts']);
  final listing = Listing.parse(ctx.data['reports']);
  final status = text(ctx.data['status']) ?? '';
  return [
    PrimaryButton(label: tr('Подати звіт'), icon: LucideIcons.filePlus, onPressed: onReport),
    SizedBox(height: 12),
    if (drafts.isNotEmpty) ...[ReportDraftsCard(drafts: drafts, slug: ctx.slug, onOpen: onDraft, reload: ctx.reload), const SizedBox(height: 12)],
    Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Мої звіти'), icon: LucideIcons.fileText, caps: false),
        SizedBox(height: 10),
        Segmented(
          options: [SegmentOption('', tr('Усі')), SegmentOption('pending', tr('Очікують')), SegmentOption('approved', tr('Схвалені')), SegmentOption('rejected', tr('Відхилені'))],
          selected: status,
          scroll: true,
          onSelect: (value) => ctx.reload(extra: {if (value.isNotEmpty) 'status': value}),
        ),
        const SizedBox(height: 10),
        Swap(
          id: status,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (listing.items.isEmpty)
              QuietEmpty(icon: LucideIcons.fileText, text: tr('Звітів ще немає — подайте перший'))
            else
              for (final r in listing.items) ReportCard(report: r, slug: ctx.slug),
            if (listing.more)
              TextButton(
                onPressed: () => ctx.reload(extra: {if (status.isNotEmpty) 'status': status, 'page': '${listing.current + 1}'}),
                child: Text(tr('Наступна сторінка'), style: body(13, color: primary)),
              ),
          ]),
        ),
      ]),
    ),
  ];
}

/// Чернетки звітів: кадри з програми для ПК або сайту. Бачить лише автор, поки не надішле.
class ReportDraftsCard extends StatelessWidget {
  const ReportDraftsCard({required this.drafts, required this.slug, required this.onOpen, required this.reload, super.key});
  final List<Map<String, dynamic>> drafts;
  final String slug;
  final void Function(Map<String, dynamic> draft) onOpen;
  final Future<void> Function() reload;

  Future<void> _delete(BuildContext context, Map<String, dynamic> d) async {
    if (!await confirm(context, tr('Видалити чернетку разом із кадрами?'), action: tr('Видалити'), danger: true) || !context.mounted) return;
    final ok = await attempt(context, () => AppScope.read(context).session.api.delete(familyPath(slug, 'reports/drafts/${d['id']}')), success: tr('Чернетку видалено.'));
    if (ok) await reload();
  }

  @override
  Widget build(BuildContext context) => Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Чернетки'), icon: LucideIcons.filePenLine, caps: false),
          const SizedBox(height: 4),
          Text(tr('Їх бачите лише ви. Звітом чернетка стане, коли ви її надішлете.'), style: body(12.5, color: muted)),
          for (final d in drafts)
            InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => onOpen(d),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: SizedBox(
                      width: 72,
                      height: 48,
                      child: maps(d['shots']).isEmpty
                          ? ColoredBox(color: raised, child: Icon(LucideIcons.image, size: 18, color: muted))
                          : AuthImage(path: sitePathOf('${maps(d['shots']).first['url']}')),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(d['type_label']) ?? '', style: body(14, weight: FontWeight.w700)),
                      Text(
                        d['expired'] == true
                            ? tr('Термін подання минув, оновіть дату')
                            : [fullDate(d['event_date']), tr('Кадрів: {v}', {'v': maps(d['shots']).length}), if (d['source'] == 'pc') tr('з ПК')].join(' · '),
                        maxLines: 2,
                        style: body(12.5, color: d['expired'] == true ? gold : muted),
                      ),
                    ]),
                  ),
                  RoundIcon(icon: LucideIcons.trash2, tooltip: tr('Видалити чернетку'), size: 44, onTap: () => _delete(context, d)),
                ]),
              ),
            ),
        ]),
      );
}

String reportSummary(Map<String, dynamic> r) {
  final data = mapOf(r['data']);
  return switch (r['type']) {
    'bizwar' => tr('Перемог: {v} · поразок: {v2}{v3}', {'v': data['wins'] ?? 0, 'v2': data['losses'] ?? 0, 'v3': (data['hours'] as List?)?.isNotEmpty == true ? ' · ${(data['hours'] as List).map((h) => '$h:00').join(', ')}' : ''}),
    'contract' => '${{'light': 'Легкий', 'medium': 'Середній', 'heavy': 'Важкий'}[data['tier']] ?? data['tier']} × ${data['count'] ?? 1}',
    'investment' => tr('Інвестиція {v}', {'v': hryvnia(data['amount'])}),
    _ => text(r['description']) ?? tr('Інше'),
  };
}

class ReportCard extends StatelessWidget {
  const ReportCard({required this.report, required this.slug, this.footer, super.key});
  final Map<String, dynamic> report;
  final String slug;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final status = reportStatus[report['status']] ?? ('—', muted);
    final proofs = maps(report['proofs']);
    final paths = [for (final p in proofs) sitePathOf('${p['url']}')];
    final flags = mapOf(report['flags']);
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: fg.withValues(alpha: 0.035), borderRadius: BorderRadius.circular(16)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Text('#${report['id']} ', style: body(12, color: faint)),
          Text(text(report['type_label']) ?? '', style: body(14, weight: FontWeight.w700)),
          const Spacer(),
          Pill(label: status.$1, color: status.$2),
        ]),
        const SizedBox(height: 6),
        Text(reportSummary(report), style: body(13, color: soft)),
        if (report['type'] != 'other' && text(report['description']) != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(text(report['description'])!, style: body(12.5, color: muted))),
        const SizedBox(height: 6),
        Wrap(spacing: 10, runSpacing: 4, children: [
          Text(tr('Дата: {v}', {'v': fullDate(report['event_date'])}), style: body(12, color: muted)),
          if (report['for_friend'] == true) Text(tr('За: {v}', {'v': mapOf(report['beneficiary'])['display']}), style: body(12, color: muted)),
          if (report['for_friend'] == true) Text(tr('Подав: {v}', {'v': mapOf(report['submitter'])['display']}), style: body(12, color: muted)),
          if (intOf(report['reward']) > 0) Text(hryvnia(report['reward']), style: body(12.5, color: green, weight: FontWeight.w700)),
          if (intOf(report['points']) > 0) Text(tr('{v} балів', {'v': report['points']}), style: body(12, color: accent)),
        ]),
        if (flags['similar_reports'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(label: tr('Скриншот схожий на попередні'), icon: LucideIcons.triangleAlert, color: gold)),
        if (paths.isNotEmpty) ...[
          const SizedBox(height: 8),
          SizedBox(
            height: 64,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: paths.length,
              separatorBuilder: (_, _) => const SizedBox(width: 6),
              itemBuilder: (_, i) => TapLabel(tr('Відкрити скриншот'), child: GestureDetector(onTap: () => openAuthImages(context, paths, i), child: SizedBox(width: 64, height: 64, child: AuthImage(path: paths[i])))),
            ),
          ),
        ],
        if (report['reviewer'] != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(tr('Перевірив: {v}{v2}', {'v': mapOf(report['reviewer'])['display'], 'v2': text(report['review_comment']) != null ? ' — «${report['review_comment']}»' : ''}), style: body(12, color: muted)),
          ),
        ?footer,
      ]),
    );
  }
}

// ───────────────────────── Форма звіту ─────────────────────────

Future<bool?> showReportSheet(BuildContext context, String slug, {Map<String, dynamic>? draft}) {
  return AppScope.read(context).player.coverWhile(
        () => showGcSheet<bool>(
          context,
          title: draft == null ? tr('Подати звіт') : tr('Чернетка звіту'),
          height: MediaQuery.sizeOf(context).height * 0.9,
          builder: (sheet) => _ReportForm(slug: slug, draft: draft, onDone: () => Navigator.pop(sheet, true)),
        ),
      );
}

class _ReportForm extends StatefulWidget {
  const _ReportForm({required this.slug, required this.onDone, this.draft});
  final String slug;
  final Map<String, dynamic>? draft;
  final VoidCallback onDone;

  @override
  State<_ReportForm> createState() => _ReportFormState();
}

class _ReportFormState extends SafeState<_ReportForm> {
  Map<String, dynamic>? page;
  String type = 'bizwar';
  String forWhom = 'self';
  int? beneficiary;
  late DateTime date;
  int wins = 0;
  int losses = 0;
  final hours = <int>{};
  String tier = 'light';
  int count = 1;
  final amount = TextEditingController();
  final description = TextEditingController();
  final proofs = <XFile>[];
  bool busy = false;

  /// Кадри, що вже лежать у чернетці на сервері.
  late List<Map<String, dynamic>> saved = maps(widget.draft?['shots']);

  @override
  void initState() {
    super.initState();
    date = DateTime.now();
    final draft = widget.draft;
    if (draft != null) _fill({...mapOf(draft['data']), 'type': draft['type'], 'description': draft['description']});
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await AppScope.read(context).session.api.get(familyPath(widget.slug, 'reports'));
        if (!mounted) return;
        setState(() {
          page = data;
          final draftDate = widget.draft?['expired'] == true ? null : text(widget.draft?['event_date']);
          date = DateTime.tryParse(draftDate ?? text(mapOf(data['config'])['today']) ?? '') ?? date;
        });
      } catch (e) {
        if (mounted) toast(context, e);
      }
    });
  }

  @override
  void dispose() {
    amount.dispose();
    description.dispose();
    super.dispose();
  }

  String _iso(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  /// Шаблон заповнює форму; дата й скріншоти лишаються поточні.
  void _apply(Map<String, dynamic> t, Map<String, dynamic> types) {
    setState(() => _fill({...t, if (!types.containsKey(t['type'])) 'type': type}));
  }

  void _fill(Map<String, dynamic> t) {
      type = text(t['type']) ?? type;
      forWhom = text(t['for']) ?? forWhom;
      beneficiary = t['beneficiary_id'] == null ? beneficiary : intOf(t['beneficiary_id']);
      wins = intOf(t['wins'], 0);
      losses = intOf(t['losses'], 0);
      hours
        ..clear()
        ..addAll([for (final h in (t['hours'] as List? ?? const [])) intOf(h)]);
      tier = text(t['tier']) ?? tier;
      count = intOf(t['count'], 1);
      amount.text = t['amount'] == null ? '' : '${t['amount']}';
      description.text = text(t['description']) ?? '';
  }

  /// Поля звіту: однакові для подання й для чернетки.
  Map<String, String> _fields() {
    final fields = <String, String>{
      'type': type,
      'for': forWhom,
      if (forWhom == 'friend' && beneficiary != null) 'beneficiary_id': '$beneficiary',
      'event_date': _iso(date),
      if (description.text.trim().isNotEmpty) 'description': description.text.trim(),
      if (type == 'bizwar') ...{'wins': '$wins', 'losses': '$losses'},
      if (type == 'contract') ...{'tier': tier, 'count': '$count'},
      if (type == 'investment') 'amount': amount.text.trim().replaceAll(' ', ''),
    };
    if (type == 'bizwar') {
      for (final (i, h) in (hours.toList()..sort()).indexed) {
        fields['hours[$i]'] = '$h';
      }
    }
    return fields;
  }

  Future<List<http.MultipartFile>> _files() async => [for (final p in proofs) await http.MultipartFile.fromPath('proofs[]', p.path, filename: p.name)];

  /// Зберегти, не надсилаючи: чернетка чекає тут, на сайті й у програмі для ПК.
  Future<void> _saveDraft() async {
    final api = AppScope.read(context).session.api;
    final id = widget.draft?['id'];
    setState(() => busy = true);
    try {
      await api.upload(familyPath(widget.slug, 'reports/drafts${id == null ? '' : '/$id'}'), {..._fields(), 'description': description.text.trim(), if (hours.isEmpty) 'hours': ''}, await _files());
      if (mounted) toast(context, tr('Чернетку збережено. Звіт ще не надіслано.'));
      widget.onDone();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  /// Колаж додається до доказів, а вихідні скріншоти лишаються: за ними сервер шукає повтори.
  Future<void> _addCollage(int maxProofs) async {
    if (saved.length + proofs.length >= maxProofs) {
      toast(context, tr('Немає місця для колажу: приберіть один скриншот.'), kind: ToastKind.warning);
      return;
    }
    final made = await makeCollage(context, proofs.take(maxCollagePhotos).toList());
    if (made != null && mounted) setState(() => proofs.insert(0, made));
  }

  Future<void> _removeSaved(Map<String, dynamic> shot) async {
    final path = familyPath(widget.slug, 'reports/drafts/${widget.draft!['id']}/shots/${shot['id']}');
    final ok = await attempt(context, () => AppScope.read(context).session.api.delete(path));
    if (ok && mounted) setState(() => saved = saved.where((s) => s['id'] != shot['id']).toList());
  }

  Future<void> _reloadPage() async {
    final data = await AppScope.read(context).session.api.get(familyPath(widget.slug, 'reports'));
    if (mounted) setState(() => page = data);
  }

  Future<void> _saveTemplate() async {
    final name = await askText(context, tr('Зберегти як шаблон'), hint: tr('Назва шаблону'), action: tr('Зберегти'));
    if (name == null || name.trim().isEmpty || !mounted) return;
    final ok = await attempt(
      context,
      () => AppScope.read(context).session.api.post(familyPath(widget.slug, 'reports/templates'), {
        'name': name.trim(),
        'type': type,
        'for': forWhom,
        if (forWhom == 'friend' && beneficiary != null) 'beneficiary_id': beneficiary,
        if (type == 'bizwar') ...{'wins': wins, 'losses': losses, 'hours': (hours.toList()..sort())},
        if (type == 'contract') ...{'tier': tier, 'count': count},
        if (type == 'investment' && amount.text.trim().isNotEmpty) 'amount': amount.text.trim().replaceAll(' ', ''),
        if (description.text.trim().isNotEmpty) 'description': description.text.trim(),
      }),
    );
    if (ok && mounted) await _reloadPage();
  }

  Future<void> _deleteTemplate(int index) async {
    final ok = await attempt(context, () => AppScope.read(context).session.api.delete(familyPath(widget.slug, 'reports/templates/$index')));
    if (ok && mounted) await _reloadPage();
  }

  Future<void> _submit() async {
    final config = mapOf(page?['config']);
    if (config['require_proof'] == true && proofs.isEmpty && saved.isEmpty) {
      toast(context, tr('Додайте хоча б один скриншот.'));
      return;
    }
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    try {
      final fields = {'client_key': Outbox.clientKey(), ..._fields(), if (widget.draft != null) 'draft_id': '${widget.draft!['id']}'};
      final files = await _files();
      final Map<String, dynamic> result;
      try {
        result = await api.upload(familyPath(widget.slug, 'reports'), fields, files);
      } on ApiException catch (e) {
        if (!Outbox.waits(e)) rethrow;
        // Немає зв’язку — звіт чекає в черзі з усіма скріншотами (група 14D).
        await Outbox.instance.add(
          kind: 'report',
          path: familyPath(widget.slug, 'reports'),
          fields: fields,
          files: [for (final p in proofs) (field: 'proofs[]', path: p.path, name: p.name)],
          label: tr('Звіт за {date}', {'date': _iso(date)}),
        );
        if (mounted) toast(context, tr('Немає мережі — звіт у черзі, надішлемо, щойно з’явиться зв’язок.'));
        widget.onDone();
        return;
      }
      if (mounted) toast(context, text(result['message']) ?? tr('Звіт надіслано.'));
      widget.onDone();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) return const ListSkeleton(id: 'family_report', like: SkeletonLike.fields);
    final config = mapOf(data['config']);
    final types = mapOf(config['types']);
    final tiers = mapOf(config['tiers']);
    final rates = mapOf(config['rates']);
    final allHours = [for (final h in (config['hours'] as List? ?? const [])) intOf(h)];
    final roster = maps(data['roster']).where((m) => intOf(m['id']) != intOf(mapOf(data['me'])['id'])).toList();
    final usage = mapOf(mapOf(data['usage'])[_iso(date)]);
    final today = DateTime.tryParse(text(config['today']) ?? '') ?? DateTime.now();
    final minDate = DateTime.tryParse(text(config['min_date']) ?? '') ?? today.subtract(const Duration(days: 2));
    final limit = intOf(config['contract_limit'], 10);
    final maxProofs = intOf(config['max_proofs'], 6);
    final templates = maps(config['templates']);

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
      children: [
        Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
          for (final (i, t) in templates.indexed)
            InputChip(
              avatar: Icon(LucideIcons.bookmark, size: 14, color: primary),
              label: Text(text(t['name']) ?? '', style: body(13)),
              onPressed: () => _apply(t, types),
              onDeleted: () => _deleteTemplate(i),
              deleteButtonTooltipMessage: tr('Видалити шаблон {name}', {'name': text(t['name']) ?? ''}),
            ),
          ActionChip(
            avatar: Icon(LucideIcons.bookmarkPlus, size: 14, color: muted),
            label: Text(tr('Зберегти як шаблон'), style: body(13, color: muted)),
            onPressed: _saveTemplate,
          ),
        ]),
        const SizedBox(height: 10),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: cellAspect(context, 2.6),
          children: [
            for (final e in types.entries)
              _Choice(
                selected: type == e.key,
                label: '${e.value}',
                icon: switch (e.key) {
                  'bizwar' => LucideIcons.swords,
                  'contract' => LucideIcons.clipboardCheck,
                  'investment' => LucideIcons.piggyBank,
                  _ => LucideIcons.ellipsis,
                },
                onTap: () => setState(() => type = e.key),
              ),
          ],
        ),
        SizedBox(height: 12),
        Segmented(
          options: [SegmentOption('self', tr('За себе'), icon: LucideIcons.userRound), SegmentOption('friend', tr('За друга'), icon: LucideIcons.usersRound)],
          selected: forWhom,
          onSelect: (value) => setState(() => forWhom = value),
        ),
        if (forWhom == 'friend') ...[
          const SizedBox(height: 10),
          GcSelect<int>(value: beneficiary, hint: tr('Оберіть учасника'), expand: true, items: [for (final m in roster) (intOf(m['id']), '${m['display']}')], onChanged: (v) => setState(() => beneficiary = v)),
        ],
        const SizedBox(height: 12),
        LabeledField(
          label: tr('Дата події'),
          hint: tr('Звіт можна подати протягом {v} год', {'v': config['deadline_hours']}),
          child: GhostButton(
            label: '${date.day} ${monthsGenitive[date.month - 1]} ${date.year}',
            icon: LucideIcons.calendar,
            onPressed: () async {
              final picked = await pickGlassDate(context: context, initialDate: date, firstDate: minDate, lastDate: today);
              if (picked != null) setState(() => date = picked);
            },
          ),
        ),
        const SizedBox(height: 12),
        if (type == 'bizwar') ...[
          Row(children: [
            Expanded(child: _Stepper(label: tr('Перемоги'), hint: hryvnia(intOf(rates['bizwar_win']) * 100), value: wins, onChanged: (v) => setState(() => wins = v))),
            const SizedBox(width: 10),
            Expanded(child: _Stepper(label: tr('Поразки'), hint: hryvnia(intOf(rates['bizwar_loss']) * 100), value: losses, onChanged: (v) => setState(() => losses = v))),
          ]),
          const SizedBox(height: 10),
          Text(tr('Години стріл'), style: body(13, color: muted)),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final h in allHours) SelectPill(label: '$h:00', selected: hours.contains(h), onTap: () => setState(() => hours.contains(h) ? hours.remove(h) : hours.add(h))),
          ]), const SizedBox(height: 12),
        ],
        if (type == 'contract') ...[
          Segmented(
            options: [for (final e in tiers.entries) SegmentOption(e.key, '${e.value}', count: '${usage[e.key] ?? 0}/$limit')],
            selected: tier,
            onSelect: (value) => setState(() => tier = value),
          ),
          const SizedBox(height: 6),
          Text(tr('Ставка: {v} за контракт · ліміт {limit} на день кожного рівня', {'v': hryvnia(intOf(rates['contract_$tier']) * 100), 'limit': limit}), style: body(12, color: muted)),
          const SizedBox(height: 10),
          _Stepper(label: tr('Кількість'), value: count, min: 1, max: 10, onChanged: (v) => setState(() => count = v)), const SizedBox(height: 12),
        ],
        if (type == 'investment') ...[
          GcField(controller: amount, label: tr('Сума інвестиції, ₴'), keyboard: TextInputType.number),
          if ((rates['investment_cashback'] ?? 0) != 0) Padding(padding: const EdgeInsets.only(top: 6), child: Text(tr('Кешбек: {v}%', {'v': rates['investment_cashback']}), style: body(12, color: muted))),
        ],
        const SizedBox(height: 12),
        GcField(controller: description, label: type == 'other' ? tr('Що сталося (обов’язково)') : tr('Коментар (необов’язково)'), maxLines: 4, minLines: 2),
        const SizedBox(height: 12),
        Row(children: [
          Text(tr('Скриншоти {v}', {'v': config['require_proof'] == true ? tr('(обов’язково)') : ''}), style: body(13, color: muted)),
          const Spacer(),
          Text('${saved.length + proofs.length}/$maxProofs', style: body(12, color: faint)),
        ]),
        const SizedBox(height: 6),
        SizedBox(
          height: 76,
          child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final s in saved)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Stack(children: [
                  ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 72, height: 72, child: AuthImage(path: sitePathOf('${s['url']}')))),
                  Positioned(
                    right: 2,
                    top: 2,
                    child: Tooltip(
                      message: tr('Прибрати кадр'),
                      child: GestureDetector(
                        onTap: () => _removeSaved(s),
                        child: Container(decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle), child: const Icon(LucideIcons.x, size: 16, color: Colors.white)),
                      ),
                    ),
                  ),
                ]),
              ),
            for (var i = 0; i < proofs.length; i++)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Stack(children: [
                  ClipRRect(borderRadius: BorderRadius.circular(12), child: Image(image: XFileImage(proofs[i]), width: 72, height: 72, fit: BoxFit.cover)),
                  Positioned(
                    right: 2,
                    top: 2,
                    child: TapLabel(tr('Прибрати'), child: GestureDetector(
                      onTap: () => setState(() => proofs.removeAt(i)),
                      child: Container(decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle), child: const Icon(LucideIcons.x, size: 16)),
                    )),
                  ),
                ]),
              ),
            if (saved.length + proofs.length < maxProofs)
              TapLabel(tr('Додати скриншот'), child: GestureDetector(
                onTap: () async {
                  final picked = await MediaPick.images(imageQuality: 90);
                  if (picked.isNotEmpty) setState(() => proofs.addAll(picked.take(maxProofs - saved.length - proofs.length)));
                },
                child: Container(
                  width: 72,
                  height: 72,
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
                  child: Icon(LucideIcons.imagePlus, color: muted),
                ),
              )),
          ]),
        ),
        if (proofs.length >= 2 && AppScope.of(context).session.pluginOn('screenshot_editor'))
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => _addCollage(maxProofs),
              icon: const Icon(LucideIcons.layoutGrid, size: 17),
              label: Text(tr('Зібрати колаж')),
            ),
          ),
        const SizedBox(height: 16),
        PrimaryButton(
          label: tr('Надіслати на перевірку'),
          icon: LucideIcons.send,
          busy: busy,
          onPressed: (forWhom == 'friend' && beneficiary == null) || (type == 'bizwar' && wins + losses == 0) ? null : _submit,
        ),
        if (data['drafts'] is List) ...[
          const SizedBox(height: 8),
          GhostButton(label: tr('Зберегти чернетку'), icon: LucideIcons.filePenLine, onPressed: busy ? null : _saveDraft),
        ],
      ],
    );
  }
}

class _Choice extends StatelessWidget {
  const _Choice({required this.selected, required this.label, required this.icon, required this.onTap});
  final bool selected;
  final String label;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GlassOption(
 selected: selected, radius: 14,
        onTap: onTap,
        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          Icon(icon, size: 18, color: selected ? accent : muted),
          const SizedBox(width: 8),
          Text(label, style: body(13.5, color: selected ? ink : soft, weight: FontWeight.w600)),
        ]),
      );
  }
}

class _Stepper extends StatelessWidget {
  const _Stepper({required this.label, required this.value, required this.onChanged, this.hint, this.min = 0, this.max = 40});
  final String label;
  final String? hint;
  final int value;
  final int min;
  final int max;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    Widget step(String tooltip, IconData icon, VoidCallback? onPressed) => SizedBox.square(
          dimension: 40,
          child: IconButton(tooltip: tooltip, padding: EdgeInsets.zero, onPressed: onPressed, icon: Icon(icon, size: 18)),
        );
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, maxLines: 1, softWrap: false, overflow: TextOverflow.fade, style: body(12.5, color: muted)),
        const SizedBox(height: 4),
        Row(children: [
          Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text('$value', style: display(20)))),
          step(tr('Менше: {name}', {'name': label}), LucideIcons.minus, value > min ? () => onChanged(value - 1) : null),
          const SizedBox(width: 6),
          step(tr('Більше: {name}', {'name': label}), LucideIcons.plus, value < max ? () => onChanged(value + 1) : null),
        ]),
        if (hint != null) ...[const SizedBox(height: 2), Text(hint!, maxLines: 1, softWrap: false, overflow: TextOverflow.fade, style: body(11, color: faint))],
      ]),
    );
  }
}


/// «Шлях новачка»: XP і дні до авторангу, наставник (як на сайті).
class _NewbieCard extends StatelessWidget {
  const _NewbieCard(this.n);
  final Map<String, dynamic> n;

  @override
  Widget build(BuildContext context) {
    final mentor = n['mentor'] is Map ? mapOf(n['mentor']) : null;
    Widget bar(String label, int value, int max) => Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(label, style: body(12.5, color: muted))),
              Text('${math.min(value, max)} / $max', style: body(12.5, color: muted, weight: FontWeight.w700)),
            ]),
            const SizedBox(height: 6),
            ClipRRect(
              borderRadius: BorderRadius.circular(99),
              child: LinearProgressIndicator(minHeight: 6, value: (max > 0 ? value / max : 1).clamp(0, 1).toDouble(), color: accent, backgroundColor: fg.withValues(alpha: 0.08)),
            ),
          ]),
        );
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Шлях до рангу «{rank}»', {'rank': n['to_rank_title'] ?? ''}), icon: LucideIcons.sprout),
        bar(tr('Досвід, XP'), intOf(n['xp']), intOf(n['need_xp'])),
        if (intOf(n['need_days']) > 0) bar(tr('Днів у сім’ї'), intOf(n['days']), intOf(n['need_days'])),
        const SizedBox(height: 10),
        Text(
          '${tr('XP дають схвалені звіти (+10), пройдений чек-лист (+20) і кожен день у сім’ї (+2, до 30 днів).')} ${n['auto'] == true ? tr('Ранг дадуть автоматично, щойно все набереться.') : tr('Ранг підвищує лідер.')}',
          style: body(12, color: faint).copyWith(height: 1.4),
        ),
        const SizedBox(height: 10),
        Row(children: [
          Icon(LucideIcons.graduationCap, size: 16, color: accent),
          const SizedBox(width: 8),
          Expanded(child: Text(mentor == null ? tr('Наставника ще не призначили') : tr('Ваш наставник — {name}', {'name': mentor['display']}), style: body(13.5, color: mentor == null ? muted : ink))),
        ]),
      ]),
    );
  }
}
