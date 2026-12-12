import 'package:flutter/material.dart';

import '../../../theme.dart' show ink, body;
import '../../theme/arctic_glass_theme.dart';
import 'arctic_glass_container.dart';
import 'arctic_pressable.dart';
import '../../theme/glass_theme.dart';

enum ArcticButtonKind { primary, glass, danger }

/// Кнопка «Spatial Glass» (радіус 14). primary — сапфіровий градієнт, glass — скло з рамкою,
/// danger — червона. Вимкнений стан — приглушені кольори, а не Opacity поверх скла.
class ArcticGlassButton extends StatelessWidget {
  const ArcticGlassButton({
    required this.label,
    required this.onPressed,
    this.icon,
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
  final ArcticButtonKind kind;
  final bool expand;
  final bool compact;
  final bool busy;

  /// Колір підпису скляної кнопки.
  final Color? color;
  final Color? iconColor;

  static const _danger = Color(0xFFFF4D6D);

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null && !busy;
    // Пігулки (макет застосунку): 34 / 42 dp.
    final height = compact ? 34.0 : 42.0;
    final solid = kind != ArcticButtonKind.glass;
    final dim = enabled ? 1.0 : 0.45;
    final textColor = solid ? Colors.white.withValues(alpha: enabled ? 1 : 0.6) : (color ?? ink).withValues(alpha: dim);
    final content = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (busy)
          SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: textColor))
        else if (icon != null)
          Icon(icon, color: solid ? textColor : (iconColor ?? textColor), size: compact ? 16 : 18),
        if (busy || icon != null) const SizedBox(width: 8),
        // Довгий підпис чи великий системний шрифт — текст трохи зменшується, а не обрізається «…».
        Flexible(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              label,
              maxLines: 1,
              style: body(compact ? 13.5 : 15, color: textColor, weight: FontWeight.w600),
            ),
          ),
        ),
      ],
    );
    final padding = EdgeInsets.symmetric(horizontal: compact ? 14 : 20);
    if (!solid) {
      // Скляна пігулка без розмиття, обводки й тіні: лише вкладене скло.
      final glass = GlassThemeExtension.of(context);
      return ArcticGlassContainer(
        radius: height / 2,
        enableBlur: false,
        specular: false,
        rim: false,
        shadows: const [],
        fill: LinearGradient(colors: [glass.nestedFill, glass.nestedFill]),
        height: height,
        padding: padding,
        onTap: enabled ? onPressed : null,
        child: content,
      );
    }
    final gradient = kind == ArcticButtonKind.danger
        ? LinearGradient(
            colors: [
              _danger.withValues(alpha: dim),
              _danger.withValues(alpha: dim),
            ],
          )
        : LinearGradient(
            colors: [
              AppColors.accentPrimary.withValues(alpha: dim),
              AppColors.accentPrimary.withValues(alpha: dim),
            ],
          );
    final shape = BorderRadius.circular(height / 2);
    return ArcticPressable(
      onTap: enabled ? onPressed : null,
      child: Container(
        height: height,
        padding: padding,
        decoration: BoxDecoration(gradient: gradient, borderRadius: shape),
        child: content,
      ),
    );
  }
}
