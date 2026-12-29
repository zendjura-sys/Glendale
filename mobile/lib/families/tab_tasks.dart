import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/safe_state.dart';
import '../i18n.dart';
import '../theme.dart';
import '../widgets.dart';
import '../ui/glass_controls.dart';
import 'tab_kit.dart';

/// Справи сім’ї: доручення з виконавцем і строком.
class TasksTab extends StatelessWidget {
  const TasksTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  Widget build(BuildContext context) {
    final open = maps(ctx.data['open']);
    final done = maps(ctx.data['done']);
    final manage = ctx.can['tasks.manage'] == true;
    final groups = [
      (tr('Мої справи'), LucideIcons.clipboardCheck, [for (final t in open) if (t['mine'] == true) t]),
      (tr('Чекають охочого'), LucideIcons.hand, [for (final t in open) if (t['assignee'] is! Map) t]),
      (tr('В інших'), LucideIcons.usersRound, [for (final t in open) if (t['assignee'] is Map && t['mine'] != true) t]),
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (manage) ...[
        PrimaryButton(label: tr('Нова справа'), icon: LucideIcons.plus, onPressed: () => _edit(context)),
        const SizedBox(height: 12),
      ],
      if (open.isEmpty) Glass(child: QuietEmpty(icon: LucideIcons.clipboardList, text: tr('Відкритих справ немає'))),
      for (final (title, icon, rows) in groups)
        if (rows.isNotEmpty)
          familyCard(title: title, icon: icon, children: [
            for (final t in rows) TaskRow(ctx: ctx, task: t, onEdit: manage ? () => _edit(context, task: t) : null),
          ]),
      if (done.isNotEmpty) ...[
        if (open.isEmpty) const SizedBox(height: 12),
        familyCard(title: tr('Зроблено за місяць'), icon: LucideIcons.circleCheck, children: [for (final t in done) TaskRow(ctx: ctx, task: t)]),
      ],
    ]);
  }

  Future<void> _edit(BuildContext context, {Map<String, dynamic>? task}) => showGcSheet<bool>(
        context,
        form: true,
        title: task == null ? tr('Нова справа') : tr('Змінити справу'),
        builder: (_) => _TaskForm(ctx: ctx, task: task),
      );
}

/// Справа рядком: що, хто, до коли й головна кнопка; решта дій — у меню.
class TaskRow extends StatelessWidget {
  const TaskRow({required this.ctx, required this.task, this.onEdit, super.key});
  final FamilyContext ctx;
  final Map<String, dynamic> task;
  final VoidCallback? onEdit;

  static String day(dynamic value) {
    final d = DateTime.tryParse(text(value) ?? '');
    return d == null ? '' : '${d.day} ${monthsGenitive[d.month - 1]}';
  }

  @override
  Widget build(BuildContext context) {
    final can = mapOf(task['can']);
    final done = task['status'] == 'done';
    final taken = task['status'] == 'taken';
    final assignee = task['assignee'] is Map ? mapOf(task['assignee']) : null;
    final name = text(assignee?['name']) ?? '';
    final late = task['late'] == true;
    final path = 'tasks/${task['id']}';
    Future<void> act(String action) => ctx.act(context, () => ctx.api.post(ctx.path('$path/$action')));
    final menu = [
      if (can['done'] == true && !taken) (tr('Позначити зробленою'), () => act('done')),
      if (can['drop'] == true) (tr('Не можу взяти'), () => act('drop')),
      if (can['reopen'] == true) (tr('Відкрити знову'), () => act('reopen')),
      if (onEdit != null && can['edit'] == true) (tr('Змінити'), onEdit!),
      if (can['delete'] == true)
        (
          tr('Видалити'),
          () async {
            if (await confirm(context, tr('Видалити справу?'), action: tr('Видалити'), danger: true) && context.mounted) {
              await ctx.act(context, () => ctx.api.delete(ctx.path(path)));
            }
          }
        ),
    ];
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (assignee == null)
            CircleAvatar(radius: 18, backgroundColor: fg.withValues(alpha: 0.08), child: Icon(LucideIcons.userRound, size: 17, color: muted))
          else
            Avatar(name: name, url: text(mapOf(assignee['user'])['avatar_url']), size: 36),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(task['title']) ?? '', style: body(14.5, weight: FontWeight.w600, color: done ? muted : null)),
              if (text(task['note']) != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text('${task['note']}', style: body(13, color: soft).copyWith(height: 1.35))),
              const SizedBox(height: 3),
              Text(
                [
                  assignee == null
                      ? tr('Чекає охочого')
                      : taken
                          ? tr('{name} робить', {'name': name})
                          : done
                              ? tr('Готово · {name}', {'name': name})
                              : tr('Чекає: {name}', {'name': name}),
                  if (assignee?['away'] == true && !done) tr('у відпустці'),
                  if (text(task['due_on']) != null && !done && !late) tr('до {date}', {'date': day(task['due_on'])}),
                ].join(' · '),
                style: body(12.5, color: muted),
              ),
              if (late) Text(tr('Строк минув {date}', {'date': day(task['due_on'])}), style: body(12.5, color: gold, weight: FontWeight.w600)),
            ]),
          ),
          if (menu.isNotEmpty)
            PopupMenuButton<int>(
              tooltip: tr('Ще дії'),
              icon: Icon(LucideIcons.ellipsis, size: 20, color: muted),
              onSelected: (i) => menu[i].$2(),
              itemBuilder: (_) => [for (final (i, m) in menu.indexed) PopupMenuItem(value: i, child: Text(m.$1))],
            ),
        ]),
        if (can['take'] == true || (can['done'] == true && taken))
          Padding(
            padding: const EdgeInsets.only(top: 8, left: 48),
            child: Align(
              alignment: Alignment.centerLeft,
              child: can['take'] == true
                  ? PrimaryButton(label: tr('Візьму'), icon: LucideIcons.hand, compact: true, expand: false, onPressed: () => act('take'))
                  : task['mine'] == true
                      ? PrimaryButton(label: tr('Готово'), icon: LucideIcons.check, compact: true, expand: false, onPressed: () => act('done'))
                      : GhostButton(label: tr('Готово'), icon: LucideIcons.check, compact: true, expand: false, onPressed: () => act('done')),
            ),
          ),
      ]),
    );
  }
}

