import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'admin.dart';
import 'api.dart';
import 'i18n.dart';
import 'shell.dart' show appPathFor;
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'widgets.dart';

/// Скільки годин мовчання: ті самі терміни, що й на сайті.
String _hours(int h) => h < 24 ? tr('{n} год', {'n': h}) : tr('{n} дн.', {'n': h ~/ 24});

/// Модерація: скарги на повідомлення й людей, оскарження, фото, новачки, відгуки.
class AdminModerationScreen extends StatefulWidget {
  const AdminModerationScreen({this.tab, super.key});
  final String? tab;

  @override
  State<AdminModerationScreen> createState() => _AdminModerationScreenState();
}

class _AdminModerationScreenState extends SafeState<AdminModerationScreen> {
  late String tab = widget.tab ?? 'people';

  Api get api => AppScope.read(context).session.api;

  Future<void> _act(String path, Map<String, dynamic> data, Future<void> Function() reload) async {
    if (await attempt(context, () => api.post(Api.site('/admin/moderation/$path'), data))) await reload();
  }

  Future<int?> _pickHours(List<int> hours) => showGcSheet<int>(
    context,
    title: tr('На скільки заборонити писати?'),
    builder: (sheet) => SheetActions(children: [
      for (final h in hours) SheetAction(icon: LucideIcons.micOff, label: _hours(h), onTap: () => Navigator.pop(sheet, h)),
    ]),
  );

  /// Рішення за скаргою: вибір дії, термін чи причина — і один запит.
  Future<void> _decide({
    required String path,
    required String name,
    required List<(String, IconData, String, bool)> actions,
    required List<int> hours,
    required Future<void> Function() reload,
    Map<String, dynamic> extra = const {},
  }) async {
    final action = await showGcSheet<String>(
      context,
      title: tr('Рішення'),
      subtitle: name,
      builder: (sheet) => SheetActions(children: [
        for (final (id, icon, label, danger) in actions)
          SheetAction(icon: icon, label: label, color: danger ? dangerSoft : null, onTap: () => Navigator.pop(sheet, id)),
      ]),
    );
    if (action == null || !mounted) return;
    int? h;
    if (action == 'mute') {
      h = await _pickHours(hours);
      if (h == null || !mounted) return;
    }
    String? reason;
    if (action != 'dismiss') {
      reason = await askReason(context, actions.firstWhere((a) => a.$1 == action).$3);
      if (reason == null || !mounted) return;
    }
    await _act(path, {'action': action, 'hours': ?h, if (reason != null && reason.isNotEmpty) 'reason': reason, ...extra}, reload);
  }

  @override
  Widget build(BuildContext context) => Remote(id: 'admin_moderation', like: SkeletonLike.rows,
    load: () => api.get(Api.site('/admin/moderation')),
    builder: (d, reload) {
      final lists = {
        'people': maps(d['people']),
        'reports': maps(d['reports']),
        'appeals': maps(d['appeals']),
        'images': maps(d['images']),
        'newcomers': maps(d['newcomers']),
        'muted': maps(d['muted']),
        'feedback': maps(d['feedback']),
      };
      final labels = {
        'people': tr('Люди й записи'),
        'reports': tr('Повідомлення'),
        'appeals': tr('Оскарження'),
        'images': tr('Фото'),
        'newcomers': tr('Новачки'),
        'muted': tr('Без права писати'),
        'feedback': tr('Відгуки'),
      };
      final hours = d['mute_hours'] is List ? (d['mute_hours'] as List).map(intOf).toList() : const [1, 24, 168];
      final open = lists[tab] == null ? 'people' : tab;
      final items = lists[open]!;
      return ScreenScroll(
        onRefresh: reload,
        children: [
          PageTitle(tr('Модерація'), back: true),
          Segmented(
            scroll: true,
            options: [for (final id in lists.keys) SegmentOption(id, labels[id]!, count: lists[id]!.isEmpty ? null : lists[id]!.length)],
            selected: open,
            onSelect: (v) => setState(() => tab = v),
          ),
          const SizedBox(height: 12),
          if (items.isEmpty) EmptyState(icon: LucideIcons.circleCheck, title: tr('Черга порожня'), text: tr('Нових справ немає')),
          for (final item in items) ...[
            switch (open) {
              'people' => _person(item, hours, reload),
              'reports' => _report(item, hours, reload),
              'appeals' => _appeal(item, reload),
              'images' => _image(item, reload),
              'newcomers' => _newcomer(item, reload),
              'muted' => _muted(item, reload),
              _ => _feedback(item, reload),
            },
            const SizedBox(height: 10),
          ],
        ],
      );
    },
  );

