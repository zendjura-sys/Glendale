export 'ui/provider_mark.dart';
import 'core/safe_state.dart';
import 'ui/morph_menu.dart';
import 'ui/menu.dart';
import 'ui/flat_glass.dart';
import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import 'platform.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:video_player/video_player.dart';

import 'color_vision.dart';
import 'api.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'core/theme/motion_tokens.dart';
import 'plus.dart';
import 'seasonal.dart';
import 'state.dart';
import 'subscription.dart';
import 'theme.dart';
import 'thumb.dart';
import 'tint.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'ui/big_text.dart';

// ───────────────────────── Тло й логотип ─────────────────────────

/// Безперервне тло під усіма маршрутами.
class Stage extends StatelessWidget {
  const Stage({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) => AmbientBackdrop(child: child);
}

/// Знак GameCon — неонова «G» (той самий, що на значку застосунку й на сайті).
class LogoMark extends StatelessWidget {
  const LogoMark({this.size = 40, super.key});
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.3),
      ),
      child: Image.asset('assets/brand/logo-mark.png', width: size, height: size, filterQuality: FilterQuality.medium),
    );
  }
}

class Wordmark extends StatelessWidget {
  const Wordmark({this.size = 22, super.key});
  final double size;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        LogoMark(size: size * 1.6),
        SizedBox(width: size * 0.45),
        Text('Game', style: display(size)),
        GradientText('Con', style: display(size)),
      ],
    );
  }
}

class GradientText extends StatelessWidget {
  GradientText(this.value, {required this.style, Gradient? gradient, super.key}) : gradient = gradient ?? brand;
  final String value;
  final TextStyle style;
  final Gradient gradient;

  @override
  Widget build(BuildContext context) {
    return ShaderMask(
      blendMode: BlendMode.srcIn,
      shaderCallback: (bounds) => gradient.createShader(Offset.zero & bounds.size),
      child: Text(value, style: style.copyWith(color: Colors.white)),
    );
  }
}

// ───────────────────────── Поверхні ─────────────────────────

/// Картка — матове скло iOS: справжнє розмиття фону з насиченням, матова тонировка, грань,
/// спільна плоска матова поверхня.
class Glass extends StatelessWidget {
  const Glass({required this.child, this.padding = const EdgeInsets.all(11), this.radius = AppRadii.card, this.onTap, this.onLongPress, this.gradient, this.border, this.overlay, super.key});
  final Widget child;
  /// Шар поверх картки на весь її розмір (напр. жива рамка GameCon+).
  final Widget? overlay;
  final EdgeInsets padding;
  final double radius;
  final VoidCallback? onTap, onLongPress;
  final Gradient? gradient;
  final Color? border;

  @override
  Widget build(BuildContext context) {
    final glass = ArcticGlassContainer(onLongPress: onLongPress, width: double.infinity, padding: padding, radius: radius, fill: gradient, borderColor: border, onTap: onTap, child: child);
    return overlay == null ? glass : Stack(children: [glass, Positioned.fill(child: overlay!)]);
  }
}

/// Скло нерухомих панелей (вкладки розділу, міні-плеєр): поверхня доку з розмиттям Medium.
class MatteGlass extends StatelessWidget {
  const MatteGlass({required this.child, this.borderRadius = ArcticDock.radius, this.padding, this.width, this.height, super.key});
  final Widget child;
  final double borderRadius;
  final EdgeInsetsGeometry? padding;
  final double? width;
  final double? height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: width,
      child: ArcticDockSurface(
        height: height,
        radius: borderRadius,
        child: padding == null ? child : Padding(padding: padding!, child: child),
      ),
    );
  }
}

/// «Без руху» для [AnimatedSize]: нульова тривалість міняє його розмір просто під час розкладки, і Flutter падає.
const sizeStill = Duration(milliseconds: 1);

/// Заголовок усередині картки (One UI — звичайний регістр): іконка, назва й дія праворуч.
class CardTitle extends StatelessWidget {
  const CardTitle(this.title, {this.icon, this.trailing, this.onTrailing, this.caps = false, super.key});
  final String title;
  final IconData? icon;
  final String? trailing;
  final VoidCallback? onTrailing;
  final bool caps;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 12),
      child: Row(
        children: [
          if (icon != null) ...[Icon(icon, size: 16, color: accent), SizedBox(width: 8)],
          Expanded(
            child: Text(
              caps ? title.toUpperCase() : title,
              style: caps ? body(12.5, weight: FontWeight.w700).copyWith(letterSpacing: 1.1) : display(16),
            ),
          ),
          if (trailing != null)
            GestureDetector(onTap: onTrailing, child: Text(trailing!, style: body(12, color: muted))),
        ],
      ),
    );
  }
}

/// Великий заголовок сторінки («Повідомлення», «Налаштування»).
class PageTitle extends StatelessWidget {
  const PageTitle(this.title, {this.subtitle, this.trailing, this.back = false, this.fallback = '/feed', super.key});
  final String title;
  final String? subtitle;
  final Widget? trailing;

  /// Кругла скляна кнопка «назад» ліворуч (макет застосунку); без історії — на [fallback].
  final bool back;
  final String fallback;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 14),
      child: Row(
        crossAxisAlignment: back ? CrossAxisAlignment.center : CrossAxisAlignment.start,
        children: [
          if (back) ...[
            RoundIcon(icon: LucideIcons.arrowLeft, size: 46, tooltip: tr('Назад'), onTap: () => context.canPop() ? context.pop() : context.go(fallback)),
            SizedBox(width: 14),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Великий шрифт: дія стає поруч, лише коли їй лишилося місце, інакше — під заголовком.
                if (trailing != null && bigText(context))
                  Wrap(spacing: 10, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [WholeWords(title, style: display(back ? 26 : 24)), trailing!])
                else
                  WholeWords(title, style: display(back ? 26 : 24)),
                if (subtitle != null) Padding(padding: EdgeInsets.only(top: back ? 3 : 6), child: Text(subtitle!, style: body(13.5, color: muted).copyWith(height: 1.35))),
              ],
            ),
          ),
          if (!bigText(context)) ?trailing,
        ],
      ),
    );
  }
}

/// Героїчна картка розділу: бейдж, заголовок з градієнтним словом, опис, дія.
class HeroCard extends StatelessWidget {
  HeroCard({required this.title, this.accent, this.after, this.badge, this.badgeIcon, this.text, this.children = const [], this.tint = indigo, Gradient? accentGradient, super.key}) : accentGradient = accentGradient ?? brand;
  final String title;
  final String? accent;
  final String? after;
  final String? badge;
  final IconData? badgeIcon;
  final String? text;
  final List<Widget> children;
  final Color tint;
  final Gradient accentGradient;

  @override
  Widget build(BuildContext context) {
    // Hero — оптичне ахроматичне скло (Tier 2) без кольорового тинту, обводки й тіні.
    return Glass(
      padding: EdgeInsets.fromLTRB(18, 18, 18, 18),
      radius: 28,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (badge != null) ...[
            Pill(label: badge!, icon: badgeIcon, color: tint == gold ? gold : Color(0xFFC7CCF0)),
            SizedBox(height: 12),
          ],
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text('$title${accent == null ? '' : ' '}', style: display(26)),
              if (accent != null) GradientText(accent!, style: display(26), gradient: accentGradient),
              if (after != null) Text(' $after', style: display(26)),
            ],
          ),
          if (text != null) Padding(padding: EdgeInsets.only(top: 10), child: Text(text!, style: body(14, color: soft.withValues(alpha: 0.8)).copyWith(height: 1.45))),
          if (children.isNotEmpty) SizedBox(height: 16),
          ...children,
        ],
      ),
    );
  }
}

// ───────────────────────── Кнопки ─────────────────────────

/// Головна кнопка: сапфіровий градієнт (ArcticGlassButton).
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({required this.label, required this.onPressed, this.icon, this.expand = true, this.compact = false, this.busy = false, super.key});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool expand;
  final bool compact;
  final bool busy;

  @override
  Widget build(BuildContext context) =>
      ArcticGlassButton(label: label, onPressed: onPressed, icon: icon, expand: expand, compact: compact, busy: busy);
}

/// Головна кнопка форми в шторці: чекає відповіді сервера й закриває шторку лише після успіху.
/// Не вийшло — форма лишається з усім, що людина ввела.
class SendButton extends StatefulWidget {
  const SendButton({required this.label, required this.send, this.icon, super.key});
  final String label;
  final IconData? icon;

  /// `true` — надіслано; `null` замість дії — кнопка вимкнена.
  final Future<bool> Function()? send;

  @override
  State<SendButton> createState() => _SendButtonState();
}

class _SendButtonState extends SafeState<SendButton> {
  bool busy = false;

  Future<void> _press() async {
    if (busy) return;
    setState(() => busy = true);
    var ok = false;
    try {
      ok = await widget.send!();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    }
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop(true);
    } else {
      setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PrimaryButton(label: widget.label, icon: widget.icon, busy: busy, onPressed: widget.send == null ? null : _press);
}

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
class _KeepTyped extends StatefulWidget {
  const _KeepTyped({required this.child});
  final Widget child;

  static _KeepTypedState? of(BuildContext context) => context.findAncestorStateOfType<_KeepTypedState>();

  @override
  State<_KeepTyped> createState() => _KeepTypedState();
}

class _KeepTypedState extends SafeState<_KeepTyped> {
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

/// Скляна другорядна кнопка («Редагувати профіль», «Написати»).
class GhostButton extends StatelessWidget {
  GhostButton({required this.label, required this.onPressed, this.icon, this.leading, this.expand = true, this.compact = false, Color? color, this.iconColor, super.key}) : color = color ?? ink;
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final Widget? leading;
  final bool expand;
  final bool compact;
  final Color color;
  final Color? iconColor;

