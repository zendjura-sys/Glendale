import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../shell.dart' show appPathFor;
import '../ui/glass_controls.dart';
import 'tab_kit.dart';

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
