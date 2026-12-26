import 'package:material_ui/material_ui.dart';

import '../core/safe_state.dart';
import '../theme.dart' show body;
import '../core/widgets/arctic_glass/arctic_pressable.dart';
import 'flat_glass.dart';

enum ArcticButtonKind { primary, glass, danger }

class GlassButton extends StatelessWidget {
  const GlassButton({
    required this.label,
    required this.onPressed,
    this.icon,
    this.leading,
    this.kind = ArcticButtonKind.primary,
    this.expand = true,
    this.compact = false,
    this.busy = false,
    this.color,
    this.iconColor,
    super.key,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final Widget? leading;
  final ArcticButtonKind kind;
  final bool expand;
  final bool compact;
  final bool busy;

  /// Колір підпису скляної кнопки.
  final Color? color;
  final Color? iconColor;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null && !busy;
    final height = compact ? 36.0 : 52.0;
    final primary = kind == ArcticButtonKind.primary;
    final dim = enabled ? 1.0 : .48;
    final textColor = Theme.of(context).colorScheme.onSurface
        .withValues(alpha: dim);
    final content = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (busy)
          SizedBox(
            width: 16,
            height: 16,
            child: CircularProgressIndicator(strokeWidth: 2, color: textColor),
          )
        else if (leading != null)
          Opacity(opacity: dim, child: leading)
        else if (icon != null)
          Icon(icon, color: textColor, size: compact ? 16 : 18),
        if (busy || icon != null || leading != null) const SizedBox(width: 8),
        // Довгий підпис чи великий системний шрифт — текст трохи зменшується, а не обрізається «…».
        Flexible(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              label,
              maxLines: 1,
              style: body(
                compact ? 13.5 : 15,
                color: textColor,
                weight: FontWeight.w600,
              ),
            ),
          ),
        ),
      ],
    );
    final padding = EdgeInsets.symmetric(horizontal: compact ? 14 : 20);
    final button = SizedBox(
      height: height,
      child: Padding(padding: padding, child: content),
    );
    return Semantics(
      button: true,
      enabled: enabled,
      child: _ButtonPress(
        onTap: enabled ? onPressed : null,
        builder: (pressed) => FlatFrostedGlass(
          radius: 999,
          secondary: true,
          active: enabled && primary,
          pressed: pressed,
          child: button,
        ),
      ),
    );
  }
}

class _ButtonPress extends StatefulWidget {
  const _ButtonPress({required this.builder, this.onTap});
  final Widget Function(bool) builder;
  final VoidCallback? onTap;
  @override
  State<_ButtonPress> createState() => _ButtonPressState();
}

class _ButtonPressState extends SafeState<_ButtonPress> {
  bool down = false;
  @override
  Widget build(BuildContext context) => ArcticPressable(
    scale: .97,
    onTap: widget.onTap,
    onPressed: (v) => setState(() => down = v),
    child: widget.builder(down),
  );
}
