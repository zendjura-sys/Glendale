import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../community_admin.dart';
import '../parity.dart';
import '../family_cards.dart';
import '../discussions.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../feed.dart';
import '../posts.dart';
import '../state.dart';
import '../theme.dart';
import '../voice_room.dart';
import '../listen_rooms.dart';
import '../widgets.dart';
import '../leader.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../reports.dart';
import 'labels.dart';
import 'catalog.dart';

// ───────────────────────── Сторінка спільноти ─────────────────────────

class CommunityScreen extends StatefulWidget {
  const CommunityScreen({required this.slug, super.key});
  final String slug;

  @override
  State<CommunityScreen> createState() => _CommunityScreenState();
}

class _CommunityScreenState extends SafeState<CommunityScreen> {
  Map<String, dynamic>? page;
  Object? error;
  // «Стіна» — як група ВК, «Канали» — як сервер Discord, «Розділи» — решта інструментів.
  String view = 'wall';
  late final pager = PostPager((p) => AppScope.read(context).session.api.get('/api/v1/communities/${widget.slug}?page=$p'));

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  /// Розділи спільноти — ті самі картки-картинки, що в сім’ї й клані (відкривають свій екран).
  Widget _sections(BuildContext context, Map<String, dynamic> c, Map<String, dynamic> can, Map<String, dynamic> stats, Map<String, dynamic>? membership, Map<String, dynamic>? photos) {
    final session = AppScope.read(context).session;
    final rules = mapOf(page?['rules']);
    final active = membership?['status'] == 'active';
    final manage = can['manage'] == true;
    final requests = intOf(stats['requests']);
    final isPublic = c['type'] == 'public';
    final sections = <(String, String, IconData)>[
      if (session.pluginOn('community_channels') && active) ('channels', tr('Канали'), LucideIcons.hash),
      ('members', isPublic ? tr('Підписники') : tr('Учасники'), LucideIcons.usersRound),
      if (session.pluginOn('community_calendar')) ('calendar', tr('Календар'), LucideIcons.calendarDays),
      ('photos', tr('Фото'), LucideIcons.camera),
      if (session.pluginOn('community_wiki')) ('wiki', tr('Вікі'), LucideIcons.bookOpen),
      if (can['files'] == true) ('files', tr('Файли'), LucideIcons.fileArchive),
      if (rules['rules'] == true) ('rules', tr('Правила'), LucideIcons.scale),
      if (rules['handbook'] == true) ('handbook', tr('Довідник'), LucideIcons.bookMarked),
      if (manage) ('log', tr('Журнал'), LucideIcons.scrollText),
      if (manage) ('settings', tr('Керування'), LucideIcons.settings),
    ];
    final live = <String, SectionLive>{
      'channels': SectionLive('#', tr('Текстові канали спільноти')),
      'members': manage && requests > 0
          ? SectionLive('$requests', tr('заявок на вступ'), hot: true)
          : SectionLive(compact(stats['members']), isPublic ? tr('підписників') : tr('учасників')),
      'calendar': SectionLive(tr('Події'), tr('Зустрічі й турніри')),
      'photos': SectionLive(compact(photos?['count'] ?? 0), tr('фото')),
      'wiki': SectionLive(tr('Статті'), tr('Довідник спільноти')),
      'files': SectionLive(tr('Обмін'), tr('Моди, архіви, гайди')),
      'rules': SectionLive(tr('Прочитати'), tr('Правила спільноти')),
      'handbook': SectionLive(tr('Прочитати'), tr('Довідник спільноти')),
      'log': SectionLive(tr('Дії'), tr('Хто що змінив')),
      'settings': SectionLive(tr('Налаштування'), tr('Профіль, ролі, модерація')),
    };
    return SectionTilesGrid(
      sections: sections,
      live: live,
      art: const {'channels': 'chat', 'calendar': 'events', 'rules': 'charter', 'handbook': 'wiki', 'files': 'assets', 'log': 'audit'},
      wide: const {'channels'},
      columns: MediaQuery.sizeOf(context).width >= 600 ? 4 : 3,
      onOpen: (key) async {
        if (key == 'rules' || key == 'handbook') return _showPage(context, key);
        final path = '/communities/${widget.slug}/$key${key == 'members' && manage && requests > 0 ? '?tab=requests' : ''}';
        await context.push(path);
        if (mounted && (key == 'settings' || key == 'members')) _load();
      },
    );
  }

