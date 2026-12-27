import 'dart:async';
import 'package:material_ui/material_ui.dart';
import '../core/safe_state.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../decline_sheet.dart';
import '../families.dart';
import '../family_leave.dart';
import '../posts.dart';
import '../theme.dart';
import '../widgets.dart';
import '../group_features.dart';
import '../i18n.dart';
import 'tab_kit.dart';

// ───────────────────────── Учасники ─────────────────────────

class MembersTab extends StatefulWidget {
  const MembersTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  State<MembersTab> createState() => _MembersTabState();
}

class _MembersTabState extends SafeState<MembersTab> {
  final query = TextEditingController();

  FamilyContext get ctx => widget.ctx;

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  Future<void> _manage(Map<String, dynamic> member) async {
    final titles = mapOf(ctx.family['rank_titles']);
    final self = intOf(member['id']) == intOf(ctx.me['id']);
    final choice = await showGcSheet<String>(
      context,
      title: text(member['display']),
      subtitle: '${member['rank']} ${member['rank_title'] ?? ''}',
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          if (member['manageable'] == true) SheetAction(icon: LucideIcons.medal, label: tr('Змінити ранг'), onTap: () => Navigator.pop(sheet, 'rank')),
          if (member['manageable'] == true || (self && ctx.allowed('ranks.manage'))) SheetAction(icon: LucideIcons.idCard, label: tr('Обов’язки'), onTap: () => Navigator.pop(sheet, 'duties')),
          if (ctx.allowed('members.manage') && (self || member['manageable'] == true)) SheetAction(icon: LucideIcons.idCard, label: tr('RP-дані (нік і Static ID)'), onTap: () => Navigator.pop(sheet, 'identity')),
          if (ctx.allowed('audit.view') && ctx.open != null) SheetAction(icon: LucideIcons.scrollText, label: tr('Журнал дій учасника'), onTap: () => Navigator.pop(sheet, 'journal')),
          if (ctx.allowed('members.manage') && member['newbie'] is Map) SheetAction(icon: LucideIcons.graduationCap, label: tr('Наставник новачка'), onTap: () => Navigator.pop(sheet, 'mentor')),
          if (ctx.allowed('members.manage') && member['manageable'] == true && (member['probation'] is Map || member['newbie'] is Map))
            SheetAction(icon: LucideIcons.hourglass, label: tr('Випробувальний термін'), onTap: () => Navigator.pop(sheet, 'probation')),
          if (ctx.allowed('owner') && !self) SheetAction(icon: LucideIcons.crown, label: tr('Передати лідерство'), color: gold, onTap: () => Navigator.pop(sheet, 'transfer')),
          if (member['manageable'] == true) SheetAction(icon: LucideIcons.userRoundMinus, label: tr('Виключити'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'kick')),
          if (text(member['username']) != null) SheetAction(icon: LucideIcons.userRound, label: tr('Профіль GameCon'), onTap: () => Navigator.pop(sheet, 'profile')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    final path = ctx.path('members/${member['id']}');
    switch (choice) {
      case 'rank':
        final rank = await showGcSheet<int>(
          context,
          title: tr('Новий ранг'),
          builder: (sheet) => ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(12, 0, 12, 20), children: [
            for (var r = 9; r >= 1; r--)
              ListTile(
                leading: RankPill(rank: r),
                title: Text('${titles['$r'] ?? ''}', style: body(14.5, color: intOf(member['rank']) == r ? primary : ink)),
                onTap: () => Navigator.pop(sheet, r),
              ),
          ]),
        );
        if (rank != null && mounted) await ctx.act(context, () => ctx.api.patch(path, {'rank': rank}), keep: const {'tab': 'members'});
      case 'duties':
        final duties = await askText(context, tr('Обов’язки'), initial: text(member['duties']) ?? '', hint: tr('Напр. «Склад і контракти»'));
        if (duties != null && mounted) await ctx.act(context, () => ctx.api.patch(path, {'duties': duties}), keep: const {'tab': 'members'});
      case 'identity':
        final nick = await askText(context, tr('RP-нік'), initial: text(member['nickname']) ?? '', hint: tr('Ім’я_Прізвище'));
        if (nick == null || !mounted) return;
        final id = await askText(context, 'Static ID', initial: text(member['static_id']) ?? '', hint: tr('Лише цифри'));
        if (id == null || !mounted) return;
        await ctx.act(context, () => ctx.api.patch(path, {'rp_nickname': nick, 'static_id': id}), keep: const {'tab': 'members'});
      case 'journal':
        await ctx.open?.call('audit', {'member': '${member['id']}'});
      case 'mentor':
        // Наставник — досвідчений учасник (не новачок); 0 — зняти.
        final pick = await showGcSheet<int>(
          context,
          title: tr('Наставник новачка'),
          subtitle: tr('Коли новачок отримає ранг — наставник отримає бейдж.'),
          builder: (sheet) => ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(12, 0, 12, 20), children: [
            ListTile(leading: Icon(LucideIcons.userX, color: muted), title: Text(tr('Без наставника'), style: body(14.5)), onTap: () => Navigator.pop(sheet, 0)),
            for (final m in maps(ctx.data['members']))
              if (m['newbie'] == null && intOf(m['id']) != intOf(member['id']))
                ListTile(
                  leading: RankPill(rank: intOf(m['rank'])),
                  title: Text(text(m['display']) ?? '', style: body(14.5, color: intOf(member['mentor_id']) == intOf(m['id']) ? primary : ink)),
                  onTap: () => Navigator.pop(sheet, intOf(m['id'])),
                ),
          ]),
        );
        if (pick != null && mounted) await ctx.act(context, () => ctx.api.post('$path/mentor', {'mentor_id': pick == 0 ? null : pick}), keep: const {'tab': 'members'});
      case 'probation':
        final decision = await askProbation(context, member['probation'] is Map ? mapOf(member['probation']) : null);
        if (decision != null && mounted) await ctx.act(context, () => ctx.api.post('$path/probation', decision), keep: const {'tab': 'members'});
      case 'transfer':
        if (await confirm(context, tr('Запропонувати лідерство {name}?', {'name': member['display']}), text: tr('Лідер зміниться, лише коли людина погодиться.'), action: tr('Запропонувати'), danger: true) && mounted) {
          await ctx.act(context, () => ctx.api.post('$path/transfer'));
        }
      case 'kick':
        final reason = await askText(context, tr('Виключити {v}?', {'v': member['display']}), hint: tr('Причина (обов’язково)'), action: tr('Виключити'));
        if (reason != null && reason.length >= 3 && mounted) await ctx.act(context, () => ctx.api.post('$path/kick', {'reason': reason}), keep: const {'tab': 'members'});
      case 'profile':
        context.push('/u/${member['username']}');
    }
  }

