import '../core/safe_state.dart';
import 'menu.dart';
import 'flat_glass.dart';
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../theme.dart';
import '../i18n.dart';
import 'feedback.dart';

/// Чи заповнено обов'язкові поля: про перше порожнє кажемо людині, форму не закриваємо.
bool filled(BuildContext context, Map<String, TextEditingController> fields) {
  for (final MapEntry(key: label, value: field) in fields.entries) {
    if (field.text.trim().isNotEmpty) continue;
    toast(context, tr('Заповніть поле «{name}»', {'name': label}), kind: ToastKind.error);
    return false;
  }
  return true;
}

/// Береже набране в шторці: закрити змахом, дотиком повз чи «Назад» можна лише після підтвердження.
/// Кнопки самої форми (`Navigator.pop`) закривають її без запитань.
class KeepTyped extends StatefulWidget {
  const KeepTyped({super.key, required this.child});
  final Widget child;

  static KeepTypedState? of(BuildContext context) => context.findAncestorStateOfType<KeepTypedState>();

  @override
  State<KeepTyped> createState() => KeepTypedState();
}

class KeepTypedState extends SafeState<KeepTyped> {
  /// Поля шторки та їхній початковий текст.
  final _fields = <TextEditingController, String>{};
  bool typed = false;

  void edited(TextEditingController field, String before) {
    _fields.putIfAbsent(field, () => before);
    final now = _fields.entries.any((e) => e.key.text.trim().isNotEmpty && e.key.text.trim() != e.value.trim());
    if (now != typed && mounted) setState(() => typed = now);
  }

  Future<void> _ask() async {
    // Після надсилання поле могли очистити з коду — перевіряємо ще раз.
    typed = _fields.entries.any((e) => e.key.text.trim().isNotEmpty && e.key.text.trim() != e.value.trim());
    if (typed && !await confirm(context, tr('Закрити й втратити введене?'), action: tr('Закрити'), danger: true)) return;
    if (mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !typed,
    onPopInvokedWithResult: (popped, _) {
      if (!popped) _ask();
    },
    // Змах униз закриває шторку повз PopScope, тому з набраним текстом перехоплюємо його.
    child: GestureDetector(
      onVerticalDragEnd: typed ? (d) => (d.primaryVelocity ?? 0) > 300 ? _ask() : null : null,
      onVerticalDragUpdate: typed ? (_) {} : null,
      child: widget.child,
    ),
  );
}

/// Звична назва значка для TalkBack, коли кнопці не дали своєї (назад, закрити, надіслати…).
String? iconName(IconData icon) => switch (icon) {
      LucideIcons.arrowLeft || LucideIcons.chevronLeft => tr('Назад'),
      LucideIcons.x => tr('Закрити'),
      LucideIcons.send => tr('Надіслати'),
      LucideIcons.check => tr('Підтвердити'),
      LucideIcons.plus => tr('Додати'),
      LucideIcons.minus => tr('Менше'),
      LucideIcons.pencil => tr('Редагувати'),
      LucideIcons.trash2 => tr('Видалити'),
      LucideIcons.share2 => tr('Поділитися'),
      LucideIcons.shuffle => tr('Випадкове'),
      LucideIcons.history => tr('Історія'),
      LucideIcons.play => tr('Відтворити'),
      LucideIcons.pause => tr('Пауза'),
      LucideIcons.skipBack => tr('Попереднє'),
      LucideIcons.skipForward => tr('Наступне'),
      LucideIcons.bookmarkPlus => tr('Поставити позначку'),
      LucideIcons.imageUp || LucideIcons.loader => tr('Обрати картинку'),
      LucideIcons.ellipsis || LucideIcons.ellipsisVertical => tr('Меню'),
      _ => null,
    };

/// Кругла іконка-кнопка (скріпка, мікрофон, ⋯).
/// Кнопка-значок: лише сама іконка, без кола під нею. Зона дотику — [size]; [filled] — головна дія (іконка більша).
class RoundIcon extends StatelessWidget {
  RoundIcon({required this.icon, required this.onTap, this.onLongPress, this.size = 40, Color? color, this.filled = false, this.tooltip, this.animate, super.key}) : color = color ?? muted;

