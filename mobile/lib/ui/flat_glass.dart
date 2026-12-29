import 'dart:ui' show ImageFilter, TileMode;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart' show HapticFeedback, appFlavor;

import '../core/safe_state.dart';
import '../core/theme/glass_theme.dart';
import '../core/widgets/arctic_glass/arctic_cascade.dart';

class AmbientBackdrop extends StatelessWidget {
  const AmbientBackdrop({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          stops: const [0, .28, .65, 1],
          colors: dark
              ? const [
                  Color(0xff37393e),
                  Color(0xff191a1c),
                  Color(0xff252629),
                  Color(0xff101113),
                ]
              : const [
                  Color(0xffdbdcde),
                  Color(0xffeeeeef),
                  Color(0xffd9dade),
                  Color(0xffe2e3e5),
                ],
        ),
      ),
      child: child,
    );
  }
}

class _Layer extends InheritedWidget {
  const _Layer({required super.child, this.inside = true});
  final bool inside;
  static bool of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<_Layer>()?.inside ?? false;
  @override
  bool updateShouldNotify(_Layer oldWidget) => oldWidget.inside != inside;
}

/// Окрема сцена всередині скляної картки (мініатюра вигляду): скло в ній знову справжнє.
class GlassStage extends StatelessWidget {
  const GlassStage({required this.child, super.key});
  final Widget child;
  @override
  Widget build(BuildContext context) => _Layer(inside: false, child: child);
}

typedef FlatGlass = FlatFrostedGlass;
typedef GlassSurface = FlatFrostedGlass;

/// Only non-overlapping siblings share a backdrop key. Overlays sample independently.
class FlatFrostedGlass extends StatelessWidget {
  const FlatFrostedGlass({
    required this.child,
    this.radius = 24,
    this.shape,
    this.padding,
    this.active = false,
    this.pressed = false,
    this.secondary = false,
    this.blur = true,
    this.focused = false,
    this.grouped = false,
    this.floating = false,
    this.panel = false,
    super.key,
  });
  final Widget child;
  final double radius;
  final BorderRadius? shape;
  final EdgeInsetsGeometry? padding;
  final bool active, pressed, secondary, blur, grouped, focused, floating;

  /// Нерухома панель (шапка, док, поле чату): лишається склом і у вигляді «Лише панелі».
  final bool panel;
  static ImageFilter _blur(double sigma) =>
      ImageFilter.blur(sigmaX: sigma, sigmaY: sigma, tileMode: TileMode.clamp);
  /// Матеріал: розмиття Medium, а поверх — насичені кольори фону.
  static ImageFilter _glass(double sigma, ColorFilter tone) => ImageFilter.compose(outer: tone, inner: _blur(sigma));
  static final _filters = <(double, bool), ImageFilter>{};
  static ImageFilter _filter(double sigma, bool light) => _filters[(sigma, light)] ??=
      _glass(sigma, light ? FrostedGlassTheme.backdropLight : FrostedGlassTheme.backdropDark);

  /// Розмиття під спливними вікнами для теми.
  static ImageFilter popupOf(BuildContext context) =>
      _filter(GlassStyle.of(context).sigma(FrostedGlassTheme.sigmaPopup), Theme.of(context).brightness == Brightness.light);
  static bool canBlur(BuildContext context) =>
      !const bool.fromEnvironment('GC_WEAR') &&
      appFlavor != 'wear' &&
      !MediaQuery.highContrastOf(context) &&
      !GlassStyle.of(context).solid &&
      !_Layer.of(context);

  @override
  Widget build(BuildContext context) {
    final g = GlassThemeExtension.of(context);
    final style = GlassStyle.of(context);
    final nested = _Layer.of(context);
    final apply = blur && (panel || floating || style.look != GlassLook.panels) && canBlur(context);
    final corners = shape ?? BorderRadius.circular(radius);
    final fill = switch (true) {
      // Суцільна поверхня: стан (вибрано, натиснуто) усе одно видно.
      _ when !apply && !nested => switch (true) {
        _ when pressed => Color.alphaBlend(g.nestedPressed, g.solidFallback),
        _ when active => Color.alphaBlend(g.active, g.solidFallback),
        _ when secondary || focused => Color.alphaBlend(g.nestedFill, g.solidFallback),
        _ => g.solidFallback,
      },
      _ when floating && !nested => g.popup,
      _ when pressed => g.nestedPressed,
      _ when active => g.active,
      _ when focused => g.nestedHover,
      _ when nested || secondary => g.nestedFill,
      _ => g.surface,
    };
    final material = Material(type: MaterialType.transparency, child: child);
    // Поява картки: шар прозорості над склом відрізав би розмиття від фону, тож скло
    // стоїть одразу, а проявляється лише вміст.
    final appear = apply ? ArcticCascade.claim(context) : null;
    final shown = appear == null ? material : FadeTransition(opacity: appear, child: material);
    final layer = nested ? shown : _Layer(child: shown);
    final light = Theme.of(context).brightness == Brightness.light;
    final volume = apply && style.look != GlassLook.flat;
    final edge = volume && corners != BorderRadius.zero;
    Widget content = Container(
      padding: padding,
      decoration: BoxDecoration(
        // Світло падає згори: верх ледь світліший за низ.
        gradient: volume
            ? LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Color.alphaBlend(Color.fromRGBO(255, 255, 255, light ? .14 : .06), fill),
                  fill,
                ],
              )
            : null,
        color: volume ? null : fill,
      ),
      child: layer,
    );
    if (edge) content = CustomPaint(foregroundPainter: _RimPainter(corners, light), child: content);
    if (apply) {
      final filter = _filter(style.sigma(floating ? FrostedGlassTheme.sigmaPopup : FrostedGlassTheme.sigmaMedium), light);
      content = grouped && !floating ? BackdropFilter.grouped(filter: filter, child: content) : BackdropFilter(filter: filter, child: content);
    }
    content = ClipRRect(borderRadius: corners, child: content);
    if (edge) content = CustomPaint(painter: _LiftPainter(corners, light), child: content);
    return apply ? RepaintBoundary(child: content) : content;
  }
}

