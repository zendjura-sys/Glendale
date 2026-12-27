import 'package:material_ui/material_ui.dart';
import '../core/safe_state.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../families.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import 'tab_kit.dart';

// ───────────────────────── Банк ─────────────────────────

class BankTab extends StatefulWidget {
  const BankTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  State<BankTab> createState() => _BankTabState();
}

class _BankTabState extends SafeState<BankTab> {
  final cashout = TextEditingController();
  final note = TextEditingController();
  final deposit = TextEditingController();
  String period = 'weekly';
  double periods = 1;
  bool manualOpen = false;
  String target = 'member';
  int? manualMember;
  String direction = 'credit';
  final manualAmount = TextEditingController();
  final manualComment = TextEditingController();

  FamilyContext get ctx => widget.ctx;

  @override
  void dispose() {
    for (final c in [cashout, note, deposit, manualAmount, manualComment]) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, String> get keep => {'scope': text(ctx.data['scope']) ?? 'me'};

  @override
  Widget build(BuildContext context) {
    final config = mapOf(ctx.data['config']);
    final deposits = mapOf(config['deposits']);
    final totals = ctx.data['totals'] is Map ? mapOf(ctx.data['totals']) : null;
    final myCashouts = maps(ctx.data['cashouts']);
    final myDeposits = maps(ctx.data['deposits']);
    final ledger = Listing.parse(ctx.data['ledger']);
    final roster = maps(ctx.data['roster']);
    final scope = text(ctx.data['scope']) ?? 'me';
    final maxPeriods = intOf(period == 'daily' ? deposits['max_days'] : deposits['max_weeks'], 8).clamp(1, 60);
    final rate = period == 'daily' ? deposits['daily_rate'] : deposits['weekly_rate'];
    if (periods > maxPeriods) periods = maxPeriods.toDouble();

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(child: MetricTile(caps: true, label: tr('Мій баланс'), value: hryvniaShort(ctx.me['balance']), color: green, icon: LucideIcons.wallet)),
        const SizedBox(width: 8),
        Expanded(child: MetricTile(caps: true, label: tr('Скарбниця'), value: hryvniaShort(ctx.family['treasury']), icon: LucideIcons.landmark)),
      ]),
      if (totals != null) ...[
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: MetricTile(caps: true, lines: 2, label: tr('Борг перед учасниками'), value: hryvniaShort(totals['balances']), icon: LucideIcons.usersRound)),
          const SizedBox(width: 8),
          Expanded(child: MetricTile(caps: true, lines: 2, label: tr('Депозити'), value: hryvniaShort(totals['deposits']), icon: LucideIcons.piggyBank)),
        ]),
        const SizedBox(height: 6),
        Text(tr('На видачу: {v} · видано за тиждень: {v2}', {'v': hryvnia(totals['pending_cashouts']), 'v2': hryvnia(totals['paid_week'])}), style: body(12, color: muted)),
      ],
      const SizedBox(height: 12),
      familyCard(
        title: tr('Вивести гроші в грі'),
        icon: LucideIcons.banknote,
        subtitle: tr('Сума резервується з вашого балансу, офіцер видає її в грі й підтверджує. Мінімум — {v} ₴.', {'v': config['cashout_min'] ?? 100}),
        children: [
          Row(children: [
            Expanded(child: GcField(controller: cashout, label: tr('Сума, ₴'), keyboard: TextInputType.number, dense: true)),
            const SizedBox(width: 8),
            GhostButton(label: tr('Усе'), compact: true, expand: false, onPressed: () => cashout.text = '${intOf(ctx.me['balance']) ~/ 100}'),
          ]),
          const SizedBox(height: 8),
          GcField(controller: note, label: tr('Примітка: коли зручно отримати'), dense: true),
          const SizedBox(height: 10),
          PrimaryButton(
            label: tr('Запросити'),
            icon: LucideIcons.download,
            onPressed: () async {
              if (await ctx.act(context, () => ctx.api.post(ctx.path('bank/cashouts'), {'amount': cashout.text.trim(), 'note': note.text.trim()}), keep: keep)) {
                cashout.clear();
                note.clear();
              }
            },
          ),
          if (myCashouts.isNotEmpty) ...[
            const SizedBox(height: 12),
            for (final c in myCashouts)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(children: [
                  Expanded(child: Text('${hryvnia(c['amount'])} · ${ago(c['created_at'])}', style: body(13))),
                  Pill(
                    label: switch (c['status']) { 'paid' => tr('Видано'), 'cancelled' => tr('Скасовано'), _ => tr('Очікує') },
                    color: switch (c['status']) { 'paid' => green, 'cancelled' => muted, _ => gold },
                  ),
                  if (c['status'] == 'pending')
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: tr('Скасувати'),
                      onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('bank/cashouts/${c['id']}/cancel')), keep: keep),
                      icon: NeonIcon(LucideIcons.x, size: 18, color: muted),
                    ),
                  if (c['has_proof'] == true)
                    IconButton(tooltip: tr('Відкрити скриншот'), 
                      visualDensity: VisualDensity.compact,
                      onPressed: () => openAuthImages(context, [ctx.path('bank/cashouts/${c['id']}/proof')], 0),
                      icon: Icon(LucideIcons.image, size: 18, color: muted),
                    ),
                ]),
              ),
          ],
        ],
      ),
      if (deposits['enabled'] == true)
        familyCard(
          title: tr('Депозит'),
          icon: LucideIcons.piggyBank,
          subtitle: tr('{v}% на день або {v2}% на тиждень. Дострокове закриття повертає лише тіло депозиту.', {'v': deposits['daily_rate'], 'v2': deposits['weekly_rate']}),
          children: [
            GcField(controller: deposit, label: tr('Від {v} ₴', {'v': deposits['min_amount']}), keyboard: TextInputType.number, dense: true),
            SizedBox(height: 8),
            Segmented(
              options: [SegmentOption('daily', tr('Дні')), SegmentOption('weekly', tr('Тижні'))],
              selected: period,
              onSelect: (value) => setState(() => period = value),
            ),
            Row(children: [
              Expanded(
                child: ControlLabel(tr('Кількість періодів'), child: Slider(
                  value: periods,
                  min: 1,
                  max: maxPeriods.toDouble(),
                  divisions: maxPeriods > 1 ? maxPeriods - 1 : null,
                  onChanged: maxPeriods > 1 ? (v) => setState(() => periods = v.roundToDouble()) : null,
                )),
              ),
              Text('${periods.round()} ${period == 'daily' ? 'дн.' : 'тиж.'}', style: body(13, weight: FontWeight.w700)),
            ]),
            Text(tr('Ставка {rate}% за {v}. Суму до виплати сервер покаже після відкриття.', {'rate': rate, 'v': period == 'daily' ? 'день' : 'тиждень'}), style: body(12, color: muted)),
            const SizedBox(height: 10),
            PrimaryButton(
              label: tr('Відкрити депозит'),
              onPressed: () async {
                if (await ctx.act(context, () => ctx.api.post(ctx.path('bank/deposits'), {'amount': deposit.text.trim(), 'period': period, 'periods': periods.round()}), keep: keep)) {
                  deposit.clear();
                }
              },
            ),
            for (final d in myDeposits)
              Container(
                margin: const EdgeInsets.only(top: 10),
                padding: EdgeInsets.all(10),
                decoration: BoxDecoration(color: fg.withValues(alpha: 0.035), borderRadius: BorderRadius.circular(12)),
                child: Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${hryvnia(d['amount'])} → ${hryvnia(d['payout'])}', style: body(13.5, weight: FontWeight.w700)),
                      Text(tr('{v}% · {v2} {v3} · до {v4}', {'v': d['rate'], 'v2': d['periods'], 'v3': d['period'] == 'daily' ? 'дн.' : 'тиж.', 'v4': shortStamp(d['matures_at'])}), style: body(12, color: muted)),
                      if (intOf(d['accrued']) > 0) Text(tr('Нараховано {v}', {'v': hryvnia(d['accrued'])}), style: body(12, color: green)),
                    ]),
                  ),
                  if (d['status'] == 'active')
                    TextButton(
                      onPressed: () async {
                        if (await confirm(context, tr('Закрити депозит достроково?'), text: tr('Тіло повернеться на баланс, відсотки не нараховуються.'), action: tr('Закрити'), danger: true) && context.mounted) {
                          await ctx.act(context, () => ctx.api.post(ctx.path('bank/deposits/${d['id']}/close')), keep: keep);
                        }
                      },
                      child: Text(tr('Закрити'), style: body(13, color: dangerSoft)),
                    )
                  else
                    Pill(label: d['status'] == 'matured' ? tr('Виплачено') : tr('Закрито'), color: muted),
                ]),
              ),
          ],
        ),
      if (ctx.allowed('treasury.manage'))
        familyCard(
          title: tr('Ручна операція'),
          icon: LucideIcons.slidersHorizontal,
          subtitle: tr('Нарахування чи списання з балансу учасника або скарбниці з обов’язковим коментарем.'),
          trailing: TextButton(onPressed: () => setState(() => manualOpen = !manualOpen), child: Text(manualOpen ? tr('Згорнути') : tr('Розгорнути'), style: body(12.5, color: primary))),
          children: [
            if (manualOpen) ...[
              Segmented(options: [SegmentOption('member', tr('Учасник')), SegmentOption('treasury', tr('Скарбниця'))], selected: target, onSelect: (v) => setState(() => target = v)),
              if (target == 'member') ...[
                const SizedBox(height: 8),
                GcSelect<int>(value: manualMember, hint: tr('Оберіть учасника'), expand: true, items: [for (final m in roster) (intOf(m['id']), '${m['display']}')], onChanged: (v) => setState(() => manualMember = v)),
              ],
              SizedBox(height: 8),
              Segmented(options: [SegmentOption('credit', tr('Нарахувати')), SegmentOption('debit', tr('Списати'))], selected: direction, onSelect: (v) => setState(() => direction = v)),
              const SizedBox(height: 8),
              GcField(controller: manualAmount, label: tr('Сума, ₴'), keyboard: TextInputType.number, dense: true),
              const SizedBox(height: 8),
              GcField(controller: manualComment, label: tr('Коментар (потрапить у журнал аудиту)'), dense: true),
              SizedBox(height: 10),
              PrimaryButton(
                label: tr('Провести'),
                onPressed: () async {
                  final ok = await ctx.act(
                    context,
                    () => ctx.api.post(ctx.path('bank/manual'), {
                      'target': target,
                      if (target == 'member') 'member_id': manualMember,
                      'direction': direction,
                      'amount': manualAmount.text.trim(),
                      'comment': manualComment.text.trim(),
                    }),
                    keep: keep,
                  );
                  if (ok) {
                    manualAmount.clear();
                    manualComment.clear();
                  }
                },
              ),
            ],
          ],
        ),
      if (ctx.data['chart'] is List && maps(ctx.data['chart']).any((w) => intOf(w['in'], 0) > 0 || intOf(w['out'], 0) > 0))
        familyCard(
          title: scope == 'family' ? tr('Казна за 8 тижнів') : tr('Мій баланс за 8 тижнів'),
          icon: LucideIcons.chartColumn,
          children: [_BankChart(weeks: maps(ctx.data['chart']))],
        ),
      familyCard(
        title: tr('Журнал операцій'),
        icon: LucideIcons.receipt,
        trailing: ctx.allowed('treasury.manage')
            ? SizedBox(
                width: 170,
                child: Segmented(
                  options: [SegmentOption('me', tr('Мої')), SegmentOption('family', tr('Уся сім’я'))],
                  selected: ctx.picked('scope', scope),
                  onSelect: (v) => ctx.reload(extra: {'scope': v}),
                ),
              )
            : null,
        children: [
          if (ledger.items.isEmpty) QuietEmpty(icon: LucideIcons.receipt, text: tr('Операцій ще немає')),
          for (final t in ledger.items) TransactionRow(tx: t, family: scope == 'family'),
          if (ledger.more) TextButton(onPressed: () => ctx.reload(extra: {'scope': scope, 'page': '${ledger.current + 1}'}), child: Text(tr('Старіші операції'), style: body(13, color: primary))),
        ],
      ),
    ]);
  }
}

