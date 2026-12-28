import 'dart:async';
import 'dart:math' as math;

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'chat_reminders.dart' show remindTime;
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/glass_controls.dart';
import 'widgets.dart';

List<int> _ids(Object? raw) => [if (raw is List) for (final id in raw) intOf(id)];
DateTime? _at(Map<String, dynamic> option) => DateTime.tryParse('${option['starts_at']}');
bool _past(Map<String, dynamic> option, DateTime now) => !(_at(option)?.isAfter(now) ?? false);

/// «Можу» важить удвічі більше за «якщо треба»; порівну — раніший. Минулі не рахуємо (так само, як lib/time-poll.ts).
Map<String, dynamic>? bestTime(Map<String, dynamic> poll, DateTime now) {
  Map<String, dynamic>? best;
  var top = 0;
  for (final option in maps(poll['options'])) {
    final score = _ids(option['yes']).length * 2 + _ids(option['maybe']).length;
    if (!_past(option, now) && score > top) {
      best = option;
      top = score;
    }
  }
  return best;
}

/// Два перші варіанти: найближчі вечори о 20:00.
List<DateTime> firstTimes(DateTime now) {
  final today = DateTime(now.year, now.month, now.day, 20);
  final shift = today.difference(now) > const Duration(hours: 1) ? 0 : 1;
  return [for (var i = shift; i < shift + 2; i++) DateTime(now.year, now.month, now.day + i, 20)];
}

/// «Коли всім зручно»: тема й 2–8 варіантів часу. Повертає нове повідомлення.
Future<Map<String, dynamic>?> askTime(BuildContext context, {required int conversation}) => showGcSheet<Map<String, dynamic>>(
      context,
      title: tr('Коли всім зручно'),
      subtitle: tr('Час — за вашим годинником. Кожен у групі побачить свій.'),
      builder: (sheet) => _TimeForm(conversation: conversation),
    );

class _TimeForm extends StatefulWidget {
  const _TimeForm({required this.conversation});
  final int conversation;

  @override
  State<_TimeForm> createState() => _TimeFormState();
}

class _TimeFormState extends SafeState<_TimeForm> {
  final title = TextEditingController();
  late final List<DateTime> times = firstTimes(DateTime.now());
  bool busy = false;

  @override
  void dispose() {
    title.dispose();
    super.dispose();
  }

  Future<void> _pickDay(int i) async {
    final now = DateTime.now();
    final at = times[i];
    final day = await pickGlassDate(context: context, firstDate: at.isBefore(now) ? at : now, lastDate: now.add(const Duration(days: 90)), initialDate: at);
    if (day != null && mounted) setState(() => times[i] = DateTime(day.year, day.month, day.day, at.hour, at.minute));
  }

  Future<void> _pickTime(int i) async {
    final at = times[i];
    final time = await pickGlassTime(context: context, initialTime: TimeOfDay.fromDateTime(at));
    if (time != null && mounted) setState(() => times[i] = DateTime(at.year, at.month, at.day, time.hour, time.minute));
  }

  Future<void> _save() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post(Api.site('/messages/${widget.conversation}/time-polls'), {
        'title': title.text.trim(),
        'times': [for (final time in times) time.toUtc().toIso8601String()],
      });
      if (mounted) Navigator.pop(context, mapOf(data['message']));
    } catch (e) {
      if (!mounted) return;
      setState(() => busy = false);
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    String two(int v) => v.toString().padLeft(2, '0');
    final length = title.text.trim().length;
    final ready = length >= 3 && length <= 120 && times.toSet().length >= 2;
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GcField(controller: title, label: tr('Про що домовляємось'), onChanged: (_) => setState(() {})),
        const SizedBox(height: 10),
        for (final (i, at) in times.indexed)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(children: [
              Expanded(child: GhostButton(label: '${two(at.day)}.${two(at.month)}', icon: LucideIcons.calendar, onPressed: () => unawaited(_pickDay(i)))),
              const SizedBox(width: 8),
              Expanded(child: GhostButton(label: '${two(at.hour)}:${two(at.minute)}', icon: LucideIcons.clock, onPressed: () => unawaited(_pickTime(i)))),
              if (times.length > 2) IconButton(tooltip: tr('Прибрати варіант'), onPressed: () => setState(() => times.removeAt(i)), icon: Icon(LucideIcons.x, size: 18, color: soft)),
            ]),
          ),
        if (times.length < 8)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => setState(() {
                final last = times.last;
                times.add(DateTime(last.year, last.month, last.day + 1, last.hour, last.minute));
              }),
              icon: Icon(LucideIcons.plus, size: 16, color: ink),
              label: Text(tr('Додати час'), style: body(14, weight: FontWeight.w600)),
            ),
          ),
        const SizedBox(height: 8),
        PrimaryButton(label: tr('Запитати групу'), busy: busy, onPressed: ready && !busy ? _save : null),
      ]),
    );
  }
}