  @override
  Widget build(BuildContext context) => ArcticGlassButton(
    label: label,
    onPressed: onPressed,
    icon: icon,
    leading: leading,
    kind: ArcticButtonKind.glass,
    expand: expand,
    compact: compact,
    color: color,
    iconColor: iconColor,
  );
}

class DangerButton extends StatelessWidget {
  const DangerButton({required this.label, required this.onPressed, this.icon, this.expand = false, super.key});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool expand;

  @override
  Widget build(BuildContext context) =>
      ArcticGlassButton(label: label, onPressed: onPressed, icon: icon, kind: ArcticButtonKind.danger, expand: expand, compact: true);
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
    _KeepTyped.of(context)?.edited(widget.controller, before);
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

// ───────────────────────── Перемикачі ─────────────────────────

class SegmentOption {
  SegmentOption(this.id, this.label, {this.icon, this.leading, this.count});
  final String id;
  final String label;
  final IconData? icon;

  /// Замість значка: аватар групи тощо.
  final Widget? leading;
  final Object? count;
}

/// Сегментований перемикач у скляній рамці («Друзі | Рекомендації», «Профіль | Безпека»).
class Segmented extends StatelessWidget {
  const Segmented({required this.options, required this.selected, required this.onSelect, this.scroll = false, this.compact = false, super.key});
  final List<SegmentOption> options;
  final String selected;
  final ValueChanged<String> onSelect;
  final bool scroll;
  final bool compact;

  static const _motion = Duration(milliseconds: 260);
  static BoxDecoration get _pill => BoxDecoration(color: activeGlass, borderRadius: BorderRadius.circular(999));

  @override
  Widget build(BuildContext context) {
    Widget content(SegmentOption option, bool on) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (option.leading != null) ...[option.leading!, const SizedBox(width: 8)],
          if (option.icon != null) ...[
            AnimatedLucideIcon(
              active: on,
              child: TweenAnimationBuilder<Color?>(
                tween: ColorTween(end: on ? accent : ink),
                duration: _motion,
                builder: (_, color, _) => Icon(option.icon, size: 16, color: color),
              ),
            ),
            SizedBox(width: 7),
          ],
          AnimatedDefaultTextStyle(
            duration: _motion,
            style: body(12, color: ink, weight: on ? FontWeight.w700 : FontWeight.w600).copyWith(
              height: 1.2,
              // Вибрана пігулка світла: м’яка тінь тримає білі літери, коли під склом ще й сонце з фото.
              shadows: on && !palette.isLight ? const [Shadow(color: Color(0x8C000000), blurRadius: 5)] : null,
            ),
            child: Text(option.label, maxLines: 1, softWrap: false),
          ),
          if (option.count != null) ...[
            SizedBox(width: 5),
            Container(
              padding: EdgeInsets.symmetric(horizontal: 6, vertical: 1),
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(5)),
              child: Text('${option.count}', maxLines: 1, softWrap: false, style: body(11, color: ink, weight: FontWeight.w600)),
            ),
          ],
        ],
      );
    }

    if (scroll) {
      return GlassSurface(
        radius: 999,
        padding: const EdgeInsets.all(4),
        child: EdgeFade(
          child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: _FlowRow(
            index: options.indexWhere((o) => o.id == selected),
            pill: _pill,
            duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : _motion,
            children: [
              for (final option in options)
                TapLabel(null, selected: option.id == selected, child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () {
                    if (option.id != selected) Haptics.select();
                    onSelect(option.id);
                  },
                  child: Padding(
                    // Компактні пігулки: фільтри вміщуються без обрізань на півслові.
                    padding: EdgeInsets.symmetric(horizontal: compact ? 7 : 12, vertical: 8),
                    child: content(option, option.id == selected),
                  ),
                )),
            ],
          ),
          ),
        ),
      );
    }

    final index = options.indexWhere((o) => o.id == selected);
    return GlassSurface(
      radius: 999,
      padding: const EdgeInsets.all(4),
      child: LayoutBuilder(builder: (context, constraints) {
        final width = constraints.maxWidth / options.length;
        return Stack(children: [
          if (index >= 0)
            AnimatedPositioned(
              duration: _motion,
              curve: Curves.easeOutCubic,
              left: width * index,
              top: 0,
              bottom: 0,
              width: width,
              child: DecoratedBox(decoration: _pill),
            ),
          Row(children: [
            for (final option in options)
              Expanded(
                child: TapLabel(null, selected: option.id == selected, child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () {
                    if (option.id != selected) Haptics.select();
                    onSelect(option.id);
                  },
                  child: Padding(
                    padding: EdgeInsets.symmetric(horizontal: 8, vertical: 11),
                    child: Center(child: FittedBox(fit: BoxFit.scaleDown, child: content(option, option.id == selected))),
                  ),
                )),
              ),
          ]),
        ]);
      }),
    );
  }
}

/// Вкладки різної ширини з однією капсулою: вона перетікає до вибраної, а сама вкладка доїжджає в поле зору.
class _FlowRow extends StatefulWidget {
  const _FlowRow({required this.index, required this.pill, required this.duration, required this.children});
  final int index;
  final BoxDecoration pill;
  final Duration duration;
  final List<Widget> children;

  @override
  State<_FlowRow> createState() => _FlowRowState();
}

class _FlowRowState extends SafeState<_FlowRow> {
  final keys = <GlobalKey>[];
  final row = GlobalKey();
  Rect? at;

  void _measure() {
    if (!mounted) return;
    final base = row.currentContext?.findRenderObject();
    final box = widget.index < 0 || widget.index >= keys.length ? null : keys[widget.index].currentContext?.findRenderObject();
    final next = base is RenderBox && box is RenderBox && box.hasSize ? box.localToGlobal(Offset.zero, ancestor: base) & box.size : null;
    if (next != at) setState(() => at = next);
  }

  void _reveal() {
    if (!mounted || widget.index < 0 || widget.index >= keys.length) return;
    final tab = keys[widget.index].currentContext, box = tab?.findRenderObject();
    if (tab != null && box != null) Scrollable.maybeOf(tab)?.position.ensureVisible(box, alignment: 0.5, duration: widget.duration, curve: Curves.easeOutCubic);
  }

  @override
  void initState() {
    super.initState();
    if (widget.index > 0) WidgetsBinding.instance.addPostFrameCallback((_) => _reveal());
  }

  @override
  void didUpdateWidget(_FlowRow old) {
    super.didUpdateWidget(old);
    if (old.index != widget.index) WidgetsBinding.instance.addPostFrameCallback((_) => _reveal());
  }

  @override
  Widget build(BuildContext context) {
    while (keys.length < widget.children.length) {
      keys.add(GlobalKey());
    }
    // Ширина вкладок міняється з мовою, шрифтом і лічильниками — міряємо після кожної розкладки.
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
    final at = this.at;
    return Stack(children: [
      if (at != null)
        AnimatedPositioned(
          duration: widget.duration,
          curve: Curves.easeOutCubic,
          left: at.left,
          width: at.width,
          top: 0,
          bottom: 0,
          child: DecoratedBox(decoration: widget.pill),
        ),
      Row(key: row, children: [
        for (final (i, child) in widget.children.indexed)
          KeyedSubtree(
            key: keys[i],
            // Перший кадр: місце капсули ще не виміряно, тож тло малює сама вкладка.
            child: at == null && i == widget.index ? DecoratedBox(decoration: widget.pill, child: child) : child,
          ),
      ]),
    ]);
  }
}

/// Плавна зміна вмісту вкладки: старий вміст згасає, новий з’являється з легким зсувом (SNAP).
class Swap extends StatelessWidget {
  const Swap({required this.id, required this.child, super.key});
  final Object? id;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.disableAnimationsOf(context);
    return AnimatedSwitcher(
      // Токени руху: поява — standard, зникнення коротше (exit).
      duration: reduce ? Duration.zero : MotionDurations.standard,
      reverseDuration: reduce ? Duration.zero : MotionDurations.exit,
      switchInCurve: MotionCurves.easeOutCubic,
      switchOutCurve: MotionCurves.emphasizedAccelerate,
      layoutBuilder: (current, previous) => Stack(alignment: Alignment.topCenter, children: [...previous, ?current]),
      transitionBuilder: (child, animation) {
        final curved = CurvedAnimation(parent: animation, curve: MotionCurves.easeOutCubic, reverseCurve: MotionCurves.emphasizedAccelerate);
        return FadeTransition(
          opacity: curved,
          child: SlideTransition(
            position: Tween(begin: const Offset(0, 0.018), end: Offset.zero).animate(curved),
            child: child,
          ),
        );
      },
      child: KeyedSubtree(key: ValueKey(id), child: child),
    );
  }
}

/// Рядок пілюль-фільтрів («Усі тематики», «Ігри», «Кіберспорт»).
class ChipRow extends StatelessWidget {
  const ChipRow({required this.options, required this.selected, required this.onSelect, this.compact = false, this.bleed = 0, super.key});
  final bool compact;

  /// На скільки ряд виходить праворуч за свої межі — до краю екрана, щоб капсули гортались, а не обрізались на полях.
  final double bleed;
  final List<(String, String)> options;
  final String selected;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final row = SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      clipBehavior: bleed > 0 ? Clip.none : Clip.hardEdge,
      child: Row(
        children: [
          for (final option in options)
            Padding(
              padding: EdgeInsets.only(right: compact ? 5 : 8),
              child: SelectPill(compact: compact, label: option.$2, selected: selected == option.$1, onTap: () => onSelect(option.$1)),
            ),
        ],
      ),
    );
    return bleed > 0 ? ClipRect(clipper: _BleedClip(bleed), child: row) : row;
  }
}

