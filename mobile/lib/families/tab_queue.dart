import 'dart:async';
import 'package:material_ui/material_ui.dart';
import '../core/safe_state.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../families.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../media_pick.dart';
import 'tab_kit.dart';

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
        familyCard(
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