  Widget _card(List<Widget> children) => Glass(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children));

  List<String> _strings(dynamic v) => v is List ? v.map((e) => '$e').where((e) => e.trim().isNotEmpty).toList() : const [];

  /// Спільна частина скарги: терміновість, причини, хто й що написав, думка ШІ.
  List<Widget> _why(Map<String, dynamic> r) {
    final ai = mapOf(r['ai']);
    final who = _strings(r['reporters']);
    return [
      const SizedBox(height: 10),
      Wrap(spacing: 6, runSpacing: 6, children: [
        if (r['urgent'] == true) Pill(label: tr('Безпека дітей'), icon: LucideIcons.siren, color: dangerSoft),
        for (final reason in _strings(r['reasons'])) Pill(label: tr(reason)),
        if (intOf(r['count']) > 1) Pill(label: tr('Скарг: {n}', {'n': intOf(r['count'])}), icon: LucideIcons.flag),
        if (r['trusted'] == true) Pill(label: tr('Довірений скаржник'), icon: LucideIcons.badgeCheck),
        if (intOf(r['strikes']) > 0) Pill(label: tr('Страйків: {n}', {'n': intOf(r['strikes'])}), icon: LucideIcons.triangleAlert),
      ]),
      for (final c in _strings(r['comments']).take(3)) ...[const SizedBox(height: 8), Text('«$c»', style: body(13.5))],
      if (text(ai['summary']) ?? text(ai['reason']) case final note?) ...[
        const SizedBox(height: 8),
        Text(tr('Думка ШІ: {text}', {'text': note}), style: body(13, color: muted)),
      ],
      const SizedBox(height: 8),
      Text([if (who.isNotEmpty) tr('Від: {names}', {'names': who.take(3).join(', ')}), ago(r['created_at'])].join(' · '), style: body(12.5, color: muted)),
      const SizedBox(height: 12),
    ];
  }

  Widget _person(Map<String, dynamic> r, List<int> hours, Future<void> Function() reload) {
    final user = mapOf(r['user']);
    final things = maps(r['items']);
    return _card([
      UserTile(user: user, size: 42),
      for (final t in things) ...[
        const SizedBox(height: 8),
        InkWell(
          onTap: text(t['url']) == null ? null : () => context.push(appPathFor(text(t['url']))),
          borderRadius: BorderRadius.circular(12),
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
            child: Text([tr(text(t['label']) ?? ''), ?text(t['excerpt'])].join(': '), style: body(13.5)),
          ),
        ),
      ],
      ..._why(r),
      PrimaryButton(
        label: tr('Вирішити'),
        icon: LucideIcons.gavel,
        compact: true,
        onPressed: () => _decide(
          path: 'people/${r['user_id']}',
          name: text(user['name']) ?? '',
          hours: hours,
          reload: reload,
          extra: const {'pending': true},
          actions: [
            ('dismiss', LucideIcons.check, tr('Порушення немає'), false),
            ('strike', LucideIcons.triangleAlert, tr('Дати страйк'), false),
            ('mute', LucideIcons.micOff, tr('Заборонити писати'), false),
            if (things.any((t) => t['removable'] == true)) ('remove', LucideIcons.trash2, tr('Видалити вміст'), true),
            ('ban', LucideIcons.ban, tr('Заблокувати'), true),
          ],
        ),
      ),
    ]);
  }

  Widget _report(Map<String, dynamic> r, List<int> hours, Future<void> Function() reload) {
    final m = mapOf(r['message']);
    final author = mapOf(m['author']);
    return _card([
      if (author.isNotEmpty) UserTile(user: author, subtitle: text(m['chat']) == null ? null : tr(text(m['chat'])!), size: 42),
      const SizedBox(height: 8),
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
        child: Text(m.isEmpty ? tr('Повідомлення вже немає') : text(m['body']) ?? tr('Вкладення без тексту'), style: body(14.5)),
      ),
      ..._why(r),
      PrimaryButton(
        label: tr('Вирішити'),
        icon: LucideIcons.gavel,
        compact: true,
        onPressed: () => _decide(
          path: 'reports/${r['id']}',
          name: text(author['name']) ?? '',
          hours: hours,
          reload: reload,
          actions: [
            ('dismiss', LucideIcons.check, tr('Порушення немає'), false),
            ('mute', LucideIcons.micOff, tr('Видалити й заборонити писати'), false),
            ('delete', LucideIcons.trash2, tr('Видалити повідомлення'), true),
          ],
        ),
      ),
    ]);
  }

  Widget _appeal(Map<String, dynamic> a, Future<void> Function() reload) {
    Future<void> answer(bool accept) async {
      final reply = await askText(context, accept ? tr('Прийняти оскарження?') : tr('Відхилити оскарження?'), hint: tr('Відповідь людині (необов’язково)'), action: accept ? 'Прийняти' : 'Відхилити', maxLines: 4);
      if (reply == null || !mounted) return;
      await _act('appeals/${a['id']}', {'accept': accept, if (reply.trim().isNotEmpty) 'reply': reply.trim()}, reload);
    }

    return _card([
      UserTile(user: mapOf(a['user']), subtitle: tr(text(a['kind']) ?? ''), size: 42),
      const SizedBox(height: 8),
      Text(text(a['body']) ?? '', style: body(14.5)),
      const SizedBox(height: 8),
      Wrap(spacing: 6, runSpacing: 6, children: [
        if (a['overdue'] == true) Pill(label: tr('Строк відповіді минув'), icon: LucideIcons.clockAlert, color: dangerSoft),
        if (a['banned'] == true) Pill(label: tr('Заблоковано'), icon: LucideIcons.ban),
        if (intOf(a['strikes']) > 0) Pill(label: tr('Страйків: {n}', {'n': intOf(a['strikes'])})),
      ]),
      if (text(a['ban_reason']) case final reason?) ...[const SizedBox(height: 6), Text(tr('Причина блокування: {text}', {'text': reason}), style: body(13, color: muted))],
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: GhostButton(label: tr('Відхилити'), compact: true, onPressed: () => answer(false))),
        const SizedBox(width: 10),
        Expanded(child: PrimaryButton(label: tr('Прийняти'), compact: true, onPressed: () => answer(true))),
      ]),
    ]);
  }

  Widget _image(Map<String, dynamic> i, Future<void> Function() reload) => _card([
    UserTile(user: mapOf(i['user']), subtitle: tr('Збіг: {n}%', {'n': ((num.tryParse('${i['score']}') ?? 0) * 100).round()}), size: 42),
    const SizedBox(height: 10),
    _Blurred(url: absolute(i['url'])),
    const SizedBox(height: 12),
    Row(children: [
      Expanded(child: GhostButton(label: tr('Залишити'), icon: LucideIcons.check, compact: true, onPressed: () => _act('images/${i['id']}', {'action': 'keep'}, reload))),
      const SizedBox(width: 10),
      Expanded(
        child: GhostButton(
          label: tr('Видалити'),
          icon: LucideIcons.trash2,
          color: dangerSoft,
          compact: true,
          onPressed: () async {
            if (await confirm(context, tr('Видалити фото?'), action: 'Видалити', danger: true)) await _act('images/${i['id']}', {'action': 'remove'}, reload);
          },
        ),
      ),
    ]),
  ]);

  Widget _newcomer(Map<String, dynamic> u, Future<void> Function() reload) => _card([
    UserTile(user: u, subtitle: '${ago(u['created_at'])} · ${tr('Записів: {n}', {'n': intOf(u['posts'])})}', size: 42),
    if (_strings(u['signals']).isNotEmpty) ...[
      const SizedBox(height: 10),
      Wrap(spacing: 6, runSpacing: 6, children: [for (final s in _strings(u['signals'])) Pill(label: tr(s))]),
    ],
    const SizedBox(height: 12),
    GhostButton(label: tr('Переглянуто'), icon: LucideIcons.check, compact: true, onPressed: () => _act('users/${u['id']}/reviewed', const {}, reload)),
  ]);

  Widget _muted(Map<String, dynamic> u, Future<void> Function() reload) => _card([
    UserTile(user: u, subtitle: tr('До {when}', {'when': '${shortStamp(u['muted_until'])} ${clock(u['muted_until'])}'}), size: 42),
    if (text(u['mute_reason']) case final reason?) ...[const SizedBox(height: 8), Text(reason, style: body(13.5, color: muted))],
    const SizedBox(height: 12),
    GhostButton(label: tr('Дозволити писати'), icon: LucideIcons.mic, compact: true, onPressed: () => _act('users/${u['id']}/unmute', const {}, reload)),
  ]);

  Widget _feedback(Map<String, dynamic> f, Future<void> Function() reload) => _card([
    if (mapOf(f['user']).isNotEmpty) UserTile(user: mapOf(f['user']), subtitle: '${tr(text(f['kind']) ?? '')} · ${ago(f['created_at'])}', size: 42),
    const SizedBox(height: 8),
    Text(text(f['body']) ?? '', style: body(14.5)),
    if (text(f['url']) case final url?) ...[const SizedBox(height: 6), Text(url, style: body(12.5, color: muted))],
    const SizedBox(height: 12),
    GhostButton(label: tr('Прочитано'), icon: LucideIcons.check, compact: true, onPressed: () => _act('feedback/${f['id']}', const {}, reload)),
  ]);
}

/// Підозріле фото не показується одразу: спершу заслінка, далі — за бажанням модератора.
class _Blurred extends StatefulWidget {
  const _Blurred({required this.url});
  final String? url;

  @override
  State<_Blurred> createState() => _BlurredState();
}

class _BlurredState extends SafeState<_Blurred> {
  bool shown = false;

  @override
  Widget build(BuildContext context) => shown
      ? ClipRRect(borderRadius: BorderRadius.circular(14), child: NetImage(widget.url, height: 240, radius: 14))
      : InkWell(
          onTap: () => setState(() => shown = true),
          borderRadius: BorderRadius.circular(14),
          child: Container(
            height: 96,
            decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(14)),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(LucideIcons.eyeOff, size: 20, color: muted),
              const SizedBox(width: 10),
              Text(tr('Показати фото'), style: body(14, weight: FontWeight.w600)),
            ]),
          ),
        );
}
