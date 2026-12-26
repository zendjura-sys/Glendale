import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'clans.dart' show ClanLogo;
import 'families.dart' show FamilyLogo;
import 'i18n.dart';
import 'music.dart' show PlaylistCover;
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';

/// Спільне для сімей і кланів: завдання дня, випробувальний термін, скріми, зал слави, плейлисти групи.

String _two(int v) => v.toString().padLeft(2, '0');

String _stamp(dynamic iso) {
  final t = DateTime.tryParse('${iso ?? ''}')?.toLocal();
  return t == null ? '' : '${_two(t.day)}.${_two(t.month)} ${_two(t.hour)}:${_two(t.minute)}';
}

String _day(dynamic iso) {
  final t = DateTime.tryParse('${iso ?? ''}')?.toLocal();
  return t == null ? '' : '${_two(t.day)}.${_two(t.month)}.${t.year}';
}

Widget _bar(int value, int max, {required bool done}) => ClipRRect(
  borderRadius: BorderRadius.circular(99),
  child: LinearProgressIndicator(minHeight: 6, value: (max > 0 ? value / max : 0).clamp(0, 1).toDouble(), color: done ? green : accent, backgroundColor: fg.withValues(alpha: 0.08)),
);

// ───────────────────────── Завдання дня ─────────────────────────

(String, IconData) dailyTask(String key) => switch (key) {
  'online' => (tr('Зайшли на сайт'), LucideIcons.usersRound),
  'quests' => (tr('Особистих завдань дня виконано'), LucideIcons.target),
  'reports' => (tr('Звітів подано'), LucideIcons.fileText),
  'messages' => (tr('Повідомлень у чаті сім’ї'), LucideIcons.messageCircle),
  _ => (tr('Вийшли на зміну'), LucideIcons.calendarClock),
};

/// Три спільні цілі дня: рахуються самі; серія днів і XP тим, хто доклався.
class DailyTasksCard extends StatelessWidget {
  const DailyTasksCard(this.data, {super.key});
  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) {
    final streak = intOf(data['streak']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Завдання дня'), icon: LucideIcons.flame),
        if (streak > 0) Padding(padding: const EdgeInsets.only(top: 4), child: Text(tr('Днів поспіль: {n}', {'n': streak}), style: body(12.5, color: gold, weight: FontWeight.w700))),
        for (final t in maps(data['tasks']))
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Row(children: [
              Icon(t['done'] == true ? LucideIcons.circleCheck : dailyTask('${t['key']}').$2, size: 20, color: t['done'] == true ? green : muted),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(dailyTask('${t['key']}').$1, style: body(13.5))),
                    const SizedBox(width: 8),
                    Text('${intOf(t['progress'])} / ${intOf(t['target'])}', style: body(12.5, color: t['done'] == true ? green : muted, weight: FontWeight.w700)),
                  ]),
                  const SizedBox(height: 6),
                  _bar(intOf(t['progress']), intOf(t['target']), done: t['done'] == true),
                  if (intOf(t['mine']) > 0) Padding(padding: const EdgeInsets.only(top: 4), child: Text(tr('Ваш внесок: {n}', {'n': t['mine']}), style: body(12, color: muted))),
                ]),
              ),
            ]),
          ),
        const SizedBox(height: 12),
        Text(
          data['done'] == true
              ? tr('На сьогодні все. Нові завдання — опівночі.')
              : tr('Виконайте все разом: хто доклався, отримає +{xp} XP. Потрібно щонайменше {n} учасники.', {'xp': data['xp'], 'n': data['min_contributors']}),
          style: body(12, color: muted).copyWith(height: 1.4),
        ),
      ]),
    );
  }
}

// ───────────────────────── Випробувальний термін ─────────────────────────

class ProbationCard extends StatelessWidget {
  const ProbationCard(this.data, {super.key});
  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) {
    final mentor = text(data['mentor']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Випробувальний термін'), icon: LucideIcons.hourglass),
        const SizedBox(height: 8),
        Text(data['due'] == true ? tr('Лідер вирішує') : tr('Залишилося днів: {n}', {'n': data['days_left']}), style: display(20)),
        const SizedBox(height: 4),
        Text(
          '${tr('Триває до {date}.', {'date': _day(data['until'])})} ${mentor == null ? tr('Наставника ще не призначили') : tr('Ваш наставник — {name}', {'name': mentor})}',
          style: body(12.5, color: muted).copyWith(height: 1.4),
        ),
      ]),
    );
  }
}

