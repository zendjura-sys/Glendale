import 'dart:async';
import 'dart:math' as math;

import 'package:gc_chat_bubbles/gc_chat_bubbles.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'chat_bubble.dart';
import 'chat_reminders.dart' show remindTime;
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/glass_controls.dart';
import 'ui/menu.dart';
import 'voice_room.dart';
import 'widgets.dart';

enum PlanPhase { soon, open, past, cancelled }

/// Стан картки: вхід відкрито за 10 хвилин до початку, далі — поки не мине час (рахує сервер).
PlanPhase planPhase(Map<String, dynamic> plan, DateTime now) {
  if (plan['cancelled'] == true) return PlanPhase.cancelled;
  final opens = DateTime.tryParse('${plan['opens_at']}');
  final ends = DateTime.tryParse('${plan['ends_at']}');
  if (opens == null || ends == null || !now.isBefore(ends)) return PlanPhase.past;
  return now.isBefore(opens) ? PlanPhase.soon : PlanPhase.open;
}

List<int> _ids(Object? raw) => [if (raw is List) for (final id in raw) intOf(id)];

/// «Запланувати дзвінок» або зміна наявного ([message]). Повертає оновлене повідомлення.
Future<Map<String, dynamic>?> planCall(BuildContext context, {required int conversation, Map<String, dynamic>? message}) => showGcSheet<Map<String, dynamic>>(
      context,
      title: message == null ? tr('Запланувати дзвінок') : tr('Змінити дзвінок'),
      subtitle: message == null ? tr('Нагадаємо за 10 хвилин тим, хто буде. Усім одразу не дзвонимо.') : tr('Якщо зміните час, учасники відповідатимуть заново.'),
      builder: (sheet) => _PlanForm(conversation: conversation, message: message),
    );

class _PlanForm extends StatefulWidget {
  const _PlanForm({required this.conversation, this.message});
  final int conversation;
  final Map<String, dynamic>? message;

  @override
  State<_PlanForm> createState() => _PlanFormState();
}

class _PlanFormState extends SafeState<_PlanForm> {
  late final title = TextEditingController(text: text(widget.message?['body']) ?? '');
  late DateTime at = _initial();
  List<Map<String, dynamic>> events = const [];
  bool busy = false;

  Api get api => AppScope.read(context).session.api;
  bool get fresh => widget.message == null;

  DateTime _initial() {
    final now = DateTime.now();
    final saved = DateTime.tryParse('${mapOf(widget.message?['call_plan'])['starts_at']}')?.toLocal();
    final next = now.add(const Duration(minutes: 90));
    return saved ?? DateTime(next.year, next.month, next.day, next.hour);
  }

  @override
  void initState() {
    super.initState();
    if (!fresh) return;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await api.get(Api.site('/messages/${widget.conversation}/call-plans/events'));
        if (mounted) setState(() => events = maps(data['events']));
      } catch (_) {
        // Без списку подій дзвінок однаково можна запланувати.
      }
    });
  }

  @override
  void dispose() {
    title.dispose();
    super.dispose();
  }

  Future<void> _pickDay() async {
    final now = DateTime.now();
    final first = at.isBefore(now) ? at : now;
    final day = await pickGlassDate(context: context, firstDate: first, lastDate: now.add(const Duration(days: 90)), initialDate: at);
    if (day != null && mounted) setState(() => at = DateTime(day.year, day.month, day.day, at.hour, at.minute));
  }

  Future<void> _pickTime() async {
    final time = await pickGlassTime(context: context, initialTime: TimeOfDay.fromDateTime(at));
    if (time != null && mounted) setState(() => at = DateTime(at.year, at.month, at.day, time.hour, time.minute));
  }

  Future<void> _save(Map<String, dynamic> body) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final data = fresh
          ? await api.post(Api.site('/messages/${widget.conversation}/call-plans'), body)
          : await api.patch(Api.site('/messages/${widget.conversation}/messages/${widget.message!['id']}/call-plan'), body);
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
    final ready = length >= 2 && length <= 120;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (events.isNotEmpty) ...[
          Text(tr('Уже є подія? Прив’яжіть дзвінок до неї'), style: body(13, color: muted)),
          const SizedBox(height: 6),
          SheetActions(children: [
            for (final event in events)
              SheetAction(
                icon: LucideIcons.calendarDays,
                label: '${text(event['title']) ?? ''} · ${remindTime(event['starts_at'])}',
                onTap: () => unawaited(_save({'event': event['key']})),
              ),
          ]),
          const SizedBox(height: 14),
        ],
        GcField(controller: title, label: tr('Тема'), onChanged: (_) => setState(() {})),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(flex: 3, child: _PickField(icon: LucideIcons.calendar, label: tr('День'), value: '${two(at.day)}.${two(at.month)}.${at.year}', onTap: _pickDay)),
          const SizedBox(width: 10),
          Expanded(flex: 2, child: _PickField(icon: LucideIcons.clock, label: tr('Час'), value: '${two(at.hour)}:${two(at.minute)}', onTap: _pickTime)),
        ]),
        const SizedBox(height: 16),
        PrimaryButton(
          label: fresh ? tr('Запланувати') : tr('Зберегти'),
          icon: LucideIcons.calendarClock,
          busy: busy,
          onPressed: busy || !ready ? null : () => unawaited(_save({'title': title.text.trim(), 'at': at.toUtc().toIso8601String()})),
        ),
      ]),
    );
  }
}