class _BleedClip extends CustomClipper<Rect> {
  const _BleedClip(this.right);
  final double right;

  @override
  Rect getClip(Size size) => Rect.fromLTRB(0, -8, size.width + right, size.height + 8);

  @override
  bool shouldReclip(_BleedClip old) => old.right != right;
}

class SelectPill extends StatelessWidget {
  const SelectPill({required this.label, required this.selected, required this.onTap, this.icon, this.compact = false, super.key});
  final bool compact;
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    // Кольоровий акцент позначає вибраний розділ.
    final onSelected = ink;
    return Semantics(
      button: true,
      selected: selected,
      child: GestureDetector(
        onTap: () {
          if (!selected) Haptics.select();
          onTap();
        },
        child: GlassSurface(
          radius: 999, active: selected, secondary: true,
          padding: EdgeInsets.symmetric(horizontal: compact ? 9 : 16, vertical: 10),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[Icon(icon, size: 16, color: selected ? onSelected : soft), SizedBox(width: 7)],
              Text(label, style: body(13.5, color: selected ? onSelected : soft, weight: FontWeight.w600)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Маленький бейдж («Адміністратор», «ПК», «RAGE:MP», «Набір відкрито»).
class Pill extends StatelessWidget {
  Pill({required this.label, this.icon, Color? color, this.background, this.border, super.key}) : color = color ?? soft;
  final String label;
  final IconData? icon;
  final Color color;
  final Color? background;
  final Color? border;

  @override
  Widget build(BuildContext context) {
    return FlatGlass(
      secondary: true, radius: 999,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 12, color: color), SizedBox(width: 4)],
          // Довгий підпис (назва серії тощо) трохи зменшується або переноситься, а не обрізається.
          Flexible(child: FitText(label, wrap: false, style: body(11, color: background == null ? ink : color, weight: FontWeight.w700))),
        ],
      ),
    );
  }
}

class GcSwitch extends StatelessWidget {
  const GcSwitch({required this.value, required this.onChanged, super.key});
  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) => Switch(value: value, onChanged: onChanged);
}

/// Назва для TalkBack у натискання без тексту: фото, значок, хрестик, кружок кольору.
/// Для пігулки з власним текстом назва — null: додаються лише роль кнопки й стан «вибрано».
class TapLabel extends StatelessWidget {
  const TapLabel(this.label, {required this.child, this.selected, super.key});
  final String? label;
  final bool? selected;
  final Widget child;

  @override
  Widget build(BuildContext context) =>
      MergeSemantics(child: Semantics(button: true, label: label, selected: selected, child: child));
}

/// Назва для TalkBack у повзунка, перемикача чи прапорця, підпис якого стоїть окремим текстом поруч.
class ControlLabel extends StatelessWidget {
  const ControlLabel(this.label, {required this.child, super.key});
  final String label;
  final Widget child;

  @override
  Widget build(BuildContext context) => MergeSemantics(child: Semantics(label: label, child: child));
}

// ───────────────────────── Люди ─────────────────────────

class Avatar extends StatelessWidget {
  const Avatar({required this.name, this.url, this.size = 44, this.online = false, this.ring = false, this.square = false, this.frame, super.key});
  final String? url;
  /// Рамка GameCon+ (кольори з `plus.frame`): тонке двоколірне кільце.
  final List<Color>? frame;
  final String name;
  final double size;
  final bool online;
  final bool ring;
  final bool square;

  static final _palette = [
    [Color(0xFF4A63D8), Color(0xFF6A7BEA)],
    [Color(0xFF2F66DB), Color(0xFF1787B8)],
    [Color(0xFF187BB3), Color(0xFF6272E0)],
    [Color(0xFF148562), Color(0xFF3A6EDB)],
    [Color(0xFFA9691A), Color(0xFFCC5230)],
  ];

  static String initials(String name) {
    final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts.first.characters.take(2).toString().toUpperCase();
    return (parts[0].characters.first + parts[1].characters.first).toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final photo = absolute(url);
    final colors = _palette[name.hashCode.abs() % _palette.length];
    final radius = square ? BorderRadius.circular(size * 0.28) : BorderRadius.circular(size);
    final framed = frame != null && !ring && !square;
    final gap = framed ? (size * 0.035).clamp(1.5, 3.0) : 0.0;
    final inner = size - gap * 4;
    Widget face = ClipRRect(
      borderRadius: radius,
      child: photo == null
          ? Container(
              width: inner,
              height: inner,
              alignment: Alignment.center,
              decoration: BoxDecoration(gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight)),
              child: Text(initials(name), style: display(inner * 0.34, color: Colors.white)),
            )
          : ThumbImage(
              photo,
              pixels: (inner * MediaQuery.devicePixelRatioOf(context)).ceil(),
              width: inner,
              height: inner,
              error: Container(color: raised),
            ),
    );
    if (framed) {
      face = Container(
        padding: EdgeInsets.all(gap),
        decoration: BoxDecoration(borderRadius: radius, gradient: LinearGradient(colors: frame!.length > 1 ? frame! : [frame!.first, frame!.first], begin: Alignment.topLeft, end: Alignment.bottomRight)),
        child: Container(padding: EdgeInsets.all(gap), decoration: BoxDecoration(borderRadius: radius, color: voidColor), child: face),
      );
    }
    if (ring) {
      final rim = frame == null ? brand : LinearGradient(colors: frame!.length > 1 ? frame! : [frame!.first, frame!.first], begin: Alignment.topLeft, end: Alignment.bottomRight);
      face = Container(
        padding: EdgeInsets.all(size * 0.03),
        decoration: BoxDecoration(borderRadius: radius, gradient: rim),
        child: Container(
          padding: EdgeInsets.all(size * 0.03),
          decoration: BoxDecoration(borderRadius: radius, color: voidColor),
          child: face,
        ),
      );
    }
    final dot = (size * 0.24).clamp(10.0, 26.0);
    return SizedBox(
      width: ring ? null : size,
      height: ring ? null : size,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          face,
          if (online)
            Positioned(
              right: ring ? size * 0.06 : 0,
              bottom: ring ? size * 0.06 : 0,
              child: Container(
                width: dot,
                height: dot,
                decoration: BoxDecoration(color: green, shape: BoxShape.circle),
                // Режим для дальтоників: онлайн — ще й галочкою, не лише кольором.
                child: cvdMarks ? Icon(LucideIcons.check, size: dot * 0.5, color: Colors.white) : null,
              ),
            ),
          // Новий рік: шапка Санти на аватарах (крім дрібних і квадратних), як на сайті.
          if (!square && size >= 28)
            ValueListenableBuilder<String?>(
              valueListenable: currentSeason,
              builder: (_, season, _) => season == 'newyear' ? SantaHat(size: size) : const Positioned(left: 0, top: 0, child: SizedBox.shrink()),
            ),
        ],
      ),
    );
  }
}

class UserTile extends StatelessWidget {
  const UserTile({required this.user, this.trailing, this.subtitle, this.size = 46, this.onTap, super.key});
  final Map<String, dynamic> user;
  final Widget? trailing;
  final String? subtitle;
  final double size;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final name = text(user['name']) ?? 'GameCon';
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap ??
          () {
            final username = text(user['username']);
            if (username != null) context.push('/u/$username');
          },
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 8, horizontal: 4),
        child: Row(
          children: [
            Avatar(url: text(user['avatar_url']), name: name, size: size, online: user['is_online'] == true, frame: avatarFrameOf(user)),
            SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  PlusNameRow(user: user, style: body(15, weight: FontWeight.w600)),
                  FitText(
                    subtitle ?? '@${text(user['username']) ?? ''}',
                    style: body(12.5, color: muted),
                  ),
                ],
              ),
            ),
            ?trailing,
          ],
        ),
      ),
    );
  }
}

// ───────────────────────── Порожні стани, статистика ─────────────────────────

/// Порожній стан у картці: іконка в квадраті, заголовок Unbounded, опис, дія.
class EmptyState extends StatelessWidget {
  const EmptyState({required this.icon, required this.title, this.text, this.action, this.onAction, this.actionIcon, this.boxed = true, super.key});
  final IconData icon;
  final String title;
  final String? text;
  final String? action;
  final VoidCallback? onAction;
  final IconData? actionIcon;
  final bool boxed;

  @override
  Widget build(BuildContext context) {
    final content = Column(
      children: [
        Container(
          width: 56,
          height: 56,
          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(18)),
          child: Icon(icon, color: accent, size: 26),
        ),
        SizedBox(height: 16),
        Text(title, textAlign: TextAlign.center, style: display(17)),
        if (text != null) Padding(padding: EdgeInsets.only(top: 8), child: Text(text!, textAlign: TextAlign.center, style: body(13.5, color: muted).copyWith(height: 1.45))),
        if (action != null) ...[
          SizedBox(height: 18),
          PrimaryButton(label: action!, icon: actionIcon, onPressed: onAction, expand: false, compact: true),
        ],
      ],
    );
    if (!boxed) return Padding(padding: EdgeInsets.symmetric(vertical: 22, horizontal: 12), child: content);
    return Glass(padding: EdgeInsets.fromLTRB(20, 32, 20, 28), child: content);
  }
}