  Future<void> _ranks() async {
    final titles = mapOf(ctx.family['rank_titles']);
    final permissions = mapOf(ctx.data['permissions']);
    final matrix = {for (final e in mapOf(ctx.data['matrix']).entries) e.key: {for (final r in (e.value as List? ?? const [])) intOf(r)}};
    final controllers = {for (var r = 1; r <= 10; r++) r: TextEditingController(text: '${titles['$r'] ?? ''}')};
    final editable = ctx.allowed('ranks.manage');
    Future<bool> send() async {
      return ctx.act(
        context,
        () => ctx.api.put(ctx.path('ranks'), {
          'titles': [for (var r = 1; r <= 10; r++) controllers[r]!.text.trim()],
          'matrix': {for (final e in matrix.entries) e.key: (e.value.toList()..sort())},
        }),
        keep: const {'tab': 'members'},
      );
    }

    await showGcSheet<bool>(
      context,
      title: tr('Ранги й права'),
      subtitle: tr('Ранг 10 і власник можуть усе. Позначте, які ранги мають кожне право.'),
      height: MediaQuery.sizeOf(context).height * 0.9,
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          for (var r = 10; r >= 1; r--)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(children: [
                SizedBox(width: 34, child: RankPill(rank: r)),
                const SizedBox(width: 10),
                Expanded(child: GcField(controller: controllers[r]!, label: tr('Назва рангу'), dense: true, enabled: editable)),
              ]),
            ),
          const SizedBox(height: 10),
          for (final p in permissions.entries)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${p.value}', style: body(13, weight: FontWeight.w600)),
                const SizedBox(height: 6),
                Wrap(spacing: 4, runSpacing: 4, children: [
                  for (var r = 1; r <= 9; r++)
                    SelectPill(
                      label: '$r',
                      selected: matrix[p.key]?.contains(r) == true,
                      onTap: editable ? () => set(() => (matrix[p.key] ??= {}).contains(r) ? matrix[p.key]!.remove(r) : matrix[p.key]!.add(r)) : () {},
                    ),
                ]),
              ]),
            ),
          if (editable) SendButton(label: tr('Зберегти'), send: send),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tab = text(ctx.data['tab']) ?? 'members';
    final q = query.text.trim().toLowerCase();
    final members = maps(ctx.data['members']).where((m) => q.isEmpty || '${m['display']} ${m['duties'] ?? ''}'.toLowerCase().contains(q)).toList();
    final applications = maps(ctx.data['applications']);
    final warnLimit = intOf(ctx.data['warn_limit'], 3);
    String? mentorName(dynamic id) => text(maps(ctx.data['members']).where((x) => intOf(x['id']) == intOf(id)).firstOrNull?['display']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Segmented(
        options: [
          SegmentOption('members', tr('Учасники'), count: maps(ctx.data['members']).length),
          if (ctx.allowed('members.manage')) SegmentOption('applications', tr('Заявки'), count: applications.isEmpty ? null : applications.length),
        ],
        selected: ctx.picked('tab', tab),
        onSelect: (v) => ctx.reload(extra: {'tab': v}),
      ),
      const SizedBox(height: 10),
      Swap(id: tab, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (tab == 'members') ...[
        GcField(controller: query, label: tr('Нік, ID або обов’язки'), icon: LucideIcons.search, dense: true, onChanged: (_) => setState(() {})),
        const SizedBox(height: 8),
        Align(alignment: Alignment.centerRight, child: GhostButton(label: tr('Ранги й права'), icon: LucideIcons.keyRound, compact: true, expand: false, onPressed: _ranks)),
        const SizedBox(height: 8),
        Glass(
          padding: const EdgeInsets.fromLTRB(10, 6, 6, 6),
          child: Column(children: [
            for (final m in members)
              MemberTile(
                member: m,
                subtitle: [
                  if (m['absence'] is Map) absenceLabel(mapOf(m['absence'])),
                  if (m['probation'] is Map) probationLabel(mapOf(m['probation'])),
                  if (m['newbie'] is Map) tr('Новачок · {xp}/{need} XP', {'xp': mapOf(m['newbie'])['xp'], 'need': mapOf(m['newbie'])['need_xp']}),
                  if (intOf(m['mentees']) > 0) intOf(m['mentees']) > 1 ? tr('Наставник ×{n}', {'n': m['mentees']}) : tr('Наставник'),
                  if (m['mentor_id'] != null && mentorName(m['mentor_id']) != null) tr('наставник {name}', {'name': mentorName(m['mentor_id'])}),
                  if (m['is_online'] == true) tr('онлайн') else if (text(m['last_seen_at']) != null) lastActivity(m['gender'], ago(m['last_seen_at'])),
                  if (intOf(m['warns']) > 0) '${tr('Попередження')} ${m['warns']}/$warnLimit',
                ].join(' · '),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (m['balance'] != null) Text(hryvnia(m['balance']), style: body(12.5, color: green, weight: FontWeight.w700)),
                  IconButton(tooltip: tr('Керувати учасником'), visualDensity: VisualDensity.compact, onPressed: () => _manage(m), icon: Icon(LucideIcons.slidersHorizontal, size: 18, color: muted)),
                ]),
              ),
          ]),
        ),
        if (ctx.data['deputy'] is Map) ...[
          const SizedBox(height: 8),
          DeputyCard(
            kind: 'family',
            id: intOf(ctx.family['id']),
            data: mapOf(ctx.data['deputy']),
            people: [for (final m in maps(ctx.data['members'])) if (intOf(m['id']) != intOf(ctx.me['id'])) (intOf(m['user_id']), text(m['display']) ?? '')],
            act: (call) => ctx.act(context, () => call(ctx.api), keep: const {'tab': 'members'}),
          ),
        ],
        if (ctx.data['absence'] is Map) ...[
          const SizedBox(height: 8),
          AbsenceCard(
            kind: 'family',
            id: intOf(ctx.family['id']),
            data: mapOf(ctx.data['absence']),
            act: (call) => ctx.act(context, () => call(ctx.api), keep: const {'tab': 'members'}),
          ),
        ],
        const SizedBox(height: 12),
        if (!ctx.allowed('owner'))
          GhostButton(
            label: tr('Вийти з сім’ї'),
            icon: LucideIcons.logOut,
            color: dangerSoft,
            onPressed: () async {
              final reason = await askLeave(context, mapOf(ctx.data['leave_options']));
              if (reason == null || !context.mounted) return;
              if (await attempt(context, () => ctx.api.post(ctx.path('leave'), {if (reason.isNotEmpty) 'reason': reason})) && context.mounted) context.go('/families');
            },
          ),
      ] else ...[
        if (applications.isEmpty) Glass(child: QuietEmpty(icon: LucideIcons.inbox, text: tr('Нових заявок немає'))),
        for (final a in applications)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                MemberTile(member: a, subtitle: tr('заявка {v}', {'v': ago(a['applied_at'])})),
                if (text(a['note']) != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('«${a['note']}»', style: body(13, color: soft))),
                for (final qa in maps(a['answers']))
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${qa['question']}', style: body(12, color: muted)),
                      Text('${qa['answer']}', style: body(13.5)),
                    ]),
                  ),
                Row(children: [
                  Expanded(
                    child: GhostButton(
                      label: tr('Відхилити'),
                      compact: true,
                      color: dangerSoft,
                      onPressed: () async {
                        final answer = await askDecline(context, name: text(a['display']) ?? '', replies: mapOf(ctx.data['decline_replies']), repliesPath: ctx.path('decline-replies'));
                        if (answer != null && context.mounted) await ctx.act(context, () => ctx.api.post(ctx.path('members/${a['id']}/decline'), answer), keep: const {'tab': 'applications'});
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(child: PrimaryButton(label: tr('Прийняти'), compact: true, onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('members/${a['id']}/accept')), keep: const {'tab': 'applications'}))),
                ]),
              ]),
            ),
          ),
      ],
      ])),
    ]);
  }
}

