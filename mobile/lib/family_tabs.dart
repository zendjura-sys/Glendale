import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'alerts.dart' show AlertPlacePickerPage;
import 'api.dart';
import 'decline_sheet.dart';
import 'families.dart';
import 'family_leave.dart';
import 'live_cards.dart';
import 'posts.dart';
import 'theme.dart';
import 'widgets.dart';
import 'group_features.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'shell.dart' show appPathFor;
import 'ui/glass_controls.dart';

/// Дані відкритого розділу сім’ї (props сторінки сайту) і спосіб його перезавантажити.
class FamilyContext {
  FamilyContext({required this.slug, required this.data, required this.can, required this.reload, required this.api, this.open});
  final String slug;
  final Map<String, dynamic> data;
  final Map<String, dynamic> can;
  final Future<void> Function({Map<String, String>? extra}) reload;

  /// Перейти в інший розділ сім’ї з фільтрами (напр. журнал за людиною).
  final Future<void> Function(String section, Map<String, String> extra)? open;
  final Api api;

  bool allowed(String permission) => can[permission] == true;
  Map<String, dynamic> get me => mapOf(data['me']);
  Map<String, dynamic> get family => mapOf(data['family']);
  String path(String section) => familyPath(slug, section);

  /// Дія сайту з тостом; після успіху перезавантажує розділ з тими самими фільтрами.
  Future<bool> act(BuildContext context, Future<dynamic> Function() action, {Map<String, String>? keep}) async {
    final ok = await attempt(context, action);
    if (ok) await reload(extra: keep);
    return ok;
  }
}

class TransactionRow extends StatelessWidget {
  const TransactionRow({required this.tx, this.family = false, super.key});
  final Map<String, dynamic> tx;
  final bool family;

  @override
  Widget build(BuildContext context) {
    final amount = intOf(tx['amount']);
    final treasury = intOf(tx['treasury_delta']);
    final shown = family && amount == 0 ? treasury : amount;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(text(tx['type_label']) ?? '', style: body(13.5, weight: FontWeight.w600)),
            if (family && text(tx['member']) != null) Text(text(tx['member'])!, style: body(12, color: soft).copyWith(fontFamily: 'monospace')),
            if (text(tx['comment']) != null) Text(text(tx['comment'])!, style: body(12, color: muted)),
            Text('${shortStamp(tx['created_at'])} ${clock(tx['created_at'])}${text(tx['actor']) != null ? ' · ${tx['actor']}' : ''}', style: body(11.5, color: faint)),
          ]),
        ),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text('${shown > 0 ? '+' : ''}${hryvnia(shown)}', style: body(13.5, color: shown > 0 ? green : (shown < 0 ? dangerSoft : muted), weight: FontWeight.w700)),
          if (!family && tx['balance_after'] != null) Text('= ${hryvnia(tx['balance_after'])}', style: body(11.5, color: faint)),
          if (family && tx['treasury_after'] != null && treasury != 0) Text(tr('казна {v}', {'v': hryvnia(tx['treasury_after'])}), style: body(11.5, color: faint)),
        ]),
      ]),
    );
  }
}

class AuditRow extends StatelessWidget {
  const AuditRow({required this.entry, this.compact = false, super.key});
  final Map<String, dynamic> entry;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final details = entry['details'];
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(width: 6, height: 6, margin: const EdgeInsets.only(top: 6, right: 10), decoration: BoxDecoration(color: green, shape: BoxShape.circle)),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text.rich(TextSpan(children: [
              TextSpan(text: text(entry['action_label']) ?? '', style: body(13, weight: FontWeight.w700)),
              if (text(entry['target']) != null) TextSpan(text: ' → ${entry['target']}', style: body(12.5, color: soft).copyWith(fontFamily: 'monospace')),
            ])),
            Text('${text(entry['actor']) ?? '—'} · ${ago(entry['created_at'])}', style: body(11.5, color: muted)),
            if (!compact && details is Map && details.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  details.entries.map((e) => '${e.key}: ${_short(e.value)}').join('\n'),
                  style: body(11.5, color: faint).copyWith(fontFamily: 'monospace'),
                ),
              ),
          ]),
        ),
        if (!compact) Text(text(entry['action']) ?? '', style: body(11, color: faint).copyWith(fontFamily: 'monospace')),
      ]),
    );
  }

  static String _short(dynamic value) {
    if (value is Map && value.containsKey('from') && value.containsKey('to')) return '${_short(value['from'])} → ${_short(value['to'])}';
    final raw = '$value';
    return raw.length > 120 ? '${raw.substring(0, 120)}…' : raw;
  }
}

Widget _card({required String title, required IconData icon, required List<Widget> children, Widget? trailing, String? subtitle}) {
  return Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: CardTitle(title, icon: icon, caps: false)),
          ?trailing,
        ]),
        if (subtitle != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(subtitle, style: body(12.5, color: muted).copyWith(height: 1.4))),
        const SizedBox(height: 10),
        ...children,
      ]),
    ),
  );
}

// ───────────────────────── Перевірка ─────────────────────────

class QueueTab extends StatefulWidget {
  const QueueTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  State<QueueTab> createState() => _QueueTabState();
}

class _QueueTabState extends SafeState<QueueTab> {
  final selected = <int>{};

  FamilyContext get ctx => widget.ctx;

