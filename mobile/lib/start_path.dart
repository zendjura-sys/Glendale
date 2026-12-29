import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Дні шляху новачка з сервера; кіно в застосунку немає.
List<(int, List<String>)> pathDays(dynamic raw) => [
  for (final d in maps(raw)) (intOf(d['day']), [for (final i in maps(d['items'])) if (i['key'] != 'cinema') tr(text(i['name']) ?? '')]),
];

/// Смуга семи днів: •—•—•. Точка — день; натиснути — побачити, що того дня відкриється.
class PathStrip extends StatefulWidget {
  const PathStrip({required this.days, required this.today, super.key});
  final List<(int, List<String>)> days;

  /// Сьогоднішній день; 0 — шлях ще не почато.
  final int today;

  @override
  State<PathStrip> createState() => _PathStripState();
}

class _PathStripState extends SafeState<PathStrip> {
  // Спершу — завтрашній день: людина хоче знати, що буде далі.
  late int open = (widget.today + 1).clamp(1, widget.days.length);

  @override
  Widget build(BuildContext context) {
    final today = widget.today;
    final names = [for (final (day, items) in widget.days) if (day == open) ...items].join(', ');
    final title = open == today ? tr('Сьогодні') : (today > 0 && open == today + 1 ? tr('Завтра') : tr('День {n}', {'n': open}));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        for (final (i, (day, _)) in widget.days.indexed) ...[
          if (i > 0) Expanded(child: Container(height: 2, color: day <= today ? primary : fg.withValues(alpha: 0.12))),
          Semantics(
            button: true,
            selected: open == day,
            label: tr('День {n}', {'n': day}),
            excludeSemantics: true,
            onTap: () => setState(() => open = day),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => setState(() => open = day),
              child: SizedBox(
                width: 38,
                height: 48,
                child: Center(
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 180),
                    width: open == day ? 36 : 30,
                    height: open == day ? 36 : 30,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: day <= today ? primary : fg.withValues(alpha: open == day ? 0.18 : 0.08), shape: BoxShape.circle),
                    child: day < today ? Icon(LucideIcons.check, size: 16, color: onPrimary) : Text('$day', style: body(13.5, weight: FontWeight.w700, color: day <= today ? onPrimary : ink)),
                  ),
                ),
              ),
            ),
          ),
        ],
      ]),
      Text.rich(TextSpan(children: [
        TextSpan(text: title, style: body(13.5, weight: FontWeight.w700)),
        if (names.isNotEmpty) TextSpan(text: ': $names', style: body(13.5, color: soft)),
      ])),
    ]);
  }
}
