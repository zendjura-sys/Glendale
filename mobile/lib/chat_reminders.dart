import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'i18n.dart';
import 'shell.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/glass_controls.dart';
import 'ui/menu.dart';
import 'widgets.dart';

/// «сьогодні о 19:00», «завтра о 09:00», «27.12 о 14:30».
String remindTime(dynamic iso, {DateTime? now}) {
  final at = DateTime.tryParse('$iso')?.toLocal();
  if (at == null) return '';
  final today = now ?? DateTime.now();
  final days = DateTime.utc(at.year, at.month, at.day).difference(DateTime.utc(today.year, today.month, today.day)).inDays;
  String two(int v) => v.toString().padLeft(2, '0');
  final time = '${two(at.hour)}:${two(at.minute)}';
  return switch (days) {
    0 => tr('сьогодні о {time}', {'time': time}),
    1 => tr('завтра о {time}', {'time': time}),
    _ => tr('{date} о {time}', {'date': '${two(at.day)}.${two(at.month)}', 'time': time}),
  };
}

/// Коли нагадати: готовий час або свій. Повертає тіло запиту або null, якщо передумали.
Future<Map<String, dynamic>?> pickRemindTime(BuildContext context, {required String title, required String subtitle}) async {
  final choice = await showGcSheet<String>(
    context,
    title: title,
    subtitle: subtitle,
    builder: (sheet) => Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
      child: SheetActions(children: [
        SheetAction(icon: LucideIcons.alarmClock, label: tr('Через годину'), onTap: () => Navigator.pop(sheet, 'hour')),
        SheetAction(icon: LucideIcons.moon, label: tr('Увечері, о 19:00'), onTap: () => Navigator.pop(sheet, 'evening')),
        SheetAction(icon: LucideIcons.sunrise, label: tr('Завтра о 9:00'), onTap: () => Navigator.pop(sheet, 'tomorrow')),
        SheetAction(icon: LucideIcons.calendarClock, label: tr('Свій час'), onTap: () => Navigator.pop(sheet, 'own')),
      ]),
    ),
  );
  if (choice == null || !context.mounted) return null;
  if (choice != 'own') return {'preset': choice};
  final now = DateTime.now();
  final day = await pickGlassDate(context: context, firstDate: now, lastDate: now.add(const Duration(days: 364)), initialDate: now);
  if (day == null || !context.mounted) return null;
  final time = await pickGlassTime(context: context, initialTime: TimeOfDay.fromDateTime(now.add(const Duration(hours: 1))));
  if (time == null) return null;
  return {'at': DateTime(day.year, day.month, day.day, time.hour, time.minute).toUtc().toIso8601String()};
}

/// «Нагадати пізніше» для сповіщення. Повертає true, якщо відкладено.
Future<bool> snoozeNotification(BuildContext context, String id) async {
  final data = await pickRemindTime(context, title: tr('Нагадати пізніше'), subtitle: tr('Сповіщення зникне зі списку й повернеться новим.'));
  if (data == null || !context.mounted) return false;
  try {
    final r = await AppScope.read(context).session.api.post(Api.site('/notifications/$id/snooze'), data);
    if (context.mounted) toast(context, tr('Нагадаємо {time}', {'time': remindTime(mapOf(r['item'])['remind_at'])}));
    return true;
  } catch (e) {
    if (context.mounted) toast(context, e);
    return false;
  }
}

/// «Нагадати про повідомлення»: готовий час або свій. Нагадування бачить лише сама людина.
Future<void> remindMessage(BuildContext context, {required int conversation, required int message}) async {
  final data = await pickRemindTime(context, title: tr('Нагадати про повідомлення'), subtitle: tr('Нагадування бачите лише ви.'));
  if (data == null || !context.mounted) return;
  try {
    final r = await AppScope.read(context).session.api.post(Api.site('/messages/$conversation/messages/$message/remind'), data);
    if (context.mounted) toast(context, tr('Нагадаємо {time}', {'time': remindTime(mapOf(r['reminder'])['remind_at'])}));
  } catch (e) {
    if (context.mounted) toast(context, e);
  }
}