/// Тихий порожній стан у панелях («Операцій ще не було»).
class QuietEmpty extends StatelessWidget {
  const QuietEmpty({required this.icon, required this.text, super.key});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 22),
      child: Center(
        child: Column(
          children: [
            Icon(icon, color: faint, size: 30),
            SizedBox(height: 10),
            Text(text, textAlign: TextAlign.center, style: body(13.5, color: muted)),
          ],
        ),
      ),
    );
  }
}

/// Колонка статистики профілю: «2 / друзі».
class StatColumn extends StatelessWidget {
  const StatColumn(this.value, this.label, {this.icon, this.onTap, super.key});
  final IconData? icon;
  final String value;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 6),
          child: Column(
            children: [
              if (icon != null) ...[Icon(icon, size: 18, color: accent), const SizedBox(height: 5)],
              FitText(value, style: display(icon == null ? 20 : 17), textAlign: TextAlign.center),
              SizedBox(height: 4),
              FitText(label, style: body(12, color: muted), textAlign: TextAlign.center),
            ],
          ),
        ),
      ),
    );
  }
}

/// Плитка-метрика («1457 / Гравців онлайн», «ЗАРОБИВ ЗА ТИЖДЕНЬ / 0 ₴»).
class MetricTile extends StatelessWidget {
  MetricTile({required this.label, required this.value, Color? color, this.icon, this.caps = false, this.gradient, super.key}) : color = color ?? ink;
  final String label;
  final String value;
  final Color color;
  final IconData? icon;
  final bool caps;
  final Gradient? gradient;

  // Плитка-показник у стилі прикладів: суцільна поверхня, підпис звичайним регістром,
  // іконка й велике число в тоні показника.
  @override
  Widget build(BuildContext context) {
    final tone = color == ink ? null : color;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(20)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (caps)
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: WholeWords(label, style: body(13, color: muted, weight: FontWeight.w500).copyWith(height: 1.3)),
              ),
              if (icon != null) Icon(icon, size: 16, color: tone ?? faint),
            ]),
          if (caps) const SizedBox(height: 6),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: gradient == null ? Text(value, maxLines: 1, softWrap: false, style: display(26, color: color)) : GradientText(value, style: display(26), gradient: gradient!),
          ),
          if (!caps) ...[const SizedBox(height: 4), WholeWords(label, style: body(12.5, color: muted).copyWith(height: 1.25))],
        ],
      ),
    );
  }
}

/// Плитка-обкладинка з градієнтом (немає фото/постера).
class CoverPlaceholder extends StatelessWidget {
  const CoverPlaceholder({required this.seed, this.icon = LucideIcons.music, this.radius = 14, this.iconSize = 22, super.key});
  final Object seed;
  final IconData icon;
  final double radius;
  final double iconSize;

  static const _gradients = [
    [Color(0xFF38E1FF), Color(0xFF4F8BFF)],
    [Color(0xFF6B8AFD), Color(0xFF4F8BFF)],
    [Color(0xFF38BDF8), Color(0xFFF0734A)],
    [Color(0xFF8FA5FF), Color(0xFF6B8AFD)],
    [Color(0xFF34D399), Color(0xFF38E1FF)],
  ];

  @override
  Widget build(BuildContext context) {
    final colors = _gradients['$seed'.hashCode.abs() % _gradients.length];
    return DecoratedBox(
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(radius), gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight)),
      child: Center(child: Icon(icon, color: Colors.white, size: iconSize)),
    );
  }
}

/// Картинка мережі: спершу легка копія під потрібні [pixels], не вийшло — оригінал.
class ThumbImage extends StatelessWidget {
  const ThumbImage(this.url, {required this.pixels, required this.error, this.fit = BoxFit.cover, this.width, this.height, this.tint, super.key});

  /// Колірна пляма фото, доки воно вантажиться (tint.dart).
  final String? tint;
  final String url;
  final int? pixels;
  final Widget error;
  final BoxFit fit;
  final double? width;
  final double? height;

  @override
  Widget build(BuildContext context) {
    final src = Thumbs.of(url, pixels);
    return _image(src, (_, _, _) {
      if (src == url) return error;
      Thumbs.failed(src);
      return _image(url, (_, _, _) => error);
    });
  }

  Widget _image(String src, LoadingErrorWidgetBuilder onError) => CachedNetworkImage(
        imageUrl: src,
        fit: fit,
        width: width,
        height: height,
        memCacheWidth: pixels,
        placeholder: (_, _) => TintBox(tint, fallback: raised),
        errorWidget: onError,
      );
}

class NetImage extends StatelessWidget {
  const NetImage(this.url, {this.fit = BoxFit.cover, this.width, this.height, this.radius = 0, this.tint, super.key});
  final String? tint;
  final String? url;
  final BoxFit fit;
  final double? width;
  final double? height;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final src = absolute(url);
    final image = src == null
        ? Container(width: width, height: height, color: raised)
        : LayoutBuilder(
            builder: (context, box) {
              // Декодуємо під розмір на екрані, а не повне фото: аватарка 40 px не тримає в пам'яті
              // 3000-піксельний кадр, і прокрутка стрічки не смикається на декодуванні.
              final pixels = decodeWidth(width ?? box.maxWidth, height ?? box.maxHeight, MediaQuery.devicePixelRatioOf(context));
              return ThumbImage(
                src,
                pixels: pixels,
                fit: fit,
                width: width,
                height: height,
                tint: tint,
                error: Container(color: raised, child: Icon(LucideIcons.imageOff, color: faint)),
              );
            },
          );
    return radius == 0 ? image : ClipRRect(borderRadius: BorderRadius.circular(radius), child: image);
  }

  /// Ширина декодування: більша сторона місця (щоб «cover» не розмивався) × щільність екрана,
  /// округлена вгору до 64 px — сусідні розміри ділять один кеш. Невідомий розмір — повне фото.
  static int? decodeWidth(double width, double height, double dpr) {
    final w = width.isFinite && width > 0 ? width : null;
    final h = height.isFinite && height > 0 ? height : null;
    final side = [?w, ?h].fold<double>(0, (a, b) => b > a ? b : a);
    if (side <= 0) return null;
    final px = (side * dpr / 64).ceil() * 64;
    return px >= 4096 ? null : px;
  }
}

/// Стікер із набору: картинка (PNG, GIF, WebP) або відеостікер WebM — беззвучно й по колу.
/// Коли в системі вимкнено анімації, відео стоїть на першому кадрі.
class StickerView extends StatefulWidget {
  const StickerView(this.url, {super.key});
  final String? url;

  static bool isVideo(String? url) => url != null && RegExp(r'\.webm(\?|$)', caseSensitive: false).hasMatch(url);

  @override
  State<StickerView> createState() => _StickerViewState();
}

class _StickerViewState extends SafeState<StickerView> {
  VideoPlayerController? _video;

  @override
  void initState() {
    super.initState();
    final src = absolute(widget.url);
    if (src != null && StickerView.isVideo(src)) {
      final controller = VideoPlayerController.networkUrl(Uri.parse(src), videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true));
      _video = controller;
      controller.initialize().then((_) {
        if (!mounted) return;
        controller
          ..setVolume(0)
          ..setLooping(true);
        if (!MediaQuery.of(context).disableAnimations) controller.play();
        setState(() {});
      }).catchError((_) {});
    }
  }

  @override
  void dispose() {
    _video?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final video = _video;
    if (video == null) return NetImage(widget.url, fit: BoxFit.contain);
    if (!video.value.isInitialized) return const SizedBox.shrink();
    return FittedBox(
      fit: BoxFit.contain,
      child: SizedBox(width: video.value.size.width, height: video.value.size.height, child: VideoPlayer(video)),
    );
  }
}

// ───────────────────────── Завантаження даних ─────────────────────────

class Remote extends StatefulWidget {
  const Remote({required this.load, required this.builder, this.loading, this.watch, this.id, this.like = SkeletonLike.listing, super.key});

  /// Під якою назвою пам’ятати будову екрана для скелетона і що показати першого разу.
  final String? id;
  final SkeletonLike like;
  final Future<Map<String, dynamic>> Function() load;
  final Widget Function(Map<String, dynamic> data, Future<void> Function() reload) builder;
  final Object? watch;

  /// Замість скелетона, коли частина екрана вже відома (обкладинка з картки).
  final WidgetBuilder? loading;

  @override
  State<Remote> createState() => _RemoteState();
}

class _RemoteState extends SafeState<Remote> {
  late Future<Map<String, dynamic>> _future;
  Map<String, dynamic>? _last;

  @override
  void initState() {
    super.initState();
    _future = _fetch();
  }

  Future<Map<String, dynamic>> _fetch() async {
    final data = await widget.load();
    _last = data;
    return data;
  }

  @override
  void didUpdateWidget(Remote oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.watch != widget.watch) _future = _fetch();
  }

  Future<void> _reload() async {
    final next = _fetch();
    // Блок, а не стрілка: setState не має отримувати Future (assert у debug-збірці).
    setState(() {
      _future = next;
    });
    try {
      await next;
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Map<String, dynamic>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          // Під час перезавантаження показуємо попередні дані, щоб екран не блимав.
          if (_last != null) return widget.builder(_last!, _reload);
          return widget.loading?.call(context) ?? ScreenSkeleton(id: widget.id, like: widget.like);
        }
        if (snapshot.hasError) {
          final error = snapshot.error;
          if (error is ApiException && error.hiddenSection != null) {
            return Center(child: Padding(padding: const EdgeInsets.all(24), child: HiddenSection(section: error.hiddenSection!, onAdded: _reload)));
          }
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: EmptyState(
                icon: LucideIcons.wifiOff,
                title: tr('Не вдалося завантажити'),
                text: '${snapshot.error}',
                action: tr('Спробувати ще раз'),
                onAction: _reload,
              ),
            ),
          );
        }
        return widget.builder(snapshot.data ?? {}, _reload);
      },
    );
  }
}

