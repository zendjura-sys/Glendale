import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show appFlavor;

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
              ? const [Color(0xff37393e), Color(0xff191a1c), Color(0xff252629), Color(0xff101113)]
              : const [Color(0xffdbdcde), Color(0xffeeeeef), Color(0xffd9dade), Color(0xffe2e3e5)],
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

typedef FlatGlass = GlassSurface;

/// Only non-overlapping siblings share a backdrop key. Overlays sample independently.
class GlassSurface extends StatelessWidget {
  const GlassSurface({
    required this.child,
    this.radius = 24,
    this.shape,
    this.padding,
    this.pressed = false,
    this.secondary = false,
    this.blur = true,
    this.focused = false,
    this.grouped = false,
    this.clipper,
    super.key,
  });
  final Widget child;
  final double radius;
  final BorderRadius? shape;
  final EdgeInsetsGeometry? padding;
  final bool pressed, secondary, blur, grouped, focused;
  final CustomClipper<Path>? clipper;
  static final filter = ImageFilter.blur(sigmaX: GlassThemeExtension.sigmaMedium, sigmaY: GlassThemeExtension.sigmaMedium);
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
    final Color fill;
    if (!apply && !nested) {
      fill = g.solidFallback;
    } else if (nested || secondary) {
      fill = pressed ? g.nestedPressed : (focused ? g.nestedHover : g.nestedFill);
    } else {
      fill = pressed || focused ? Color.alphaBlend(g.nestedHover, g.surface) : g.surface;
    }
    final material = Material(type: MaterialType.transparency, child: child);
    final layer = nested ? material : _Layer(child: material);
    Widget content = Container(padding: padding, color: fill, child: clipper == null ? layer : null);
    if (apply) {
      content = grouped ? BackdropFilter.grouped(filter: filter, child: content) : BackdropFilter(filter: filter, child: content);
    }
    content = clipper == null ? ClipRRect(borderRadius: corners, child: content) : ClipPath(clipper: clipper, child: content);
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
      child: FlatGlass(radius: widget.radius, focused: focused, child: widget.child),
    );
  }
}

class GlassToast extends StatelessWidget {
  const GlassToast({required this.child, super.key});
  final Widget child;
  @override
  Widget build(BuildContext context) => FlatGlass(radius: 22, child: child);
}

class GlassDialog extends StatelessWidget {
  const GlassDialog({required this.child, super.key});
  final Widget child;
  @override
  Widget build(BuildContext context) => FlatGlass(radius: 28, padding: const EdgeInsets.all(24), child: child);
}