  /// Зміна значення «прорисовує» іконку (напр. плей/пауза).
  final Object? animate;
  final IconData icon;
  final VoidCallback? onTap;

  /// Додаткові способи (напр. «Надіслати без звуку»); підказка назви тоді не з’являється на утримання.
  final VoidCallback? onLongPress;
  final double size;
  final Color color;
  final bool filled;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    final label = tooltip ?? iconName(icon);
    final button = ArcticPressable(
      onTap: onTap,
      onLongPress: onLongPress,
      child: SizedBox.square(
        dimension: size,
        child: Center(child: AnimatedLucideIcon(trigger: animate, child: Icon(icon, size: size * (filled ? .64 : .54), color: onTap == null ? faint : ink))),
      ),
    );
    if (label == null) return button;
    return Tooltip(message: label, triggerMode: onLongPress == null ? null : TooltipTriggerMode.manual, child: button);
  }
}

// ───────────────────────── Поля ─────────────────────────

class GcField extends StatelessWidget {
  const GcField({
    required this.controller,
    required this.label,
    this.obscure = false,
    this.onSubmit,
    this.onChanged,
    this.icon,
    this.maxLines = 1,
    this.minLines,
    this.keyboard,
    this.enabled = true,
    this.prefixText,
    this.autofocus = false,
    this.dense = false,
    this.pill = false,
    this.suffixIcon,
    super.key,
  });

  /// Капсула (пошук); інакше — заокруглення 22.
  final bool pill;
  final Widget? suffixIcon;
  final TextEditingController controller;
  final String label;
  final bool obscure;
  final VoidCallback? onSubmit;
  final ValueChanged<String>? onChanged;
  final IconData? icon;
  final int maxLines;
  final int? minLines;
  final TextInputType? keyboard;
  final bool enabled;
  final String? prefixText;
  final bool autofocus;
  final bool dense;

  @override
  Widget build(BuildContext context) {
    return GlassTextField(radius: pill ? 999 : 16, child: _Typing(controller: controller, search: pill || icon == LucideIcons.search, builder: (empty) => _field(floating: !empty && !pill && icon == null && label.isNotEmpty && !LabeledField.names(context))));
  }

  /// [floating] — у полі є текст: підказка стає дрібним підписом над ним, висота та сама.
  /// Якщо підпис уже стоїть над полем ([LabeledField]) або поле пояснює значок, другий не потрібен.
  Widget _field({required bool floating}) {
    final single = obscure || maxLines == 1;
    final style = body(16).copyWith(height: 1.3);
    return TextField(
      textAlignVertical: single ? TextAlignVertical.center : TextAlignVertical.top,
      controller: controller,
      obscureText: obscure,
      enabled: enabled,
      autofocus: autofocus,
      keyboardType: keyboard ?? (maxLines > 1 ? TextInputType.multiline : null),
      maxLines: obscure ? 1 : maxLines,
      minLines: minLines,
      onChanged: onChanged,
      onSubmitted: (_) => onSubmit?.call(),
      textInputAction: maxLines > 1 ? TextInputAction.newline : (onSubmit != null ? TextInputAction.search : TextInputAction.next),
      style: style,
      decoration: InputDecoration(
        constraints: single ? const BoxConstraints(minHeight: 48) : null,
        labelText: floating ? label : null,
        floatingLabelStyle: body(16, color: muted),
        floatingLabelBehavior: FloatingLabelBehavior.always,
        hintText: floating ? null : label,
        hintStyle: style.copyWith(color: muted),
        prefixIcon: icon == null ? null : Icon(icon, color: muted, size: 18),
        suffixIcon: suffixIcon,
        prefixText: prefixText,
        prefixStyle: style.copyWith(color: muted),
        filled: false,
        isDense: true,
        contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: (dense ? 11 : 15) - (floating ? 7.25 : 0)),
        border: InputBorder.none,
      ),
    );
  }
}