/// Замість блоку, який не зміг намалюватися (звіт уже в черзі). Без теми й перекладів із контексту:
/// збій може статися вище за них.
class BrokenBlock extends StatelessWidget {
  const BrokenBlock({super.key});

  @override
  Widget build(BuildContext context) => Directionality(
        textDirection: TextDirection.ltr,
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Text(tr('Цей блок не відкрився. Ми вже знаємо про помилку.'), textAlign: TextAlign.center, style: body(13, color: muted)),
          ),
        ),
      );
}

/// Розділ схований режимом людини (відкрили за посиланням чи зі сповіщення): що це й «Додати» —
/// розділ стає поверх режиму, екран одразу завантажується.
class HiddenSection extends StatefulWidget {
  const HiddenSection({required this.section, required this.onAdded, super.key});
  final Map<String, dynamic> section;
  final Future<void> Function() onAdded;

  @override
  State<HiddenSection> createState() => _HiddenSectionState();
}

class _HiddenSectionState extends SafeState<HiddenSection> {
  bool busy = false;

  Future<void> _add() async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    final ok = await attempt(context, () => session.api.post(Api.site('/settings/sections/add'), {'key': widget.section['key']}));
    if (ok) {
      await session.refreshMe();
      await widget.onAdded();
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final name = tr(text(widget.section['name']) ?? '');
    final about = text(widget.section['description']);
    return Glass(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Icon(LucideIcons.eyeOff, color: primary, size: 28),
        const SizedBox(height: 10),
        Text(tr('Розділ «{name}» схований вашим режимом', {'name': name}), textAlign: TextAlign.center, style: body(17, weight: FontWeight.w700)),
        if (about != null && about.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(tr(about), textAlign: TextAlign.center, style: body(13, color: muted)),
        ],
        const SizedBox(height: 8),
        Text(tr('Додайте його — він з’явиться в меню поверх вашого режиму. Прибрати можна будь-коли в налаштуваннях.'), textAlign: TextAlign.center, style: body(12.5, color: faint)),
        const SizedBox(height: 14),
        PrimaryButton(label: tr('Додати «{name}»', {'name': name}), icon: LucideIcons.plus, busy: busy, onPressed: busy ? null : _add),
      ]),
    );
  }
}

/// Висота плаваючої капсули шапки і відступ над нею.
const headerCapsuleHeight = 56.0;
const headerTopGap = 4.0;

/// Висота прозорої шапки поверх контенту (відступ + капсула), без системного відступу.
const siteBarHeight = headerTopGap + headerCapsuleHeight;

/// Нижній острів-меню (плаваючий док) на телефоні разом із відступом знизу, без системного відступу.
const islandExtent = ArcticDock.height + ArcticDock.bottom;

/// Скругленість нижніх панелей — капсула доку (32): острів, вкладки «Музики» й міні-плеєр однакові.
const barRadius = ArcticDock.radius;

/// Плаваючий плеєр разом із відступом над меню.
const miniPlayerExtent = ArcticDock.height + 8;

/// З якої ширини екрана (планшет, горизонтальний телефон-«лопата») показуємо бічне меню замість нижнього.
const tabletWidth = 840.0;

/// Ширина бічного меню на планшеті.
const sideNavWidth = 240.0;

/// Найбільша ширина стрічки на планшеті — як центральна колонка сайту.
const tabletContentWidth = 820.0;

/// Ширина стрічки на вертикальному планшеті (3:4), де лишається нижня панель.
const tabletPortraitWidth = 680.0;

/// Скільки триває заміна нижньої панелі (острів ↔ вкладки «Музики»).
const bottomBarSwap = Duration(milliseconds: 250);

/// Сторінки розділу «Музика» з власною панеллю вкладок: там вона стоїть на місці острова.
/// Раніше: чи показувати нижні вкладки «Музики» замість острова. Тепер розділ у спільній оболонці.
@Deprecated('Music uses TopBar + IslandNav; section pills are MusicNav in content')
bool hasMusicTabs(Uri uri) => false;

/// Розділ «Музика» (свій, не чужі аудіозаписи `?user=`): там своя шапка з виходом «Назад».
bool isMusicSection(Uri uri) => uri.queryParameters['user'] == null && RegExp(r'^/music(/|$)').hasMatch(uri.path);

/// Нижній хром оболонки: скільки контент має лишити під скляним меню й плеєром.
class ShellChrome extends InheritedWidget {
  const ShellChrome({required this.bottom, required super.child, super.key});
  final double bottom;

  static double bottomOf(BuildContext context) => context.dependOnInheritedWidgetOfExactType<ShellChrome>()?.bottom ?? MediaQuery.paddingOf(context).bottom;

  @override
  bool updateShouldNotify(ShellChrome oldWidget) => bottom != oldWidget.bottom;
}

/// AppShell reserves the entire header above its viewport, including the status bar.
double siteHeaderInset(BuildContext context) {
  if (isDesktop || context.dependOnInheritedWidgetOfExactType<ShellChrome>() != null) return 8;
  return MediaQuery.viewPaddingOf(context).top + siteBarHeight + 12;
}

class UnreadBadge extends StatelessWidget {
  const UnreadBadge(this.count, {this.silent = false, super.key});
  final int count;
  final bool silent;

  @override
  Widget build(BuildContext context) {
    final background = Color.alphaBlend(silent ? faint : primary, popover);
    return Container(
      constraints: const BoxConstraints(minWidth: 22, minHeight: 22),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(16)),
      child: Text(count > 99 ? '99+' : '$count', textAlign: TextAlign.center,
          style: body(12, weight: FontWeight.w700, color: badgeForeground(background))),
    );
  }
}

class ScreenScroll extends StatelessWidget {
  final bool belowHeader;
  const ScreenScroll({required this.children, this.belowHeader = false, this.onRefresh, this.padding, this.controller, super.key});
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final EdgeInsets? padding;
  final ScrollController? controller;

  @override
  Widget build(BuildContext context) {
    final base = padding ?? const EdgeInsets.fromLTRB(14, 6, 14, 16);
    final list = ListView(
      controller: controller,
      physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
      padding: base.copyWith(
        top: base.top + (belowHeader ? 0 : siteHeaderInset(context)),
        bottom: base.bottom + ShellChrome.bottomOf(context),
      ),
      // Картки з'являються каскадом; показані раніше (за ключем) — без повтору.
      children: [for (final child in children) ArcticCascade(key: child.key is GlobalKey ? null : child.key, id: child.key, child: child)],
    );
    // Спільне тло для розмиття карток (BackdropFilter.grouped): картки не наїжджають одна на одну,
    // під ними лише тло екрана. Шапка й док — поза групою й розмивають сам контент під собою.
    final grouped = BackdropGroup(
      child: belowHeader ? Padding(padding: EdgeInsets.only(top: siteHeaderInset(context)), child: ClipRect(child: list)) : list,
    );
    if (onRefresh == null) return grouped;
    return RefreshIndicator(color: primary, elevation: 0, backgroundColor: popover, onRefresh: onRefresh!, child: grouped);
  }
}

class Gap extends StatelessWidget {
  const Gap(this.size, {super.key});
  final double size;
  @override
  Widget build(BuildContext context) => SizedBox(height: size, width: size);
}

class SectionLabel extends StatelessWidget {
  const SectionLabel(this.label, {this.trailing, this.onTrailing, super.key});
  final String label;
  final String? trailing;
  final VoidCallback? onTrailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(top: 22, bottom: 12, left: 2, right: 2),
      child: Row(
        children: [
          Expanded(child: Text(label, style: display(19))),
          if (trailing != null) GestureDetector(onTap: onTrailing, child: Text(trailing!, style: body(13, color: primary, weight: FontWeight.w600))),
        ],
      ),
    );
  }
}

// ───────────────────────── Шторки, тости, діалоги ─────────────────────────

enum ToastKind { success, error, warning, info }

/// Статусне повідомлення «Лобі v2», як на сайті (.gc-toast): капсула вгорі по центру з
/// піктограмою стану. Нові — зверху; змахнути вгору чи довго втримати — закрити. Помилки (винятки, «Не вдалося…»)
/// отримують знак оклику, решта — галочку, якщо тип не вказано.
void toast(BuildContext context, Object message, {ToastKind? kind, (String, VoidCallback)? action}) {
  if (!context.mounted) return;
  final text = '$message'.replaceFirst(RegExp(r'^Exception: '), '');
  // Ліміт GameCon+ від сервера («З GameCon+ — до 25») — лише пояснення, що це, без жодної оплати.
  final plus = isPlusLimit(message);
  final lower = text.toLowerCase();
  final type = kind ??
      (plus
          ? ToastKind.info
          : message is! String || lower.startsWith('не ') || lower.contains('не вдалося') || lower.contains('помилк')
              ? ToastKind.error
              : ToastKind.success);
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  _Toasts.instance.show(
    overlay,
    _ToastData(text, type, action: action ?? (plus ? (tr('Що таке GameCon+?'), () => showProFeatures(context)) : null)),
  );
}