/// Картка в чаті: варіанти часу з відповідями; автор робить із найкращого дзвінок чи подію.
class TimePollCard extends StatefulWidget {
  const TimePollCard({required this.message, required this.conversation, required this.own, required this.canClose, required this.onUpdated, super.key});
  final Map<String, dynamic> message;
  final int conversation;
  final bool own;
  final bool canClose;
  final ValueChanged<Map<String, dynamic>> onUpdated;

  @override
  State<TimePollCard> createState() => _TimePollCardState();
}

class _TimePollCardState extends SafeState<TimePollCard> {
  late Map<String, dynamic> message = widget.message;
  Timer? timer;
  bool busy = false;

  Map<String, dynamic> get poll => mapOf(message['time_poll']);

  @override
  void initState() {
    super.initState();
    _arm();
  }

  @override
  void didUpdateWidget(covariant TimePollCard old) {
    super.didUpdateWidget(old);
    if (!busy && !identical(old.message, widget.message)) {
      message = widget.message;
      _arm();
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  /// Варіант, що минув, гасне сам.
  void _arm() {
    timer?.cancel();
    if (poll['closed'] == true) return;
    final now = DateTime.now();
    final waits = [
      for (final option in maps(poll['options']))
        if (!_past(option, now)) _at(option)!.difference(now).inMilliseconds,
    ];
    if (waits.isEmpty) return;
    timer = Timer(Duration(milliseconds: math.max(1000, math.min(waits.reduce(math.min), 3600000))), () {
      if (!mounted) return;
      setState(() {});
      _arm();
    });
  }

  Future<void> _send(String tail, Map<String, dynamic>? data) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final api = AppScope.read(context).session.api;
      final path = Api.site('/messages/${widget.conversation}/messages/${message['id']}/time-poll$tail');
      final next = mapOf((data == null ? await api.delete(path) : await api.post(path, data))['message']);
      if (!mounted) return;
      setState(() {
        busy = false;
        if (next.isNotEmpty) message = next;
      });
      _arm();
      if (next.isNotEmpty) widget.onUpdated(next);
    } catch (e) {
      if (!mounted) return;
      setState(() => busy = false);
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final me = intOf(session.me?['id']);
    final now = DateTime.now();
    final options = maps(poll['options']);
    final closed = poll['closed'] == true;
    final over = options.every((option) => _past(option, now));
    final live = session.pluginOn('time_polls') && !closed && !over;
    final best = closed ? null : bestTime(poll, now);
    final marked = closed ? poll['chosen_id'] : best?['id'];
    final can = mapOf(poll['can']);
    final people = {for (final user in maps(poll['people'])) intOf(user['id']): user};
    return SizedBox(
      width: 270,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          Icon(LucideIcons.calendarClock, size: 14, color: soft),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              switch ((closed, poll['outcome'], over)) {
                (true, 'call', _) => tr('Час обрано, дзвінок заплановано'),
                (true, 'event', _) => tr('Час обрано, подію створено'),
                (true, _, _) => tr('Опитування закрито'),
                (_, _, true) => tr('Усі варіанти минули'),
                _ => tr('Коли всім зручно'),
              },
              style: body(12, color: soft, weight: FontWeight.w700),
            ),
          ),
        ]),
        const SizedBox(height: 4),
        Text(text(message['body']) ?? '', style: body(15, weight: FontWeight.w700)),
        const SizedBox(height: 6),
        for (final option in options)
          _option(option, me: me, past: _past(option, now), live: live, closed: closed, marked: marked != null && option['id'] == marked, people: people),
        if (live && widget.own && best != null && (can['event'] == true || can['call'] == true)) ...[
          const SizedBox(height: 4),
          if (can['event'] == true) GhostButton(label: tr('Створити подію'), icon: LucideIcons.calendarPlus, onPressed: busy ? null : () => _send('/decide', {'option': best['id'], 'as': 'event'})),
          if (can['event'] == true && can['call'] == true) const SizedBox(height: 6),
          if (can['call'] == true) GhostButton(label: tr('Запланувати дзвінок'), icon: LucideIcons.phone, onPressed: busy ? null : () => _send('/decide', {'option': best['id'], 'as': 'call'})),
        ],
        if (live && widget.canClose)
          Align(
            alignment: Alignment.centerRight,
            child: TextButton.icon(
              onPressed: busy ? null : () => unawaited(_send('', null)),
              icon: Icon(LucideIcons.x, size: 14, color: soft),
              label: Text(tr('Закрити опитування'), style: body(12.5, color: soft, weight: FontWeight.w600)),
            ),
          ),
      ]),
    );
  }

  Widget _option(Map<String, dynamic> option, {required int me, required bool past, required bool live, required bool closed, required bool marked, required Map<int, Map<String, dynamic>> people}) {
    final yes = _ids(option['yes']);
    final maybe = _ids(option['maybe']);
    final mine = yes.contains(me) ? 'yes' : (maybe.contains(me) ? 'maybe' : (_ids(option['no']).contains(me) ? 'no' : null));
    final time = remindTime(option['starts_at']);
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Opacity(
        opacity: !marked && (past || closed) ? 0.6 : 1,
        child: Container(
          padding: const EdgeInsets.fromLTRB(12, 8, 6, 6),
          decoration: BoxDecoration(color: Colors.white.withValues(alpha: marked ? 0.18 : 0.07), borderRadius: BorderRadius.circular(14)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Expanded(child: Text(time, style: body(13.5, weight: marked ? FontWeight.w700 : FontWeight.w600))),
              if (marked) Padding(padding: const EdgeInsets.only(right: 6), child: closed ? Icon(LucideIcons.calendarCheck, size: 16, color: ink) : Text(tr('Найкраще'), style: body(12, weight: FontWeight.w700))),
            ]),
            const SizedBox(height: 2),
            Row(children: [
              for (final id in yes.take(4))
                if (people[id] case final user?) Padding(padding: const EdgeInsets.only(right: 3), child: Avatar(url: text(user['avatar_url']), name: text(user['name']) ?? '', size: 18)),
              Expanded(
                child: Text(
                  [tr('можуть: {n}', {'n': '${yes.length}'}), if (maybe.isNotEmpty) tr('якщо треба: {n}', {'n': '${maybe.length}'})].join(' · '),
                  style: body(12, color: soft),
                ),
              ),
            ]),
            if (live && !past)
              Row(children: [
                _answer(option, 'yes', tr('Можу'), time, mine),
                _answer(option, 'maybe', tr('Якщо треба'), time, mine, flex: 5),
                _answer(option, 'no', tr('Ні'), time, mine, flex: 2),
              ]),
          ]),
        ),
      ),
    );
  }

  Widget _answer(Map<String, dynamic> option, String key, String label, String time, String? mine, {int flex = 3}) {
    final chosen = mine == key;
    return Expanded(
      flex: flex,
      child: Semantics(
        button: true,
        selected: chosen,
        label: '$label, $time',
        excludeSemantics: true,
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: busy ? null : () => unawaited(_send('', {'option': option['id'], 'answer': chosen ? null : key})),
          child: SizedBox(
            height: 44,
            child: Center(
              child: Container(
                height: 32,
                margin: const EdgeInsets.only(right: 4),
                alignment: Alignment.center,
                decoration: BoxDecoration(color: chosen ? ink : Colors.white.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(10)),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: FittedBox(fit: BoxFit.scaleDown, child: Text(label, style: body(12.5, color: chosen ? voidColor : ink, weight: FontWeight.w600))),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
