import '../core/safe_state.dart';
import '../core/widgets/notched_card.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../teammates.dart' show whyLine;
import '../api.dart';
import '../feed.dart';
import '../state.dart';
import '../theme.dart';
import '../site_parity.dart';
import '../widgets.dart';
import '../lookalike.dart';
import '../i18n.dart';
import '../skeletons.dart';
import 'friend_action.dart';
import 'person_rows.dart';

// ───────────────────────── Друзі ─────────────────────────

/// Заголовок секції: хто грає, хто в мережі, решта.
class _ZoneTitle extends StatelessWidget {
  const _ZoneTitle({required this.zone, required this.counts});
  final String zone;
  final Map<String, dynamic> counts;

  @override
  Widget build(BuildContext context) {
    final playing = intOf(counts['playing']);
    final online = intOf(counts['online']);
    final (label, count) = switch (zone) {
      'playing' => (tr('Грають зараз'), playing),
      'online' => (tr('У мережі'), online - playing),
      _ => (tr('Не в мережі'), intOf(counts['all']) - online),
    };
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 6, 4, 8),
      child: Row(children: [
        Semantics(header: true, child: Text(label, style: body(14, weight: FontWeight.w700))),
        const SizedBox(width: 8),
        Text('$count', style: body(14, color: muted)),
      ]),
    );
  }
}

class FriendsScreen extends StatefulWidget {
  const FriendsScreen({this.tab = 'all', super.key});
  final String tab;

  @override
  State<FriendsScreen> createState() => _FriendsScreenState();
}

class _FriendsScreenState extends SafeState<FriendsScreen> {
  late String tab = widget.tab;
  final query = TextEditingController();
  final users = <Map<String, dynamic>>[];
  Map<String, dynamic> counts = {};
  List<Map<String, dynamic>> suggestions = [];
  int generation = 0;
  int page = 0;
  bool more = false;
  bool loading = true;
  Timer? debounce;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _load(reset: true);
      _suggest();
    });
  }

  @override
  void dispose() {
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Api get api => AppScope.read(context).session.api;

  void _filter(String value, {bool typing = false}) {
    debounce?.cancel();
    generation++;
    setState(() {
      tab = value;
      users.clear();
      loading = true;
      more = false;
    });
    if (typing) {
      debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
    } else {
      _load(reset: true);
    }
  }

  Future<void> _load({bool reset = false}) async {
    if (!mounted || (!reset && loading)) return;
    debounce?.cancel();
    final current = ++generation;
    setState(() => loading = true);
    final search = query.text.trim().replaceFirst(RegExp(r'^@'), '');
    try {
      final data = await api.get('/api/v1/friends?tab=$tab&page=${reset ? 1 : page + 1}&q=${Uri.encodeQueryComponent(search)}');
      if (!mounted || current != generation) return;
      final listing = Listing.parse(data['users']);
      setState(() {
        if (reset) users.clear();
        users.addAll(listing.items);
        counts = mapOf(data['counts']);
        page = listing.current;
        more = listing.more;
      });
    } catch (e) {
      if (mounted && current == generation) toast(context, e);
    } finally {
      if (mounted && current == generation) setState(() => loading = false);
    }
  }

  Future<void> _suggest() async {
    try {
      final data = await api.get('/api/v1/feed?tab=friends&page=1');
      if (mounted) setState(() => suggestions = maps(data['suggestions']));
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final empty = switch (tab) {
      'online' => (tr('Зараз ніхто не в мережі'), LucideIcons.radioOff),
      'requests' => (tr('Нових заявок немає'), LucideIcons.inbox),
      'outgoing' => (tr('Ви нікому не надсилали заявок'), LucideIcons.send),
      _ => (tr('У вас поки немає друзів'), LucideIcons.usersRound),
    };
    return ScreenScroll(
      onRefresh: () => _load(reset: true),
      children: [
        PageTitle(tr('Друзі'), trailing: RoundIcon(
          icon: LucideIcons.userRoundSearch,
          tooltip: tr('Знайти людей'),
          onTap: () => context.push('/people'),
        )),
        GcField(
          controller: query,
          label: tr('Пошук за іменем або @ніком'),
          icon: LucideIcons.search,
          dense: true,
          pill: true,
          onChanged: (_) => _filter(tab, typing: true),
        ),
        const SizedBox(height: 12),
        Segmented(
          scroll: true,
          compact: true,
          options: [
            SegmentOption('all', tr('Усі'), count: counts['all']),
            SegmentOption('online', tr('Онлайн'), count: counts['online']),
            SegmentOption('requests', tr('Заявки'), count: counts['requests']),
            SegmentOption('outgoing', tr('Надіслані'), count: counts['outgoing']),
          ],
          selected: tab,
          onSelect: (value) {
            if (value != tab) _filter(value);
          },
        ),
        const SizedBox(height: 12),
        if (loading && users.isEmpty)
          const ListSkeleton(id: 'friends', like: SkeletonLike.friends)
        else if (users.isEmpty)
          ...[EmptyState(
            icon: empty.$2,
            title: query.text.trim().isEmpty ? empty.$1 : tr('Нікого не знайдено'),
            text: tab == 'all' ? tr('Знайдіть знайомих гравців через пошук людей.') : null,
            action: tab == 'all' ? tr('Знайти людей') : null,
            actionIcon: LucideIcons.userRoundSearch,
            onAction: () => context.push('/people'),
          ), const SizedBox(height: 12)]
        else ...[
          Swap(
            id: tab,
            child: Column(
              children: [
                for (var i = 0; i < users.length; i++) ...[
                  // Секції — лише в повному списку без пошуку.
                  if (tab == 'all' && query.text.trim().isEmpty && users[i]['zone'] != null && (i == 0 || users[i - 1]['zone'] != users[i]['zone']))
                    _ZoneTitle(zone: '${users[i]['zone']}', counts: counts),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: FriendListRow(key: ValueKey('friend-${users[i]['id']}'), user: users[i], onChanged: (_) => _load(reset: true)),
                  ),
                  if (users[i]['lookalike'] is Map)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: LookalikeNotice(lookalike: mapOf(users[i]['lookalike']), username: '${users[i]['username']}', name: text(users[i]['name']) ?? ''),
                    ),
                ],
                LoadMore(more: more && !loading, onMore: _load, like: SkeletonLike.friends),
              ],
            ),
          ),
        ],
        if (tab == 'all' && query.text.trim().isEmpty) ...[
          const SteamImportCard(),
          const SizedBox(height: 4),
          NotchedCard(
            title: NotchTitle(tr('Можливо, ви знайомі'), icon: LucideIcons.usersRound),
            actions: [NotchAction(tr('Усі'), onTap: () => context.push('/people'))],
            badge: NotchBadge(tr('Люди')),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (suggestions.isEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text(tr('Радимо лише тих, з ким є щось спільне. Додайте свої ігри.'), style: body(13, color: muted)),
                  )
                else
                  for (final user in suggestions)
                    UserTile(
                      user: user,
                      subtitle: whyLine(user),
                      trailing: FriendAction(username: '${user['username']}', relation: 'none', compact: true),
                    ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}
