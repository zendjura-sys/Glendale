import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../community_admin.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../feed.dart';
import '../posts.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../skeletons.dart';
import 'labels.dart';

// ───────────────────────── Учасники ─────────────────────────

class CommunityMembersScreen extends StatefulWidget {
  const CommunityMembersScreen({required this.slug, this.tab = 'all', super.key});
  final String slug;
  final String tab;

  @override
  State<CommunityMembersScreen> createState() => _CommunityMembersScreenState();
}

class _CommunityMembersScreenState extends SafeState<CommunityMembersScreen> {
  late String tab = widget.tab;
  final query = TextEditingController();
  Map<String, dynamic> page = {};
  final items = <Map<String, dynamic>>[];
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

  Api get api => AppScope.read(context).session.api;

  Future<void> _load({bool reset = false}) async {
    if (reset) {
      setState(() => loading = true);
      current = 0;
    }
    final params = Uri(queryParameters: {'tab': tab, if (query.text.trim().isNotEmpty) 'q': query.text.trim(), 'page': '${current + 1}'}).query;
    try {
      final data = await api.get(Api.site('/c/${widget.slug}/members?$params'));
      final listing = Listing.parse(data['members']);
      if (!mounted) return;
      setState(() {
        page = data;
        if (reset) items.clear();
        items.addAll(listing.items);
        current = listing.current;
        more = listing.more;
      });
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _act(Future<dynamic> Function() action) async {
    if (await attempt(context, action)) _load(reset: true);
  }

  /// Захист від нальоту: лише адміністраторам.
  Widget _raidCard(Map<String, dynamic> raid) {
    final active = raid['active'] == true;
    final count = intOf(raid['newcomers']);
    final until = DateTime.tryParse('${raid['until']}')?.toLocal();
    final time = until == null ? '' : '${until.hour.toString().padLeft(2, '0')}:${until.minute.toString().padLeft(2, '0')}';
    final path = Api.site('/c/${widget.slug}/raid');
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(active ? tr('Захист від нальоту діє до {time}', {'time': time}) : tr('Захист від нальоту'), icon: active ? LucideIcons.shieldAlert : LucideIcons.shieldCheck),
        const SizedBox(height: 4),
        Text(
          active
              ? tr('Вступ лише за заявкою, новачки не пишуть. Зайшло під час нальоту: {count}.', {'count': count})
              : tr('Вмикається сам, коли масово заходять чужі. Можна ввімкнути й вручну — на годину.'),
          style: body(13, color: muted),
        ),
        const SizedBox(height: 10),
        if (active && count > 0) ...[
          GhostButton(
            label: tr('Прибрати новачків'),
            icon: LucideIcons.userRoundMinus,
            color: dangerSoft,
            onPressed: () async {
              if (!await confirm(context, tr('Прибрати всіх, хто зайшов під час нальоту: {count}? Керівників це не зачепить.', {'count': count}), action: tr('Прибрати'), danger: true)) return;
              await _act(() => api.delete('$path/newcomers'));
            },
          ),
          const SizedBox(height: 8),
        ],
        GhostButton(label: active ? tr('Вимкнути') : tr('Увімкнути'), onPressed: () => _act(() => api.put(path, {'on': !active}))),
      ]),
    );
  }

  Future<void> _memberMenu(Map<String, dynamic> member) async {
    final myRole = text(mapOf(page['my'])['role']);
    final username = member['username'];
    final choice = await showGcSheet<String>(
      context,
      title: text(member['name']),
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          SheetAction(icon: LucideIcons.userRound, label: tr('Відкрити профіль'), onTap: () => Navigator.pop(sheet, 'profile')),
          for (final role in ['admin', 'editor', 'member'])
            if (role != member['role']) SheetAction(icon: LucideIcons.idCard, label: tr('Зробити: {v}', {'v': communityRoles[role]}), onTap: () => Navigator.pop(sheet, 'role:$role')),
          if (myRole == 'owner') SheetAction(icon: LucideIcons.crown, label: tr('Передати права власника'), color: gold, onTap: () => Navigator.pop(sheet, 'role:owner')),
          if (AppScope.read(context).session.pluginOn('community_points')) SheetAction(icon: LucideIcons.star, label: tr('Додати або зняти бали'), onTap: () => Navigator.pop(sheet, 'points')),
          SheetAction(icon: LucideIcons.userRoundMinus, label: tr('Видалити зі спільноти'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'remove')),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    if (choice == 'profile') {
      context.push('/u/$username');
    } else if (choice == 'points') {
      if (await grantCommunityPoints(context, api, widget.slug, member) && mounted) _load(reset: true);
    } else if (choice == 'remove') {
      if (await confirm(context, tr('Видалити {v}?', {'v': member['name']}), action: tr('Видалити'), danger: true)) await _act(() => api.delete(Api.site('/c/${widget.slug}/members/$username')));
    } else if (choice.startsWith('role:')) {
      final role = choice.substring(5);
      if (role == 'owner' && !await confirm(context, tr('Запропонувати лідерство {name}?', {'name': member['name']}), text: tr('Лідер зміниться, лише коли людина погодиться.'), action: tr('Запропонувати'), danger: true)) return;
      await _act(() => api.patch(Api.site('/c/${widget.slug}/members/$username'), {'role': role}));
    }
  }

  @override
  Widget build(BuildContext context) {
    final counts = mapOf(page['counts']);
    final admin = page['isAdmin'] == true;
    // Заявки бачить адмін або той, кому роль дає право їх розглядати.
    final review = page['canReview'] == true || admin;
    final community = mapOf(page['community']);
    return ScreenScroll(
      onRefresh: () => _load(reset: true),
      children: [
        Row(children: [
          RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.pop()),
          const SizedBox(width: 8),
          Expanded(child: FitText(text(community['name']) ?? tr('Учасники'), style: display(18))),
        ]),
        const SizedBox(height: 12),
        Glass(
          padding: const EdgeInsets.all(12),
          child: Column(children: [
            Segmented(
              scroll: true,
              options: [
                SegmentOption('all', tr('Усі'), count: counts['all']),
                SegmentOption('managers', tr('Керівники'), count: counts['managers']),
                SegmentOption('friends', tr('Друзі'), count: counts['friends']),
                if (review) SegmentOption('requests', tr('Заявки'), count: intOf(counts['requests']) > 0 ? counts['requests'] : null),
              ],
              selected: tab,
              onSelect: (value) {
                setState(() => tab = value);
                _load(reset: true);
              },
            ),
            const SizedBox(height: 10),
            GcField(
              controller: query,
              label: tr('Пошук учасників'),
              icon: LucideIcons.search,
              dense: true,
              onChanged: (_) {
                debounce?.cancel();
                debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
              },
            ),
          ]),
        ),
        if (page['raid'] is Map) ...[const SizedBox(height: 12), _raidCard(mapOf(page['raid']))],
        const SizedBox(height: 12),
        if (loading && items.isEmpty)
          const ListSkeleton(id: 'community_members', like: SkeletonLike.people, rows: 5)
        else if (items.isEmpty)
          QuietEmpty(icon: LucideIcons.usersRound, text: tab == 'requests' ? tr('Нових заявок немає') : tr('Нікого не знайдено'))
        else
          Glass(
            padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
            child: Column(children: [
              for (final member in items) ...[
                UserTile(
                  user: member,
                  subtitle: tab == 'requests' ? tr('Заявка {v}', {'v': ago(member['joined_at'])}) : (communityRoles[member['role']] ?? '') + (member['is_friend'] == true ? tr(' · ваш друг') : ''),
                  trailing: tab == 'requests'
                      ? Row(mainAxisSize: MainAxisSize.min, children: [
                          IconButton(tooltip: tr('Прийняти'), onPressed: () => _act(() => api.post(Api.site('/c/${widget.slug}/members/${member['username']}/approve'))), icon: Icon(LucideIcons.circleCheck, color: green)),
                          IconButton(tooltip: tr('Відхилити'), onPressed: () => _act(() => api.delete(Api.site('/c/${widget.slug}/members/${member['username']}/request'))), icon: const Icon(LucideIcons.circleX, color: dangerSoft)),
                        ])
                      : admin && member['role'] != 'owner' && intOf(member['id']) != AppScope.of(context).session.myId
                          ? IconButton(tooltip: tr('Дії з учасником'), onPressed: () => _memberMenu(member), icon: Icon(LucideIcons.ellipsis, color: muted))
                          : null,
                ),
                if (tab == 'requests') _RequestAnswers(answers: maps(member['answers'])),
              ],
            ]),
          ),
        LoadMore(more: more && !loading, onMore: _load),
      ],
    );
  }
}

/// Відповіді анкети під заявкою — щоб адмін бачив, що людина написала.
class _RequestAnswers extends StatelessWidget {
  const _RequestAnswers({required this.answers});
  final List<Map<String, dynamic>> answers;

  @override
  Widget build(BuildContext context) {
    if (answers.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(56, 0, 12, 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final a in answers) ...[
          Text(text(a['q']) ?? text(a['question']) ?? '', style: body(12, color: muted, weight: FontWeight.w600)),
          const SizedBox(height: 2),
          Text(text(a['a']) ?? text(a['answer']) ?? '', style: body(13, color: soft)),
          const SizedBox(height: 6),
        ],
      ]),
    );
  }
}
