import 'package:material_ui/material_ui.dart';
import '../core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../families.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import 'tab_kit.dart';

// ───────────────────────── Рейтинг ─────────────────────────

List<Widget> ratingTab(FamilyContext ctx) {
  final periods = mapOf(ctx.data['periods']);
  final period = text(ctx.data['period']) ?? 'week';
  final rows = maps(ctx.data['leaderboard']);
  final config = mapOf(ctx.data['config']);
  final counted = [
    if (config['bizwar'] == true) tr('бізвари'),
    if (config['contracts'] == true) tr('контракти'),
    if (config['investments'] == true) tr('інвестиції'),
    if (config['events'] == true) tr('події'),
  ];
  final podium = rows.take(3).toList();
  const medals = [gold, Color(0xFFC0C7D9), Color(0xFFCD7F32)];
  return [
    Segmented(options: [for (final e in periods.entries) SegmentOption(e.key, '${e.value}')], selected: ctx.picked('period', period), onSelect: (v) => ctx.reload(extra: {'period': v})),
    const SizedBox(height: 6),
    Text(tr('Враховуються: {v}', {'v': counted.join(', ')}), textAlign: TextAlign.right, style: body(11.5, color: muted)),
    const SizedBox(height: 10),
    if (rows.isEmpty) Glass(child: QuietEmpty(icon: LucideIcons.chartNoAxesColumnIncreasing, text: tr('Даних за цей період ще немає'))),
    // П’єдестал одним рядком: другий, перший, третій.
    if (podium.isNotEmpty) ...[
      Glass(
        padding: const EdgeInsets.fromLTRB(8, 14, 8, 14),
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          for (final i in [1, 0, 2])
            if (i < podium.length)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Column(children: [
                    Icon(LucideIcons.trophy, color: medals[i], size: i == 0 ? 32 : 24),
                    const SizedBox(height: 6),
                    // Номер на сервері є в таблиці нижче; тут — лише нік, одним рядком.
                    FitText((text(podium[i]['display']) ?? '').split(' [').first, textAlign: TextAlign.center, wrap: false, style: body(13, weight: FontWeight.w600)),
                    const SizedBox(height: 4),
                    RankPill(rank: podium[i]['rank'], title: text(podium[i]['rank_title'])),
                    const SizedBox(height: 6),
                    Text('${podium[i]['points']}', style: display(i == 0 ? 28 : 22)),
                    Text(plural(intOf(podium[i]['points']), 'бал', 'бали', 'балів'), style: body(12, color: muted)),
                    Text(hryvniaShort(podium[i]['earned']), style: body(12, color: muted)),
                  ]),
                ),
              ),
        ]),
      ),
      const SizedBox(height: 10),
    ],
    if (rows.isNotEmpty)
      Glass(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
        child: Column(children: [
          Row(children: [
            SizedBox(width: 26, child: Text('#', style: body(11, color: faint))),
            Expanded(child: Text(tr('Учасник'), style: body(11, color: faint, weight: FontWeight.w700))),
            SizedBox(width: 58, child: Text(tr('Бізвари'), textAlign: TextAlign.center, style: body(11, color: faint, weight: FontWeight.w700))),
            SizedBox(width: 66, child: Text(tr('Контракти'), textAlign: TextAlign.center, style: body(11, color: faint, weight: FontWeight.w700))),
            SizedBox(width: 44, child: Text(tr('Бали'), textAlign: TextAlign.right, style: body(11, color: faint, weight: FontWeight.w700))),
          ]),
          Divider(color: line),
          for (final r in rows)
            Container(
              padding: const EdgeInsets.symmetric(vertical: 7, horizontal: 4),
              decoration: BoxDecoration(color: intOf(r['id']) == intOf(ctx.me['id']) ? primary.withValues(alpha: 0.1) : null, borderRadius: BorderRadius.circular(8)),
              child: Row(children: [
                SizedBox(width: 22, child: Text('${r['place']}', style: body(12.5, color: intOf(r['place']) <= 3 ? gold : muted, weight: FontWeight.w700))),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    FitText(text(r['display']) ?? '', style: body(12.5)),
                    Text(text(r['rank_title']) ?? '', style: body(11, color: muted)),
                  ]),
                ),
                SizedBox(width: 58, child: Text('${r['bizwar_wins']}/${r['bizwar_losses']}', textAlign: TextAlign.center, style: body(12, color: soft))),
                SizedBox(width: 66, child: Text('${r['contracts']}', textAlign: TextAlign.center, style: body(12, color: soft))),
                SizedBox(width: 44, child: Text('${r['points']}', textAlign: TextAlign.right, style: body(13, weight: FontWeight.w800))),
              ]),
            ),
        ]),
      ),
  ];
}

// ───────────────────────── Аудит ─────────────────────────

List<Widget> auditTab(FamilyContext ctx) {
  final actions = mapOf(ctx.data['actions']);
  final action = text(ctx.data['action']) ?? '';
  final member = ctx.data['member'] == null ? '' : '${ctx.data['member']}';
  final people = maps(ctx.data['people']);
  final logs = Listing.parse(ctx.data['logs']);
  Map<String, String> filters({String? a, String? m}) {
    final act = a ?? action;
    final who = m ?? member;
    return {if (act.isNotEmpty) 'action': act, if (who.isNotEmpty) 'member': who};
  }

  return [
    Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Журнал аудиту'), style: display(18)),
        const SizedBox(height: 10),
        GcSelect<String>(
          value: action,
          expand: true,
          items: [('', tr('Усі дії')), for (final e in actions.entries) (e.key, '${e.value}')],
          onChanged: (v) => ctx.reload(extra: filters(a: v ?? '')),
        ),
        if (people.isNotEmpty) ...[
          const SizedBox(height: 8),
          GcSelect<String>(
            value: member,
            expand: true,
            items: [('', tr('Усі учасники')), for (final p in people) ('${p['id']}', text(p['name']) ?? '')],
            onChanged: (v) => ctx.reload(extra: filters(m: v ?? '')),
          ),
        ],
        const SizedBox(height: 8),
        Row(children: [
          Icon(LucideIcons.lock, size: 14, color: muted),
          const SizedBox(width: 6),
          Expanded(child: Text(tr('Записи незмінні: їх не може відредагувати чи видалити навіть лідер.'), style: body(12, color: muted))),
        ]),
        const SizedBox(height: 10),
        if (logs.items.isEmpty) QuietEmpty(icon: LucideIcons.receipt, text: tr('Записів немає')),
        for (final entry in logs.items) AuditRow(entry: entry),
        if (logs.more)
          TextButton(
            onPressed: () => ctx.reload(extra: {...filters(), 'page': '${logs.current + 1}'}),
            child: Text(tr('Старіші записи'), style: body(13, color: primary)),
          ),
      ]),
    ),
  ];
}