/// Прихід і розхід по тижнях: пари стовпчиків, дата понеділка знизу.
class _BankChart extends StatelessWidget {
  const _BankChart({required this.weeks});
  final List<Map<String, dynamic>> weeks;

  @override
  Widget build(BuildContext context) {
    final peak = weeks.fold<int>(1, (m, w) => [m, intOf(w['in'], 0), intOf(w['out'], 0)].reduce((a, b) => a > b ? a : b));
    final totalIn = weeks.fold<int>(0, (s, w) => s + intOf(w['in'], 0));
    final totalOut = weeks.fold<int>(0, (s, w) => s + intOf(w['out'], 0));
    String label(Map<String, dynamic> w) {
      final p = '${w['week']}'.split('-');
      return p.length == 3 ? '${p[2]}.${p[1]}' : '';
    }

    Widget bar(int v, Color c) => Container(
          width: 7,
          height: v == 0 ? 0 : (v / peak * 96).clamp(2, 96).toDouble(),
          decoration: BoxDecoration(color: c, borderRadius: const BorderRadius.vertical(top: Radius.circular(2))),
        );

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(spacing: 14, children: [
        Text('● ${tr('Прихід')} · ${hryvniaShort(totalIn)}', style: body(12, color: green)),
        Text('● ${tr('Розхід')} · ${hryvniaShort(totalOut)}', style: body(12, color: danger)),
      ]),
      const SizedBox(height: 10),
      SizedBox(
        height: 116,
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          for (final w in weeks)
            Expanded(
              child: Semantics(
                label: '${label(w)}: ${tr('прихід')} ${hryvnia(w['in'])}, ${tr('розхід')} ${hryvnia(w['out'])}',
                child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                  Row(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                    bar(intOf(w['in'], 0), green),
                    const SizedBox(width: 2),
                    bar(intOf(w['out'], 0), danger),
                  ]),
                  const SizedBox(height: 4),
                  Text(label(w), style: body(10, color: muted)),
                ]),
              ),
            ),
        ]),
      ),
    ]);
  }
}