  Future<void> _review(Map<String, dynamic> report, bool approve) async {
    String? comment;
    String? reward;
    if (!approve || report['type'] == 'other') {
      final controller = TextEditingController();
      final rewardController = TextEditingController();
      final ok = await showDialog<bool>(
        context: context,
        builder: (dialog) => GlassAlert(
          title: Text(approve ? tr('Схвалити звіт #{v}', {'v': report['id']}) : tr('Відхилити звіт #{v}', {'v': report['id']})),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            if (approve && report['type'] == 'other') ...[
              GcField(controller: rewardController, label: tr('Винагорода, ₴'), keyboard: TextInputType.number),
              const SizedBox(height: 10),
            ],
            GcField(controller: controller, label: approve ? tr('Коментар (необов’язково)') : tr('Причина відмови'), maxLines: 3),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialog, false), child: Text(tr('Скасувати'), style: body(14, color: muted))),
            TextButton(onPressed: () => Navigator.pop(dialog, true), child: Text(approve ? tr('Схвалити') : tr('Відхилити'), style: body(14, color: approve ? green : dangerSoft, weight: FontWeight.w700))),
          ],
        ),
      );
      if (ok != true) return;
      comment = controller.text.trim();
      reward = rewardController.text.trim();
    }
    if (!mounted) return;
    await ctx.act(
      context,
      () => ctx.api.post(ctx.path('reports/${report['id']}/review'), {
        'decision': approve ? 'approve' : 'reject',
        if (comment != null && comment.isNotEmpty) 'comment': comment,
        if (reward != null && reward.isNotEmpty) 'reward': reward,
      }),
      keep: const {'tab': 'reports'},
    );
    selected.remove(intOf(report['id']));
  }

  Future<void> _pay(Map<String, dynamic> cashout) async {
    final comment = TextEditingController();
    XFile? proof;
    Future<bool> send() async {
      final files = [if (proof != null) await http.MultipartFile.fromPath('proof', proof!.path, filename: proof!.name)];
      if (!mounted) return false;
      return ctx.act(context, () => ctx.api.upload(ctx.path('bank/cashouts/${cashout['id']}/pay'), {if (comment.text.trim().isNotEmpty) 'comment': comment.text.trim()}, files), keep: const {'tab': 'cashouts'});
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Видати {v}', {'v': hryvnia(cashout['amount'])}),
      subtitle: '${mapOf(cashout['member'])['display']}${text(cashout['note']) != null ? ' · «${cashout['note']}»' : ''}',
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            GcField(controller: comment, label: tr('Коментар (необов’язково)')),
            const SizedBox(height: 10),
            GhostButton(
              label: proof == null ? tr('Скриншот видачі (необов’язково)') : tr('Скриншот додано'),
              icon: LucideIcons.image,
              onPressed: () async {
                final picked = await MediaPick.image(imageQuality: 90);
                if (picked != null) set(() => proof = picked);
              },
            ),
            const SizedBox(height: 14),
            SendButton(label: tr('Підтвердити видачу'), icon: LucideIcons.check, send: send),
          ]),
      ),
    );
  }

  Future<void> _cancel(Map<String, dynamic> cashout) async {
    final reason = await askText(context, tr('Скасувати заявку?'), hint: tr('Причина'), action: tr('Скасувати заявку'));
    if (reason == null || !mounted) return;
    await ctx.act(context, () => ctx.api.post(ctx.path('bank/cashouts/${cashout['id']}/cancel'), {'reason': reason}), keep: const {'tab': 'cashouts'});
  }

  @override
  Widget build(BuildContext context) {
    final tab = text(ctx.data['tab']) ?? 'reports';
    final reports = maps(ctx.data['reports']);
    final cashouts = maps(ctx.data['cashouts']);
    final limit = intOf(ctx.data['contract_limit'], 10);
    final bulkable = reports.where((r) => r['self_review'] != true && mapOf(r['flags'])['similar_reports'] == null).map((r) => intOf(r['id'])).toSet();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Segmented(
        options: [
          SegmentOption('reports', tr('Звіти'), count: reports.isEmpty ? null : reports.length),
          if (ctx.allowed('treasury.manage')) SegmentOption('cashouts', tr('Виплати'), count: cashouts.isEmpty ? null : cashouts.length),
        ],
        selected: tab,
        onSelect: (value) => ctx.reload(extra: {'tab': value}),
      ),
      const SizedBox(height: 12),
      Swap(id: tab, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (tab == 'reports') ...[
        if (reports.isEmpty)
          Glass(child: QuietEmpty(icon: LucideIcons.listChecks, text: tr('Черга порожня — усі звіти перевірено 🎉')))
        else ...[
          if (bulkable.length > 1)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(children: [
                TextButton(
                  onPressed: () => setState(() => selected.length == bulkable.length ? selected.clear() : selected.addAll(bulkable)),
                  child: Text(selected.length == bulkable.length ? tr('Зняти вибір') : tr('Обрати всі'), style: body(13, color: primary)),
                ),
                const Spacer(),
                PrimaryButton(
                  label: tr('Схвалити {v}', {'v': selected.length}),
                  compact: true,
                  expand: false,
                  onPressed: selected.isEmpty
                      ? null
                      : () async {
                          final ids = selected.toList();
                          selected.clear();
                          await ctx.act(context, () => ctx.api.post(ctx.path('reports/bulk'), {'ids': ids}), keep: const {'tab': 'reports'});
                        },
                ),
              ]),
            ),
          for (final r in reports)
            ReportCard(
              report: r,
              slug: ctx.slug,
              footer: Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Wrap(spacing: 10, runSpacing: 4, children: [
                    Text.rich(
                      TextSpan(style: body(12, color: muted), children: [
                        TextSpan(text: '${tr('Історія за 30 днів')}: '),
                        WidgetSpan(alignment: PlaceholderAlignment.middle, child: Icon(LucideIcons.check, size: 13, color: green)),
                        TextSpan(text: ' ${mapOf(r['history'])['approved'] ?? 0} · '),
                        const WidgetSpan(alignment: PlaceholderAlignment.middle, child: Icon(LucideIcons.x, size: 13, color: dangerSoft)),
                        TextSpan(text: ' ${mapOf(r['history'])['rejected'] ?? 0}'),
                      ]),
                    ),
                    if (r['contracts_used'] != null) Text(tr('Контрактів цього рівня за день: {v}/{limit}', {'v': r['contracts_used'], 'limit': limit}), style: body(12, color: intOf(r['contracts_used']) > limit ? dangerSoft : muted)),
                    Text(tr('Дедлайн: {v} {v2}', {'v': shortStamp(r['deadline']), 'v2': clock(r['deadline'])}), style: body(12, color: muted)),
                  ]),
                  const SizedBox(height: 8),
                  if (r['self_review'] == true)
                    Text(tr('Власний звіт перевіряє інший офіцер.'), style: body(12.5, color: gold))
                  else
                    Row(children: [
                      if (bulkable.contains(intOf(r['id'])))
                        ControlLabel(tr('Обрати звіт'), child: Checkbox(
                          value: selected.contains(intOf(r['id'])),
                          onChanged: (v) => setState(() => v == true ? selected.add(intOf(r['id'])) : selected.remove(intOf(r['id']))),
                        )),
                      Expanded(child: GhostButton(label: tr('Відхилити'), icon: LucideIcons.x, compact: true, color: dangerSoft, onPressed: () => _review(r, false))),
                      const SizedBox(width: 8),
                      Expanded(child: PrimaryButton(label: tr('Схвалити'), icon: LucideIcons.check, compact: true, onPressed: () => _review(r, true))),
                    ]),
                ]),
              ),
            ),
        ],
      ] else
        _card(
          title: tr('Заявки на виплату'),
          icon: LucideIcons.wallet,
          children: [
            if (cashouts.isEmpty) QuietEmpty(icon: LucideIcons.wallet, text: tr('Нових заявок немає')),
            for (final c in cashouts)
              Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: fg.withValues(alpha: 0.035), borderRadius: BorderRadius.circular(14)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Expanded(child: Text(text(mapOf(c['member'])['display']) ?? '', style: body(13.5, weight: FontWeight.w600).copyWith(fontFamily: 'monospace'))),
                    Text(hryvnia(c['amount']), style: body(15, color: gold, weight: FontWeight.w800)),
                  ]),
                  if (text(c['note']) != null) Text('«${c['note']}»', style: body(12.5, color: muted)),
                  Text(ago(c['created_at']), style: body(11.5, color: faint)),
                  const SizedBox(height: 8),
                  Row(children: [
                    Expanded(child: GhostButton(label: tr('Скасувати'), compact: true, color: dangerSoft, onPressed: () => _cancel(c))),
                    const SizedBox(width: 8),
                    Expanded(child: PrimaryButton(label: tr('Видано'), icon: LucideIcons.check, compact: true, onPressed: () => _pay(c))),
                  ]),
                ]),
              ),
          ],
        ),
      ])),
    ]);
  }
}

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
          Expanded(child: MetricTile(caps: true, label: tr('Борг перед учасниками'), value: hryvniaShort(totals['balances']), icon: LucideIcons.usersRound)),
          const SizedBox(width: 8),
          Expanded(child: MetricTile(caps: true, label: tr('Депозити'), value: hryvniaShort(totals['deposits']), icon: LucideIcons.piggyBank)),
        ]),
        const SizedBox(height: 6),
        Text(tr('На видачу: {v} · видано за тиждень: {v2}', {'v': hryvnia(totals['pending_cashouts']), 'v2': hryvnia(totals['paid_week'])}), style: body(12, color: muted)),
      ],
      const SizedBox(height: 12),
      _card(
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
        _card(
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
        _card(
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
        _card(
          title: scope == 'family' ? tr('Казна за 8 тижнів') : tr('Мій баланс за 8 тижнів'),
          icon: LucideIcons.chartColumn,
          children: [_BankChart(weeks: maps(ctx.data['chart']))],
        ),
      _card(
        title: tr('Журнал операцій'),
        icon: LucideIcons.receipt,
        trailing: ctx.allowed('treasury.manage')
            ? SizedBox(
                width: 170,
                child: Segmented(
                  options: [SegmentOption('me', tr('Мої')), SegmentOption('family', tr('Уся сім’я'))],
                  selected: scope,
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

// ───────────────────────── Склад ─────────────────────────

class WarehouseTab extends StatelessWidget {
  const WarehouseTab({required this.ctx, super.key});
  final FamilyContext ctx;

  Future<void> _move(BuildContext context, Map<String, dynamic> item, String action) async {
    final quantity = TextEditingController(text: '1');
    final comment = TextEditingController();
    XFile? proof;
    Future<bool> send() async {
      final files = [if (proof != null) await http.MultipartFile.fromPath('proof', proof!.path, filename: proof!.name)];
      if (!context.mounted || !filled(context, {tr('Кількість'): quantity})) return false;
      return ctx.act(
        context,
        () => ctx.api.upload(ctx.path('warehouse/move'), {'item_id': '${item['id']}', 'action': action, 'quantity': quantity.text.trim(), if (comment.text.trim().isNotEmpty) 'comment': comment.text.trim()}, files),
      );
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: '${action == 'take' ? 'Взяти' : 'Покласти'}: ${item['name']}',
      subtitle: tr('На складі {v} {v2}{v3}', {'v': item['quantity'], 'v2': item['unit'] ?? tr('шт'), 'v3': item['hourly_quota'] != null ? ' · ${tr('квота {n}/год', {'n': item['hourly_quota']})}' : ''}),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcField(controller: quantity, label: tr('Кількість'), keyboard: TextInputType.number),
            const SizedBox(height: 8),
            GcField(controller: comment, label: tr('Коментар (необов’язково)')),
            const SizedBox(height: 8),
            GhostButton(
              label: proof == null ? tr('Скриншот (необов’язково)') : tr('Скриншот додано'),
              icon: LucideIcons.image,
              onPressed: () async {
                final picked = await MediaPick.image(imageQuality: 90);
                if (picked != null) set(() => proof = picked);
              },
            ),
            const SizedBox(height: 14),
            SendButton(label: action == 'take' ? tr('Взяти') : tr('Покласти'), send: send),
          ]),
      ),
    );
  }

  Future<void> _editItem(BuildContext context, {Map<String, dynamic>? item}) async {
    final categories = mapOf(ctx.data['categories']);
    final name = TextEditingController(text: text(item?['name']) ?? '');
    final unit = TextEditingController(text: text(item?['unit']) ?? '');
    final quantity = TextEditingController(text: item == null ? '0' : '${item['quantity']}');
    final quota = TextEditingController(text: item?['hourly_quota'] == null ? '' : '${item!['hourly_quota']}');
    final minStock = TextEditingController(text: item?['min_stock'] == null ? '' : '${item!['min_stock']}');
    final comment = TextEditingController();
    var category = text(item?['category']) ?? (categories.keys.isEmpty ? 'other' : categories.keys.first);
    var archived = item?['is_archived'] == true;
    Future<bool> send() async {
      if (!filled(context, {tr('Назва'): name})) return false;
      final payload = {
        'category': category,
        'name': name.text.trim(),
        'unit': unit.text.trim().isEmpty ? null : unit.text.trim(),
        'quantity': int.tryParse(quantity.text.trim()),
        'hourly_quota': int.tryParse(quota.text.trim()),
        'min_stock': int.tryParse(minStock.text.trim()),
        if (item != null) 'is_archived': archived,
        if (item != null && comment.text.trim().isNotEmpty) 'comment': comment.text.trim(),
      };
      return ctx.act(context, () => item == null ? ctx.api.post(ctx.path('warehouse/items'), payload) : ctx.api.patch(ctx.path('warehouse/items/${item['id']}'), payload));
    }

    await showGcSheet<bool>(
      context,
      title: item == null ? tr('Нова позиція') : tr('Редагувати позицію'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcSelect<String>(value: categories.containsKey(category) ? category : null, expand: true, items: [for (final e in categories.entries) (e.key, '${e.value}')], onChanged: (v) => set(() => category = v ?? category)),
            const SizedBox(height: 8),
            GcField(controller: name, label: tr('Назва')),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: GcField(controller: quantity, label: tr('Кількість'), keyboard: TextInputType.number, dense: true)),
              const SizedBox(width: 8),
              Expanded(child: GcField(controller: unit, label: tr('Одиниця (шт)'), dense: true)),
            ]),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: GcField(controller: quota, label: tr('Квота за годину'), keyboard: TextInputType.number, dense: true)),
              const SizedBox(width: 8),
              Expanded(child: GcField(controller: minStock, label: tr('Мінімальний залишок'), keyboard: TextInputType.number, dense: true)),
            ]),
            if (item != null) ...[
              const SizedBox(height: 8),
              GcField(controller: comment, label: tr('Коментар до інвентаризації'), dense: true),
              SwitchListTile(contentPadding: EdgeInsets.zero, value: archived, title: Text(tr('В архіві'), style: body(14)), onChanged: (v) => set(() => archived = v)),
            ],
            const SizedBox(height: 12),
            SendButton(label: tr('Зберегти'), send: send),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tab = text(ctx.data['tab']) ?? 'stock';
    final items = maps(ctx.data['items']);
    final categories = mapOf(ctx.data['categories']);
    final logs = maps(ctx.data['logs']);
    final takers = maps(ctx.data['top_takers']);
    final manage = ctx.allowed('warehouse.manage');
    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final item in items) {
      grouped.putIfAbsent('${item['category']}', () => []).add(item);
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (ctx.allowed('warehouse.logs'))
        Segmented(
          options: [
            SegmentOption('stock', tr('Залишки')),
            SegmentOption('log', tr('Журнал')),
            SegmentOption('alerts', tr('Підозрілі'), count: intOf(mapOf(ctx.data['badges'])['alerts']) > 0 ? mapOf(ctx.data['badges'])['alerts'] : null),
          ],
          selected: tab,
          onSelect: (v) => ctx.reload(extra: {'tab': v}),
        ),
      const SizedBox(height: 10),
      Swap(id: tab, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (tab == 'stock') ...[
        if (manage) Align(alignment: Alignment.centerRight, child: GhostButton(label: tr('Позиція'), icon: LucideIcons.plus, compact: true, expand: false, onPressed: () => _editItem(context))),
        const SizedBox(height: 10),
        if (items.isEmpty) Glass(child: QuietEmpty(icon: LucideIcons.package, text: tr('Склад порожній'))),
        for (final entry in grouped.entries)
          _card(
            title: '${categories[entry.key] ?? entry.key}',
            icon: LucideIcons.package,
            children: [
              // Компактна сітка 2 в ряд — навіть одна позиція не тягнеться на всю ширину.
              LayoutBuilder(
                builder: (context, constraints) {
                  final tileW = (constraints.maxWidth - 8) / 2;
                  return Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final item in entry.value)
                        SizedBox(
                          width: tileW,
                          child: Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: item['low'] == true
                                  ? danger.withValues(alpha: 0.1)
                                  : (item['is_archived'] == true ? raised.withValues(alpha: 0.5) : raised),
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Row(children: [
                                  Expanded(
                                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                      FitText('${item['name']}${item['is_archived'] == true ? ' (архів)' : ''}', style: body(12.5, weight: FontWeight.w600), maxLines: 2),
                                      if (item['hourly_quota'] != null) Text(tr('квота {v}/год', {'v': item['hourly_quota']}), style: body(10.5, color: muted)),
                                    ]),
                                  ),
                                  Text('${item['quantity']}', style: display(16, color: item['low'] == true ? dangerSoft : ink)),
                                ]),
                                const SizedBox(height: 8),
                                Row(children: [
                                  Expanded(
                                    child: GhostButton(
                                      label: tr('Взяти'),
                                      icon: LucideIcons.upload,
                                      compact: true,
                                      onPressed: intOf(item['quantity']) > 0 && item['is_archived'] != true ? () => _move(context, item, 'take') : null,
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: GhostButton(
                                      label: tr('Покласти'),
                                      icon: LucideIcons.download,
                                      compact: true,
                                      onPressed: item['is_archived'] != true ? () => _move(context, item, 'put') : null,
                                    ),
                                  ),
                                  if (manage)
                                    IconButton(tooltip: tr('Редагувати'), 
                                      visualDensity: VisualDensity.compact,
                                      onPressed: () => _editItem(context, item: item),
                                      icon: Icon(LucideIcons.pencil, size: 16, color: muted),
                                    ),
                                ]),
                              ],
                            ),
                          ),
                        ),
                    ],
                  );
                },
              ),
            ],
          ),
      ],
      if (takers.isNotEmpty && tab != 'stock')
        _card(
          title: tr('Найбільше брали за добу'),
          icon: LucideIcons.trendingUp,
          children: [
            for (final t in takers)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(children: [
                  Expanded(child: Text(text(t['display']) ?? '', style: body(13).copyWith(fontFamily: 'monospace'))),
                  Text(tr('{v} шт · {v2} раз', {'v': t['total'], 'v2': t['times']}), style: body(12, color: muted)),
                ]),
              ),
          ],
        ),
      _card(
        title: tab == 'stock' ? tr('Мої останні дії') : (tab == 'alerts' ? tr('Підозріла активність') : tr('Журнал складу')),
        icon: tab == 'alerts' ? LucideIcons.triangleAlert : LucideIcons.history,
        children: [
          if (logs.isEmpty) QuietEmpty(icon: LucideIcons.package, text: tr('Записів немає')),
          for (final l in logs)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(
                  l['action'] == 'take' ? LucideIcons.upload : (l['action'] == 'put' ? LucideIcons.download : LucideIcons.boxes),
                  size: 18,
                  color: l['is_suspicious'] == true ? dangerSoft : muted,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${l['action_label']} ${l['quantity']} × ${l['item']}', style: body(13.5, weight: FontWeight.w600)),
                    if (text(l['member']) != null) Text(text(l['member'])!, style: body(12, color: soft).copyWith(fontFamily: 'monospace')),
                    if (text(l['comment']) != null) Text(text(l['comment'])!, style: body(12, color: muted)),
                    Text(tr('Залишок {v} · {v2}', {'v': l['quantity_after'], 'v2': ago(l['created_at'])}), style: body(11.5, color: faint)),
                  ]),
                ),
                if (text(l['proof_url']) != null)
                  IconButton(tooltip: tr('Відкрити скриншот'), visualDensity: VisualDensity.compact, onPressed: () => openAuthImages(context, [sitePathOf(text(l['proof_url'])!)], 0), icon: Icon(LucideIcons.image, size: 18, color: muted)),
              ]),
            ),
        ],
      ),
      ])),
    ]);
  }
}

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
        selected: tab,
        onSelect: (v) => ctx.reload(extra: {'tab': v}),
      ),
      const SizedBox(height: 10),
      Swap(id: tab, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (tab == 'members') ...[
        GcField(controller: query, label: tr('Нік, ID або обов’язки'), icon: LucideIcons.search, dense: true, onChanged: (_) => setState(() {})),
        const SizedBox(height: 8),
        Align(alignment: Alignment.centerRight, child: GhostButton(label: tr('Ранги й права'), icon: LucideIcons.keyRound, compact: true, expand: false, onPressed: _ranks)),
        const SizedBox(height: 8),
        if (ctx.data['absence'] is Map) ...[
          AbsenceCard(
            kind: 'family',
            id: intOf(ctx.family['id']),
            data: mapOf(ctx.data['absence']),
            act: (call) => ctx.act(context, () => call(ctx.api), keep: const {'tab': 'members'}),
          ),
          const SizedBox(height: 8),
        ],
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
        Expanded(child: MetricTile(caps: true, label: tr('Мої попередження'), value: '$myWarns/$limit', color: myWarns > 0 ? dangerSoft : green, icon: LucideIcons.shield)),
        const SizedBox(width: 8),
        Expanded(child: MetricTile(caps: true, label: tr('Термін дії попередження'), value: tr('{v} дн.', {'v': config['warn_days'] ?? 30}), icon: LucideIcons.gavel)),
      ]),
      const SizedBox(height: 8),
      MetricTile(caps: true, label: tr('При досягненні ліміту'), value: config['escalation'] == 'kick' ? tr('Виключення') : tr('Пониження рангу')),
      const SizedBox(height: 12),
      if (ctx.allowed('sanctions.issue'))
        _card(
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
      _card(
        title: tr('Історія'),
        icon: LucideIcons.shield,
        trailing: ctx.allowed('sanctions.issue')
            ? SizedBox(
                width: 160,
                child: Segmented(options: [SegmentOption('family', tr('Уся сім’я')), SegmentOption('me', tr('Мої'))], selected: scope, onSelect: (v) => ctx.reload(extra: {'scope': v})),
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
                if (scope == 'family') Text(text(p['member']) ?? '', style: body(12.5, color: soft).copyWith(fontFamily: 'monospace')),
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

// ───────────────────────── Події ─────────────────────────

class EventsTab extends StatelessWidget {
  const EventsTab({required this.ctx, super.key});
  final FamilyContext ctx;

  Future<void> _create(BuildContext context) async {
    final types = mapOf(ctx.data['types']);
    final title = TextEditingController();
    final description = TextEditingController();
    final points = TextEditingController(text: '${ctx.data['default_points'] ?? 5}');
    final reward = TextEditingController();
    var type = types.keys.isEmpty ? 'meeting' : types.keys.first;
    var when = DateTime.now().add(const Duration(hours: 2));
    Future<bool> send() async {
      if (!filled(context, {tr('Назва'): title})) return false;
      return ctx.act(context, () => ctx.api.post(ctx.path('events'), {
        'title': title.text.trim(),
        'type': type,
        'description': description.text.trim(),
        'starts_at': when.toUtc().toIso8601String(),
        'points': int.tryParse(points.text.trim()),
        if (reward.text.trim().isNotEmpty) 'reward': reward.text.trim(),
      }));
    }

    await showGcSheet<bool>(
      context,
      title: tr('Нова подія'),
      subtitle: tr('Подію буде анонсовано в чаті сім’ї.'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcField(controller: title, label: tr('Назва')),
            const SizedBox(height: 8),
            GcSelect<String>(value: type, expand: true, items: [for (final e in types.entries) (e.key, '${e.value}')], onChanged: (v) => set(() => type = v ?? type)),
            const SizedBox(height: 8),
            GhostButton(
              label: tr('{day} {v}, {v2}:{v3}', {'day': when.day, 'v': monthsGenitive[when.month - 1], 'v2': when.hour.toString().padLeft(2, '0'), 'v3': when.minute.toString().padLeft(2, '0')}),
              icon: LucideIcons.clock,
              onPressed: () async {
                final day = await pickGlassDate(context: context, initialDate: when, firstDate: DateTime.now().subtract(const Duration(days: 1)), lastDate: DateTime.now().add(const Duration(days: 365)));
                if (day == null || !context.mounted) return;
                final time = await pickGlassTime(context: context, initialTime: TimeOfDay.fromDateTime(when));
                if (time == null) return;
                set(() => when = DateTime(day.year, day.month, day.day, time.hour, time.minute));
              },
            ),
            const SizedBox(height: 8),
            GcField(controller: description, label: tr('Опис (необов’язково)'), maxLines: 3),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: GcField(controller: points, label: tr('Бали'), keyboard: TextInputType.number, dense: true)),
              const SizedBox(width: 8),
              Expanded(child: GcField(controller: reward, label: tr('Нагорода, ₴'), keyboard: TextInputType.number, dense: true)),
            ]),
            const SizedBox(height: 14),
            SendButton(label: tr('Створити'), send: send),
          ]),
        ),
      ),
    );
  }

  Future<void> _close(BuildContext context, Map<String, dynamic> event) async {
    final roster = maps(ctx.data['roster']);
    final attended = {for (final a in maps(event['attendance'])) intOf(a['member_id'])};
    final ok = await showGcSheet<String>(
      context,
      title: tr('Підсумок: {v}', {'v': event['title']}),
      subtitle: tr('Позначте присутніх — їм нарахуються бали й нагорода.'),
      height: MediaQuery.sizeOf(context).height * 0.8,
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.symmetric(horizontal: 12), children: [
              for (final m in roster)
                CheckboxListTile(
                  value: attended.contains(intOf(m['id'])),
                  title: Text('${m['display']}', style: body(14).copyWith(fontFamily: 'monospace')),
                  onChanged: (v) => set(() => v == true ? attended.add(intOf(m['id'])) : attended.remove(intOf(m['id']))),
                ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 20),
            child: Row(children: [
              Expanded(child: GhostButton(label: tr('Скасувати подію'), color: dangerSoft, compact: true, onPressed: () => Navigator.pop(sheet, 'cancel'))),
              const SizedBox(width: 8),
              Expanded(child: PrimaryButton(label: tr('Зберегти ({v})', {'v': attended.length}), compact: true, onPressed: () => Navigator.pop(sheet, 'close'))),
            ]),
          ),
        ]),
      ),
    );
    if (ok == null || !context.mounted) return;
    await ctx.act(context, () => ctx.api.post(ctx.path('events/${event['id']}/close'), {'attended': attended.toList(), 'cancelled': ok == 'cancel'}));
  }

  @override
  Widget build(BuildContext context) {
    final events = maps(ctx.data['events']);
    final planned = events.where((e) => e['status'] == 'planned').toList();
    final past = events.where((e) => e['status'] != 'planned').toList();
    Widget eventCard(Map<String, dynamic> e) {
      final attendance = maps(e['attendance']);
      final isPlanned = e['status'] == 'planned';
      return Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(text(e['title']) ?? '', style: body(15, weight: FontWeight.w700))),
              Pill(label: text(e['type_label']) ?? ''),
            ]),
            const SizedBox(height: 4),
            Text('${fullDate(e['starts_at'])}, ${clock(e['starts_at'])}', style: body(12.5, color: muted)),
            if (e['place'] is Map)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: () => context.push(appPathFor(text(mapOf(e['place'])['href']))),
                  icon: const Icon(LucideIcons.mapPin, size: 16),
                  label: Text(text(mapOf(e['place'])['title']) ?? ''),
                ),
              ),
            if (text(e['description']) != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(text(e['description'])!, style: body(13, color: soft))),
            const SizedBox(height: 6),
            Text(
              [
                tr('{v} балів', {'v': e['points']}),
                if (intOf(e['reward']) > 0) hryvnia(e['reward']),
                '${attendance.length} ${isPlanned ? 'йдуть' : 'були'}',
                if (text(e['creator']) != null) tr('створив {v}', {'v': e['creator']}),
              ].join(' · '),
              style: body(12, color: faint),
            ),
            if (!isPlanned) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(label: e['status'] == 'done' ? tr('Завершено') : tr('Скасовано'), color: e['status'] == 'done' ? green : muted)),
            if (isPlanned) ...[
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                  child: e['going'] == true
                      ? GhostButton(label: tr('Не піду'), compact: true, onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('events/${e['id']}/rsvp'), {'going': false})))
                      : PrimaryButton(label: tr('Піду'), icon: LucideIcons.check, compact: true, onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('events/${e['id']}/rsvp'), {'going': true}))),
                ),
                if (ctx.allowed('events.manage')) ...[
                  const SizedBox(width: 8),
                  Expanded(child: GhostButton(label: tr('Підсумок'), icon: LucideIcons.listChecks, compact: true, onPressed: () => _close(context, e))),
                ],
              ]),
              if (text(e['checkin_code']) case final code?)
                Padding(padding: const EdgeInsets.only(top: 10), child: Text(tr('Код відмітки: {code} — назвіть його на початку.', {'code': code}), style: body(13, color: gold, weight: FontWeight.w600)))
              else if (e['checkin_open'] == true && e['my_status'] != 'attended') ...[
                const SizedBox(height: 8),
                GhostButton(
                  label: tr('Відмітитися кодом'),
                  icon: LucideIcons.keyRound,
                  compact: true,
                  onPressed: () async {
                    final code = await askText(context, tr('Код відмітки'), hint: tr('Код від організатора'), action: tr('Відмітитися'));
                    if (code == null || code.trim().isEmpty || !context.mounted) return;
                    await ctx.act(context, () => ctx.api.post(ctx.path('events/${e['id']}/checkin'), {'code': code.trim()}));
                  },
                ),
              ],
            ],
          ]),
        ),
      );
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(child: Text(tr('Заплановані'), style: display(18))),
        if (ctx.allowed('events.manage')) PrimaryButton(label: tr('Нова подія'), icon: LucideIcons.calendarDays, compact: true, expand: false, onPressed: () => _create(context)),
      ]),
      const SizedBox(height: 10),
      if (planned.isEmpty) Glass(child: QuietEmpty(icon: LucideIcons.calendarDays, text: tr('Запланованих подій немає'))),
      for (final e in planned) eventCard(e),
      if (past.isNotEmpty) ...[
        SectionLabel(tr('Минулі')),
        for (final e in past) eventCard(e),
      ],
    ]);
  }
}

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
    Segmented(options: [for (final e in periods.entries) SegmentOption(e.key, '${e.value}')], selected: period, onSelect: (v) => ctx.reload(extra: {'period': v})),
    const SizedBox(height: 6),
    Text(tr('Враховуються: {v}', {'v': counted.join(', ')}), textAlign: TextAlign.right, style: body(11.5, color: muted)),
    const SizedBox(height: 10),
    if (rows.isEmpty) Glass(child: QuietEmpty(icon: LucideIcons.chartNoAxesColumnIncreasing, text: tr('Даних за цей період ще немає'))),
    for (var i = 0; i < podium.length; i++)
      Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Glass(
          child: Column(children: [
            Icon(LucideIcons.trophy, color: medals[i], size: 30),
            const SizedBox(height: 6),
            Text(text(podium[i]['display']) ?? '', style: body(14, weight: FontWeight.w600).copyWith(fontFamily: 'monospace')),
            const SizedBox(height: 4),
            RankPill(rank: podium[i]['rank'], title: text(podium[i]['rank_title'])),
            const SizedBox(height: 8),
            Text('${podium[i]['points']}', style: display(26)),
            Text(tr('балів · {v}', {'v': hryvnia(podium[i]['earned'])}), style: body(12, color: muted)),
          ]),
        ),
      ),
    if (rows.isNotEmpty)
      Glass(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
        child: Column(children: [
          Row(children: [
            SizedBox(width: 26, child: Text('#', style: body(11, color: faint))),
            Expanded(child: Text(tr('УЧАСНИК'), style: body(11, color: faint, weight: FontWeight.w700))),
            SizedBox(width: 56, child: Text(tr('БІЗВАРИ'), textAlign: TextAlign.center, style: body(11, color: faint, weight: FontWeight.w700))),
            SizedBox(width: 44, child: Text(tr('КОНТР.'), textAlign: TextAlign.center, style: body(11, color: faint, weight: FontWeight.w700))),
            SizedBox(width: 44, child: Text(tr('БАЛИ'), textAlign: TextAlign.right, style: body(11, color: faint, weight: FontWeight.w700))),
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
                    FitText(text(r['display']) ?? '', style: body(12.5).copyWith(fontFamily: 'monospace')),
                    Text(text(r['rank_title']) ?? '', style: body(11, color: muted)),
                  ]),
                ),
                SizedBox(width: 56, child: Text('${r['bizwar_wins']}/${r['bizwar_losses']}', textAlign: TextAlign.center, style: body(12, color: soft))),
                SizedBox(width: 44, child: Text('${r['contracts']}', textAlign: TextAlign.center, style: body(12, color: soft))),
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

// ───────────────────────── Налаштування ─────────────────────────

class SettingsTab extends StatefulWidget {
  const SettingsTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  State<SettingsTab> createState() => _SettingsTabState();
}

class _SettingsTabState extends SafeState<SettingsTab> {
  late final profile = mapOf(widget.ctx.data['profile']);
  late final name = TextEditingController(text: text(profile['name']) ?? '');
  late final tag = TextEditingController(text: text(profile['tag']) ?? '');
  late final description = TextEditingController(text: text(profile['description']) ?? '');
  late bool recruiting = profile['is_recruiting'] == true;
  late final serverInfo = mapOf(widget.ctx.data['server']);
  late int? serverId = serverInfo['current'] is num ? (serverInfo['current'] as num).toInt() : null;
  XFile? logo;
  XFile? cover;

  /// Плоска копія налаштувань `group.key` → значення (числа редагуються текстом).
  late final Map<String, dynamic> values = {
    for (final group in mapOf(widget.ctx.data['settings']).entries)
      for (final item in mapOf(group.value).entries) '${group.key}.${item.key}': item.value,
  };
  late final Map<String, TextEditingController> numbers = {
    for (final e in values.entries)
      if (e.value is num) e.key: TextEditingController(text: _num(e.value)),
  };

  late final hooks = mapOf(widget.ctx.data['webhooks']);

  FamilyContext get ctx => widget.ctx;

  static String _num(dynamic v) => v is double && v == v.roundToDouble() ? '${v.toInt()}' : '$v';

  @override
  void dispose() {
    for (final c in [name, tag, description, ...numbers.values]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _saveProfile() async {
    final files = [
      if (logo != null) await http.MultipartFile.fromPath('logo', logo!.path, filename: logo!.name),
      if (cover != null) await http.MultipartFile.fromPath('cover', cover!.path, filename: cover!.name),
    ];
    if (!mounted) return;
    await ctx.act(context, () => ctx.api.upload(ctx.path('settings/profile'), {
          'name': name.text.trim(),
          'tag': tag.text.trim().toUpperCase(),
          'description': description.text.trim(),
          'is_recruiting': recruiting ? '1' : '0',
        }, files));
  }

  Future<void> _saveRules() async {
    final payload = <String, dynamic>{};
    for (final e in values.entries) {
      final parts = e.key.split('.');
      final group = (payload[parts[0]] ??= <String, dynamic>{}) as Map<String, dynamic>;
      group[parts[1]] = numbers.containsKey(e.key) ? (num.tryParse(numbers[e.key]!.text.trim().replaceAll(',', '.')) ?? e.value) : e.value;
    }
    await ctx.act(context, () => ctx.api.put(ctx.path('settings'), payload));
  }

  Widget _number(String key, String label) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: LabeledField(label: label, child: GcField(controller: numbers[key] ?? TextEditingController(), label: label, keyboard: const TextInputType.numberWithOptions(decimal: true), dense: true)),
      );

  Widget _toggle(String key, String label) => SwitchListTile(
        contentPadding: EdgeInsets.zero,
        dense: true,
        value: values[key] == true,
        title: Text(label, style: body(14)),
        onChanged: (v) => setState(() => values[key] = v),
      );

  Widget _group(String title, List<Widget> children) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(title, style: body(14, weight: FontWeight.w700)), const SizedBox(height: 10), ...children]),
      );

  @override
  Widget build(BuildContext context) {
    final digest = mapOf(ctx.data['digest']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _card(
        title: tr('Профіль сім’ї'),
        icon: LucideIcons.settings,
        children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Column(children: [
              logo != null ? ClipRRect(borderRadius: BorderRadius.circular(20), child: Image(image: XFileImage(logo!), width: 84, height: 84, fit: BoxFit.cover)) : FamilyLogo(family: ctx.family, size: 84),
              const SizedBox(height: 8),
              GhostButton(label: tr('Логотип'), icon: LucideIcons.image, compact: true, expand: false, onPressed: () async {
                final p = await MediaPick.image(maxWidth: 1000, imageQuality: 90);
                if (p != null) setState(() => logo = p);
              }),
              const SizedBox(height: 6),
              GhostButton(label: cover == null ? tr('Обкладинка') : tr('Обрано'), icon: LucideIcons.wallpaper, compact: true, expand: false, onPressed: () async {
                final p = await MediaPick.image(maxWidth: 2400, imageQuality: 90);
                if (p != null) setState(() => cover = p);
              }),
            ]),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                LabeledField(label: tr('Назва'), child: GcField(controller: name, label: tr('Назва'), dense: true)),
                const SizedBox(height: 8),
                LabeledField(label: tr('Тег'), child: GcField(controller: tag, label: 'TAG', dense: true)),
              ]),
            ),
          ]),
          SizedBox(height: 8),
          LabeledField(label: tr('Опис'), child: GcField(controller: description, label: tr('Опис'), maxLines: 5, minLines: 3)),
          SwitchListTile(contentPadding: EdgeInsets.zero, value: recruiting, title: Text(tr('Набір відкрито'), style: body(14)), onChanged: (v) => setState(() => recruiting = v)),
          PrimaryButton(label: tr('Зберегти профіль'), onPressed: _saveProfile),
        ],
      ),
      // Сервер сім’ї: засновник переносить сім’ю на інший сервер (раз на тиждень, тег має бути вільним).
      if (serverInfo['can_change'] == true)
        _card(
          title: tr('Сервер сім’ї'),
          icon: LucideIcons.server,
          subtitle: tr('Перенесіть сім’ю на інший сервер. Тег має бути вільним на новому сервері; змінювати сервер можна раз на тиждень.'),
          children: [
            GcSelect<int>(
              expand: true,
              value: serverId,
              items: [for (final s in maps(serverInfo['servers'])) (intOf(s['id']), text(s['name']) ?? '')],
              onChanged: (v) => setState(() => serverId = v),
            ),
            const SizedBox(height: 10),
            PrimaryButton(
              label: tr('Змінити сервер'),
              icon: LucideIcons.arrowRightLeft,
              onPressed: serverId == null || serverId == intOf(serverInfo['current'])
                  ? null
                  : () async {
                      if (!await confirm(context, tr('Перенести сім’ю на інший сервер?'))) return;
                      if (!context.mounted) return;
                      await ctx.act(context, () => ctx.api.put(ctx.path('settings/server'), {'server_id': serverId}));
                    },
            ),
          ],
        ),
      // Шаблони: готовий стиль або налаштування сім’ї свого сервера одним дотиком (лише лідер).
      if (ctx.allowed('owner') && ctx.data['templates'] is Map)
        _card(
          title: tr('Шаблони сімей'),
          icon: LucideIcons.layoutTemplate,
          subtitle: tr('Ранги, ставки, цілі й статут одним кліком — готовий стиль або налаштування сім’ї вашого сервера.'),
          children: [
            for (final t in maps(mapOf(ctx.data['templates'])['list']))
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(text(t['name']) ?? '', style: body(14, weight: FontWeight.w600)),
                subtitle: Text(text(t['note']) ?? '', style: body(12, color: soft)),
                trailing: const Icon(LucideIcons.chevronRight, size: 18),
                onTap: () async {
                  if (!await confirm(context, tr('Застосувати шаблон «{name}»?', {'name': text(t['name']) ?? ''}), text: tr('Зміняться назви рангів, ставки звітів, тижневі цілі й статут (старий статут лишиться в історії версій). Склад і гроші не змінюються.'))) return;
                  if (!context.mounted) return;
                  await ctx.act(context, () => ctx.api.post(ctx.path('settings/template'), {'key': t['key']}));
                },
              ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: mapOf(ctx.data['templates'])['shared'] == true,
              title: Text(tr('Показувати наші ранги, ставки й статут сім’ям нашого сервера як шаблон'), style: body(14)),
              onChanged: (v) => ctx.act(context, () => ctx.api.post(ctx.path('settings/template/share'), {'share': v})),
            ),
          ],
        ),
      _card(
        title: tr('Правила й ставки'),
        icon: LucideIcons.listChecks,
        subtitle: tr('Кожна зміна записується в журнал аудиту (було → стало). Нові ставки діють для звітів, схвалених після збереження.'),
        children: [
          _group(tr('Ставки винагород'), [
            _number('rates.bizwar_win', tr('Бізвар — перемога, ₴')),
            _number('rates.bizwar_loss', tr('Бізвар — поразка, ₴')),
            _number('rates.contract_light', tr('Контракт легкий, ₴')),
            _number('rates.contract_medium', tr('Контракт середній, ₴')),
            _number('rates.contract_heavy', tr('Контракт важкий, ₴')),
            _number('rates.investment_cashback', tr('Кешбек з інвестицій, %')),
          ]),
          _group(tr('Звіти'), [
            _number('reports.deadline_hours', tr('Дедлайн подання, год')),
            _number('reports.contract_daily_limit', tr('Ліміт контрактів на день (кожного рівня)')),
            _toggle('reports.require_proof', tr('Скриншот обов’язковий')),
            _number('reports.max_proofs', tr('Максимум скриншотів')),
          ]),
          _group(tr('Депозити'), [
            _toggle('deposits.enabled', tr('Депозити увімкнено')),
            _number('deposits.daily_rate', tr('Ставка на день, %')),
            _number('deposits.weekly_rate', tr('Ставка на тиждень, %')),
            _number('deposits.min_amount', tr('Мінімальна сума, ₴')),
            _number('deposits.max_days', tr('Максимум днів')),
            _number('deposits.max_weeks', tr('Максимум тижнів')),
          ]),
          _group(tr('Рейтинг'), [
            _toggle('rating.bizwar', tr('Враховувати бізвари')),
            _toggle('rating.contracts', tr('Враховувати контракти')),
            _toggle('rating.investments', tr('Враховувати інвестиції')),
            _toggle('rating.events', tr('Враховувати події')),
            _number('rating.points_bizwar_win', tr('Бали: перемога')),
            _number('rating.points_bizwar_loss', tr('Бали: поразка')),
            _number('rating.points_contract_light', tr('Бали: легкий контракт')),
            _number('rating.points_contract_medium', tr('Бали: середній контракт')),
            _number('rating.points_contract_heavy', tr('Бали: важкий контракт')),
            _number('rating.points_per_1000', tr('Бали за кожні 1000 ₴ інвестицій')),
            _number('rating.points_event', tr('Бали за подію (типово)')),
          ]),
          _group(tr('Дисципліна'), [
            _number('discipline.warn_days', tr('Попередження діє, днів')),
            _number('discipline.warn_limit', tr('Ліміт попереджень')),
            LabeledField(
              label: tr('Після ліміту'),
              child: GcSelect<String>(
                value: '${values['discipline.escalation'] ?? 'demote'}',
                expand: true,
                items: [('demote', tr('Знизити ранг')), ('kick', tr('Виключити'))],
                onChanged: (v) => setState(() => values['discipline.escalation'] = v ?? 'demote'),
              ),
            ),
          ]),
          _group(tr('Виплати'), [_number('cashout.min_amount', tr('Мінімальний вивід, ₴'))]),
          _group(tr('Тижневий звіт'), [
            _toggle('digest.enabled', tr('Щотижневий звіт (нд 23:59)')),
            _toggle('digest.chat', tr('Публікувати в чат сім’ї')),
          ]),
          PrimaryButton(label: tr('Зберегти правила'), onPressed: _saveRules),
        ],
      ),
      _card(
        title: tr('Тривоги в чаті сім’ї'),
        icon: LucideIcons.siren,
        subtitle: tr('У чат сім’ї прийде повідомлення про початок і відбій тривоги в обраному місці.'),
        children: [
          // Те саме дерево місць, що й у розділі «Тривоги».
          LabeledField(
            label: tr('Місце'),
            hint: text(mapOf(hooks['alerts'])['path']),
            child: Row(children: [
              Expanded(
                child: GhostButton(
                  label: text(mapOf(hooks['alerts'])['name']) ?? tr('Оберіть місце'),
                  icon: LucideIcons.siren,
                  compact: true,
                  onPressed: () async {
                    final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const AlertPlacePickerPage()));
                    if (id != null && context.mounted) await ctx.act(context, () => ctx.api.put(ctx.path('settings/webhooks'), {'alerts': id}));
                  },
                ),
              ),
              if (hooks['alerts'] != null)
                TextButton(onPressed: () => ctx.act(context, () => ctx.api.put(ctx.path('settings/webhooks'), {'clear': 'alerts'})), child: Text(tr('Вимкнути'), style: body(12.5, color: dangerSoft))),
            ]),
          ),
        ],
      ),
      _card(
        title: tr('Тижневий звіт'),
        icon: LucideIcons.clipboardList,
        subtitle: tr('Попередній перегляд: {v} учасників · разом {v2}', {'v': digest['members'] ?? 0, 'v2': hryvnia(digest['total'])}),
        trailing: GhostButton(
          label: tr('Надіслати зараз'),
          icon: LucideIcons.send,
          compact: true,
          expand: false,
          onPressed: () async {
            if (await confirm(context, tr('Надіслати тижневий звіт зараз?'), action: tr('Надіслати')) && context.mounted) {
              await ctx.act(context, () => ctx.api.post(ctx.path('settings/digest')));
            }
          },
        ),
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.25), borderRadius: BorderRadius.circular(12)),
            child: Text(text(digest['text']) ?? '', style: body(12.5, color: soft).copyWith(fontFamily: 'monospace', height: 1.4)),
          ),
        ],
      ),
      if (ctx.data['can_delete'] == true) ...[
        const SizedBox(height: 12),
        Glass(
          border: danger,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Видалення сім’ї'), icon: LucideIcons.trash2),
            const SizedBox(height: 8),
            Text(tr('Сім’я зникне для всіх учасників разом зі штабом, банком і складом.'), style: body(13, color: muted)),
            const SizedBox(height: 12),
            DangerButton(
              label: tr('Видалити сім’ю'),
              icon: LucideIcons.trash2,
              expand: true,
              onPressed: () async {
                final slug = text(ctx.family['slug']) ?? ctx.slug;
                final typed = await askText(context, tr('Підтвердження видалення'), hint: tr('Введіть «{slug}»', {'slug': slug}), action: tr('Видалити'));
                if (typed == null || !context.mounted) return;
                if (typed.trim() != slug) {
                  toast(context, tr('Введіть адресу сім’ї, щоб підтвердити видалення.'));
                  return;
                }
                if (await attempt(context, () => ctx.api.delete(familyPath(ctx.slug), {'confirm': slug})) && context.mounted) {
                  context.go('/families');
                }
              },
            ),
          ]),
        ),
      ],
    ]);
  }
}