/// Підпис у складі: скільки лишилося або що час вирішувати.
String probationLabel(Map<String, dynamic> p) => p['due'] == true ? tr('Потрібне рішення') : tr('Випробування: {n} дн.', {'n': p['days_left']});

/// Рішення лідера. Повертає тіло запиту або null.
Future<Map<String, dynamic>?> askProbation(BuildContext context, Map<String, dynamic>? probation) async {
  final days = TextEditingController(text: '7');
  final reason = TextEditingController();
  final action = await showGcSheet<String>(
    context,
    form: true,
    title: tr('Випробувальний термін'),
    subtitle: probation == null
        ? tr('Поки він триває, ранг сам не підвищується. Наприкінці ви отримаєте нагадування.')
        : probation['due'] == true
        ? tr('Термін сплив {date}. Зарахуйте, продовжте або попрощайтеся.', {'date': _day(probation['until'])})
        : tr('Триває до {date}.', {'date': _day(probation['until'])}),
    builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GcField(controller: days, label: tr('Днів'), keyboard: TextInputType.number),
        const SizedBox(height: 8),
        GcField(controller: reason, label: tr('Коментар (побачить учасник)')),
        const SizedBox(height: 14),
        if (probation == null)
          PrimaryButton(label: tr('Призначити термін'), icon: LucideIcons.hourglass, onPressed: () => Navigator.pop(sheet, 'start'))
        else ...[
          PrimaryButton(label: tr('Зарахувати'), icon: LucideIcons.check, onPressed: () => Navigator.pop(sheet, 'pass')),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: GhostButton(label: tr('Продовжити'), onPressed: () => Navigator.pop(sheet, 'extend'))),
            const SizedBox(width: 8),
            Expanded(child: GhostButton(label: tr('Не зарахувати'), color: dangerSoft, onPressed: () => Navigator.pop(sheet, 'fail'))),
          ]),
        ],
      ]),
  );
  final count = int.tryParse(days.text.trim());
  final note = reason.text.trim();
  days.dispose();
  reason.dispose();
  if (action == null || !context.mounted) return null;
  if (action == 'fail' && !await confirm(context, tr('Завершити випробувальний термін і виключити учасника?'), action: tr('Виключити'), danger: true)) return null;
  return {
    'action': action,
    if (action == 'start' || action == 'extend') 'days': (count ?? 7).clamp(1, 60),
    if (note.isNotEmpty) 'reason': note,
  };
}

// ───────────────────────── Відпустка ─────────────────────────

String _dayParam(DateTime d) => '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';

/// Підпис у складі: «Відпустка до 5 січня · причина» (причину сервер віддає лише керівникам).
String absenceLabel(Map<String, dynamic> a) => [
  a['now'] == true ? tr('Відпустка до {date}', {'date': _day(a['to'])}) : tr('Відпустка з {date}', {'date': _day(a['from'])}),
  ?text(a['reason']),
].join(' · ');

/// «Мене не буде з … до …» над складом сім’ї чи клану; лідеру — ще й дозволений строк.
class AbsenceCard extends StatelessWidget {
  const AbsenceCard({required this.kind, required this.id, required this.data, required this.act, super.key});
  final String kind;
  final int id;
  final Map<String, dynamic> data;

  /// Надіслати дію й перечитати сторінку.
  final Future<bool> Function(Future<dynamic> Function(Api api) call) act;

  String get _url => Api.site('/absence/$kind/$id');

