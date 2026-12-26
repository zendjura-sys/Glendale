import 'package:material_ui/material_ui.dart';
import '../../safe_state.dart';
import '../../theme/arctic_glass_theme.dart';
import '../../../ui/flat_glass.dart';
import 'arctic_pressable.dart';

/// Compatibility adapter. Legacy decorations never tint the shared material.
class ArcticGlassContainer extends StatefulWidget {
  const ArcticGlassContainer({
    required this.child,
    this.radius = AppRadii.card,
    this.padding,
    this.margin,
    this.width,
    this.height,
    this.enableBlur = true,
    this.floating = false,
    this.panel = false,
    this.blur = AppBlur.card,
    this.fill,
    this.color,
    this.borderColor,
    this.specular = true,
    this.shadows,
    this.onTap,
    this.onLongPress,
    this.borderRadius,
    this.glowing = false,
    super.key,
  });

  final Widget child;
  final double radius;

  /// Інша форма (напр. лише верхні кути шторки); інакше — [radius] з усіх боків.
  final BorderRadius? borderRadius;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final double? width;
  final double? height;

  /// Справжнє розмиття фону під склом (за замовчуванням увімкнене всюди).
  final bool enableBlur, floating;

  /// Нерухома панель: див. [FlatFrostedGlass.panel].
  final bool panel;
  final double blur;

  /// Своя заливка замість скла теми (напр. скло панелей).
  final Gradient? fill;
  final Color? color;

  /// Обводка — лише якщо задана явно (за замовчуванням її немає).
  final Color? borderColor;

  /// Дзеркальний блік по верхній грані.
  final bool specular;

  /// Свої тіні замість тіней теми (`const []` — без тіні).
  final List<BoxShadow>? shadows;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;

  /// Сапфірове сяйво грані (фокус поля пошуку).
  final bool glowing;

  @override
  State<ArcticGlassContainer> createState() => _ArcticGlassContainerState();
}

class _ArcticGlassContainerState extends SafeState<ArcticGlassContainer> {
  bool pressed = false;

  @override
  Widget build(BuildContext context) {
    final w = widget;
    final surface = SizedBox(
      width: w.width, height: w.height,
      child: FlatGlass(
        radius: w.radius, shape: w.borderRadius, padding: w.padding,
        pressed: pressed, active: w.glowing, blur: w.enableBlur,
        floating: w.floating, panel: w.panel,
        grouped: !w.floating && w.blur == AppBlur.card && w.width == double.infinity,
        child: w.child,
      ),
    );
    final body = w.onTap == null && w.onLongPress == null ? surface : ArcticPressable(
      scale: .97, onTap: w.onTap, onLongPress: w.onLongPress,
      onPressed: (v) => setState(() => pressed = v), child: surface,
    );
    return w.margin == null ? body : Padding(padding: w.margin!, child: body);
  }
}
