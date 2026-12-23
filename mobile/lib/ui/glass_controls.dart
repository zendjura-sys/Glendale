import 'package:flutter/services.dart' show HapticFeedback;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../core/widgets/arctic_glass/arctic_pressable.dart';
import '../theme.dart' show body, faint, ink, muted;
import 'flat_glass.dart';

/// Плитка вибору: увімкнена просто світліша. Без рамки, тіні й кольору.
class GlassOption extends StatelessWidget {
  const GlassOption({required this.child, this.selected = false, this.onTap, this.radius = 22, super.key});
  final Widget child;
  final bool selected;
  final VoidCallback? onTap;
  final double radius;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    enabled: onTap != null,
    child: _Press(
      onTap: onTap,
      builder: (pressed) => FlatFrostedGlass(
        radius: radius,
        secondary: true,
        active: selected,
        pressed: pressed,
        child: child,
      ),
    ),
  );
}

class _Press extends StatefulWidget {
  const _Press({required this.builder, this.onTap});
  final Widget Function(bool pressed) builder;
  final VoidCallback? onTap;

  @override
  State<_Press> createState() => _PressState();
}

class _PressState extends State<_Press> {
  bool down = false;

  @override
  Widget build(BuildContext context) => widget.onTap == null
      ? widget.builder(false)
      : ArcticPressable(
          scale: .97,
          onTap: widget.onTap,
          onPressed: (v) => setState(() => down = v),
          child: widget.builder(down),
        );
}

/// Випадаючий список на склі. Системний DropdownButton малює щільне меню з тінню й не вміє розмивати
/// фон, тому список відкривається тим самим скляним меню, що й решта застосунку.
class GlassDropdown<T> extends StatelessWidget {
  const GlassDropdown({
    required this.value,
    required this.items,
    required this.onChanged,
    this.label,
    this.hint,
    this.expand = true,
    super.key,
  });
  final T? value;
  final List<DropdownMenuItem<T>> items;
  final ValueChanged<T?>? onChanged;
  final String? label;
  final Widget? hint;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final index = items.indexWhere((item) => item.value == value);
    final change = onChanged;
    final current = DefaultTextStyle.merge(
      style: body(14.5, color: index < 0 ? faint : ink),
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      child: index < 0 ? hint ?? const SizedBox.shrink() : items[index].child,
    );
    final name = label;
    final face = name == null
        ? current
        : Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11.5, color: muted)),
              const SizedBox(height: 2),
              current,
            ],
          );
    // Номер рядка, а не значення: «нічого не вибрано» теж може бути пунктом.
    return PopupMenuButton<int>(
      color: Colors.transparent,
      elevation: 0,
      menuPadding: EdgeInsets.zero,
      position: PopupMenuPosition.under,
      enabled: change != null && items.isNotEmpty,
      onSelected: (i) {
        HapticFeedback.selectionClick();
        change?.call(items[i].value);
      },
      itemBuilder: (_) => glassMenu<int>([
        for (final (i, item) in items.indexed)
          PopupMenuItem(
            value: i,
            child: Row(children: [
              Expanded(child: DefaultTextStyle.merge(style: body(14.5), child: item.child)),
              if (i == index) Icon(LucideIcons.check, size: 16, color: ink),
            ]),
          ),
      ]),
      child: FlatFrostedGlass(
        radius: 16,
        secondary: true,
        child: Padding(
          padding: EdgeInsets.fromLTRB(14, name == null ? 12 : 8, 10, name == null ? 12 : 8),
          child: Row(mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min, children: [
            if (expand) Expanded(child: face) else Flexible(child: face),
            const SizedBox(width: 6),
            Icon(LucideIcons.chevronDown, color: muted, size: 18),
          ]),
        ),
      ),
    );
  }
}

/// Календар і годинник — системні, але на розмитому тлі: заливку дає тема, розмиття — цей шар.
Widget _frosted(BuildContext context, Widget? child) => FlatFrostedGlass.canBlur(context)
    ? BackdropFilter(filter: FlatFrostedGlass.popupFilter, child: child)
    : child!;

Future<DateTime?> pickGlassDate({
  required BuildContext context,
  required DateTime firstDate,
  required DateTime lastDate,
  DateTime? initialDate,
  String? helpText,
}) => showDatePicker(
  context: context,
  initialDate: initialDate,
  firstDate: firstDate,
  lastDate: lastDate,
  helpText: helpText,
  builder: _frosted,
);

Future<TimeOfDay?> pickGlassTime({required BuildContext context, required TimeOfDay initialTime}) =>
    showTimePicker(context: context, initialTime: initialTime, builder: _frosted);