/// Календар змін і чергувань — як на сайті (/f/{slug}/shifts): тиждень, хто чергує, «Взяти» й «Відмовитися»;
/// керівництво створює зміни й призначає учасників.
class ShiftsTab extends StatelessWidget {
  const ShiftsTab({required this.ctx, super.key});
  final FamilyContext ctx;

  Future<void> _create(BuildContext context) async {
    final title = TextEditingController();
    DateTime start = DateTime.now().add(const Duration(hours: 1));
    double hours = 2;
    // Завдання зміни: зараховується кожному окремо зі схвалених звітів.
    final goalTypes = mapOf(ctx.data['goal_types']);
    final tiers = mapOf(ctx.data['tiers']);
    String? goalType;
    String? goalTier;
    final goalCount = TextEditingController(text: '1');
    Future<bool> send() async {
      if (title.text.trim().length < 2) {
        toast(context, tr('Напишіть назву'), kind: ToastKind.error);
        return false;
      }
      return ctx.act(context, () => ctx.api.post(ctx.path('shifts'), {
        'title': title.text.trim(),
        'starts_at': start.toUtc().toIso8601String(),
        'hours': hours,
        if (goalType != null) ...{'goal_type': goalType, 'goal_tier': goalTier, 'goal_count': int.tryParse(goalCount.text) ?? 1},
      }));
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Нова зміна'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          GcField(controller: title, label: tr('Назва, напр. «Чергування на складі»')),
          const SizedBox(height: 10),
          GhostButton(
            label: '${shortStamp(start.toIso8601String())} ${clock(start.toIso8601String())}',
            icon: LucideIcons.calendarClock,
            onPressed: () async {
              final d = await pickGlassDate(context: sheet, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 60)), initialDate: start);
              if (d == null || !sheet.mounted) return;
              final t = await pickGlassTime(context: sheet, initialTime: TimeOfDay.fromDateTime(start));
              if (t == null) return;
              setSheet(() => start = DateTime(d.year, d.month, d.day, t.hour, t.minute));
            },
          ),
          const SizedBox(height: 10),
          Row(children: [
            Text(tr('Тривалість: {n} год', {'n': hours % 1 == 0 ? hours.toInt() : hours}), style: body(13.5)),
            Expanded(child: ControlLabel(tr('Тривалість: {n} год', {'n': hours % 1 == 0 ? hours.toInt() : hours}), child: Slider(value: hours, min: 0.5, max: 12, divisions: 23, onChanged: (v) => setSheet(() => hours = v)))),
          ]),
          GlassDropdown<String>(
            value: goalType,
            label: tr('Завдання зміни'),
            items: [
              DropdownMenuItem(value: null, child: Text(tr('Без завдання'))),
              for (final e in goalTypes.entries) DropdownMenuItem(value: e.key, child: Text(tr('${e.value}'))),
            ],
            onChanged: (v) => setSheet(() => goalType = v),
          ),
          if (goalType == 'contract') ...[
            const SizedBox(height: 8),
            GlassDropdown<String>(
              value: goalTier,
              label: tr('Складність'),
              items: [
                DropdownMenuItem(value: null, child: Text(tr('Будь-яка'))),
                for (final e in tiers.entries) DropdownMenuItem(value: e.key, child: Text(tr('${e.value}'))),
              ],
              onChanged: (v) => setSheet(() => goalTier = v),
            ),
          ],
          if (goalType != null) ...[
            const SizedBox(height: 8),
            GcField(controller: goalCount, label: tr('Скільки разів (кожному)'), keyboard: TextInputType.number),
          ],
          const SizedBox(height: 12),
          SendButton(label: tr('Створити'), send: send),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final shifts = maps(ctx.data['shifts']);
    final manage = ctx.allowed('events.manage');
    final week = mapOf(ctx.data['week']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _card(
        title: tr('Зміни й чергування'),
        icon: LucideIcons.calendarClock,
        subtitle: text(week['start']) != null ? tr('Тиждень з {d}', {'d': shortStamp(week['start'])}) : null,
        trailing: manage ? GhostButton(label: tr('Нова'), icon: LucideIcons.plus, compact: true, expand: false, onPressed: () => _create(context)) : null,
        children: [
          if (shifts.isEmpty) QuietEmpty(icon: LucideIcons.calendarClock, text: tr('Цього тижня змін немає.')),
          // Компактна сітка 2 в ряд — як на сайті, без розтягнутих на всю ширину днів.
          if (shifts.isNotEmpty)
            LayoutBuilder(
              builder: (context, constraints) {
                final tileW = (constraints.maxWidth - 8) / 2;
                return Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final s in shifts)
                      SizedBox(
                        width: tileW,
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              FitText(text(s['title']) ?? '', style: body(12.5, weight: FontWeight.w700), maxLines: 2),
                              const SizedBox(height: 2),
                              Text('${shortStamp(s['starts_at'])} ${clock(s['starts_at'])}–${clock(s['ends_at'])}', style: body(10.5, color: muted)),
                              const SizedBox(height: 4),
                              Row(children: [
                                if (s['member'] != null) ...[Icon(LucideIcons.crown, size: 12, color: gold), const SizedBox(width: 3)],
                                Flexible(child: FitText(mapOf(s['member'])['display'] != null ? '${mapOf(s['member'])['display']}' : tr('Вільна'), style: body(11, color: s['member'] == null ? green : soft))),
                              ]),
                              if (s['swap'] is Map) _ShiftSwap(ctx: ctx, shift: s),
                              const SizedBox(height: 8),
                              if (s['can_check_in'] == true) ...[
                                PrimaryButton(
                                  label: tr('Почав'),
                                  icon: LucideIcons.play,
                                  compact: true,
                                  onPressed: () => ctx.act(context, () async {
                                    final res = await ctx.api.post(ctx.path('shifts/${s['id']}/check-in'));
                                    final ends = DateTime.tryParse(text(s['ends_at']) ?? '');
                                    if (ends != null) unawaited(LiveCards.instance.shift(slug: ctx.slug, id: intOf(s['id']), title: text(s['title']) ?? '', endsAt: ends));
                                    return res;
                                  }),
                                ),
                                const SizedBox(height: 4),
                              ],
                              if (s['can_check_out'] == true) ...[
                                PrimaryButton(
                                  label: tr('Закінчив'),
                                  icon: LucideIcons.square,
                                  compact: true,
                                  onPressed: () => ctx.act(context, () async {
                                    final res = await ctx.api.post(ctx.path('shifts/${s['id']}/check-out'));
                                    unawaited(LiveCards.instance.cancelShift());
                                    return res;
                                  }),
                                ),
                                const SizedBox(height: 4),
                              ],
                              if (s['member'] == null)
                                PrimaryButton(label: tr('Взяти'), compact: true, onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('shifts/${s['id']}/claim'))))
                              else if (s['mine'] == true)
                                GhostButton(label: tr('Відмовитися'), compact: true, onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('shifts/${s['id']}/release'))))
                              else if (s['can_join'] == true)
                                GhostButton(label: tr('В напарники'), icon: LucideIcons.userRoundPlus, compact: true, onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('shifts/${s['id']}/join'))))
                              else if (s['partner'] != null)
                                GhostButton(
                                  label: s['partner'] == 'pending' ? tr('Скасувати') : tr('Вийти'),
                                  compact: true,
                                  onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('shifts/${s['id']}/leave'))),
                                ),
                              if (s['can_swap'] == true) ...[
                                const SizedBox(height: 6),
                                GhostButton(
                                  label: tr('Шукаю заміну'),
                                  icon: LucideIcons.repeat2,
                                  compact: true,
                                  onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('shifts/${s['id']}/swap'), {'note': ''})),
                                ),
                              ],
                              if (manage)
                                Align(
                                  alignment: Alignment.centerRight,
                                  child: IconButton(
                                    visualDensity: VisualDensity.compact,
                                    tooltip: tr('Видалити'),
                                    icon: Icon(LucideIcons.trash2, size: 16, color: dangerSoft),
                                    onPressed: () async {
                                      if (await confirm(context, tr('Видалити зміну?'), danger: true) && context.mounted) {
                                        await ctx.act(context, () => ctx.api.delete(ctx.path('shifts/${s['id']}')));
                                      }
                                    },
                                  ),
                                ),
                              if (s['goal'] is Map) _ShiftGoal(goal: mapOf(s['goal'])),
                              for (final p in maps(s['partners'])) _ShiftPartner(ctx: ctx, shift: s, partner: p),
                            ],
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
        ],
      ),
    ]);
  }
}