class _PickField extends StatelessWidget {
  const _PickField({required this.icon, required this.label, required this.value, required this.onTap});
  final IconData icon;
  final String label;
  final String value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: '$label: $value',
        excludeSemantics: true,
        child: Material(
          color: field,
          borderRadius: BorderRadius.circular(14),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
              child: Row(children: [
                Icon(icon, size: 18, color: muted),
                const SizedBox(width: 8),
                Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: body(15, weight: FontWeight.w600)))),
              ]),
            ),
          ),
        ),
      );
}

/// Картка запланованого дзвінка: тема, час, «Буду / Не зможу», у сам час — «Увійти».
class CallPlanCard extends StatefulWidget {
  const CallPlanCard({required this.message, required this.conversation, required this.canManage, required this.onUpdated, super.key});
  final Map<String, dynamic> message;
  final int conversation;
  final bool canManage;
  final ValueChanged<Map<String, dynamic>> onUpdated;

  @override
  State<CallPlanCard> createState() => _CallPlanCardState();
}

class _CallPlanCardState extends SafeState<CallPlanCard> {
  late Map<String, dynamic> message = widget.message;
  Timer? timer;
  bool busy = false;

  Map<String, dynamic> get plan => mapOf(message['call_plan']);
  String get _path => Api.site('/messages/${widget.conversation}/messages/${message['id']}/call-plan');

  @override
  void initState() {
    super.initState();
    _arm();
  }