/// «Мої нагадування» — над обраними повідомленнями; порожній список не показуємо.
class MyReminders extends StatefulWidget {
  const MyReminders({super.key});

  @override
  State<MyReminders> createState() => _MyRemindersState();
}

class _MyRemindersState extends SafeState<MyReminders> {
  List<Map<String, dynamic>> items = const [];

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await api.get(Api.site('/messages/reminders'));
        if (mounted) setState(() => items = maps(data['items']));
      } catch (_) {
        // Старий сайт без нагадувань — розділу просто немає.
      }
    });
  }

  Future<void> _cancel(Map<String, dynamic> item) async {
    if (await attempt(context, () => api.delete(Api.site('/messages/reminders/${item['id']}'))) && mounted) {
      setState(() => items = [for (final i in items) if (i['id'] != item['id']) i]);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Glass(
        padding: const EdgeInsets.fromLTRB(16, 14, 8, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('Мої нагадування'), style: display(17)),
          for (final item in items)
            InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: text(item['url']) == null ? null : () => context.push(appPathFor(text(item['url']))),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(children: [
                  Icon(LucideIcons.alarmClock, size: 20, color: muted),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(item['preview']) ?? tr('Повідомлення вже немає'), maxLines: 2, overflow: TextOverflow.ellipsis, style: body(14.5, weight: FontWeight.w600)),
                      FitText([remindTime(item['remind_at']), ?text(item['author'])].join(' · '), style: body(12.5, color: muted)),
                    ]),
                  ),
                  IconButton(tooltip: tr('Скасувати нагадування'), onPressed: () => _cancel(item), icon: Icon(LucideIcons.x, size: 19, color: muted)),
                ]),
              ),
            ),
        ]),
      ),
    );
  }
}

/// Старе повідомлення з розмовою навколо: до нього далеко гортати.
Future<void> showMessageAround(BuildContext context, {required int conversation, required int message}) => showGcSheet<void>(
  context,
  title: tr('Повідомлення в історії'),
  subtitle: tr('Розмова навколо нього, без гортання всього чату.'),
  height: MediaQuery.sizeOf(context).height * 0.8,
  builder: (_) => _Around(conversation: conversation, message: message),
);

class _Around extends StatefulWidget {
  const _Around({required this.conversation, required this.message});
  final int conversation;
  final int message;

  @override
  State<_Around> createState() => _AroundState();
}

class _AroundState extends SafeState<_Around> {
  List<Map<String, dynamic>>? messages;
  Object? error;
  final _target = GlobalKey();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/messages/${widget.conversation}/around/${widget.message}'));
      if (!mounted) return;
      setState(() => messages = maps(data['messages']));
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final row = _target.currentContext;
        if (row != null && row.mounted) unawaited(Scrollable.ensureVisible(row, alignment: 0.4));
      });
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = messages;
    if (error != null) return Center(child: Padding(padding: const EdgeInsets.all(24), child: Text('$error', textAlign: TextAlign.center, style: body(14, color: muted))));
    if (list == null) return const LoadingSkeleton(id: 'chat_around', like: SkeletonLike.activity);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final m in list) _row(m, intOf(m['id']) == widget.message),
      ]),
    );
  }

  Widget _row(Map<String, dynamic> m, bool target) {
    final who = [m['user'], m['bot'], m['guest']].whereType<Map>().map((v) => text(v['name'])).whereType<String>().firstOrNull ?? '';
    final photo = maps(m['attachments']).where((a) => (text(a['type']) ?? 'image') == 'image' && a['view_once'] != true).firstOrNull;
    return Container(
      key: target ? _target : null,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(color: target ? fg.withValues(alpha: 0.1) : null, borderRadius: BorderRadius.circular(16)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Flexible(child: FitText(who, style: body(12.5, weight: FontWeight.w700))),
          const SizedBox(width: 8),
          Text(shortStamp(m['created_at']), style: body(12, color: muted)),
        ]),
        const SizedBox(height: 2),
        Text(text(m['body']) ?? text(m['preview']) ?? '', style: body(14.5).copyWith(height: 1.35)),
        if (photo != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(height: 150, width: 210, child: NetImage(absolute(photo['url'])))),
          ),
      ]),
    );
  }
}
