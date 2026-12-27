import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../family_tabs.dart';
import '../theme.dart';
import '../widgets.dart';
import '../group_features.dart';
import '../leader.dart';
import '../i18n.dart';
import 'tab_promotions.dart';
import 'tab_tasks.dart';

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
      Expanded(child: MetricTile(caps: true, lines: 2, label: tr('Зароблено за тиждень'), value: hryvniaShort(stats['week_earned']), icon: LucideIcons.trendingUp, color: green)),
      const SizedBox(width: 8),
      Expanded(child: MetricTile(caps: true, lines: 2, label: tr('Виплати сім’ї за тиждень'), value: hryvniaShort(stats['week_total']), icon: LucideIcons.banknote)),
    ]),
    const SizedBox(height: 8),
    Row(children: [
      Expanded(child: MetricTile(caps: true, lines: 2, label: tr('Мої звіти на перевірці'), value: '${stats['pending_reports'] ?? 0}', icon: LucideIcons.clock, color: gold)),
      const SizedBox(width: 8),
      Expanded(child: MetricTile(caps: true, lines: 2, label: tr('Попередження'), value: '${stats['warns'] ?? 0}/${stats['warn_limit'] ?? 3}', icon: LucideIcons.triangleAlert, color: intOf(stats['warns']) > 0 ? dangerSoft : ink)),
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
    if (maps(data['tasks']).isNotEmpty) ...[
      const SizedBox(height: 12),
      _OverviewCard(
        title: tr('Мої й вільні справи'),
        icon: LucideIcons.clipboardList,
        action: tr('Усі'),
        onAction: () => go('tasks'),
        empty: (LucideIcons.clipboardList, ''),
        children: [for (final t in maps(data['tasks'])) TaskRow(ctx: ctx, task: t)],
      ),
    ],
    if (data['promotion'] is Map) ...[const SizedBox(height: 12), PromotionCard(mapOf(data['promotion']))],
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
    if (data['month'] is Map) ...[const SizedBox(height: 12), FamilyMonthCard(mapOf(data['month']))],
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
              Expanded(child: FitText(text(l['display']) ?? '', style: body(13.5))),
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

/// «Місяць до місяця» (T102): різниця словом і числом, не лише кольором.
class FamilyMonthCard extends StatelessWidget {
  const FamilyMonthCard(this.data, {super.key});
  final Map<String, dynamic> data;

  static String _label(String key) => switch (key) {
        'active' => tr('Активні люди'),
        'reports' => tr('Схвалені звіти'),
        'joined' => tr('Прийшли'),
        'left' => tr('Пішли'),
        _ => tr('Зміна казни'),
      };

  @override
  Widget build(BuildContext context) {
    final since = text(data['since']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Місяць до місяця'), icon: LucideIcons.calendarRange, caps: false),
        const SizedBox(height: 6),
        if (since != null)
          Text(tr('Порівняння з’явиться з {date}: спершу має минути повний місяць.', {'date': shortStamp(since)}), style: body(13, color: muted))
        else ...[
          Text(
            tr('{now} проти {was}', {'now': _span(data['from'], data['day']), 'was': _span(data['prev_from'], data['prev_day'])}),
            style: body(12, color: muted),
          ),
          for (final r in maps(data['rows'])) _row(r),
        ],
      ]),
    );
  }

  static String _span(dynamic from, dynamic day) {
    final month = DateTime.tryParse('$from')?.month ?? 1;
    return '${intOf(day) > 1 ? '1–${intOf(day)}' : '1'} ${monthsGenitive[month - 1]}';
  }

  Widget _row(Map<String, dynamic> r) {
    final money = r['key'] == 'treasury';
    final diff = intOf(r['now']) - intOf(r['was']);
    String show(int n) => money ? hryvnia(n) : '$n';
    final good = r['key'] == 'left' ? diff < 0 : diff > 0;
    return MergeSemantics(
      child: Padding(
        padding: const EdgeInsets.only(top: 10),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(_label('${r['key']}'), style: body(13.5)),
              Text(
                diff == 0 ? tr('стільки ж') : (diff > 0 ? tr('більше на {n}', {'n': show(diff)}) : tr('менше на {n}', {'n': show(-diff)})),
                style: body(12, color: diff == 0 ? muted : (good ? green : gold)),
              ),
            ]),
          ),
          Text(show(intOf(r['now'])), style: body(17, weight: FontWeight.w700)),
        ]),
      ),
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