  Future<void> _plan(BuildContext context) async {
    final max = intOf(data['max_days'], 30);
    final today = DateUtils.dateOnly(DateTime.now());
    var from = today;
    var to = today.add(Duration(days: (max - 1).clamp(0, 6)));
    final reason = TextEditingController();
    final send = await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Мене не буде'),
      subtitle: tr('Нагадування й норми чекають. Зароблене не змінюється.'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) {
          final last = from.add(Duration(days: max - 1));
          return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GhostButton(
              label: '${tr('Перший день')}: ${_day(_dayParam(from))}',
              icon: LucideIcons.calendarDays,
              onPressed: () async {
                final d = await pickGlassDate(context: context, initialDate: from, firstDate: today, lastDate: today.add(const Duration(days: 60)));
                if (d == null) return;
                set(() {
                  final length = to.difference(from);
                  from = DateUtils.dateOnly(d);
                  to = DateUtils.dateOnly(from.add(length + const Duration(hours: 2)));
                });
              },
            ),
            const SizedBox(height: 8),
            GhostButton(
              label: '${tr('Останній день')}: ${_day(_dayParam(to))}',
              icon: LucideIcons.calendarCheck,
              onPressed: () async {
                final d = await pickGlassDate(context: context, initialDate: to, firstDate: from, lastDate: last);
                if (d != null) set(() => to = DateUtils.dateOnly(d));
              },
            ),
            const SizedBox(height: 8),
            GcField(controller: reason, label: tr('Причина (за бажанням)')),
            const SizedBox(height: 6),
            Text(tr('Її бачать лише керівники. Можна до {n} дн.', {'n': max}), style: body(12.5, color: muted)),
            const SizedBox(height: 14),
            PrimaryButton(label: tr('Записати'), icon: LucideIcons.palmtree, onPressed: () => Navigator.pop(sheet, true)),
          ]);
        },
      ),
    );
    final note = reason.text.trim();
    reason.dispose();
    if (send == true) await act((api) => api.post(_url, {'from': _dayParam(from), 'to': _dayParam(to), if (note.isNotEmpty) 'reason': note}));
  }

  Future<void> _limit(BuildContext context) async {
    final value = await askText(context, tr('Скільки днів дозволено (0 — вимкнути)'), initial: '${intOf(data['max_days'])}', hint: tr('Лише цифри'));
    final days = int.tryParse((value ?? '').trim());
    if (days != null) await act((api) => api.put('$_url/limit', {'days': days.clamp(0, 90)}));
  }

  @override
  Widget build(BuildContext context) {
    final mine = data['mine'] is Map ? mapOf(data['mine']) : null;
    final max = intOf(data['max_days'], 30);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(LucideIcons.palmtree, size: 20, color: soft),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(mine != null ? absenceLabel({...mine, 'reason': null}) : tr('Їдете ненадовго?'), style: body(14.5, weight: FontWeight.w600)),
              Text(
                max == 0
                    ? tr('Відпустки вимкнено.')
                    : mine != null
                    ? tr('Нагадування й норми чекають. Зароблене не змінюється.')
                    : tr('Попередьте — і вас не вважатимуть неактивними.'),
                style: body(12.5, color: muted),
              ),
            ]),
          ),
          if (data['can_limit'] == true)
            IconButton(tooltip: tr('Скільки днів дозволено (0 — вимкнути)'), icon: Icon(LucideIcons.slidersHorizontal, size: 18, color: muted), onPressed: () => _limit(context)),
        ]),
        if (mine != null || max > 0) ...[
          const SizedBox(height: 10),
          if (mine != null)
            GhostButton(label: mine['now'] == true ? tr('Я вже тут') : tr('Скасувати'), compact: true, onPressed: () => act((api) => api.delete(_url)))
          else
            GhostButton(label: tr('Мене не буде'), icon: LucideIcons.calendarDays, compact: true, onPressed: () => _plan(context)),
        ],
      ]),
    );
  }
}

// ───────────────────────── Заступник на час ─────────────────────────

/// Лідер передає вибрані права до певного дня; ранг не змінюється, права зникають самі.
class DeputyCard extends StatelessWidget {
  const DeputyCard({required this.kind, required this.id, required this.data, required this.people, required this.act, super.key});
  final String kind;
  final int id;
  final Map<String, dynamic> data;
  final List<(int, String)> people;
  final Future<bool> Function(Future<dynamic> Function(Api api) call) act;

  String get _url => Api.site('/deputy/$kind/$id');