  /// Правила чи довідник спільноти: розділи за рядками «# Заголовок».
  Future<void> _showPage(BuildContext context, String kind) async {
    final api = AppScope.read(context).session.api;
    await showRootSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (sheet) => ArcticGlassSheetSurface(child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.85,
        maxChildSize: 0.95,
        builder: (sheet, controller) => FutureBuilder<Map<String, dynamic>>(
          future: api.get(Api.site('/c/${widget.slug}/$kind')),
          builder: (sheet, snap) {
            if (snap.hasError) return Padding(padding: const EdgeInsets.all(24), child: Text(tr('Не вдалося завантажити. Спробуйте ще раз.'), style: body(14.5, color: muted)));
            if (!snap.hasData) return ScreenSkeleton(id: 'community_text.$kind', like: SkeletonLike.lines);
            final lines = (text(snap.data!['text']) ?? '').split(RegExp(r'\r?\n'));
            return ListView(controller: controller, padding: const EdgeInsets.fromLTRB(20, 20, 20, 32), children: [
              Text(kind == 'rules' ? tr('Правила') : tr('Довідник'), style: display(20)),
              const SizedBox(height: 14),
              for (final line in lines)
                if (RegExp(r'^#{1,3}\s+').hasMatch(line.trim()))
                  Padding(padding: const EdgeInsets.only(top: 14, bottom: 6), child: Text(line.trim().replaceFirst(RegExp(r'^#{1,3}\s+'), ''), style: display(16)))
                else
                  Text(line, style: body(14.5, color: soft).copyWith(height: 1.5)),
            ]);
          },
        ),
      )),
    );
  }

  Future<void> _load() async {
    final api = AppScope.read(context).session.api;
    try {
      final data = await api.get(Api.site('/c/${widget.slug}'));
      final canView = mapOf(data['can'])['view'] != false;
      if (canView) {
        await pager.reset();
      } else {
        pager.posts.clear();
      }
      if (mounted) {
        setState(() {
          page = data;
          error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<void> _more() async {
    try {
      if (await pager.next() && mounted) setState(() {});
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) {
      return error == null
          ? const ScreenSkeleton(id: 'community', like: SkeletonLike.community)
          : Center(child: Padding(padding: const EdgeInsets.all(20), child: EmptyState(icon: LucideIcons.usersRound, title: tr('Спільнота недоступна'), text: '$error', action: tr('Спробувати ще раз'), onAction: _load)));
    }
    final c = mapOf(data['community']);
    final can = mapOf(data['can']);
    final stats = mapOf(data['stats']);
    final membership = data['membership'] is Map ? mapOf(data['membership']) : null;
    final members = maps(data['members']);
    final managers = maps(data['managers']);
    final photos = data['photos'] is Map ? mapOf(data['photos']) : null;
    final count = intOf(stats['members']);
    final friends = intOf(stats['friends']);

    return ScreenScroll(
      onRefresh: _load,
      children: [
        Glass(
          padding: EdgeInsets.zero,
          radius: 26,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                height: 200,
                child: Stack(clipBehavior: Clip.none, children: [
                  Positioned.fill(
                    bottom: 50,
                    child: ClipRRect(
                      borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
                      child: text(c['cover_url']) != null
                          ? NetImage(text(c['cover_url']))
                          : ColoredBox(color: raised),
                    ),
                  ),
                  Positioned(left: 18, bottom: 0, child: Avatar(url: text(c['avatar_url']), name: text(c['name']) ?? '?', size: 96, square: true, ring: true)),
                ]),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 12, 18, 18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      Flexible(child: Text(text(c['name']) ?? '', style: display(22))),
                      if (c['is_verified'] == true) ...[const SizedBox(width: 6), Icon(LucideIcons.badgeCheck, color: primary, size: 20)],
                    ]),
                    if (text(c['invite_badge']) != null) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(label: '🏆 ${text(c['invite_badge'])}', color: gold)),
                    if (text(c['status']) != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(text(c['status'])!, style: body(14, color: soft))),
                    const SizedBox(height: 8),
                    Wrap(spacing: 8, runSpacing: 6, children: [
                      Pill(label: communityKind(c), icon: c['privacy'] == 'closed' ? LucideIcons.lock : LucideIcons.globe),
                      if (text(c['category_label']) != null) Pill(label: text(c['category_label'])!),
                      if (membership?['role'] != null && membership?['status'] == 'active') Pill(label: communityRoles[membership!['role']] ?? '', color: gold),
                    ]),
                    const SizedBox(height: 14),
                    Row(children: [
                      StatColumn(compact(count), membersLabel(c, count), onTap: can['view'] != false ? () => context.push('/communities/${widget.slug}/members') : null),
                      StatColumn(compact(stats['posts']), plural(intOf(stats['posts']), 'запис', 'записи', 'записів')),
                      if (intOf(stats['online']) > 0) StatColumn(compact(stats['online']), tr('онлайн')),
                      if (friends > 0) StatColumn('$friends', plural(friends, 'ваш друг', 'ваші друзі', 'ваших друзів')),
                    ]),
                    const SizedBox(height: 14),
                    Wrap(spacing: 10, runSpacing: 10, children: [
                      JoinButton(community: {...c, 'membership': membership}, onChanged: (_) => _load()),
                    ]),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        LeadershipCard(state: data['leadership'], onChanged: _load),
        if (membership == null) JoinGuide(kind: 'community', mode: c['privacy'] == 'closed' ? 'request' : 'open'),
        if (can['view'] == false) ...[
          DiscussionsButton(type: 'community', id: intOf(c['id']), title: text(c['name'])),
          const SizedBox(height: 12),
          EmptyState(icon: LucideIcons.lock, title: tr('Це закрита група'), text: tr('Записи та учасників бачать лише учасники. Подайте заявку — адміністратори розглянуть її найближчим часом.')),
        ] else ...[
          Segmented(
            options: [
              SegmentOption('wall', tr('Стіна'), icon: LucideIcons.newspaper),
              SegmentOption('channels', tr('Канали'), icon: LucideIcons.hash),
              SegmentOption('sections', tr('Розділи'), icon: LucideIcons.layoutGrid),
            ],
            selected: view,
            onSelect: (v) => setState(() => view = v),
          ),
          const SizedBox(height: 12),
          if (view == 'channels') ...[
            if (membership?['status'] != 'active')
              EmptyState(icon: LucideIcons.hash, title: tr('Канали — для учасників'), text: tr('Вступіть у спільноту, щоб писати в канали й заходити в голосові кімнати.'))
            else ...[
              if (AppScope.read(context).session.pluginOn('community_channels')) ...[
                CommunityChannelsCard(key: ValueKey('channels-${c['id']}'), slug: widget.slug),
                const SizedBox(height: 12),
              ],
              VoiceRoomsPanel(
                key: ValueKey('voice-community-${c['id']}'),
                type: 'community',
                id: intOf(c['id']),
                label: text(c['name']) ?? '',
                route: '/communities/${widget.slug}',
              ),
              ListenRoomPanel(key: ValueKey('listen-community-${c['id']}'), type: 'community', id: intOf(c['id'])),
],
          ] else if (view == 'sections') ...[
            _sections(context, c, can, stats, membership, photos),
            const SizedBox(height: 10),
            DiscussionsButton(type: 'community', id: intOf(c['id']), title: text(c['name'])),
          // Жива вікторина — лише для учасників (як на сайті).
          if (membership?['status'] == 'active' && AppScope.read(context).session.pluginOn('community_quiz')) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('Вікторина'), icon: LucideIcons.circleHelp, compact: true, onPressed: () => context.push('/communities/${widget.slug}/quiz')),
          ],
          // AMA: питання заздалегідь, голоси, закріплені відповіді (група 15).
          if (membership?['status'] == 'active' && AppScope.read(context).session.pluginOn('community_ama')) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('AMA: питайте що завгодно'), icon: LucideIcons.messageCircleQuestion, compact: true, onPressed: () => context.push('/communities/${widget.slug}/ama')),
          ],
          // Ролі при вступі, партнери, статистика й перенесення з Discord (група 15C).
          if (membership?['status'] == 'active' && (AppScope.read(context).session.pluginOn('community_roles') || AppScope.read(context).session.pluginOn('community_partners'))) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('Ролі й партнери'), icon: LucideIcons.tags, compact: true, onPressed: () => context.push('/communities/${widget.slug}/growth')),
          ],
          if (can['manage'] != true) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('Поскаржитися на спільноту'), icon: LucideIcons.flag, compact: true, color: muted, onPressed: () => reportContent(context, 'community', intOf(c['id']))),
          ],
          ] else ...[
          if (maps(page?['queue']).isNotEmpty) ...[
            PostQueueCard(slug: widget.slug, posts: maps(page?['queue']), onChanged: _load),
          ],
          if (intOf(page?['my_pending']) > 0) ...[
            const SizedBox(height: 10),
            Text(tr('Ваших записів на перевірці: {count}', {'count': page?['my_pending']}), style: body(12.5, color: gold)),
          ],
          if (text(c['description']) != null || text(c['website']) != null || text(c['city']) != null) ...[
            const SizedBox(height: 12),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(tr('Інформація'), icon: LucideIcons.info),
                const SizedBox(height: 10),
                if (text(c['description']) != null) Text(text(c['description'])!, style: body(14, color: soft).copyWith(height: 1.5)),
                if (text(c['city']) != null) Padding(padding: const EdgeInsets.only(top: 8), child: Row(children: [Icon(LucideIcons.mapPin, size: 16, color: muted), const SizedBox(width: 8), Text(text(c['city'])!, style: body(13.5, color: soft))])),
                if (text(c['website']) != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: GestureDetector(
                      onTap: () => launchUrl(Uri.parse(text(c['website'])!), mode: LaunchMode.externalApplication),
                      child: Row(children: [Icon(LucideIcons.link, size: 16, color: muted), const SizedBox(width: 8), Flexible(child: Text(text(c['website'])!.replaceFirst(RegExp(r'^https?://'), ''), style: body(13.5, color: const Color(0xFF9AA8FF))))]),
                    ),
                  ),
              ]),
            ),
          ],
          if (members.isNotEmpty) ...[
            const SizedBox(height: 12),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(c['type'] == 'public' ? tr('Підписники') : tr('Учасники'), icon: LucideIcons.usersRound, trailing: compact(count), onTrailing: () => context.push('/communities/${widget.slug}/members')),
                const SizedBox(height: 12),
                Wrap(spacing: 14, runSpacing: 12, children: [
                  for (final user in members)
                    GestureDetector(
                      onTap: () => context.push('/u/${user['username']}'),
                      child: SizedBox(
                        width: 58,
                        child: Column(children: [
                          Avatar(url: text(user['avatar_url']), name: text(user['name']) ?? '?', size: 50, online: user['is_online'] == true),
                          const SizedBox(height: 6),
                          FitText(text(user['first_name']) ?? '', style: body(11.5, color: soft)),
                        ]),
                      ),
                    ),
                ]),
              ]),
            ),
          ],
          if (managers.isNotEmpty) ...[
            const SizedBox(height: 12),
            Glass(
              padding: const EdgeInsets.fromLTRB(12, 14, 12, 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Padding(padding: EdgeInsets.only(left: 4), child: CardTitle(tr('Керівники'), icon: LucideIcons.crown)),
                for (final user in managers) UserTile(user: user, subtitle: communityRoles[user['role']] ?? ''),
              ]),
            ),
          ],
          if (photos != null && (intOf(photos['count']) > 0 || photos['can_create'] == true)) ...[
            const SizedBox(height: 12),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(tr('Фотографії'), icon: LucideIcons.images, trailing: intOf(photos['count']) > 0 ? '${photos['count']}' : null, onTrailing: () => context.push('/communities/${widget.slug}/photos')),
                const SizedBox(height: 12),
                if (maps(photos['items']).isEmpty)
                  GhostButton(label: tr('Створити альбом'), icon: LucideIcons.imagePlus, onPressed: () => context.push('/communities/${widget.slug}/photos'))
                else
                  GridView.count(
                    crossAxisCount: 3,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    mainAxisSpacing: 4,
                    crossAxisSpacing: 4,
                    children: [
                      for (final photo in maps(photos['items']))
                        TapLabel(tr('Відкрити фото'), child: GestureDetector(onTap: () => context.push(_albumPath(text(photo['href']))), child: NetImage(text(photo['url']), tint: text(photo['tint']), radius: 10))),
                    ],
                  ),
              ]),
            ),
          ],
          if (can['post'] == true) ...[
            const SizedBox(height: 12),
            Composer(
              community: widget.slug,
              communityName: text(c['name']),
              communityAvatar: text(c['avatar_url']),
              canPostAsCommunity: can['post_as_community'] == true,
              onPosted: _load,
            ),
          ],
          const SizedBox(height: 12),
          if (pager.posts.isEmpty)
            EmptyState(
              icon: LucideIcons.messagesSquare,
              title: tr('Тут поки тихо'),
              text: can['post'] == true ? tr('Опублікуйте перший запис — розкажіть, про що ця спільнота.') : tr('Новини з’являться тут, щойно адміністратори щось опублікують.'),
            )
          else ...[
            for (final post in pager.posts) PostCard(key: ValueKey('c-${post['id']}'), post: post, onDeleted: () => pager.posts.remove(post)),
            LoadMore(more: pager.more, onMore: _more),
          ],
          ],
        ],
      ],
    );
  }
}

