import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/safe_state.dart';
import '../i18n.dart';
import 'public.dart';
import '../theme.dart';
import '../widgets.dart';
import 'tab_kit.dart';

/// Підвищення: мій поступ і екзамен на ранг, лідеру — хто готовий. Умови складають на сайті.
class PromotionsTab extends StatelessWidget {
  const PromotionsTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  Widget build(BuildContext context) {
    final mine = ctx.data['mine'] is Map ? mapOf(ctx.data['mine']) : null;
    final exam = mine?['exam'] is Map ? mapOf(mine!['exam']) : null;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (ctx.data['ready'] is List) ...[
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Готові до підвищення'), icon: LucideIcons.userCheck),
            const SizedBox(height: 8),
            if (maps(ctx.data['ready']).isEmpty) QuietEmpty(icon: LucideIcons.userCheck, text: tr('Поки ніхто не виконав умови')),
            for (final row in maps(ctx.data['ready'])) _ReadyRow(ctx: ctx, row: row),
          ]),
        ),
        const SizedBox(height: 12),
      ],
      if (mine == null)
        Glass(child: QuietEmpty(icon: LucideIcons.chevronsUp, text: tr('Для вашого наступного рангу умов не задано')))
      else
        PromotionCard(
          mine,
          action: exam == null || exam['passed'] == true || text(exam['again_at']) != null
              ? null
              : PrimaryButton(
                  label: exam['attempt'] is List ? tr('Продовжити екзамен') : tr('Почати екзамен'),
                  onPressed: () => _exam(context, exam),
                ),
        ),
      if (ctx.data['rules'] is List) ...[
        const SizedBox(height: 12),
        Text(tr('Умови до рангів і питання екзамену змінюють на сайті: Сім’я → Підвищення.'), style: body(12, color: muted)),
      ],
    ]);
  }

  Future<void> _exam(BuildContext context, Map<String, dynamic> exam) async {
    Map<String, dynamic>? started;
    // Розпочату спробу сервер віддає ту саму, тож закрити екран і повернутися можна.
    if (!await attempt(context, () async => started = mapOf(await ctx.api.post(ctx.path('promotions/exam')))) || !context.mounted) return;
    final questions = maps(started?['questions']);
    final result = await showGcSheet<Map<String, dynamic>>(
      context,
      title: tr('Екзамен'),
      subtitle: tr('Потрібно {pass}% правильних. Після невдалої спроби — пауза {hours} год.', {'pass': intOf(exam['pass']), 'hours': intOf(exam['pause_hours'])}),
      height: MediaQuery.sizeOf(context).height * 0.9,
      builder: (_) => _ExamSheet(ctx: ctx, questions: questions),
    );
    if (!context.mounted) return;
    if (result != null) {
      final score = tr('{score} з {total}', {'score': intOf(result['score']), 'total': intOf(result['total'])});
      toast(context, result['passed'] == true ? tr('Складено: {result}', {'result': score}) : tr('Не складено: {result}', {'result': score}));
    }
    await ctx.reload();
  }
}

/// «Шлях до рангу»: що виконано, а скільки ще лишилося — словом, не лише кольором.
class PromotionCard extends StatelessWidget {
  const PromotionCard(this.data, {this.action, super.key});
  final Map<String, dynamic> data;
  final Widget? action;

  static String label(String key) => switch (key) {
        'days' => tr('Днів у ранзі'),
        'reports' => tr('Схвалених звітів'),
        _ => tr('Відпрацьованих змін'),
      };

