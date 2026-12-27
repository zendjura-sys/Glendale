import 'dart:async';
import 'package:material_ui/material_ui.dart';
import '../core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../live_cards.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../ui/glass_controls.dart';
import 'tab_kit.dart';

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
      familyCard(
        title: tr('Зміни й чергування'),
        icon: LucideIcons.calendarClock,
        subtitle: text(week['start']) != null ? tr('Тиждень з {d}', {'d': shortStamp(week['start'])}) : null,
        trailing: manage ? GhostButton(label: tr('Нова'), icon: LucideIcons.plus, compact: true, expand: false, onPressed: () => _create(context)) : null,
        children: [
          if (shifts.isEmpty) QuietEmpty(icon: LucideIcons.calendarClock, text: tr('Цього тижня змін немає.')),
          // На телефоні — зміна в ряд, на планшеті — дві: назва, час і кнопки вміщаються цілком.
          if (shifts.isNotEmpty)
            LayoutBuilder(
              builder: (context, constraints) {
                final tileW = constraints.maxWidth < 560 ? constraints.maxWidth : (constraints.maxWidth - 8) / 2;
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
                              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Expanded(
                                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                    Text(text(s['title']) ?? '', style: body(14.5, weight: FontWeight.w600)),
                                    const SizedBox(height: 2),
                                    Text(shiftTime(s['starts_at'], s['ends_at']), style: body(12.5, color: muted)),
                                  ]),
                                ),
                                if (manage)
                                  IconButton(
                                    visualDensity: VisualDensity.compact,
                                    tooltip: tr('Видалити'),
                                    icon: Icon(LucideIcons.trash2, size: 17, color: muted),
                                    onPressed: () async {
                                      if (await confirm(context, tr('Видалити зміну?'), danger: true) && context.mounted) {
                                        await ctx.act(context, () => ctx.api.delete(ctx.path('shifts/${s['id']}')));
                                      }
                                    },
                                  ),
                              ]),
                              const SizedBox(height: 4),
                              Row(children: [
                                if (s['member'] != null) ...[Icon(LucideIcons.crown, size: 14, color: gold), const SizedBox(width: 5)],
                                Flexible(child: FitText(mapOf(s['member'])['display'] != null ? '${mapOf(s['member'])['display']}' : tr('Вільна'), style: body(13, color: s['member'] == null ? green : soft))),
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

/// «Сьогодні, 17:00–19:00», «25 груд., 08:00–11:00».
String shiftTime(dynamic from, dynamic to) {
  final start = DateTime.tryParse('$from')?.toLocal();
  final today = start != null && DateUtils.isSameDay(start, DateTime.now());
  return '${today ? tr('Сьогодні') : shortStamp(from)}, ${clock(from)}–${clock(to)}';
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