  Future<void> _pick(BuildContext context) async {
    final today = DateUtils.dateOnly(DateTime.now());
    final last = DateUtils.addDaysToDate(today, intOf(data['max_days'], 60) - 1);
    var to = DateTime.tryParse(text(data['absence_to']) ?? '') ?? DateUtils.addDaysToDate(today, 6);
    if (to.isAfter(last)) to = last;
    int? user;
    final permissions = maps(data['permissions']);
    final rights = {for (final p in permissions) if (p['money'] != true) '${p['key']}'};
    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Заступник на час'),
      subtitle: tr('Передайте права до певного дня. Ранг не зміниться, права зникнуть самі.'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          GcSelect<int>(value: user, hint: tr('Хто'), expand: true, items: people, onChanged: (v) => set(() => user = v)),
          const SizedBox(height: 8),
          GhostButton(
            label: '${tr('Останній день')}: ${_day(_dayParam(to))}',
            icon: LucideIcons.calendarCheck,
            onPressed: () async {
              final d = await pickGlassDate(context: context, initialDate: to, firstDate: today, lastDate: last);
              if (d != null) set(() => to = DateUtils.dateOnly(d));
            },
          ),
          const SizedBox(height: 10),
          for (final p in permissions)
            MergeSemantics(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(tr('${p['label']}'), style: body(13.5)),
                      if (p['money'] == true) Text(tr('Гроші. Позначайте, лише якщо довіряєте'), style: body(12, color: gold)),
                    ]),
                  ),
                  GcSwitch(value: rights.contains('${p['key']}'), onChanged: (v) => set(() => v ? rights.add('${p['key']}') : rights.remove('${p['key']}'))),
                ]),
              ),
            ),
          const SizedBox(height: 14),
          SendButton(
            label: tr('Передати права'),
            send: user == null || rights.isEmpty
                ? null
                : () async {
                    final ok = await act((api) => api.post(_url, {'user_id': user, 'to': _dayParam(to), 'permissions': rights.toList()}));
                    if (ok && sheet.mounted) Navigator.pop(sheet, true);
                    return ok;
                  },
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final current = data['current'] is Map ? mapOf(data['current']) : null;
    final leader = data['leader'] == true;
    final away = text(data['absence_to']) != null;
    final rights = [for (final p in current?['permissions'] as List? ?? const []) tr('$p')];
    final date = current == null ? '' : _day('${current['to']}');
    final user = mapOf(current?['user']);
    final name = people.where((p) => p.$1 == intOf(user['id'])).firstOrNull?.$2 ?? text(user['name']) ?? '';
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(LucideIcons.userCog, size: 20, color: soft),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                current == null
                    ? (away ? tr('Ви їдете. Хто замість вас?') : tr('Заступник на час'))
                    : leader
                    ? tr('{name} — заступник до {date}', {'name': name, 'date': date})
                    : tr('Ви заступник до {date}', {'date': date}),
                style: body(14.5, weight: FontWeight.w600),
              ),
              Text(
                current == null ? tr('Передайте права до певного дня. Ранг не зміниться, права зникнуть самі.') : '${rights.length} ${plural(rights.length, 'право', 'права', 'прав')}',
                style: body(12.5, color: muted),
              ),
            ]),
          ),
        ]),
        const SizedBox(height: 10),
        if (current != null) ...[
          GhostButton(
            label: tr('Що зможе'),
            compact: true,
            onPressed: () => showGcSheet<void>(
              context,
              title: tr('Що зможе'),
              builder: (_) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                for (final r in rights) Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(r, style: body(14))),
              ]),
            ),
          ),
          const SizedBox(height: 8),
        ],
        if (current != null)
          GhostButton(label: leader ? tr('Завершити') : tr('Відмовитися'), compact: true, onPressed: () => act((api) => api.delete(_url)))
        else
          GhostButton(label: tr('Обрати людину'), icon: LucideIcons.userCog, compact: true, onPressed: () => _pick(context)),
      ]),
    );
  }
}

// ───────────────────────── Скріми ─────────────────────────

String scrimStatus(Map<String, dynamic> s) {
  final mine = s['my_turn'] == true;
  switch ('${s['status']}') {
    case 'pending':
      return mine ? tr('Чекає на вашу відповідь') : tr('Чекаємо на суперника');
    case 'reported':
      return mine ? tr('Підтвердьте рахунок') : tr('Рахунок на підтвердженні');
    case 'finished':
      final diff = _diff(s);
      return diff == null ? tr('Зіграно') : (diff > 0 ? tr('Перемога') : (diff < 0 ? tr('Поразка') : tr('Нічия')));
    default:
      return s['started'] == true ? tr('Внесіть рахунок') : tr('Домовлено');
  }
}

int? _diff(Map<String, dynamic> s) {
  final score = s['score'];
  if (score is! List || score.length < 2) return null;
  final d = intOf(score[0]) - intOf(score[1]);
  return intOf(mapOf(s['home'])['id']) == intOf(s['my_clan_id']) ? d : -d;
}