/// «Повернути» замість «Ви впевнені?» (T22): дію вже зроблено, 5 секунд її можна скасувати.
/// Закрити застосунок можна будь-коли — дія не губиться, бо сервер її вже виконав.
void toastUndo(BuildContext context, String message, Future<void> Function() back) {
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  toast(context, message, action: (tr('Повернути'), () async {
    try {
      await back();
    } catch (e) {
      if (overlay != null && overlay.mounted) _Toasts.instance.show(overlay, _ToastData('$e'.replaceFirst(RegExp(r'^Exception: '), ''), ToastKind.error));
    }
  }));
}

/// Повернути видалене: сервер дозволяє це хвилину тому, хто видалив.
Future<void> restoreDeleted(Api api, dynamic undo) => api.post(Api.site('/undo'), {'kind': mapOf(undo)['kind'], 'id': mapOf(undo)['id']});

class _ToastData {
  _ToastData(this.text, this.kind, {this.action});
  final String text;
  final ToastKind kind;
  final (String, VoidCallback)? action;
  final key = UniqueKey();
}

/// Стопка тостів поверх усього застосунку (один шар у кореневому Overlay).
class _Toasts {
  _Toasts._();
  static final instance = _Toasts._();
  static const duration = Duration(milliseconds: 4500);
  static const visible = 3;

  final items = ValueNotifier<List<_ToastData>>([]);
  OverlayEntry? _entry;
  OverlayState? _overlay;

  void show(OverlayState overlay, _ToastData data) {
    // Інший кореневий Overlay (новий застосунок або тест) — старий шар уже не видно.
    if (_overlay != overlay || !overlay.mounted) {
      if (_entry?.mounted ?? false) _entry!.remove();
      _entry = null;
      items.value = [];
      _overlay = overlay;
    }
    final list = [data, ...items.value];
    items.value = list.length > visible ? list.sublist(0, visible) : list;
    // Один шар на всі тости (mounted ще false до першого кадру, тож перевіряємо саму наявність).
    if (_entry == null) {
      _entry = OverlayEntry(builder: (_) => _ToastStack(items: items, onDismiss: dismiss));
      overlay.insert(_entry!);
    }
  }

  void dismiss(_ToastData data) {
    items.value = [for (final item in items.value) if (item != data) item];
    if (items.value.isEmpty) {
      _entry?.remove();
      _entry = null;
    }
  }
}

class _ToastStack extends StatelessWidget {
  const _ToastStack({required this.items, required this.onDismiss});
  final ValueNotifier<List<_ToastData>> items;
  final ValueChanged<_ToastData> onDismiss;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    return Positioned(
      top: media.viewPadding.top + siteBarHeight + 8,
      left: 12,
      right: 12,
      child: SafeArea(
        top: false,
        bottom: false,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: 440),
          child: ValueListenableBuilder(
            valueListenable: items,
            builder: (context, list, _) => Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                for (final item in list)
                  Padding(
                    key: item.key,
                    padding: EdgeInsets.only(bottom: 10),
                    child: _ToastCard(data: item, onDismiss: () => onDismiss(item)),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ToastCard extends StatefulWidget {
  const _ToastCard({required this.data, required this.onDismiss});
  final _ToastData data;
  final VoidCallback onDismiss;

  @override
  State<_ToastCard> createState() => _ToastCardState();
}

class _ToastCardState extends SafeState<_ToastCard> with TickerProviderStateMixin {
  late final appear = AnimationController(vsync: this, duration: Duration(milliseconds: 320));
  late final timer = AnimationController(vsync: this, duration: widget.data.action == null ? _Toasts.duration : const Duration(seconds: 5));
  bool leaving = false;

  @override
  void initState() {
    super.initState();
    appear.forward();
    timer.addStatusListener((status) {
      if (status == AnimationStatus.completed) _close();
    });
    timer.forward();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) appear.value = 1;
  }

  @override
  void dispose() {
    appear.dispose();
    timer.dispose();
    super.dispose();
  }

  Future<void> _close() async {
    if (leaving || !mounted) return;
    leaving = true;
    timer.stop();
    await appear.reverse();
    widget.onDismiss();
  }

  @override
  Widget build(BuildContext context) {
    final symbol = switch (widget.data.kind) {
      ToastKind.success => Icons.check_circle_outline_rounded,
      ToastKind.error => Icons.error_outline_rounded,
      ToastKind.warning => Icons.warning_amber_rounded,
      ToastKind.info => Icons.info_outline_rounded,
    };
    final action = widget.data.action;
    final curve = CurvedAnimation(parent: appear, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
    return FadeTransition(
      opacity: curve,
      child: SlideTransition(
        position: Tween(begin: Offset(0, -0.4), end: Offset.zero).animate(curve),
        child: Dismissible(
          key: widget.data.key,
          direction: DismissDirection.up,
          onDismissed: (_) => widget.onDismiss(),
          child: Semantics(
            liveRegion: true,
            child: Material(
              color: Colors.transparent,
              child: GestureDetector(
                // Утримання — пауза таймера, як наведення курсора на сайті; дотик — закрити.
                onTapDown: (_) => timer.stop(),
                onTapUp: (_) => timer.forward(),
                onTapCancel: () => timer.forward(),
                onLongPress: _close,
                child: GlassToast(child: Container(
                  constraints: const BoxConstraints(minHeight: 40),
                  padding: EdgeInsets.fromLTRB(14, 9, action != null ? 6 : 16, 9),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(symbol, size: 18, color: ink),
                    const SizedBox(width: 9),
                    Flexible(child: Text(widget.data.text, style: body(13.5, weight: FontWeight.w500).copyWith(height: 1.35))),
                    if (action != null)
                      TextButton(
                        style: TextButton.styleFrom(visualDensity: VisualDensity.compact, shape: StadiumBorder()),
                        onPressed: () {
                          _close();
                          action.$2();
                        },
                        child: Text(action.$1, style: body(12.5, color: accent, weight: FontWeight.w600)),
                      ),
                  ]),
                )),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Шторка знизу зі скляним фоном, ручкою й заголовком.
///
/// [form] — шторка з полями: вміст гортається над клавіатурою й має звичайні відступи.
/// Якщо в будь-якій шторці щось набрали, випадковий дотик повз неї спершу перепитає.
/// [from] — контекст кнопки: з увімкненим «Живим склом» вікно виростає з неї, а не виїжджає знизу.
Future<T?> showGcSheet<T>(BuildContext context, {String? title, String? subtitle, required Widget Function(BuildContext sheet) builder, bool form = false, double? height, BuildContext? from}) {
  if (!context.mounted) return Future.value();
  if (canMorph(context, from)) {
    return showMorph<T>(
      context,
      from: from!,
      height: height,
      width: height == null ? null : double.infinity,
      label: title,
      builder: (menu) => _KeepTyped(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (title != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: display(19)),
                if (subtitle != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(subtitle, style: body(13, color: muted).copyWith(height: 1.4))),
              ]),
            )
          else
            const SizedBox(height: 12),
          Flexible(child: form ? SingleChildScrollView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 16), child: Builder(builder: builder)) : Builder(builder: builder)),
        ]),
      ),
    );
  }
  final scope = context.getInheritedWidgetOfExactType<AppScope>();
  return showModalBottomSheet<T>(
    context: context,
    // Над таб-баром і міні-плеєром оболонки, а не під ними.
    useRootNavigator: true,
    isScrollControlled: true,
    useSafeArea: true,
    // Прозора шторка: поверхню малює ArcticGlassSheetSurface (GlassSurface Medium).
    backgroundColor: Colors.transparent,
    elevation: 0,
    // Аркуш живе в кореневому навігаторі, вище за AppScope оболонки. Тому вміст будуємо під
    // перенесеним AppScope, і `sheet` у builder — контекст усередині нього: AppScope.read(sheet) працює.
    builder: (route) {
      Widget build(BuildContext sheet) {
      final content = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (title != null)
            Padding(
              padding: EdgeInsets.fromLTRB(20, 8, 8, 6),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: display(19)),
                        if (subtitle != null) Padding(padding: EdgeInsets.only(top: 6), child: Text(subtitle, style: body(13, color: muted).copyWith(height: 1.4))),
                      ],
                    ),
                  ),
                  Padding(padding: EdgeInsets.only(top: 2, right: 6), child: RoundIcon(icon: LucideIcons.x, size: 36, tooltip: tr('Закрити'), onTap: () => Navigator.maybePop(sheet))),
                ],
              ),
            ),
          Flexible(
            child: form
                ? SingleChildScrollView(
                    padding: EdgeInsets.fromLTRB(16, 4, 16, 12),
                    child: SizedBox(width: double.infinity, child: builder(sheet)),
                  )
                : builder(sheet),
          ),
        ],
      );
      final keyboard = MediaQuery.viewInsetsOf(sheet).bottom;
      return Padding(
        padding: EdgeInsets.only(bottom: keyboard),
        child: ArcticGlassSheetSurface(
          child: Padding(
            // Під клавіатурою відступ уже є; інакше — системна смуга жестів (+12, щоб нижня кнопка
            // не прилипала до неї). Смугу беремо з самого екрана: усередині шторки MediaQuery її обнуляє.
            padding: EdgeInsets.only(bottom: keyboard > 0 ? 0 : math.max(MediaQuery.viewPaddingOf(sheet).bottom, MediaQueryData.fromView(View.of(sheet)).viewPadding.bottom) + 12),
            child: height == null ? content : SizedBox(height: height, child: content),
          ),
        ),
      );
      }

      final inner = _KeepTyped(child: Builder(builder: build));
      return scope == null ? inner : AppScope(session: scope.session, player: scope.player, child: inner);
    },
  );
}