  @override
  void didUpdateWidget(covariant CallPlanCard old) {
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

  /// Картка сама перемикається на «Увійти», а потім на «минув».
  void _arm() {
    timer?.cancel();
    final now = DateTime.now();
    final next = switch (planPhase(plan, now)) {
      PlanPhase.soon => DateTime.tryParse('${plan['opens_at']}'),
      PlanPhase.open => DateTime.tryParse('${plan['ends_at']}'),
      _ => null,
    };
    if (next == null) return;
    final wait = next.difference(now).inMilliseconds;
    timer = Timer(Duration(milliseconds: math.max(1000, math.min(wait, 3600000))), () {
      if (!mounted) return;
      setState(() {});
      _arm();
    });
  }

  void _apply(Map<String, dynamic> next) {
    if (next.isEmpty) return;
    setState(() => message = next);
    _arm();
    widget.onUpdated(next);
  }

  Future<void> _send(Future<Map<String, dynamic>> Function(Api api) request) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final data = await request(AppScope.read(context).session.api);
      if (!mounted) return;
      busy = false;
      _apply(mapOf(data['message']));
    } catch (e) {
      if (!mounted) return;
      setState(() => busy = false);
      toast(context, e);
    }
  }

  void _enter() {
    // Розмова живе в головному вікні: у бульбашки свій рушій, який зникає разом із нею.
    if (ChatBubble.inside) {
      unawaited(GcChatBubbles.openApp('/messages/${widget.conversation}?m=${message['id']}'));
      return;
    }
    unawaited(VoiceCall.instance.call(
      AppScope.read(context).session.api,
      widget.conversation,
      text(message['body']) ?? tr('Дзвінок'),
      plan: intOf(message['id']),
      onError: (e) {
        if (mounted) toast(context, e);
      },
    ));
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final me = intOf(session.me?['id']);
    final phase = planPhase(plan, DateTime.now());
    final live = session.pluginOn('call_plans') && (phase == PlanPhase.soon || phase == PlanPhase.open);
    final going = _ids(plan['going_ids']);
    final bool? mine = going.contains(me) ? true : (_ids(plan['declined_ids']).contains(me) ? false : null);
    final faces = maps(plan['going']);
    return SizedBox(
      width: 260,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          Icon(LucideIcons.calendarClock, size: 14, color: soft),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              switch (phase) {
                PlanPhase.cancelled => tr('Дзвінок скасовано'),
                PlanPhase.past => tr('Дзвінок минув'),
                _ => tr('Запланований дзвінок'),
              },
              style: body(12, color: soft, weight: FontWeight.w700),
            ),
          ),
        ]),
        const SizedBox(height: 4),
        Text(
          text(message['body']) ?? '',
          style: body(15, color: phase == PlanPhase.cancelled ? soft : ink, weight: FontWeight.w700).copyWith(decoration: phase == PlanPhase.cancelled ? TextDecoration.lineThrough : null),
        ),
        const SizedBox(height: 2),
        Text([remindTime(plan['starts_at']), if (plan['from_event'] == true) tr('подія групи')].join(' · '), style: body(13.5, color: soft)),
        if (phase != PlanPhase.cancelled && going.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(children: [
              for (final user in faces.take(5))
                Padding(padding: const EdgeInsets.only(right: 3), child: Avatar(url: text(user['avatar_url']), name: text(user['name']) ?? '', size: 22)),
              const SizedBox(width: 4),
              Flexible(child: Text(tr('Будуть: {n}', {'n': '${going.length}'}), style: body(12.5, color: soft))),
            ]),
          ),
        if (live && phase == PlanPhase.open) ...[
          const SizedBox(height: 10),
          ListenableBuilder(
            listenable: VoiceCall.instance,
            builder: (context, _) {
              final voice = VoiceCall.instance;
              final here = voice.kind == 'call' && voice.conversationId == widget.conversation && voice.active;
              return PrimaryButton(label: here ? tr('Ви в дзвінку') : tr('Увійти'), icon: LucideIcons.phone, onPressed: here ? null : _enter);
            },
          ),
        ],
        if (live) ...[
          const SizedBox(height: 8),
          Row(children: [
            _answer(tr('Буду'), LucideIcons.check, true, mine),
            const SizedBox(width: 6),
            _answer(tr('Не зможу'), LucideIcons.x, false, mine),
          ]),
        ],
        if (live && widget.canManage)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Wrap(alignment: WrapAlignment.end, spacing: 6, runSpacing: 6, children: [
            if (plan['from_event'] != true) _tool(tr('Змінити'), LucideIcons.pencil, _edit),
            _tool(tr('Скасувати дзвінок'), LucideIcons.x, () => _send((api) => api.delete(_path))),
            ]),
          ),
      ]),
    );
  }

  Future<void> _edit() async {
    final next = await planCall(context, conversation: widget.conversation, message: message);
    if (next != null && mounted) _apply(next);
  }

  Widget _tool(String label, IconData icon, Future<void> Function() run) => TextButton.icon(
        onPressed: busy ? null : () => unawaited(run()),
        style: TextButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 8)),
        icon: Icon(icon, size: 14, color: soft),
        label: Text(label, style: body(12.5, color: soft, weight: FontWeight.w600)),
      );

  Widget _answer(String label, IconData icon, bool value, bool? mine) {
    final chosen = mine == value;
    return Expanded(
      child: Semantics(
        button: true,
        selected: chosen,
        child: Material(
          color: Colors.white.withValues(alpha: chosen ? 0.2 : 0.08),
          borderRadius: BorderRadius.circular(12),
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: busy ? null : () => unawaited(_send((api) => api.post(_path, {'going': chosen ? null : value}))),
            child: SizedBox(
              height: 44,
              child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                if (chosen) ...[Icon(icon, size: 16, color: ink), const SizedBox(width: 5)],
                Flexible(child: Text(label, overflow: TextOverflow.ellipsis, style: body(13.5, weight: chosen ? FontWeight.w700 : FontWeight.w600))),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