Future<DateTime?> _pickTime(BuildContext context) async {
  final now = DateTime.now();
  final date = await pickGlassDate(context: context, initialDate: now, firstDate: now, lastDate: now.add(const Duration(days: 60)));
  if (date == null || !context.mounted) return null;
  final time = await pickGlassTime(context: context, initialTime: const TimeOfDay(hour: 20, minute: 0));
  return time == null ? null : DateTime(date.year, date.month, date.day, time.hour, time.minute);
}

/// Скріми клану: пропозиція, відповідь, інший час, рахунок із підтвердженням суперника.
class ClanScrimsPanel extends StatelessWidget {
  const ClanScrimsPanel({required this.slug, required this.board, required this.onChanged, super.key});
  final String slug;
  final Map<String, dynamic> board;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) {
    final items = maps(board['items']);
    final record = mapOf(board['record']);
    final manage = board['can_manage'] == true;
    final total = intOf(record['wins']) + intOf(record['draws']) + intOf(record['losses']);

    Future<bool> post(String path, [Map<String, dynamic>? payload]) async {
      final api = AppScope.read(context).session.api;
      final ok = await attempt(context, () => api.post(Api.site('/clans/$slug/matches$path'), payload));
      if (ok) await onChanged();
      return ok;
    }

    Future<void> propose() async {
      final tag = TextEditingController();
      final note = TextEditingController();
      Future<bool> send() async {
        if (!filled(context, {tr('Тег суперника'): tag})) return false;
        final when = await _pickTime(context);
        if (when == null || !context.mounted) return false;
        return post('', {'tag': tag.text.trim(), if (note.text.trim().isNotEmpty) 'note': note.text.trim(), 'starts_at': when.toUtc().toIso8601String()});
      }

      await showGcSheet<bool>(
        context,
        form: true,
        title: tr('Запропонувати скрім'),
        subtitle: tr('Тренувальний матч: суперник погоджується або пропонує інший час. На рейтинг ліги не впливає.'),
        builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcField(controller: tag, label: tr('Тег суперника')),
            const SizedBox(height: 8),
            GcField(controller: note, label: tr('Нотатка: карта, формат')),
            const SizedBox(height: 14),
            SendButton(label: tr('Обрати час'), icon: LucideIcons.calendarClock, send: send),
          ]),
      );
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (total > 0) ...[
        Glass(
          child: Text(
            [
              tr('Зіграно скрімів: {n}', {'n': total}),
              tr('Перемог: {n}', {'n': intOf(record['wins'])}),
              tr('Нічиїх: {n}', {'n': intOf(record['draws'])}),
              tr('Поразок: {n}', {'n': intOf(record['losses'])}),
            ].join(' · '),
            style: body(13, color: soft, weight: FontWeight.w600).copyWith(height: 1.4),
          ),
        ),
        const SizedBox(height: 10),
      ],
      if (manage) ...[PrimaryButton(label: tr('Запропонувати скрім'), icon: LucideIcons.plus, onPressed: propose), const SizedBox(height: 10)],
      if (items.isEmpty)
        EmptyState(
          icon: LucideIcons.swords,
          title: tr('Скрімів ще немає'),
          text: manage ? tr('Знайдіть суперника свого рівня й запропонуйте час.') : tr('Тут з’являться тренувальні матчі, про які домовляться керівники клану.'),
        ),
      for (final s in items) Padding(padding: const EdgeInsets.only(bottom: 10), child: ScrimCard(scrim: s, act: post)),
    ]);
  }
}

class ScrimCard extends StatelessWidget {
  const ScrimCard({required this.scrim, required this.act, super.key});
  final Map<String, dynamic> scrim;
  final Future<bool> Function(String path, [Map<String, dynamic>? payload]) act;

