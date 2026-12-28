import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/menu.dart';

// Тиша на вибраний строк: пауза всіх сповіщень і заглушена папка чатів.

/// Строки тиші. Для папки пів години замало — її не пропонуємо.
List<(String, String)> pauseOptions({bool folder = false}) => [
  if (!folder) ('30m', tr('30 хв')),
  ('1h', tr('1 година')),
  ('morning', tr('До ранку')),
  ('on', tr('Доки не ввімкну')),
];

/// «до 08:00», порожньо — без строку, null — тиші немає (або вже минула).
String? pauseLabel(Object? until) {
  final value = text(until);
  if (value == null) return null;
  if (value == 'on') return '';
  final end = DateTime.tryParse(value);
  return end == null || !end.isAfter(DateTime.now()) ? null : tr('до {time}', {'time': clock(value)});
}

/// Строк паузи всіх сповіщень цієї людини.
String? pausedNow(Session session) => session.pluginOn('notify_pause') ? pauseLabel(session.me?['paused_until']) : null;

/// Пауза сповіщень одразу на всіх пристроях.
class PausePicker extends StatefulWidget {
  const PausePicker({required this.session, super.key});
  final Session session;

  @override
  State<PausePicker> createState() => _PausePickerState();
}

class _PausePickerState extends SafeState<PausePicker> {
  bool busy = false;

  Future<void> _save(String duration) async {
    if (busy) return;
    setState(() => busy = true);
    if (await attempt(context, () => widget.session.api.put(Api.site('/me/pause'), {'duration': duration}))) {
      await widget.session.refreshMe().catchError((_) {});
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.session.pluginOn('notify_pause')) return const SizedBox.shrink();
    final label = pausedNow(widget.session);
    if (label != null) {
      return Row(children: [
        Icon(LucideIcons.bellOff, size: 18, color: gold),
        const SizedBox(width: 8),
        Expanded(child: Text('${tr('Сповіщення на паузі')} $label'.trim(), style: body(14, weight: FontWeight.w600))),
        GhostButton(label: tr('Увімкнути'), compact: true, onPressed: busy ? null : () => unawaited(_save('off'))),
      ]);
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(tr('Пауза сповіщень'), style: body(13, color: muted, weight: FontWeight.w600)),
      const SizedBox(height: 8),
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (final (key, name) in pauseOptions()) SelectPill(label: name, selected: false, compact: true, onTap: () => unawaited(_save(key))),
      ]),
    ]);
  }
}

/// Тиша для всієї папки чатів: чат, доданий до неї пізніше, теж мовчатиме.
Future<bool> muteChatFolder(BuildContext context, String folder, {required bool muted}) async {
  final api = AppScope.read(context).session.api;
  final duration = muted
      ? 'off'
      : await showGcSheet<String>(
          context,
          title: tr('Вимкнути сповіщення папки'),
          subtitle: folder,
          builder: (sheet) => Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
            child: SheetActions(children: [
              for (final (key, name) in pauseOptions(folder: true)) SheetAction(icon: LucideIcons.bellOff, label: name, onTap: () => Navigator.pop(sheet, key)),
            ]),
          ),
        );
  if (duration == null || !context.mounted) return false;
  return attempt(
    context,
    () => api.put(Api.site('/messages/folders/mute'), {'folder': folder, 'duration': duration}),
    success: muted ? tr('Папка знову зі сповіщеннями.') : tr('Папка «{name}» мовчить.', {'name': folder}),
  );
}
