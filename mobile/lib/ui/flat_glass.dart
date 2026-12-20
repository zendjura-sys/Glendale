import 'dart:ui' show ImageFilter, TileMode;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show HapticFeedback, appFlavor;

import '../core/theme/glass_theme.dart';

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
  const _Layer({required super.child});
  @override
  bool updateShouldNotify(_Layer oldWidget) => false;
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
    this.clipper,
    super.key,
  });
  final Widget child;
  final double radius;
  final BorderRadius? shape;
  final EdgeInsetsGeometry? padding;
  final bool active, pressed, secondary, blur, grouped, focused, floating;
  final CustomClipper<Path>? clipper;
  static ImageFilter _blur(double sigma) =>
      ImageFilter.blur(sigmaX: sigma, sigmaY: sigma, tileMode: TileMode.clamp);
  static final filter = _blur(FrostedGlassTheme.sigmaMedium);
  static final popupFilter = _blur(FrostedGlassTheme.sigmaPopup);
  static bool canBlur(BuildContext context) =>
      !const bool.fromEnvironment('GC_WEAR') &&
      appFlavor != 'wear' &&
      !MediaQuery.highContrastOf(context) &&
      context.dependOnInheritedWidgetOfExactType<_Layer>() == null;

  @override
  Widget build(BuildContext context) {
    final g = GlassThemeExtension.of(context);
    final nested = context.dependOnInheritedWidgetOfExactType<_Layer>() != null;
    final apply = blur && canBlur(context);
    final corners = shape ?? BorderRadius.circular(radius);
    final fill = switch (true) {
      _ when !apply && !nested => g.solidFallback,
      _ when floating && !nested => g.popup,
      _ when pressed => g.nestedPressed,
      _ when active => g.active,
      _ when focused => g.nestedHover,
      _ when nested || secondary => g.nestedFill,
      _ => g.surface,
    };
    final material = Material(type: MaterialType.transparency, child: child);
    final layer = nested ? material : _Layer(child: material);
    Widget content = Container(
      padding: padding,
      color: fill,
      child: clipper == null ? layer : null,
    );
    if (apply) {
      content = grouped && !floating
          ? BackdropFilter.grouped(filter: filter, child: content)
          : BackdropFilter(
              filter: floating ? popupFilter : filter,
              child: content,
            );
    }
    content = clipper == null
        ? ClipRRect(borderRadius: corners, child: content)
        : ClipPath(clipper: clipper, child: content);
    if (apply) content = RepaintBoundary(child: content);
    return clipper == null
        ? content
        : Stack(
            children: [
              Positioned.fill(child: content),
              layer,
            ],
          );
  }
}

class GlassTextField extends StatefulWidget {
  const GlassTextField({required this.child, this.radius = 16, super.key});
  final Widget child;
  final double radius;
  @override
  State<GlassTextField> createState() => _GlassTextFieldState();
}

class _GlassTextFieldState extends State<GlassTextField> {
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
      items.fold<double>(16, (total, entry) => total + entry.height);

  @override
  bool represents(T? value) => items.any((entry) => entry.represents(value));

  @override
  State<_GlassMenuEntry<T>> createState() => _GlassMenuState<T>();
}

class _GlassMenuState<T> extends State<_GlassMenuEntry<T>> {
  @override
  Widget build(BuildContext context) => GlassSurface(
    floating: true,
    radius: 18,
    padding: const EdgeInsets.symmetric(vertical: 8),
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

class _GlassButtonLayerState extends State<GlassButtonLayer> {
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