/// Помічає, що людина почала писати: шторка тоді не закриється без запитання. Пошук не рахуємо.
class _Typing extends StatefulWidget {
  const _Typing({required this.controller, required this.search, required this.builder});
  final TextEditingController controller;
  final bool search;
  final Widget Function(bool empty) builder;

  @override
  State<_Typing> createState() => _TypingState();
}

class _TypingState extends SafeState<_Typing> {
  late String before = widget.controller.text;

  late bool empty = before.isEmpty;

  void _changed() {
    KeepTyped.of(context)?.edited(widget.controller, before);
    if (empty != widget.controller.text.isEmpty) setState(() => empty = !empty);
  }

  @override
  void initState() {
    super.initState();
    if (!widget.search) widget.controller.addListener(_changed);
  }

  @override
  void didUpdateWidget(_Typing old) {
    super.didUpdateWidget(old);
    if (old.controller == widget.controller) return;
    old.controller.removeListener(_changed);
    before = widget.controller.text;
    empty = before.isEmpty;
    if (!widget.search) widget.controller.addListener(_changed);
  }

  @override
  void dispose() {
    widget.controller.removeListener(_changed);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(empty);
}

/// Поле з підписом зверху (форми налаштувань).
class LabeledField extends StatelessWidget {
  const LabeledField({required this.label, required this.child, this.hint, super.key});
  final String label;
  final Widget child;
  final String? hint;

  static bool names(BuildContext context) => context.findAncestorWidgetOfExactType<LabeledField>() != null;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: body(13, color: soft, weight: FontWeight.w500)),
          SizedBox(height: 7),
          child,
          if (hint != null) Padding(padding: EdgeInsets.only(top: 6), child: Text(hint!, style: body(11.5, color: faint))),
        ],
      ),
    );
  }
}

/// Пошук у картці (рядок «Пошук» з лупою).
class SearchField extends StatelessWidget {
  const SearchField({required this.controller, required this.hint, required this.onSearch, super.key});
  final TextEditingController controller;
  final String hint;
  final ValueChanged<String> onSearch;

  @override
  Widget build(BuildContext context) {
    return GcField(
      controller: controller,
      label: hint,
      icon: LucideIcons.search,
      dense: true,
      pill: true,
      onSubmit: () => onSearch(controller.text.trim()),
    );
  }
}

/// Випадний список у стилі сайту («Усі сервери», «За онлайном»).
class GcSelect<T> extends StatelessWidget {
  const GcSelect({required this.value, required this.items, required this.onChanged, this.hint, this.expand = false, super.key});
  final T? value;
  final List<(T, String)> items;
  final ValueChanged<T?> onChanged;
  final String? hint;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final selected = items.indexWhere((item) => item.$1 == value);
    final label = Text(
      selected < 0 ? hint ?? '' : items[selected].$2,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: body(14.5, color: selected < 0 ? faint : ink),
    );
    // Use the index so a nullable selection remains distinct from a dismissed popup.
    return Semantics(
      button: true,
      enabled: items.isNotEmpty,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: items.isEmpty
            ? null
            : () => openFieldMenu(
                context,
                [for (final (index, item) in items.indexed) menuOption<int>(index, label: item.$2, selected: index == selected)],
                (index) => onChanged(items[index].$1),
              ),
      child: ArcticGlassContainer(
        height: 46, radius: 14,
        width: expand ? double.infinity : null,
        padding: const EdgeInsets.only(left: 14, right: 8),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (expand) Expanded(child: label) else Flexible(child: label),
          const SizedBox(width: 6),
          Icon(LucideIcons.chevronDown, color: muted, size: 18),
        ]),
      ),
      ),
    );
  }
}
