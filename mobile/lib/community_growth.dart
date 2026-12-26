import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/arctic_glass_sheet.dart';
import 'package:material_ui/material_ui.dart';
import 'skeletons.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

Color _hex(String? value) {
  final v = int.tryParse((value ?? '').replaceFirst('#', ''), radix: 16);
  return v == null ? muted : Color(0xFF000000 | v);
}

/// Ріст спільноти (група 15C), як на сайті: ролі при вступі, партнери з анонсами,
/// статистика з порадами й перенесення сервера Discord для керівників.
class CommunityGrowthScreen extends StatefulWidget {
  const CommunityGrowthScreen({required this.slug, super.key});
  final String slug;

  @override
  State<CommunityGrowthScreen> createState() => _CommunityGrowthScreenState();
}

class _CommunityGrowthScreenState extends SafeState<CommunityGrowthScreen> {
  Map<String, dynamic>? roles;
  Map<String, dynamic>? partners;
  Map<String, dynamic>? insights;
  Object? error;
  bool busy = false;
  Set<int> pick = {};
  bool editing = false;
  final roleName = TextEditingController();
  final partner = TextEditingController();

  Api get api => AppScope.read(context).session.api;
  String _url(String path) => Api.site('/c/${widget.slug}$path');
  bool _on(String key) => AppScope.read(context).session.pluginOn(key);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    roleName.dispose();
    partner.dispose();
    super.dispose();
  }

  Future<Map<String, dynamic>?> _try(String path) async {
    try {
      return await api.get(_url(path));
    } catch (_) {
      return null;
    }
  }

  Future<void> _load() async {
    try {
      final r = _on('community_roles') ? await api.get(_url('/roles')) : <String, dynamic>{'roles': [], 'can_manage': false};
      final manage = r['can_manage'] == true;
      final p = _on('community_partners') ? await _try('/partners') : null;
      final i = manage && _on('community_insights') ? await _try('/insights') : null;
      if (!mounted) return;
      setState(() {
        roles = r;
        partners = p;
        insights = i;
        error = null;
        pick = {for (final role in maps(r['roles'])) if (role['mine'] == true) intOf(role['id'])};
      });
    } catch (e) {
      if (mounted && roles == null) setState(() => error = e);
    }
  }

  Future<void> _act(Future<Map<String, dynamic>> Function() call) async {
    setState(() => busy = true);
    try {
      final r = await call();
      final message = text(r['message']);
      if (mounted && message != null) toast(context, message, kind: ToastKind.success);
      await _load();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _saveRoles(List<int> ids) async {
    await _act(() => api.put(_url('/roles/mine'), {'role_ids': ids}));
    if (mounted) setState(() => editing = false);
  }

  Widget _chip(Map<String, dynamic> role, {required bool active, VoidCallback? onTap}) => FilterChip(
        selected: active,
        onSelected: onTap == null ? null : (_) => onTap(),
        avatar: CircleAvatar(radius: 5, backgroundColor: _hex(text(role['color']))),
        label: Text(text(role['name']) ?? ''),
      );

  List<String> _rights(Map<String, dynamic> role) => [for (final k in (role['permissions'] as List? ?? const [])) '$k'];

  /// Права ролі: керівник вмикає лише ті, що має сам (`grantable`).
  Future<void> _editRights(Map<String, dynamic> role) async {
    final catalog = maps(roles?['permissions']);
    final on = _rights(role).toSet();
    var mentionable = role['mentionable'] == true;
    final save = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (context) => ArcticGlassSheetSurface(child: StatefulBuilder(
        builder: (context, setSheet) => SafeArea(
          child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(8, 0, 8, 16), children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Text(tr('Права ролі «{name}»', {'name': text(role['name']) ?? ''}), style: Theme.of(context).textTheme.titleMedium),
            ),
            CheckboxListTile(
              value: mentionable,
              title: Text(tr('Усі учасники можуть згадувати @роль')),
              onChanged: (v) => setSheet(() => mentionable = v == true),
            ),
            for (final p in catalog)
              CheckboxListTile(
                value: on.contains(p['key']),
                title: Text(tr(text(p['label']) ?? '')),
                onChanged: p['grantable'] == true ? (v) => setSheet(() => v == true ? on.add('${p['key']}') : on.remove(p['key'])) : null,
              ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Text(tr('Роль із правами видає лише керівник.'), style: Theme.of(context).textTheme.bodySmall),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: PrimaryButton(label: tr('Зберегти'), onPressed: () => Navigator.pop(context, true)),
            ),
          ]),
        ),
      )),
    );
    if (save == true) await _act(() => api.put(_url('/roles/${role['id']}'), {'permissions': on.toList(), 'mentionable': mentionable}));
  }

  Widget _roles() {
    final r = roles!;
    final all = maps(r['roles']);
    final manage = r['can_manage'] == true;
    final self = all.where((x) => x['self_assign'] == true).toList();
    final onboarding = r['onboarding'] == true;
    final picking = onboarding || editing;
    if (all.isEmpty && !manage) return const SizedBox.shrink();
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Ролі'), icon: LucideIcons.tags),
        if (onboarding) ...[
          Text(tr('Ласкаво просимо! Оберіть свої ролі'), style: body(15, weight: FontWeight.w600)),
          Text(tr('Так інші швидше знайдуть вас, а ви — своїх.'), style: body(13, color: soft)),
          const SizedBox(height: 10),
        ],
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final role in picking ? self : all.where((x) => x['mine'] == true || manage))
            _chip(role,
                active: picking ? pick.contains(intOf(role['id'])) : role['mine'] == true,
                onTap: picking
                    ? () => setState(() {
                          final id = intOf(role['id']);
                          pick.contains(id) ? pick.remove(id) : pick.add(id);
                        })
                    : null),
        ]),
        if (onboarding && maps(r['channels']).isNotEmpty) ...[
          const SizedBox(height: 10),
          Text(tr('Почніть із каналів'), style: body(13, color: soft)),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final c in maps(r['channels']).take(6))
              ActionChip(
                label: Text('${c['type'] == 'voice' ? '🔊' : '#'} ${text(c['name']) ?? ''}'),
                onPressed: () => context.push('/communities/${widget.slug}/channels'),
              ),
          ]),
        ],
        const SizedBox(height: 10),
        if (picking)
          Row(children: [
            PrimaryButton(label: tr('Зберегти'), compact: true, busy: busy, onPressed: () => _saveRoles(pick.toList())),
            if (onboarding) ...[const SizedBox(width: 8), GhostButton(label: tr('Пізніше'), compact: true, onPressed: busy ? null : () => _saveRoles([]))],
          ])
        else if (self.isNotEmpty)
          GhostButton(label: tr('Змінити свої ролі'), compact: true, onPressed: () => setState(() => editing = true)),
        if (manage) ...[
          const Divider(height: 24),
          for (final role in all)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: CircleAvatar(radius: 6, backgroundColor: _hex(text(role['color']))),
              title: Text(text(role['name']) ?? ''),
              subtitle: Text(
                '${role['members']} · ${role['self_assign'] == true ? tr('на вибір') : tr('видає керівник')}'
                '${_rights(role).isNotEmpty ? ' · ${tr('прав')}: ${_rights(role).length}' : ''}',
              ),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                IconButton(
                  tooltip: tr('Права ролі'),
                  icon: const Icon(LucideIcons.keyRound, size: 18),
                  onPressed: busy ? null : () => _editRights(role),
                ),
                IconButton(
                  tooltip: tr('Видалити роль'),
                  icon: const Icon(LucideIcons.trash2, size: 18),
                  onPressed: busy ? null : () => _act(() => api.delete(_url('/roles/${role['id']}'))),
                ),
              ]),
            ),
          Row(children: [
            Expanded(child: GcField(controller: roleName, label: tr('Нова роль'), dense: true)),
            const SizedBox(width: 8),
            PrimaryButton(
              label: tr('Додати'),
              compact: true,
              onPressed: busy
                  ? null
                  : () async {
                      final name = roleName.text.trim();
                      if (name.length < 2) return;
                      await _act(() => api.post(_url('/roles'), {'name': name, 'self_assign': true}));
                      roleName.clear();
                    },
            ),
          ]),
        ],
      ]),
    );
  }

  Widget _insights() {
    final n = mapOf(insights!['numbers']);
    final joins = maps(insights!['joins']);
    final top = joins.fold<int>(1, (m, j) => intOf(j['count']) > m ? intOf(j['count']) : m);
    final cells = [
      ('members', tr('Учасників')),
      ('new_7d', tr('Нових за тиждень')),
      ('active_7d', tr('Заходили за тиждень')),
      ('messages_7d', tr('Повідомлень за тиждень')),
      ('posts_30d', tr('Записів за місяць')),
      ('upcoming_events', tr('Майбутніх подій')),
    ];
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Статистика спільноти'), icon: LucideIcons.chartColumn),
        GridView.count(
          crossAxisCount: 3,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: 1.25,
          children: [
            for (final (key, label) in cells)
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${intOf(n[key])}', style: display(18)),
                  Text(label, style: body(11, color: soft), maxLines: 2),
                ]),
              ),
          ],
        ),
        const SizedBox(height: 12),
        Text(tr('Вступили за 14 днів'), style: body(12, color: soft)),
        const SizedBox(height: 6),
        SizedBox(
          height: 48,
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            for (final j in joins)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 1.5),
                  child: Container(
                    height: 4 + 44 * intOf(j['count']) / top,
                    decoration: BoxDecoration(color: accent.withValues(alpha: intOf(j['count']) > 0 ? 1 : 0.25), borderRadius: const BorderRadius.vertical(top: Radius.circular(3))),
                  ),
                ),
              ),
          ]),
        ),
        for (final tip in maps(insights!['tips']))
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: const Icon(LucideIcons.lightbulb, color: Colors.amber, size: 18),
            title: Text(text(tip['text']) ?? ''),
          ),
      ]),
    );
  }

  Widget _partners() {
    final p = partners!;
    final manage = p['can_manage'] == true;
    if (maps(p['partners']).isEmpty && !manage) return const SizedBox.shrink();
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Партнери'), icon: LucideIcons.handshake),
        for (final x in maps(p['incoming']))
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('${tr('Пропонує партнерство:')} ${mapOf(x['community'])['name']}'),
            trailing: Wrap(children: [
              TextButton(onPressed: busy ? null : () => _act(() => api.post(_url('/partners/${x['id']}/accept'), {})), child: Text(tr('Прийняти'))),
              TextButton(onPressed: busy ? null : () => _act(() => api.delete(_url('/partners/${x['id']}'))), child: Text(tr('Відхилити'))),
            ]),
          ),
        for (final x in maps(p['partners']))
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Avatar(name: text(mapOf(x['community'])['name']) ?? '', url: text(mapOf(x['community'])['avatar_url']), size: 36),
            title: Text(text(mapOf(x['community'])['name']) ?? ''),
            onTap: () => context.push('/communities/${mapOf(x['community'])['slug']}'),
            trailing: manage
                ? IconButton(tooltip: tr('Розірвати партнерство'), icon: const Icon(LucideIcons.trash2, size: 18), onPressed: busy ? null : () => _act(() => api.delete(_url('/partners/${x['id']}'))))
                : null,
          ),
        for (final x in maps(p['outgoing'])) Text('${tr('Чекаємо відповіді:')} ${mapOf(x['community'])['name']}', style: body(13, color: soft)),
        if (maps(p['events']).isNotEmpty) ...[
          const SizedBox(height: 8),
          Text(tr('Анонси партнерів'), style: body(12, color: soft)),
          for (final e in maps(p['events']))
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: Icon(LucideIcons.calendarDays, color: accent, size: 18),
              title: Text(text(e['title']) ?? ''),
              subtitle: Text('${mapOf(e['community'])['name']} · ${MaterialLocalizations.of(context).formatShortDate(DateTime.parse(text(e['starts_at'])!).toLocal())}'),
              onTap: () => context.push('/communities/${mapOf(e['community'])['slug']}/calendar'),
            ),
        ],
        if (manage) ...[
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: GcField(controller: partner, label: tr('Посилання чи адреса спільноти'), keyboard: TextInputType.url, dense: true)),
            const SizedBox(width: 8),
            PrimaryButton(
              label: tr('Запросити'),
              compact: true,
              onPressed: busy
                  ? null
                  : () async {
                      if (partner.text.trim().isEmpty) return;
                      await _act(() => api.post(_url('/partners'), {'slug': partner.text.trim()}));
                      partner.clear();
                    },
            ),
          ]),
        ],
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (roles == null) {
      return error != null
          ? ScreenScroll(onRefresh: _load, children: [EmptyState(icon: LucideIcons.lock, title: tr('Доступно учасникам спільноти'), text: '$error')])
          : const ScreenSkeleton(id: 'community_growth', like: SkeletonLike.settings);
    }
    return ScreenScroll(onRefresh: _load, children: [
      PageTitle(tr('Ролі й партнери'), subtitle: tr('Оберіть свої ролі, дивіться анонси дружніх спільнот.')),
      _roles(),
      if (insights != null) ...[const SizedBox(height: 12), _insights()],
      if (partners != null) ...[const SizedBox(height: 12), _partners()],
    ]);
  }
}