class GlassAlert extends StatelessWidget {
  const GlassAlert({super.key, required this.title, required this.content, required this.actions});
  final Widget title;
  final Widget? content;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Dialog(
    backgroundColor: Colors.transparent,
    elevation: 0,
    child: GlassDialog(child: SingleChildScrollView(child: Column(
      mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DefaultTextStyle(style: display(18), child: title),
        if (content != null) ...[const SizedBox(height: 14), content!],
        const SizedBox(height: 12),
        Wrap(alignment: WrapAlignment.end, spacing: 8, runSpacing: 8, children: actions),
      ],
    ))),
  );
}

Future<bool> confirm(BuildContext context, String title, {String? text, String action = 'Так', bool danger = false}) async {
  if (!context.mounted) return false;
  final ok = await showDialog<bool>(
    context: context,
    builder: (dialog) => GlassAlert(
      title: Text(title),
      content: text == null ? null : Text(text),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialog, false), child: Text(tr('Скасувати'), style: body(14, color: muted))),
        TextButton(onPressed: () => Navigator.pop(dialog, true), child: Text(tr(action), style: body(14, color: danger ? dangerSoft : primary, weight: FontWeight.w700))),
      ],
    ),
  );
  return ok == true;
}

/// Діалог з одним полем (причина відмови, назва тощо).
Future<String?> askText(BuildContext context, String title, {String hint = '', String initial = '', String action = 'Зберегти', int maxLines = 1}) async =>
    !context.mounted ? null : showDialog<String>(
      context: context,
      builder: (_) => _AskText(title: title, hint: hint, initial: initial, action: action, maxLines: maxLines),
    );

/// Поле живе разом із вікном: під час закриття (анімація) воно ще малюється.
class _AskText extends StatefulWidget {
  const _AskText({required this.title, required this.hint, required this.initial, required this.action, required this.maxLines});
  final String title, hint, initial, action;
  final int maxLines;

  @override
  State<_AskText> createState() => _AskTextState();
}

class _AskTextState extends SafeState<_AskText> {
  late final controller = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => GlassAlert(
    title: Text(widget.title),
    content: GcField(controller: controller, label: widget.hint, maxLines: widget.maxLines, autofocus: true),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Скасувати'), style: body(14, color: muted))),
      TextButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: Text(tr(widget.action), style: body(14, color: primary, weight: FontWeight.w700))),
    ],
  );
}

/// Виконує дію з тостом про помилку; повертає true, якщо вдалося.
Future<bool> attempt(BuildContext context, Future<dynamic> Function() action, {String? success}) async {
  try {
    final result = await action();
    if (!context.mounted) return true;
    final message = success ?? (result is Map ? text(result['message']) : null);
    if (message != null) toast(context, message);
    return true;
  } catch (e) {
    if (context.mounted) toast(context, e);
    return false;
  }
}

// ───────────────────────── Подяка ─────────────────────────

/// «Дякую» під гайдом чи коментарем: подяка йде в профіль автора, як кнопка на сайті.
class ThanksButton extends StatefulWidget {
  const ThanksButton({required this.kind, required this.id, required this.thanked, this.count, this.compact = false, this.onChanged, super.key});

  /// `guide` або `comment` — ті самі види, що приймає POST /thanks.
  final String kind;
  final int id;
  final bool thanked;

  /// Лічильник подяк. На коментарях сайт його не показує — тоді лишається null.
  final int? count;
  final bool compact;
  final void Function(bool thanked, int count)? onChanged;

  @override
  State<ThanksButton> createState() => _ThanksButtonState();
}

class _ThanksButtonState extends SafeState<ThanksButton> {
  late bool thanked = widget.thanked;
  late int? count = widget.count;
  bool busy = false;

  @override
  void didUpdateWidget(ThanksButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (busy) return;
    if (oldWidget.id != widget.id || oldWidget.kind != widget.kind) {
      thanked = widget.thanked;
      count = widget.count;
      return;
    }
    if (oldWidget.thanked != widget.thanked) thanked = widget.thanked;
    if (oldWidget.count != widget.count) count = widget.count;
  }

  Future<void> _toggle() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final res = await AppScope.read(context).session.api.post(Api.site('/thanks'), {'kind': widget.kind, 'id': widget.id});
      if (!mounted) return;
      final next = res['thanked'] == true;
      final nextCount = widget.count == null ? null : intOf(res['count'], count ?? 0);
      setState(() {
        thanked = next;
        count = nextCount;
      });
      widget.onChanged?.call(next, nextCount ?? 0);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final size = widget.compact ? 11.5 : 13.0;
    final color = thanked ? green : (widget.compact ? muted : soft);
    return Opacity(
      opacity: busy ? 0.6 : 1,
      child: GestureDetector(
        onTap: busy ? null : _toggle,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(LucideIcons.heartHandshake, size: widget.compact ? 14 : 16, color: thanked ? green : faint),
          const SizedBox(width: 4),
          Text(thanked ? tr('Подякували') : tr('Дякую'), style: body(size, color: color, weight: FontWeight.w600)),
          if (count != null && count! > 0) Text(' · $count', style: body(size, color: muted)),
        ]),
      ),
    );
  }
}

// ───────────────────────── Час ─────────────────────────

String clock(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  return '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
}

final _monthsShort = [tr('січ.'), tr('лют.'), tr('бер.'), tr('квіт.'), tr('трав.'), tr('черв.'), tr('лип.'), tr('серп.'), tr('вер.'), tr('жовт.'), tr('лист.'), tr('груд.')];
final monthsGenitive = [tr('січня'), tr('лютого'), tr('березня'), tr('квітня'), tr('травня'), tr('червня'), tr('липня'), tr('серпня'), tr('вересня'), tr('жовтня'), tr('листопада'), tr('грудня')];