  @override
  Widget build(BuildContext context) {
    final s = scrim;
    final home = mapOf(s['home']);
    final away = mapOf(s['away']);
    final score = s['score'] is List ? s['score'] as List : null;
    final status = '${s['status']}';
    final mine = s['my_turn'] == true;
    final open = status == 'pending' || status == 'accepted';
    final diff = status == 'finished' ? _diff(s) ?? 0 : 0;
    final tone = mine ? gold : (diff > 0 ? green : (diff < 0 ? dangerSoft : muted));

    Future<bool> decide(String action, [Map<String, dynamic>? payload]) => act('/${s['id']}/$action', payload);

    Future<void> report() async {
      final a = TextEditingController();
      final b = TextEditingController();
      Future<bool> send() async {
        final h = int.tryParse(a.text.trim());
        final w = int.tryParse(b.text.trim());
        if (h == null || w == null) {
          toast(context, tr('Вкажіть рахунок числами'), kind: ToastKind.error);
          return false;
        }
        return decide('report', {'score_home': h, 'score_away': w});
      }

      await showGcSheet<bool>(
        context,
        form: true,
        title: tr('Внести рахунок'),
        subtitle: tr('Суперник має підтвердити його.'),
        builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              Expanded(child: GcField(controller: a, label: text(home['tag']) ?? '', keyboard: TextInputType.number)),
              const SizedBox(width: 8),
              Expanded(child: GcField(controller: b, label: text(away['tag']) ?? '', keyboard: TextInputType.number)),
            ]),
            const SizedBox(height: 14),
            SendButton(label: tr('Надіслати'), send: send),
          ]),
      );
    }

    Widget side(Map<String, dynamic> c, {bool right = false}) {
      final parts = [
        ClanLogo(c, size: 36),
        const SizedBox(width: 8),
        Expanded(
          child: Column(crossAxisAlignment: right ? CrossAxisAlignment.end : CrossAxisAlignment.start, children: [
            Text(text(c['tag']) ?? '', style: body(11.5, color: muted)),
            Text(text(c['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
          ]),
        ),
      ];
      return Expanded(child: InkWell(onTap: () => context.push('/clans/${c['slug']}'), child: Row(children: right ? parts.reversed.toList() : parts)));
    }

    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          side(home),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 8), child: Text(score == null ? 'vs' : '${score[0]}:${score[1]}', style: score == null ? body(13, color: faint) : display(19))),
          side(away, right: true),
        ]),
        const SizedBox(height: 10),
        Text(scrimStatus(s), style: body(13, color: tone, weight: FontWeight.w700)),
        const SizedBox(height: 2),
        Text([_stamp(s['starts_at']), if (text(s['note']) != null) text(s['note'])!].join(' · '), style: body(12.5, color: muted)),
        if (s['can_manage'] == true && status != 'finished') ...[
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (status == 'pending' && mine) ...[
              PrimaryButton(label: tr('Погодитись'), expand: false, compact: true, onPressed: () => decide('accept')),
              GhostButton(label: tr('Відмовитись'), expand: false, compact: true, onPressed: () => decide('decline')),
            ],
            if (status == 'reported' && mine) ...[
              PrimaryButton(label: tr('Підтвердити рахунок'), expand: false, compact: true, onPressed: () => decide('confirm')),
              GhostButton(label: tr('Рахунок не той'), expand: false, compact: true, onPressed: () => decide('dispute')),
            ],
            if (status == 'accepted' && s['started'] == true) PrimaryButton(label: tr('Внести рахунок'), expand: false, compact: true, onPressed: report),
            if (open)
              GhostButton(
                label: tr('Інший час'),
                expand: false,
                compact: true,
                onPressed: () async {
                  final when = await _pickTime(context);
                  if (when != null) await decide('reschedule', {'starts_at': when.toUtc().toIso8601String()});
                },
              ),
            if (open && !(status == 'pending' && mine))
              GhostButton(
                label: tr('Скасувати'),
                expand: false,
                compact: true,
                onPressed: () async {
                  if (await confirm(context, tr('Скасувати скрім?'), action: tr('Скасувати'), danger: true)) await decide('cancel');
                },
              ),
          ]),
        ],
      ]),
    );
  }
}

// ───────────────────────── Плейлисти групи ─────────────────────────

class GroupPlaylistsCard extends StatefulWidget {
  const GroupPlaylistsCard({required this.scope, required this.id, super.key});
  final String scope;
  final int id;

  @override
  State<GroupPlaylistsCard> createState() => _GroupPlaylistsCardState();
}