/// Сезон запрошень: які спільноти цього місяця привели найбільше активних людей.
class CommunitySeasonScreen extends StatelessWidget {
  const CommunitySeasonScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'community_season', like: SkeletonLike.table,
      load: () => api.get(Api.site('/community-season')),
      builder: (data, reload) {
        Widget row(Map<String, dynamic> x) {
          final c = mapOf(x['community']);
          return ListTile(
            contentPadding: EdgeInsets.zero,
            leading: SizedBox(width: 28, child: Text('${x['rank']}', style: display(16), textAlign: TextAlign.center)),
            title: Text(text(c['name']) ?? ''),
            trailing: Text('+${x['count']}', style: body(14, color: green, weight: FontWeight.w600)),
            onTap: () => context.push('/communities/${c['slug']}'),
          );
        }

        final board = maps(data['board']);
        final winners = maps(data['winners']);
        return ScreenScroll(onRefresh: reload, children: [
          PageTitle(tr('Сезон запрошень'), subtitle: tr('Яка спільнота за місяць привела найбільше активних людей. Топ-3 отримують бейдж і місце в огляді.')),
          if (winners.isNotEmpty)
            Glass(padding: const EdgeInsets.all(14), child: Column(children: [CardTitle(tr('Призери минулого місяця'), icon: LucideIcons.trophy), for (final x in winners) row(x)])),
          const SizedBox(height: 12),
          Glass(
            padding: const EdgeInsets.all(14),
            child: Column(children: [
              CardTitle(tr('Цей місяць'), icon: LucideIcons.trendingUp),
              if (board.isEmpty) EmptyState(icon: LucideIcons.users, title: tr('Поки порожньо'), text: tr('Запрошуйте друзів — активні новачки потрапляють у таблицю.')),
              for (final x in board) row(x),
            ]),
          ),
        ]);
      },
    );
  }
}