/// Розмиття фото під підписом. Суцільне скло його не має.
class SoftBlur extends StatelessWidget {
  const SoftBlur({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final style = GlassStyle.of(context);
    return style.solid ? child : BackdropFilter(filter: FlatFrostedGlass._blur(style.sigma(FrostedGlassTheme.sigmaMedium)), child: child);
  }
}

/// Тонка світлова грань: яскравіша згори ліворуч, майже зникає посередині.
class _RimPainter extends CustomPainter {
  const _RimPainter(this.corners, this.light);
  final BorderRadius corners;
  final bool light;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    canvas.drawRRect(
      corners.toRRect(rect).deflate(.5),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          stops: const [0, .35, .7, 1],
          colors: light ? FrostedGlassTheme.rimLight : FrostedGlassTheme.rimDark,
        ).createShader(rect),
    );
  }

  @override
  bool shouldRepaint(_RimPainter old) => old.corners != corners || old.light != light;
}

/// М'яка тінь лише навколо скла: крізь саме скло вона не просвічує.
class _LiftPainter extends CustomPainter {
  const _LiftPainter(this.corners, this.light);
  final BorderRadius corners;
  final bool light;

  @override
  void paint(Canvas canvas, Size size) {
    final body = corners.toRRect(Offset.zero & size);
    canvas
      ..save()
      ..clipPath(Path()
        ..fillType = PathFillType.evenOdd
        ..addRect((Offset.zero & size).inflate(28))
        ..addRRect(body))
      ..drawRRect(
        body.shift(const Offset(0, 5)),
        Paint()
          ..color = Color.fromRGBO(10, 16, 34, light ? .13 : .26)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8),
      )
      ..restore();
  }

  @override
  bool shouldRepaint(_LiftPainter old) => old.corners != corners || old.light != light;
}

class GlassTextField extends StatefulWidget {
  const GlassTextField({required this.child, this.radius = 16, super.key});
  final Widget child;
  final double radius;
  @override
  State<GlassTextField> createState() => _GlassTextFieldState();
}

class _GlassTextFieldState extends SafeState<GlassTextField> {
  bool focused = false;
  @override
  Widget build(BuildContext context) {
    return Focus(
      canRequestFocus: false,
      onFocusChange: (v) => setState(() => focused = v),
      child: FlatGlass(
        radius: widget.radius,
        secondary: true,
        focused: focused,
        child: widget.child,
      ),
    );
  }
}

class GlassToast extends StatelessWidget {
  const GlassToast({required this.child, super.key});
  final Widget child;
  @override
  Widget build(BuildContext context) =>
      FlatGlass(radius: 999, floating: true, child: child);
}

class GlassDialog extends StatelessWidget {
  const GlassDialog({required this.child, super.key});
  final Widget child;
  @override
  // Картка входу — те саме безбарвне скло Medium: колір дає фон під нею.
  Widget build(BuildContext context) => FlatGlass(
    radius: 26,
    floating: true,
    padding: const EdgeInsets.all(24),
    child: child,
  );
}

/// One clipped blur behind the whole list, including the gaps between rows.
List<PopupMenuEntry<T>> glassMenu<T>(List<PopupMenuEntry<T>> items) =>
    items.isEmpty ? [] : [_GlassMenuEntry<T>(items)];

class _GlassMenuEntry<T> extends PopupMenuEntry<T> {
  const _GlassMenuEntry(this.items);
  final List<PopupMenuEntry<T>> items;

  @override
  double get height =>
      items.fold<double>(12, (total, entry) => total + entry.height);

  @override
  bool represents(T? value) => items.any((entry) => entry.represents(value));

  @override
  State<_GlassMenuEntry<T>> createState() => _GlassMenuState<T>();
}

class _GlassMenuState<T> extends SafeState<_GlassMenuEntry<T>> {
  @override
  Widget build(BuildContext context) => GlassSurface(
    floating: true,
    radius: 20,
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: widget.items,
    ),
  );
}

/// Retain Material's keyboard, semantics and pointer handling.
class GlassButtonLayer extends StatefulWidget {
  const GlassButtonLayer({
    required this.pressed,
    required this.active,
    required this.focused,
    required this.child,
    super.key,
  });
  final bool pressed, active, focused;
  final Widget child;

  @override
  State<GlassButtonLayer> createState() => _GlassButtonLayerState();
}

class _GlassButtonLayerState extends SafeState<GlassButtonLayer> {
  @override
  void didUpdateWidget(GlassButtonLayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!oldWidget.pressed && widget.pressed) HapticFeedback.selectionClick();
  }

  @override
  Widget build(BuildContext context) => AnimatedScale(
    scale: widget.pressed && !MediaQuery.disableAnimationsOf(context) ? .97 : 1,
    duration: const Duration(milliseconds: 120),
    child: FlatFrostedGlass(
      radius: 999,
      secondary: true,
      active: widget.active,
      pressed: widget.pressed,
      focused: widget.focused,
      child: widget.child,
    ),
  );
}