/// Канали спільноти просто на її сторінці — як бічна панель сервера Discord: категорії, # текстові,
/// 📣 оголошення, 🔊 голосові з тими, хто зараз у каналі, і лічильник непрочитаних.
class CommunityChannelsCard extends StatefulWidget {
  const CommunityChannelsCard({required this.slug, super.key});
  final String slug;

  @override
  State<CommunityChannelsCard> createState() => _CommunityChannelsCardState();
}

class _CommunityChannelsCardState extends SafeState<CommunityChannelsCard> {
  Map<String, dynamic>? data;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final d = await loadCommunityChannels(AppScope.read(context).session.api, widget.slug);
      if (mounted) setState(() => data = d);
    } catch (_) {
      if (mounted) setState(() => data = const {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return const ListSkeleton(id: 'community_channels_card', like: SkeletonLike.channels);
    final groups = communityChannelGroups(d);
    final api = AppScope.read(context).session.api;
    return Glass(
      padding: const EdgeInsets.fromLTRB(6, 10, 6, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: CardTitle(tr('Канали'), icon: LucideIcons.hash, trailing: tr('Усі'), onTrailing: () => context.push('/communities/${widget.slug}/channels')),
        ),
        if (groups.isEmpty)
          Padding(padding: const EdgeInsets.all(10), child: Text(tr('Каналів поки немає.'), style: body(13, color: muted))),
        for (final (i, (title, channels)) in groups.indexed)
          ChannelCategory(
            key: ValueKey((widget.slug, i, title)),
            title: title,
            channels: channels,
            onOpen: (ch) => openCommunityChannel(context, api, widget.slug, ch),
          ),
      ]),
    );
  }
}

/// `/albums/5?photo=9` → маршрут застосунку.
String _albumPath(String? href) {
  final uri = Uri.tryParse(href ?? '');
  if (uri == null) return '/photos';
  final segments = uri.pathSegments;
  if (segments.length >= 2 && segments.first == 'albums') return '/albums/${segments[1]}${uri.hasQuery ? '?${uri.query}' : ''}';
  if (segments.length >= 2 && segments.first == 'posts') return '/posts/${segments[1]}';
  return '/photos';
}

String albumPathFor(String? href) => _albumPath(href);