  static String _left(String key, int n) => tr('Лишилося: {what}', {
        'what': '$n ${switch (key) {
          'days' => plural(n, 'день', 'дні', 'днів'),
          'reports' => plural(n, 'звіт', 'звіти', 'звітів'),
          _ => plural(n, 'зміна', 'зміни', 'змін'),
        }}',
      });

  @override
  Widget build(BuildContext context) {
    final exam = data['exam'] is Map ? mapOf(data['exam']) : null;
    Widget row(String title, String note, double value, bool done) => MergeSemantics(
          child: Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                if (done) ...[Icon(LucideIcons.check, size: 15, color: green), const SizedBox(width: 6)],
                Expanded(child: Text(title, style: body(13.5))),
                const SizedBox(width: 8),
                Expanded(child: Text(note, textAlign: TextAlign.end, style: body(12.5, color: muted))),
              ]),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(99),
                child: LinearProgressIndicator(minHeight: 6, value: value.clamp(0, 1).toDouble(), color: done ? green : accent, backgroundColor: fg.withValues(alpha: 0.08)),
              ),
            ]),
          ),
        );
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Шлях до рангу «{rank}»', {'rank': data['title'] ?? ''}), icon: LucideIcons.chevronsUp),
        for (final n in maps(data['needs']))
          row(
            label('${n['key']}'),
            intOf(n['have']) >= intOf(n['need']) ? '${n['need']}' : _left('${n['key']}', intOf(n['need']) - intOf(n['have'])),
            intOf(n['have']) / (intOf(n['need']) > 0 ? intOf(n['need']) : 1),
            intOf(n['have']) >= intOf(n['need']),
          ),
        if (exam != null)
          row(
            tr('Екзамен'),
            exam['passed'] == true
                ? tr('Складено: {result}', {'result': text(exam['result']) ?? ''})
                : text(exam['again_at']) != null
                    ? tr('Спробувати знову можна {when}', {'when': '${shortStamp(exam['again_at'])} ${clock(exam['again_at'])}'})
                    : tr('Ще не складено'),
            exam['passed'] == true ? 1 : 0,
            exam['passed'] == true,
          ),
        if (data['clean'] == false) row(tr('Без діючих покарань'), tr('Спершу має зняти або сплисти покарання'), 0, false),
        if (data['ready'] == true) ...[
          const SizedBox(height: 12),
          Text(tr('Усі умови виконано. Рішення — за лідером.'), style: body(13, color: muted)),
        ],
        if (action != null) ...[const SizedBox(height: 14), action!],
      ]),
    );
  }
}

class _ReadyRow extends StatelessWidget {
  const _ReadyRow({required this.ctx, required this.row});
  final FamilyContext ctx;
  final Map<String, dynamic> row;

  Future<void> _decide(BuildContext context, String action) =>
      ctx.act(context, () => ctx.api.post(ctx.path('promotions/${mapOf(row['member'])['id']}'), {'action': action, 'rank': row['to_rank']}));

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          MemberTile(
            member: mapOf(row['member']),
            subtitle: [
              '→ ${row['to_title']}',
              if (row['away'] == true) tr('у відпустці'),
              for (final n in maps(row['needs'])) '${PromotionCard.label('${n['key']}')}: ${n['need']}',
              if (text(row['exam_result']) != null) '${tr('Екзамен')}: ${row['exam_result']}',
            ].join(' · '),
          ),
          const SizedBox(height: 6),
          Row(children: [
            Expanded(child: GhostButton(label: tr('Пізніше'), icon: LucideIcons.clock, compact: true, onPressed: () => _decide(context, 'later'))),
            const SizedBox(width: 8),
            Expanded(child: PrimaryButton(label: tr('Підвищити'), icon: LucideIcons.chevronsUp, compact: true, onPressed: () => _decide(context, 'promote'))),
          ]),
        ]),
      );
}

class _ExamSheet extends StatefulWidget {
  const _ExamSheet({required this.ctx, required this.questions});
  final FamilyContext ctx;
  final List<Map<String, dynamic>> questions;

  @override
  State<_ExamSheet> createState() => _ExamSheetState();
}

class _ExamSheetState extends SafeState<_ExamSheet> {
  late final answers = List<int?>.filled(widget.questions.length, null);

  Future<bool> _send() async {
    Map<String, dynamic>? result;
    final ok = await attempt(context, () async => result = mapOf(await widget.ctx.api.put(widget.ctx.path('promotions/exam'), {'answers': answers})));
    if (ok && mounted) Navigator.pop(context, result);
    return ok;
  }

  @override
  Widget build(BuildContext context) {
    final missing = answers.where((a) => a == null).length;
    return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
      for (final (i, item) in widget.questions.indexed) ...[
        Text('${i + 1}. ${text(item['q']) ?? ''}', style: body(14, weight: FontWeight.w600)),
        RadioGroup<int>(
          groupValue: answers[i],
          onChanged: (v) => setState(() => answers[i] = v),
          child: Column(children: [
            for (final (j, option) in (item['options'] is List ? item['options'] as List : const []).indexed)
              RadioListTile<int>(value: j, contentPadding: EdgeInsets.zero, title: Text('$option', style: body(14))),
          ]),
        ),
        const SizedBox(height: 10),
      ],
      SendButton(label: missing > 0 ? tr('Ще без відповіді: {n}', {'n': missing}) : tr('Здати'), send: missing > 0 ? null : _send),
    ]);
  }
}