class _GroupPlaylistsCardState extends SafeState<GroupPlaylistsCard> {
  List<Map<String, dynamic>>? list;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final session = AppScope.read(context).session;
    if (!session.pluginOn('shared_playlist')) return;
    try {
      final d = mapOf(await session.api.get(Api.site('/music/playlists/of/${widget.scope}/${widget.id}')));
      if (mounted) setState(() => list = maps(d['playlists']));
    } catch (_) {
      // Музику вимкнено або людина не учасник — блока просто немає.
    }
  }

  Future<void> _remove(Map<String, dynamic> row) async {
    if (!await confirm(context, tr('Закрити спільний доступ до «{title}»?', {'title': row['title']}), action: tr('Закрити доступ'), danger: true) || !mounted) return;
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => api.delete(Api.site('/music/playlists/groups/${row['share_id']}')))) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final rows = list;
    if (rows == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          CardTitle(tr('Спільні плейлисти'), icon: LucideIcons.listMusic),
          const SizedBox(height: 6),
          if (rows.isEmpty) Text(tr('Відкрийте свій плейлист у розділі «Музика» → «⋯» → «Відкрити групі», і всі тут зможуть додавати пісні.'), style: body(12.5, color: muted).copyWith(height: 1.4)),
          for (final row in rows)
            InkWell(
              onTap: () => context.push('/music/playlists/${row['id']}'),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(children: [
                  SizedBox(width: 46, height: 46, child: PlaylistCover(playlist: row, radius: 10)),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(row['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
                      Text('${tr('Пісень: {n}', {'n': intOf(row['tracks_count'])})} · ${text(mapOf(row['owner'])['name']) ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
                    ]),
                  ),
                  if (row['can_remove'] == true) IconButton(tooltip: tr('Закрити доступ'), onPressed: () => _remove(row), icon: Icon(LucideIcons.x, size: 18, color: muted)),
                ]),
              ),
            ),
        ]),
      ),
    );
  }
}

/// Відкрити свій плейлист сім’ї, клану чи чату. true — доступ змінився.
Future<bool> sharePlaylistWithGroup(BuildContext context, int playlistId, List<Map<String, dynamic>> current) async {
  final api = AppScope.read(context).session.api;
  List<Map<String, dynamic>> options = const [];
  if (!await attempt(context, () async {
        options = maps(mapOf(await api.get(Api.site('/music/playlists/groups')))['groups']);
      }) ||
      !context.mounted) {
    return false;
  }
  IconData icon(dynamic scope) => switch ('$scope') {
    'family' => LucideIcons.crown,
    'clan' => LucideIcons.swords,
    _ => LucideIcons.messagesSquare,
  };
  final picked = await showGcSheet<(String, Map<String, dynamic>)>(
    context,
    title: tr('Відкрити групі'),
    subtitle: tr('Учасники слухають плейлист, додають і прибирають пісні. Назва й видалення лишаються за вами.'),
    builder: (sheet) => Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        for (final g in current)
          ListTile(
            leading: Icon(icon(g['scope']), color: accent, size: 20),
            title: Text(text(g['name']) ?? '', style: body(14.5, weight: FontWeight.w600)),
            trailing: IconButton(tooltip: tr('Закрити доступ'), icon: Icon(LucideIcons.x, size: 18, color: muted), onPressed: () => Navigator.pop(sheet, ('remove', g))),
          ),
        if (options.isEmpty) Padding(padding: const EdgeInsets.all(12), child: Text(tr('Ви ще не в сім’ї, клані чи груповому чаті.'), style: body(13, color: muted))),
        for (final o in options.where((o) => !current.any((g) => g['scope'] == o['scope'] && intOf(g['scope_id']) == intOf(o['id']))))
          ListTile(leading: Icon(icon(o['scope']), color: muted, size: 20), title: Text(text(o['name']) ?? '', style: body(14.5)), onTap: () => Navigator.pop(sheet, ('add', o))),
      ]),
    ),
  );
  if (picked == null || !context.mounted) return false;
  final (action, row) = picked;
  return attempt(
    context,
    () => action == 'remove' ? api.delete(Api.site('/music/playlists/groups/${row['id']}')) : api.post(Api.site('/music/playlists/$playlistId/groups'), {'scope': row['scope'], 'id': row['id']}),
  );
}

// ───────────────────────── Зал слави ─────────────────────────

class HallOfFameScreen extends StatefulWidget {
  const HallOfFameScreen({super.key});

  @override
  State<HallOfFameScreen> createState() => _HallOfFameScreenState();
}