/// Завдання зміни: прогрес бригадира (у кожного напарника — свій, у рядку напарника).
class _ShiftGoal extends StatelessWidget {
  const _ShiftGoal({required this.goal});
  final Map<String, dynamic> goal;

  @override
  Widget build(BuildContext context) {
    final count = intOf(goal['count'], 1);
    final progress = intOf(goal['progress']).clamp(0, count);
    final done = goal['done'] == true;
    final color = done ? green : (goal['missed'] == true ? dangerSoft : primary);
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(LucideIcons.target, size: 14, color: color),
          const SizedBox(width: 6),
          Expanded(child: Text(tr(text(goal['label']) ?? ''), style: body(12.5, color: done ? green : soft))),
          Text('$progress/$count', style: body(12, color: muted)),
        ]),
        const SizedBox(height: 4),
        LinearProgressIndicator(value: count == 0 ? 0 : progress / count, minHeight: 5, borderRadius: BorderRadius.circular(9), color: color, backgroundColor: fg.withValues(alpha: 0.08)),
      ]),
    );
  }
}

/// Напарник зміни: бригадир схвалює заявки; у схваленого — свій прогрес завдання.
class _ShiftPartner extends StatelessWidget {
  const _ShiftPartner({required this.ctx, required this.shift, required this.partner});
  final FamilyContext ctx;
  final Map<String, dynamic> shift;
  final Map<String, dynamic> partner;

