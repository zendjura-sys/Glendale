import 'dart:async';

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

/// Рестарти й вайпи сервера за планом (lib/server-schedule.ts на сайті): відлік для гравців, розклад для власника.

/// «2 дн 5 год», «3 год 07 хв», а в останню годину — «09:41». Після початку — null.
String? countdown(DateTime? to, DateTime now) {
  final left = to?.difference(now).inSeconds ?? 0;
  if (left <= 0) return null;
  String two(int v) => v.toString().padLeft(2, '0');
  final hours = left ~/ 3600;
  final minutes = left ~/ 60 % 60;
  if (hours >= 48) return tr('{d} дн {h} год', {'d': hours ~/ 24, 'h': hours % 24});
  if (hours >= 1) return tr('{h} год {m} хв', {'h': hours, 'm': two(minutes)});
  return '${two(minutes)}:${two(left % 60)}';
}

DateTime? _at(Map<String, dynamic> item) => DateTime.tryParse('${item['next_at']}')?.toLocal();

String _kind(Object? kind) => kind == 'wipe' ? tr('Вайп') : tr('Рестарт');

String _repeat(Object? repeats) => switch (repeats) {
      'daily' => tr('щодня'),
      'weekly' => tr('щотижня'),
      _ => tr('один раз'),
    };

/// Рядки розкладу з живим відліком: щосекунди — лише в останню годину.
class _Rows extends StatefulWidget {
  const _Rows({required this.items, this.trailing});
  final List<Map<String, dynamic>> items;
  final Widget Function(Map<String, dynamic> item)? trailing;

  @override
  State<_Rows> createState() => _RowsState();
}

class _RowsState extends SafeState<_Rows> {
  Timer? timer;

  @override
  void initState() {
    super.initState();
    _plan();
  }

  void _plan() {
    timer?.cancel();
    final first = widget.items.isEmpty ? null : _at(widget.items.first);
    if (first == null) return;
    final soon = first.difference(DateTime.now()) < const Duration(minutes: 61);
    timer = Timer(soon ? const Duration(seconds: 1) : const Duration(seconds: 30), () {
      if (!mounted) return;
      setState(() {});
      _plan();
    });
  }

  @override
  void didUpdateWidget(_Rows old) {
    super.didUpdateWidget(old);
    _plan();
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (final item in widget.items)
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Row(children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
              child: Icon(item['kind'] == 'wipe' ? LucideIcons.eraser : LucideIcons.rotateCw, size: 19, color: ink),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text.rich(TextSpan(children: [
                  TextSpan(text: _kind(item['kind']), style: body(14.5, weight: FontWeight.w600)),
                  TextSpan(text: '  ${_repeat(item['repeats'])}', style: body(13, color: muted)),
                ])),
                Text(remindTime(item['next_at']), style: body(13, color: muted)),
                Text(countdown(_at(item), now) ?? tr('Саме зараз'), style: display(16).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
                if (text(item['note']) != null) Text(text(item['note'])!, style: body(13, color: soft)),
              ]),
            ),
            if (widget.trailing != null) widget.trailing!(item),
          ]),
        ),
    ]);
  }
}

/// Сторінка сервера: відлік і згода на нагадування про вайп.
class ServerScheduleCard extends StatefulWidget {
  const ServerScheduleCard({required this.slug, required this.data, super.key});
  final String slug;
  final Map<String, dynamic> data;

  @override
  State<ServerScheduleCard> createState() => _ServerScheduleCardState();
}

class _ServerScheduleCardState extends SafeState<ServerScheduleCard> {
  late Map<String, dynamic> card = widget.data;
  bool busy = false;

  @override
  void didUpdateWidget(ServerScheduleCard old) {
    super.didUpdateWidget(old);
    if (old.data != widget.data) card = widget.data;
  }

  Future<void> _toggle() async {
    final on = card['alerts'] != true;
    setState(() => busy = true);
    await attempt(context, () async {
      final data = await AppScope.read(context).session.api.post(Api.site('/servers/${widget.slug}/schedule/alerts'), {'on': on});
      if (mounted) setState(() => card = mapOf(data['schedule']));
      return data;
    }, success: on ? tr('Нагадаємо за 30 хвилин. Сервер — у збережених.') : tr('Нагадувати не будемо.'));
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final items = maps(card['items']);
    if (items.isEmpty) return const SizedBox.shrink();
    final alerts = card['alerts'] == true;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Рестарти й вайпи'), icon: LucideIcons.calendarClock),
        _Rows(items: items),
        if (items.any((i) => i['kind'] == 'wipe')) ...[
          const SizedBox(height: 14),
          GhostButton(label: alerts ? tr('Не нагадувати про вайп') : tr('Нагадати про вайп'), icon: alerts ? LucideIcons.bellOff : LucideIcons.bellRing, compact: true, onPressed: busy ? null : _toggle),
        ],
      ]),
    );
  }
}

/// Кабінет власника: скласти, перенести або скасувати рестарт чи вайп.
class ServerSchedulePanel extends StatefulWidget {
  const ServerSchedulePanel({required this.slug, required this.data, super.key});
  final String slug;
  final Map<String, dynamic> data;

  @override
  State<ServerSchedulePanel> createState() => _ServerSchedulePanelState();
}

class _ServerSchedulePanelState extends SafeState<ServerSchedulePanel> {
  late Map<String, dynamic> card = widget.data;

  Future<void> _edit(Map<String, dynamic>? item) async {
    final next = await showGcSheet<Map<String, dynamic>>(
      context,
      title: item == null ? tr('Новий рестарт чи вайп') : tr('Перенести'),
      subtitle: tr('Час — за вашим годинником. Кожен гравець побачить свій.'),
      builder: (_) => _ScheduleForm(slug: widget.slug, item: item),
    );
    if (next != null && mounted) setState(() => card = next);
  }