// ───────────────────────── Дисципліна ─────────────────────────

class DisciplineTab extends StatefulWidget {
  const DisciplineTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  State<DisciplineTab> createState() => _DisciplineTabState();
}

class _DisciplineTabState extends SafeState<DisciplineTab> {
  int? member;
  String type = 'warn';
  int muteHours = 24;
  final reason = TextEditingController();
  final amount = TextEditingController();

  FamilyContext get ctx => widget.ctx;

  @override
  void dispose() {
    reason.dispose();
    amount.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final config = mapOf(ctx.data['config']);
    final types = mapOf(ctx.data['types']);
    final roster = maps(ctx.data['roster']);
    final list = maps(ctx.data['punishments']);
    final scope = text(ctx.data['scope']) ?? 'me';
    final limit = intOf(config['warn_limit'], 3);
    final myWarns = intOf(ctx.data['my_warns']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(child: MetricTile(caps: true, lines: 2, label: tr('Мої попередження'), value: '$myWarns/$limit', color: myWarns > 0 ? dangerSoft : green, icon: LucideIcons.shield)),
        const SizedBox(width: 8),
        Expanded(child: MetricTile(caps: true, lines: 2, label: tr('Термін дії попередження'), value: tr('{v} дн.', {'v': config['warn_days'] ?? 30}), icon: LucideIcons.gavel)),
      ]),
      const SizedBox(height: 8),
      MetricTile(caps: true, label: tr('При досягненні ліміту'), value: config['escalation'] == 'kick' ? tr('Виключення') : tr('Пониження рангу')),
      const SizedBox(height: 12),
      if (ctx.allowed('sanctions.issue'))
        familyCard(
          title: tr('Видати покарання'),
          icon: LucideIcons.gavel,
          children: [
            LabeledField(
              label: tr('Учасник'),
              child: GcSelect<int>(value: member, hint: tr('Оберіть…'), expand: true, items: [for (final m in roster) (intOf(m['id']), '${m['display']}${intOf(m['warns']) > 0 ? ' · ⚠${m['warns']}' : ''}')], onChanged: (v) => setState(() => member = v)),
            ),
            const SizedBox(height: 8),
            LabeledField(
              label: tr('Тип'),
              child: GcSelect<String>(value: type, expand: true, items: [for (final e in types.entries) (e.key, '${e.value}')], onChanged: (v) => setState(() => type = v ?? type)),
            ),
            const SizedBox(height: 8),
            LabeledField(label: tr('Причина'), child: GcField(controller: reason, label: tr('Пункт статуту або опис порушення'), dense: true)),
            if (type == 'fine') ...[
              const SizedBox(height: 8),
              LabeledField(label: tr('Сума, ₴'), child: GcField(controller: amount, label: tr('Сума штрафу'), keyboard: TextInputType.number, dense: true)),
            ],
            if (type == 'mute') ...[
              const SizedBox(height: 8),
              LabeledField(
                label: tr('Мут у чаті сім’ї на'),
                child: GcSelect<int>(
                  value: muteHours,
                  expand: true,
                  items: [for (final h in (ctx.data['mute_hours'] is List ? (ctx.data['mute_hours'] as List).map((e) => intOf(e)) : const [1, 3, 6, 12, 24, 72, 168])) (h, h < 24 || h % 24 != 0 ? tr('{h} год', {'h': h}) : tr('{v} дн.', {'v': h ~/ 24}))],
                  onChanged: (v) => setState(() => muteHours = v ?? muteHours),
                ),
              ),
            ],
            SizedBox(height: 12),
            PrimaryButton(
              label: tr('Видати'),
              onPressed: member == null
                  ? null
                  : () async {
                      final ok = await ctx.act(context, () => ctx.api.post(ctx.path('discipline'), {
                            'member_id': member,
                            'type': type,
                            'reason': reason.text.trim(),
                            if (type == 'fine') 'amount': amount.text.trim(),
                            if (type == 'mute') 'hours': muteHours,
                          }), keep: {'scope': scope});
                      if (ok) {
                        reason.clear();
                        amount.clear();
                        setState(() => member = null);
                      }
                    },
            ),
          ],
        ),
      familyCard(
        title: tr('Історія'),
        icon: LucideIcons.shield,
        trailing: ctx.allowed('sanctions.issue')
            ? SizedBox(
                width: 160,
                child: Segmented(options: [SegmentOption('family', tr('Уся сім’я')), SegmentOption('me', tr('Мої'))], selected: ctx.picked('scope', scope), onSelect: (v) => ctx.reload(extra: {'scope': v})),
              )
            : null,
        children: [
          if (list.isEmpty) QuietEmpty(icon: LucideIcons.shieldCheck, text: tr('Порушень немає — так тримати')),
          for (final p in list)
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: p['active'] == true ? danger.withValues(alpha: 0.12) : raised, borderRadius: BorderRadius.circular(14)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Text(text(p['type_label']) ?? '', style: body(13.5, weight: FontWeight.w700, color: p['active'] == true ? dangerSoft : soft)),
                  if (intOf(p['amount']) > 0) Text(' · ${hryvnia(p['amount'])}', style: body(13, color: gold)),
                  const Spacer(),
                  if (p['revoked_at'] != null) Pill(label: tr('Знято'), color: muted) else if (p['active'] != true) Pill(label: tr('Минуло'), color: muted),
                ]),
                if (scope == 'family') Text(text(p['member']) ?? '', style: body(12.5, color: soft)),
                Text(text(p['reason']) ?? '', style: body(13, color: soft)),
                Text('${p['issuer'] ?? '—'} · ${ago(p['created_at'])}${p['expires_at'] != null && p['active'] == true ? ' · діє до ${shortStamp(p['expires_at'])}' : ''}', style: body(11.5, color: faint)),
                if (text(p['revoke_reason']) != null) Text(tr('Знято: {v}', {'v': p['revoke_reason']}), style: body(11.5, color: muted)),
                if (p['active'] == true && ctx.allowed('sanctions.issue') && p['type'] != 'kick')
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      onPressed: () async {
                        final why = await askText(context, tr('Зняти покарання?'), hint: tr('Причина (обов’язково)'), action: tr('Зняти'));
                        if (why != null && why.length >= 3 && context.mounted) await ctx.act(context, () => ctx.api.post(ctx.path('discipline/${p['id']}/revoke'), {'reason': why}), keep: {'scope': scope});
                      },
                      child: Text(tr('Зняти'), style: body(13, color: primary)),
                    ),
                  ),
              ]),
            ),
        ],
      ),
    ]);
  }
}