  @override
  Widget build(BuildContext context) {
    final pending = partner['status'] == 'pending';
    final goal = partner['goal'] is Map ? mapOf(partner['goal']) : null;
    final count = intOf(mapOf(shift['goal'])['count'], 1);
    final url = ctx.path('shifts/${shift['id']}/partners/${partner['id']}');
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Row(children: [
        Icon(LucideIcons.usersRound, size: 14, color: muted),
        const SizedBox(width: 6),
        Expanded(child: Text(text(partner['display']) ?? '', style: body(12.5, color: soft), overflow: TextOverflow.ellipsis)),
        if (pending) Text(tr('чекає'), style: body(12, color: gold)),
        if (goal != null) Text('${intOf(goal['progress']).clamp(0, count)}/$count', style: body(12, color: goal['done'] == true ? green : muted)),
        if (pending && shift['can_lead'] == true) ...[
          IconButton(tooltip: tr('Взяти в напарники'), visualDensity: VisualDensity.compact, icon: NeonIcon(LucideIcons.check, size: 18, color: green), onPressed: () => ctx.act(context, () => ctx.api.post(url, {'accept': true}))),
          IconButton(tooltip: tr('Відхилити'), visualDensity: VisualDensity.compact, icon: NeonIcon(LucideIcons.x, size: 18, color: muted), onPressed: () => ctx.act(context, () => ctx.api.post(url, {'accept': false}))),
        ],
      ]),
    );
  }
}

