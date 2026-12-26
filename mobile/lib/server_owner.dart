import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'server_community.dart';
import 'server_partner.dart';
import 'server_schedule.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';

/// Кабінет власника сервера: огляд, заявки у вайтлист, квести, спільнота (баги, петиції, хроніка).
class ServerManageScreen extends StatefulWidget {
  const ServerManageScreen({required this.slug, this.tab, super.key});
  final String slug;
  final String? tab;

  @override
  State<ServerManageScreen> createState() => _ServerManageScreenState();
}

class _ServerManageScreenState extends SafeState<ServerManageScreen> {
  late String tab = widget.tab ?? 'overview';

  String get _base => '/servers/${widget.slug}';

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'server_manage', like: SkeletonLike.stats,
      load: () => api.get(Api.site('$_base/manage')),
      builder: (data, reload) {
        final server = mapOf(data['server']);
        final whitelist = data['whitelist'] is Map ? mapOf(data['whitelist']) : null;
        final quests = data['quests'] is List ? maps(data['quests']) : null;
        final tabs = [
          SegmentOption('overview', tr('Огляд'), icon: LucideIcons.chartColumn),
          if (whitelist != null) SegmentOption('whitelist', tr('Заявки'), icon: LucideIcons.clipboardCheck, count: (whitelist['pending'] as num?)?.toInt()),
          if (quests != null) SegmentOption('quests', tr('Квести'), icon: LucideIcons.target),
          if (data['schedule'] is Map) SegmentOption('schedule', tr('Розклад'), icon: LucideIcons.calendarClock),
          SegmentOption('community', tr('Спільнота'), icon: LucideIcons.users),
          if (data['partnership'] is Map) SegmentOption('partnership', tr('Партнерство'), icon: LucideIcons.handshake),
        ];
        final active = tabs.any((t) => t.id == tab) ? tab : 'overview';

        Future<bool> post(String path, Map<String, dynamic> body, String success) async {
          final ok = await attempt(context, () => api.post(Api.site('$_base$path'), body), success: success);
          if (ok) await reload();
          return ok;
        }

        return ScreenScroll(onRefresh: reload, children: [
          Row(children: [
            RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go(_base)),
            const SizedBox(width: 8),
            Expanded(child: Text(tr('Кабінет: {name}', {'name': '${server['name']}'}), style: display(18), maxLines: 1, overflow: TextOverflow.ellipsis)),
          ]),
          const SizedBox(height: 10),
          Segmented(options: tabs, selected: active, onSelect: (v) => setState(() => tab = v)),
          const SizedBox(height: 10),
          if (active == 'overview') ..._overview(data, whitelist, quests),
          if (active == 'whitelist' && whitelist != null) ..._whitelist(whitelist, post),
          if (active == 'quests' && quests != null) ..._quests(quests, mapOf(data['kinds']), post),
          if (active == 'partnership') PartnershipPanel(slug: widget.slug, data: mapOf(data['partnership']), reload: reload),
          if (active == 'schedule') ServerSchedulePanel(slug: widget.slug, data: mapOf(data['schedule'])),
          if (active == 'community') ServerCommunityPanel(slug: widget.slug),
        ]);
      },
    );
  }

  List<Widget> _overview(Map<String, dynamic> data, Map<String, dynamic>? whitelist, List<Map<String, dynamic>>? quests) {
    final hub = mapOf(data['hub']);
    final analytics = mapOf(data['analytics']);
    final totals = mapOf(analytics['totals']);
    final days = maps(analytics['days']);
    final maxViews = days.fold<num>(1, (m, d) => ((d['views'] as num?) ?? 0) > m ? (d['views'] as num) : m);
    final counters = [
      (tr('Нові баги'), mapOf(mapOf(hub['bugs'])['counts'])['new'] ?? 0, 'community'),
      (tr('Відкриті петиції'), maps(mapOf(hub['petitions'])['items']).where((p) => p['status'] == 'open').length, 'community'),
      (tr('Хроніка на перевірку'), maps(mapOf(hub['chronicle'])['items']).where((c) => c['status'] == 'pending').length, 'community'),
      (tr('Заявки у вайтлист'), whitelist?['pending'] ?? 0, 'whitelist'),
      (tr('Нагороди до видачі'), (quests ?? []).fold<num>(0, (s, q) => s + ((q['unrewarded'] as num?) ?? 0)), 'quests'),
    ];
    return [
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final c in counters)
          InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () => setState(() => tab = c.$3),
            child: SizedBox(
              width: 104,
              child: Glass(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${c.$2}', style: display(20)),
                  Text(c.$1, style: body(11.5, color: muted), maxLines: 2),
                ]),
              ),
            ),
          ),
      ]),
      const SizedBox(height: 10),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr('Перегляди за 30 днів'), style: body(14, weight: FontWeight.w700)),
          Text(
            tr('{n} переглядів · попередні 30 днів: {p}', {'n': '${totals['views'] ?? 0}', 'p': '${analytics['previous_views'] ?? 0}'}),
            style: body(12, color: muted),
          ),
          Text(tr('Голосів: {v} · Грають: {g} · Сімей: {f}', {'v': '${totals['votes'] ?? 0}', 'g': '${totals['playing'] ?? 0}', 'f': '${totals['families'] ?? 0}'}), style: body(12, color: muted)),
          const SizedBox(height: 8),
          SizedBox(
            height: 90,
            child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              for (final d in days)
                Expanded(
                  child: Container(
                    height: (((d['views'] as num?) ?? 0) / maxViews) * 86 + 2,
                    margin: const EdgeInsets.symmetric(horizontal: 0.5),
                    decoration: BoxDecoration(color: primary.withValues(alpha: 0.7), borderRadius: const BorderRadius.vertical(top: Radius.circular(3))),
                  ),
                ),
            ]),
          ),
        ]),
      ),
    ];
  }

  List<Widget> _whitelist(Map<String, dynamic> d, Future<bool> Function(String, Map<String, dynamic>, String) post) {
    final questions = (d['questions'] as List? ?? const []).map((q) => '$q').toList();
    return [
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text(tr('Анкета вайтлисту'), style: body(14, weight: FontWeight.w700))),
            ControlLabel(tr('Анкета вайтлисту'), child: Switch(value: d['open'] == true, onChanged: (v) => post('/whitelist/settings', {'open': v, 'questions': questions}, v ? tr('Заявки відкрито.') : tr('Заявки закрито.')))),
          ]),
          for (var i = 0; i < questions.length; i++) Text('${i + 1}. ${questions[i]}', style: body(12.5, color: soft)),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: () async {
                final ctrl = TextEditingController(text: questions.join('\n'));
                final ok = await showGcSheet<bool>(
                  context,
                  form: true,
                  title: tr('Питання анкети'),
                  builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    GcField(controller: ctrl, label: tr('Кожне питання — з нового рядка (до 10)'), maxLines: 10, minLines: 4),
                    const SizedBox(height: 10),
                    PrimaryButton(label: tr('Зберегти'), onPressed: () => Navigator.pop(sheet, true)),
                  ]),
                );
                if (ok == true) {
                  final list = ctrl.text.split('\n').map((l) => l.trim()).where((l) => l.isNotEmpty).take(10).toList();
                  await post('/whitelist/settings', {'open': d['open'] == true && list.isNotEmpty, 'questions': list}, tr('Анкету збережено.'));
                }
              },
              child: Text(tr('Змінити питання')),
            ),
          ),
        ]),
      ),
      if (maps(d['apps']).isEmpty) QuietEmpty(icon: LucideIcons.clipboardCheck, text: tr('Заявок поки немає.')),
      for (final a in maps(d['apps']))
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(text(a['character_name']) ?? '', style: body(14, weight: FontWeight.w700)),
              Text('${mapOf(a['user'])['name']} · GC ${mapOf(a['user'])['id']}', style: body(11.5, color: muted)),
              for (final qa in maps(a['answers'])) ...[
                const SizedBox(height: 4),
                Text(text(qa['q']) ?? '', style: body(11.5, color: muted)),
                Text(text(qa['a']) ?? '', style: body(13, color: soft)),
              ],
              if (a['status'] == 'pending')
                Row(children: [
                  TextButton(onPressed: () => post('/whitelist/${a['id']}/decide', {'approve': true}, tr('Заявку схвалено.')), child: Text(tr('Схвалити'))),
                  TextButton(onPressed: () => post('/whitelist/${a['id']}/decide', {'approve': false}, tr('Заявку відхилено.')), child: Text(tr('Відхилити'))),
                ])
              else
                Text(a['status'] == 'approved' ? tr('Схвалено') : tr('Відхилено'), style: body(12.5, weight: FontWeight.w700, color: a['status'] == 'approved' ? green : danger)),
            ]),
          ),
        ),
    ];
  }

  List<Widget> _quests(List<Map<String, dynamic>> quests, Map<String, dynamic> kinds, Future<bool> Function(String, Map<String, dynamic>, String) post) {
    Future<void> create() async {
      var kind = 'streak';
      final title = TextEditingController();
      final desc = TextEditingController();
      final target = TextEditingController(text: '3');
      final code = TextEditingController();
      final xp = TextEditingController(text: '20');
      final reward = TextEditingController();
      Future<bool> send() async {
        if (!filled(context, {tr('Назва'): title})) return false;
        return post('/quests', {
          'title': title.text.trim(),
          'description': desc.text.trim(),
          'kind': kind,
          'target': int.tryParse(target.text) ?? 1,
          if (kind == 'code') 'code': code.text.trim(),
          'xp': int.tryParse(xp.text) ?? 20,
          'reward': reward.text.trim(),
        }, tr('Квест додано.'));
      }

      await showGcSheet<bool>(
        context,
        form: true,
        title: tr('Новий квест'),
        builder: (sheet) => StatefulBuilder(
          builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Segmented(options: [for (final e in kinds.entries) SegmentOption(e.key, '${e.value}')], selected: kind, onSelect: (v) => set(() => kind = v)),
            const SizedBox(height: 8),
            GcField(controller: title, label: tr('Назва квесту')),
            const SizedBox(height: 8),
            GcField(controller: desc, label: tr('Умови й підказки'), maxLines: 3, minLines: 2),
            const SizedBox(height: 8),
            if (kind == 'code') GcField(controller: code, label: tr('Код пасхалки')) else GcField(controller: target, label: kind == 'streak' ? tr('Днів') : tr('Скільки разів'), keyboard: TextInputType.number),
            const SizedBox(height: 8),
            GcField(controller: xp, label: tr('XP за виконання (5–100)'), keyboard: TextInputType.number),
            const SizedBox(height: 8),
            GcField(controller: reward, label: tr('Нагорода в грі (необов’язково)')),
            const SizedBox(height: 10),
            SendButton(label: tr('Додати квест'), send: send),
          ]),
        ),
      );
    }

    return [
      PrimaryButton(label: tr('Новий квест'), icon: LucideIcons.plus, compact: true, onPressed: create),
      const SizedBox(height: 6),
      Text(tr('«Днів поспіль» рахується з онлайну, який шле сервер. Квести «підтверджує сервер» і нагороди — через OAuth API.'), style: body(11.5, color: muted)),
      if (quests.isEmpty) QuietEmpty(icon: LucideIcons.target, text: tr('Власник ще не додав квестів.')),
      for (final q in quests)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Opacity(
            opacity: q['active'] == true ? 1 : 0.6,
            child: Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(text(q['title']) ?? '', style: body(14, weight: FontWeight.w700)),
                Text('${kinds[q['kind']] ?? ''} · ID ${q['id']} · +${q['xp']} XP${text(q['reward']) != null ? ' · ${q['reward']}' : ''}', style: body(11.5, color: muted)),
                Text(tr('Учасників: {p} · Виконали: {d} · Нагород до видачі: {u}', {'p': '${q['players']}', 'd': '${q['done']}', 'u': '${q['unrewarded']}'}), style: body(12, color: soft)),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    onPressed: () => post('/quests/${q['id']}/toggle', {'active': q['active'] != true}, q['active'] == true ? tr('Квест вимкнено.') : tr('Квест увімкнено.')),
                    child: Text(q['active'] == true ? tr('Вимкнути') : tr('Увімкнути')),
                  ),
                ),
              ]),
            ),
          ),
        ),
    ];
  }
}