  Future<void> _remove(Map<String, dynamic> item) async {
    if (!await confirm(context, tr('Прибрати з розкладу?'), action: tr('Прибрати'), danger: true) || !mounted) return;
    await attempt(context, () async {
      final data = await AppScope.read(context).session.api.delete(Api.site('/servers/${widget.slug}/schedule/${item['id']}'));
      if (mounted) setState(() => card = mapOf(data['schedule']));
      return data;
    }, success: tr('Прибрано з розкладу.'));
  }

  @override
  Widget build(BuildContext context) {
    final items = maps(card['items']);
    if (card['verified'] != true) {
      return Glass(child: Text(tr('Розклад рестартів і вайпів відкриється, коли ви підтвердите сервер на його сторінці.'), style: body(14, color: soft)));
    }
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Рестарти й вайпи'), style: body(14, weight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text(tr('Гравці бачать відлік на сторінці сервера. Про вайп нагадаємо за 30 хвилин тим, хто сам попросив; про рестарт не сповіщаємо.'), style: body(12.5, color: muted)),
        if (items.isEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(tr('Поки нічого не заплановано.'), style: body(13.5, color: soft))),
        _Rows(
          items: items,
          trailing: (item) => Row(mainAxisSize: MainAxisSize.min, children: [
            IconButton(tooltip: tr('Перенести'), onPressed: () => unawaited(_edit(item)), icon: Icon(LucideIcons.pencil, size: 18, color: soft)),
            IconButton(tooltip: tr('Прибрати з розкладу'), onPressed: () => unawaited(_remove(item)), icon: Icon(LucideIcons.trash2, size: 18, color: soft)),
          ]),
        ),
        const SizedBox(height: 14),
        PrimaryButton(label: tr('Запланувати'), icon: LucideIcons.plus, compact: true, onPressed: () => unawaited(_edit(null))),
      ]),
    );
  }
}

class _ScheduleForm extends StatefulWidget {
  const _ScheduleForm({required this.slug, this.item});
  final String slug;
  final Map<String, dynamic>? item;

  @override
  State<_ScheduleForm> createState() => _ScheduleFormState();
}

class _ScheduleFormState extends SafeState<_ScheduleForm> {
  late String kind = text(widget.item?['kind']) ?? 'restart';
  late String repeats = text(widget.item?['repeats']) ?? 'once';
  late final note = TextEditingController(text: text(widget.item?['note']) ?? '');
  late DateTime at = widget.item == null ? _tomorrow() : _at(widget.item!) ?? _tomorrow();
  bool busy = false;

  static DateTime _tomorrow() {
    final now = DateTime.now();
    return DateTime(now.year, now.month, now.day + 1, now.hour);
  }

  @override
  void dispose() {
    note.dispose();
    super.dispose();
  }

  Future<void> _day() async {
    final now = DateTime.now();
    final day = await pickGlassDate(context: context, firstDate: at.isBefore(now) ? at : now, lastDate: now.add(const Duration(days: 90)), initialDate: at);
    if (day != null && mounted) setState(() => at = DateTime(day.year, day.month, day.day, at.hour, at.minute));
  }

  Future<void> _time() async {
    final time = await pickGlassTime(context: context, initialTime: TimeOfDay.fromDateTime(at));
    if (time != null && mounted) setState(() => at = DateTime(at.year, at.month, at.day, time.hour, time.minute));
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final api = AppScope.read(context).session.api;
    final path = Api.site('/servers/${widget.slug}/schedule');
    final send = {'kind': kind, 'repeats': repeats, 'at': at.toUtc().toIso8601String(), 'note': note.text.trim().isEmpty ? null : note.text.trim()};
    try {
      final data = widget.item == null ? await api.post(path, send) : await api.put('$path/${widget.item!['id']}', send);
      if (mounted) Navigator.pop(context, mapOf(data['schedule']));
    } catch (e) {
      if (!mounted) return;
      setState(() => busy = false);
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    String two(int v) => v.toString().padLeft(2, '0');
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Segmented(
          options: [SegmentOption('restart', tr('Рестарт'), icon: LucideIcons.rotateCw), SegmentOption('wipe', tr('Вайп'), icon: LucideIcons.eraser)],
          selected: kind,
          onSelect: (v) => setState(() {
            kind = v;
            // Щоденним буває лише рестарт.
            if (v == 'wipe' && repeats == 'daily') repeats = 'weekly';
          }),
        ),
        const SizedBox(height: 10),
        Segmented(
          options: [for (final id in ['once', if (kind == 'restart') 'daily', 'weekly']) SegmentOption(id, _repeat(id))],
          selected: repeats,
          onSelect: (v) => setState(() => repeats = v),
        ),
        const SizedBox(height: 14),
        Text(repeats == 'once' ? tr('Коли') : tr('Коли вперше'), style: body(13, color: muted)),
        const SizedBox(height: 6),
        Row(children: [
          Expanded(child: GhostButton(label: '${two(at.day)}.${two(at.month)}', icon: LucideIcons.calendar, onPressed: () => unawaited(_day()))),
          const SizedBox(width: 8),
          Expanded(child: GhostButton(label: '${two(at.hour)}:${two(at.minute)}', icon: LucideIcons.clock, onPressed: () => unawaited(_time()))),
        ]),
        const SizedBox(height: 14),
        GcField(controller: note, label: tr('Пояснення для гравців (не обов’язково)')),
        const SizedBox(height: 14),
        PrimaryButton(label: tr('Зберегти'), busy: busy, onPressed: busy ? null : _save),
      ]),
    );
  }
}