class _HallOfFameScreenState extends SafeState<HallOfFameScreen> {
  Map<String, dynamic>? data;
  Object? error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final d = mapOf(await AppScope.read(context).session.api.get(Api.site('/hall-of-fame')));
      if (mounted) setState(() => data = d);
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Widget _row(int place, String title, String value, {Widget? logo, String? note, String? href}) => InkWell(
    onTap: href == null ? null : () => context.push(href),
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(children: [
        SizedBox(width: 26, child: Text('$place', style: display(16, color: place == 1 ? gold : muted))),
        if (logo != null) ...[logo, const SizedBox(width: 10)],
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
            if (note != null) Text(note, style: body(12, color: muted)),
          ]),
        ),
        const SizedBox(width: 8),
        Text(value, style: body(13.5, weight: FontWeight.w700)),
      ]),
    ),
  );

  Widget _block(String title, List<Widget> rows, {String? note}) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: display(15.5)),
        if (note != null) Text(note, style: body(12, color: muted)),
        const SizedBox(height: 4),
        ...rows,
      ]),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error == null ? const ScreenSkeleton(id: 'hall_of_fame', like: SkeletonLike.table) : Center(child: Padding(padding: const EdgeInsets.all(20), child: EmptyState(icon: LucideIcons.trophy, title: tr('Зал слави'), text: '$error')));
    }
    final families = mapOf(d['families']);
    final current = maps(families['current']);
    final months = maps(families['months']);
    final league = maps(d['league']);
    final mine = maps(d['mine']);
    return ScreenScroll(
      onRefresh: _load,
      children: [
        PageTitle(tr('Зал слави'), back: true),
        Text(tr('Тут лишаються імена переможців: рейтинг щомісяця починається з нуля, а перші місця — ні.'), style: body(13.5, color: muted).copyWith(height: 1.45)),
        const SizedBox(height: 12),
        if (current.isEmpty && months.isEmpty && league.isEmpty && mine.isEmpty)
          EmptyState(icon: LucideIcons.trophy, title: tr('Перші імена ще попереду'), text: tr('Найкращі сім’ї з’являться тут наприкінці місяця, а чемпіони ліги — після завершення сезону.')),
        if (current.isNotEmpty)
          _block(tr('Лідирують цього місяця'), [
            for (final f in current) _row(intOf(f['place']), text(f['name']) ?? '', '${intOf(f['score'])}', logo: FamilyLogo(family: f, size: 34), href: '/f/${f['slug']}'),
          ]),
        if (months.isNotEmpty) SectionLabel(tr('Сім’ї місяця')),
        for (final m in months)
          _block(monthTitle('${m['period']}'), [
            for (final r in maps(m['rows']))
              _row(
                intOf(r['place']),
                text(mapOf(r['family'])['name']) ?? text(r['name']) ?? '',
                '${intOf(r['score'])}',
                logo: intOf(r['place']) <= 3 ? FamilyLogo(family: r['family'] is Map ? mapOf(r['family']) : r, size: 34) : null,
                href: r['family'] is Map ? '/f/${mapOf(r['family'])['slug']}' : null,
              ),
          ]),
        if (league.isNotEmpty) SectionLabel(tr('Чемпіони ліги кланів')),
        for (final s in league)
          _block(text(s['title']) ?? '', note: text(s['game']) ?? (s['finished_at'] == null ? null : _day(s['finished_at'])), [
            for (final e in maps(s['top']))
              _row(
                intOf(e['place']),
                text(mapOf(e['clan'])['name']) ?? '',
                '${intOf(e['rating'])}',
                logo: ClanLogo(mapOf(e['clan']), size: 34),
                note: tr('В {w} · Н {d} · П {l}', {'w': e['wins'], 'd': e['draws'], 'l': e['losses']}),
                href: '/clans/${mapOf(e['clan'])['slug']}',
              ),
          ]),
        if (mine.isNotEmpty) SectionLabel(tr('Сезони моїх сімей')),
        for (final s in mine)
          _block(tr('{family}: сезон {n}', {'family': mapOf(s['family'])['name'], 'n': s['number']}), note: _day(s['ended_at']), [
            for (final r in maps(s['top'])) _row(intOf(r['place']), text(r['name']) ?? '', '${intOf(r['points'])}'),
          ]),
      ],
    );
  }
}

/// «2026-11» → «Листопад 2026».
String monthTitle(String period) {
  final parts = period.split('-');
  final m = parts.length < 2 ? 0 : int.tryParse(parts[1]) ?? 0;
  final names = [
    tr('Січень'),
    tr('Лютий'),
    tr('Березень'),
    tr('Квітень'),
    tr('Травень'),
    tr('Червень'),
    tr('Липень'),
    tr('Серпень'),
    tr('Вересень'),
    tr('Жовтень'),
    tr('Листопад'),
    tr('Грудень'),
  ];
  return m < 1 || m > 12 ? period : '${names[m - 1]} ${parts[0]}';
}