/// Обмін зміною: бригадир шукає заміну → хтось «Підмінити» → керівництво підтверджує.
class _ShiftSwap extends StatelessWidget {
  const _ShiftSwap({required this.ctx, required this.shift});
  final FamilyContext ctx;
  final Map<String, dynamic> shift;

  @override
  Widget build(BuildContext context) {
    final swap = mapOf(shift['swap']);
    final offer = swap['offer'] is Map ? mapOf(swap['offer']) : null;
    final path = ctx.path('shifts/${shift['id']}/swap');
    return Container(
      margin: const EdgeInsets.only(top: 6),
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(color: field, borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(LucideIcons.repeat2, size: 13, color: gold),
          const SizedBox(width: 4),
          Expanded(child: Text(tr('Шукає заміну'), style: body(11, weight: FontWeight.w700, color: gold))),
        ]),
        if (text(swap['note']) != null) Text(text(swap['note'])!, style: body(10.5, color: soft)),
        if (offer != null) Text(tr('Підмінить: {name} — чекає підтвердження', {'name': text(offer['display']) ?? ''}), style: body(10.5, color: soft)),
        if (swap['can_offer'] == true) ...[
          const SizedBox(height: 6),
          PrimaryButton(label: tr('Підмінити'), compact: true, onPressed: () => ctx.act(context, () => ctx.api.post('$path/offer'))),
        ],
        if (swap['can_decide'] == true) ...[
          const SizedBox(height: 6),
          PrimaryButton(label: tr('Підтвердити заміну'), compact: true, onPressed: () => ctx.act(context, () => ctx.api.post('$path/decide', {'accept': true}))), const SizedBox(height: 8),
          GhostButton(label: tr('Відхилити'), compact: true, onPressed: () => ctx.act(context, () => ctx.api.post('$path/decide', {'accept': false}))),
        ],
        if (shift['mine'] == true || swap['can_decide'] == true)
          TextButton(onPressed: () => ctx.act(context, () => ctx.api.delete(path)), child: Text(tr('Скасувати пошук'), style: body(11, color: muted))),
      ]),
    );
  }
}