/// Множина: форми українські («друг / друзі / друзів»), переклад — ті самі три форми через «|».
String plural(int n, String one, String few, String many) {
  final translated = I18n.lookup('$one|$few|$many')?.split('|');
  if (translated != null && translated.length == 3 && I18n.locale != 'uk') {
    // Більшість мов: 1 — однина, решта — множина; слов’янські — як українська.
    const slavic = {'pl', 'cs', 'sk', 'ru', 'be', 'hr', 'sr', 'bs', 'sl'};
    final primary = I18n.locale.split('-').first;
    if (!slavic.contains(primary)) return n == 1 ? translated[0] : translated[2];
    one = translated[0];
    few = translated[1];
    many = translated[2];
  }
  final mod10 = n % 10;
  final mod100 = n % 100;
  if (mod10 == 1 && mod100 != 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/// «щойно», «5 хвилин тому», «сьогодні о 00:38», «вчора о 12:00», «3 жовт. о 14:02».
String ago(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  final now = DateTime.now();
  final diff = now.difference(dt);
  if (diff.inSeconds < 60) return tr('щойно');
  if (diff.inMinutes < 60) return tr('{inMinutes} {v} тому', {'inMinutes': diff.inMinutes, 'v': plural(diff.inMinutes, 'хвилину', 'хвилини', 'хвилин')});
  if (diff.inHours < 12) return tr('{inHours} {v} тому', {'inHours': diff.inHours, 'v': plural(diff.inHours, 'годину', 'години', 'годин')});
  final time = clock(raw);
  if (DateUtils.isSameDay(dt, now)) return tr('сьогодні о {time}', {'time': time});
  if (DateUtils.isSameDay(dt, now.subtract(const Duration(days: 1)))) return tr('вчора о {time}', {'time': time});
  final date = '${dt.day} ${_monthsShort[dt.month - 1]}${dt.year == now.year ? '' : ' ${dt.year}'}';
  return tr('{date} о {time}', {'date': date, 'time': time});
}

/// Коротка мітка для списку чатів: «13:32», «вчора», «3 жовт.».
String shortStamp(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  final now = DateTime.now();
  if (DateUtils.isSameDay(dt, now)) return clock(raw);
  if (DateUtils.isSameDay(dt, now.subtract(const Duration(days: 1)))) return tr('вчора');
  return '${dt.day} ${_monthsShort[dt.month - 1]}';
}

String fullDate(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  return tr('{day} {v} {year} р.', {'day': dt.day, 'v': monthsGenitive[dt.month - 1], 'year': dt.year});
}

String duration(dynamic seconds) {
  final total = seconds is num ? seconds.round() : int.tryParse('$seconds') ?? 0;
  final h = total ~/ 3600;
  final m = (total % 3600) ~/ 60;
  final s = (total % 60).toString().padLeft(2, '0');
  return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$s' : '$m:$s';
}

/// Коротке число, як на сайті: 999 → 999, 1 000 → 1K, 15 300 → 15,3K, 1 000 000 → 1M.
String compact(dynamic value) {
  final n = value is num ? value.toInt() : int.tryParse('$value') ?? 0;
  final abs = n.abs();
  final sign = n < 0 ? '−' : '';
  for (final (at, suffix) in const [(1000000000, 'B'), (1000000, 'M'), (1000, 'K')]) {
    if (abs >= at) {
      final scaled = abs / at;
      final factor = scaled < 100 ? 10 : 1;
      final cut = (scaled * factor).floor() / factor;
      final text = cut == cut.truncateToDouble() ? cut.toInt().toString() : cut.toStringAsFixed(1).replaceAll('.', ',');
      return '$sign$text$suffix';
    }
  }
  return '$sign$abs';
}

int intOf(dynamic value, [int fallback = 0]) => value is int ? value : (value is num ? value.toInt() : int.tryParse('$value') ?? fallback);

Map<String, dynamic> mapOf(dynamic value) => value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};


final _maskCache = <String, RegExp?>{};

/// Мат зірочками, якщо людина ввімкнула «Приховувати образливі слова» (шаблон приходить із сервера).
String maskProfanity(String value, String? pattern) {
  if (pattern == null || pattern.isEmpty || value.isEmpty) return value;
  final re = _maskCache.putIfAbsent(pattern, () {
    try {
      return RegExp(pattern, unicode: true, caseSensitive: false);
    } catch (_) {
      return null;
    }
  });
  if (re == null) return value;
  return value.replaceAllMapped(re, (m) {
    final word = m[0]!;
    return word.substring(0, 1) + '*' * (word.length - 1 < 1 ? 1 : word.length - 1);
  });
}

/// Назва мови для підпису «Оригінал: …».
String languageName(String code) => switch (code) {
      'uk' => tr('Українська'),
      'en' => 'English',
      'de' => 'Deutsch',
      'fr' => 'Français',
      'es' => 'Español',
      'ru' => tr('Російська'),
      'kk' => 'Қазақ тілі',
      'zh' => '中文',
      'ja' => '日本語',
      _ => code,
    };

/// Панель незбережених змін, як на сайті (settings/pending-bar.tsx): «3 зміни · Скасувати · Зберегти».
/// Зміни видно одразу як попередній перегляд, але записуються лише після «Зберегти».
/// Стоїть над нижнім островом і міні-плеєром; з'являється знизу (RISE).
class PendingBar extends StatelessWidget {
  const PendingBar({required this.count, required this.busy, required this.onDiscard, required this.onSave, super.key});
  final int count;
  final bool busy;
  final VoidCallback onDiscard;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.disableAnimationsOf(context);
    final shown = count > 0;
    final saveColor = ink;
    return IgnorePointer(
      ignoring: !shown,
      child: AnimatedSlide(
        offset: shown || reduce ? Offset.zero : const Offset(0, 0.4),
        duration: reduce ? Duration.zero : const Duration(milliseconds: 380),
        curve: shown ? Curves.easeOutBack : Curves.easeInCubic,
        child: AnimatedScale(
          scale: shown || reduce ? 1 : 0.98,
          duration: reduce ? Duration.zero : const Duration(milliseconds: 380),
          child: AnimatedOpacity(
            opacity: shown ? 1 : 0,
            duration: reduce ? Duration.zero : const Duration(milliseconds: 220),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 560),
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(18),
                    child: GlassSurface(
                      radius: 24, floating: true,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
                        child: Row(children: [
                          _PulseDot(animate: !reduce),
                          const SizedBox(width: 12),
                          Expanded(
                            child: AnimatedSwitcher(
                              duration: reduce ? Duration.zero : const Duration(milliseconds: 200),
                              transitionBuilder: (child, animation) => FadeTransition(
                                opacity: animation,
                                child: SlideTransition(position: Tween(begin: const Offset(0, -0.3), end: Offset.zero).animate(animation), child: child),
                              ),
                              layoutBuilder: (current, previous) => Stack(alignment: Alignment.centerLeft, children: [...previous, ?current]),
                              child: Text(
                                '$count ${plural(count, tr('зміна'), tr('зміни'), tr('змін'))}',
                                key: ValueKey(count),
                                maxLines: 1,
                                style: body(14, color: ink.withValues(alpha: 0.8)).copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
                              ),
                            ),
                          ),
                          TextButton(
                            onPressed: busy ? null : onDiscard,
                            style: TextButton.styleFrom(foregroundColor: ink.withValues(alpha: 0.6), minimumSize: const Size(0, 38), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                            child: Text(tr('Скасувати'), style: body(14, weight: FontWeight.w500)),
                          ),
                          const SizedBox(width: 4),
                          FilledButton(
                            onPressed: busy ? null : onSave,
                            style: FilledButton.styleFrom(foregroundColor: saveColor, minimumSize: const Size(0, 38), padding: const EdgeInsets.symmetric(horizontal: 16), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                            child: Text(busy ? tr('Зберігаємо…') : tr('Зберегти'), style: body(14, color: saveColor, weight: FontWeight.w600)),
                          ),
                        ]),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PulseDot extends StatefulWidget {
  const _PulseDot({required this.animate});
  final bool animate;

  @override
  State<_PulseDot> createState() => _PulseDotState();
}

class _PulseDotState extends SafeState<_PulseDot> with SingleTickerProviderStateMixin {
  late final pulse = AnimationController(vsync: this, duration: const Duration(seconds: 1));

  @override
  void initState() {
    super.initState();
    if (widget.animate) pulse.repeat();
  }

  @override
  void dispose() {
    pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: 8,
      child: AnimatedBuilder(
        animation: pulse,
        builder: (_, _) => Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          Transform.scale(
            scale: 1 + pulse.value * 1.5,
            child: Container(decoration: BoxDecoration(shape: BoxShape.circle, color: primary.withValues(alpha: 0.6 * (1 - pulse.value)))),
          ),
          Container(decoration: BoxDecoration(shape: BoxShape.circle, color: primary)),
        ]),
      ),
    );
  }
}

/// М'яке затухання країв горизонтальної прокрутки: видно, що далі є ще вкладки.
/// Край, до якого вже докрутили, не затухає.
class EdgeFade extends StatefulWidget {
  const EdgeFade({required this.child, this.size = 28, super.key});
  final Widget child;
  final double size;

  @override
  State<EdgeFade> createState() => _EdgeFadeState();
}

class _EdgeFadeState extends SafeState<EdgeFade> {
  bool start = false;
  bool end = false;

  bool _update(ScrollMetrics m) {
    if (m.axis != Axis.horizontal) return false;
    final s = m.pixels > m.minScrollExtent + 1;
    final e = m.pixels < m.maxScrollExtent - 1;
    if (s != start || e != end) {
      setState(() {
        start = s;
        end = e;
      });
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    return NotificationListener<ScrollMetricsNotification>(
      onNotification: (n) => _update(n.metrics),
      child: NotificationListener<ScrollNotification>(
        onNotification: (n) => _update(n.metrics),
        child: ShaderMask(
          blendMode: BlendMode.dstIn,
          shaderCallback: (rect) {
            final f = (widget.size / rect.width).clamp(0.0, 0.5);
            return LinearGradient(
              colors: [start ? const Color(0x00000000) : const Color(0xFF000000), const Color(0xFF000000), const Color(0xFF000000), end ? const Color(0x00000000) : const Color(0xFF000000)],
              stops: [0, f, 1 - f, 1],
            ).createShader(rect);
          },
          child: widget.child,
        ),
      ),
    );
  }
}


/// Оцінки за критеріями (сюжет, графіка, звук…) — необов'язкові, 0 = «не оцінено», як на сайті.
class CriteriaSliders extends StatelessWidget {
  const CriteriaSliders({required this.labels, required this.values, required this.onChanged, super.key});
  final Map<String, String> labels;
  final Map<String, int> values;
  final void Function(String key, int value) onChanged;

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(tr('За критеріями (необов’язково)'), style: body(12.5, color: muted, weight: FontWeight.w600)),
      for (final e in labels.entries)
        Row(children: [
          SizedBox(width: 92, child: Text(e.value, style: body(13))),
          Expanded(
            child: Slider(
              value: (values[e.key] ?? 0).toDouble(),
              min: 0,
              max: 10,
              divisions: 10,
              label: (values[e.key] ?? 0) == 0 ? '—' : '${values[e.key]}',
              onChanged: (v) => onChanged(e.key, v.round()),
            ),
          ),
          SizedBox(width: 34, child: Text((values[e.key] ?? 0) == 0 ? '—' : '${values[e.key]}', textAlign: TextAlign.end, style: body(13, weight: FontWeight.w600))),
        ]),
    ]);
  }
}


/// Пропорція клітинки сітки з урахуванням системного розміру шрифту: що більший шрифт, то вища клітинка,
/// щоб підписи й кнопки не обрізались (жорстка пропорція ламалась на «Великому» шрифті Android).
double cellAspect(BuildContext context, double aspect) => aspect / MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 1.6);

/// Неоновий значок для кнопок-іконок (×, ›, ‹, ✓, ←, →), як на сайті: лише сам значок без
/// кола, лінія світиться акцентом; з’являючись, × довертається, стрілки під’їжджають,
/// ✓ проявляється зі збільшенням. Без анімації, якщо її вимкнено в системі.
class NeonIcon extends StatelessWidget {
  const NeonIcon(this.icon, {this.size, this.color, super.key});
  final IconData icon;
  final double? size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final child = Icon(icon, size: size, color: color);
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final dx = switch (icon) {
      LucideIcons.chevronRight || LucideIcons.arrowRight => -1.0,
      LucideIcons.chevronLeft || LucideIcons.arrowLeft => 1.0,
      _ => 0.0,
    };
    final spin = icon == LucideIcons.x;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 420),
      curve: Curves.easeOutBack,
      builder: (context, t, c) => Opacity(
        opacity: t.clamp(0.0, 1.0),
        child: Transform.translate(
          offset: Offset(dx * 6 * (1 - t), 0),
          child: Transform.rotate(
            angle: spin ? (1 - t) * -math.pi / 2 : 0,
            child: Transform.scale(scale: dx == 0 ? 0.6 + 0.4 * t : 1, child: c),
          ),
        ),
      ),
      child: child,
    );
  }
}

/// Особисте (пошта, номер, тексти листування): у режимі стримера розмите, як `[data-private]` на сайті.
class Private extends StatelessWidget {
  const Private({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AppScope>();
    if (scope == null || !scope.session.streamerMode) return child;
    return ExcludeSemantics(
      child: ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 6, sigmaY: 6), child: child),
    );
  }
}