class _TaskForm extends StatefulWidget {
  const _TaskForm({required this.ctx, this.task});
  final FamilyContext ctx;
  final Map<String, dynamic>? task;

  @override
  State<_TaskForm> createState() => _TaskFormState();
}

class _TaskFormState extends SafeState<_TaskForm> {
  late final title = TextEditingController(text: text(widget.task?['title']) ?? '');
  late final note = TextEditingController(text: text(widget.task?['note']) ?? '');
  late int person = intOf(mapOf(widget.task?['assignee'])['id']);
  late DateTime? due = DateTime.tryParse(text(widget.task?['due_on']) ?? '');

  @override
  void dispose() {
    title.dispose();
    note.dispose();
    super.dispose();
  }

  static String _iso(DateTime d) => '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';

  Future<bool> _send() async {
    if (!filled(context, {tr('Що зробити'): title})) return false;
    final data = {'title': title.text.trim(), 'note': note.text.trim(), 'due_on': due == null ? null : _iso(due!), 'assignee_id': person == 0 ? null : person};
    final ctx = widget.ctx;
    final ok = await ctx.act(context, () => widget.task == null ? ctx.api.post(ctx.path('tasks'), data) : ctx.api.put(ctx.path('tasks/${widget.task!['id']}'), data));
    if (ok && mounted) Navigator.pop(context, true);
    return ok;
  }

  Future<void> _date() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final first = due != null && due!.isBefore(today) ? due! : today;
    final d = await pickGlassDate(context: context, initialDate: due ?? today, firstDate: first, lastDate: DateUtils.addDaysToDate(today, 365));
    if (d != null && mounted) setState(() => due = DateUtils.dateOnly(d));
  }

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GcField(controller: title, label: tr('Що зробити')),
        const SizedBox(height: 10),
        GcSelect<int>(
          value: person,
          expand: true,
          items: [(0, tr('Хто візьметься')), for (final p in maps(widget.ctx.data['people'])) (intOf(p['id']), text(p['name']) ?? '')],
          onChanged: (v) => setState(() => person = v ?? 0),
        ),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: GhostButton(label: due == null ? tr('До коли (за бажанням)') : tr('до {date}', {'date': TaskRow.day(_iso(due!))}), icon: LucideIcons.calendarClock, onPressed: _date)),
          if (due != null) IconButton(tooltip: tr('Без строку'), icon: Icon(LucideIcons.x, size: 18, color: muted), onPressed: () => setState(() => due = null)),
        ]),
        const SizedBox(height: 10),
        GcField(controller: note, label: tr('Коментар (за бажанням)'), maxLines: 3),
        const SizedBox(height: 14),
        SendButton(label: widget.task == null ? tr('Додати') : tr('Зберегти'), send: _send),
      ]);
}
