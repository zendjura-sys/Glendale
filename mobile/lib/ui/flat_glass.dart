import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show appFlavor;

class AmbientBackdrop extends StatelessWidget {
  const AmbientBackdrop({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return DecoratedBox(
      decoration: BoxDecoration(gradient: LinearGradient(
        begin: Alignment.topLeft, end: Alignment.bottomRight,
        colors: dark
            ? const [Color(0xff34466b), Color(0xff191d36), Color(0xff423452), Color(0xff112335)]
            : const [Color(0xffc2d9ed), Color(0xffe6e9f3), Color(0xffd9d1eb), Color(0xffbddce2)],
      )),
      child: child,
    );
  }
}

class _Layer extends InheritedWidget {
  const _Layer({required super.child});
  @override
  bool updateShouldNotify(_Layer oldWidget) => false;
}

/// Medium. Only the outermost glass surface samples the backdrop.
class FlatGlass extends StatelessWidget {
  const FlatGlass({required this.child, this.radius = 24, this.shape, this.padding,
    this.pressed = false, this.secondary = false, this.blur = true, this.opacity,
    this.grouped = false, this.clipper, super.key});
  final Widget child;
  final double radius;
  final BorderRadius? shape;
  final EdgeInsetsGeometry? padding;
  final bool pressed, secondary, blur, grouped;
  final double? opacity;
  final CustomClipper<Path>? clipper;
  static final filter = ImageFilter.blur(sigmaX: 20, sigmaY: 20);
  static bool canBlur(BuildContext context) =>
      !const bool.fromEnvironment('GC_WEAR') && appFlavor != 'wear' &&
      !MediaQuery.highContrastOf(context) && context.dependOnInheritedWidgetOfExactType<_Layer>() == null;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final inner = secondary || context.dependOnInheritedWidgetOfExactType<_Layer>() != null;
    final alpha = opacity ?? (pressed ? (dark ? .18 : .65) : inner ? (dark ? .08 : .35) : (dark ? .12 : .50));
    final apply = blur && canBlur(context);
    final material = Material(type: MaterialType.transparency, child: child);
    final layer = apply ? _Layer(child: material) : material;
    Widget content = AnimatedContainer(
      duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 140),
      padding: padding,
      color: MediaQuery.highContrastOf(context) ? (dark ? Colors.black : Colors.white) : Colors.white.withValues(alpha: alpha),
      child: clipper == null ? layer : null,
    );
    if (apply) {
      content = grouped ? BackdropFilter.grouped(filter: filter, child: content) : BackdropFilter(filter: filter, child: content);
    }
    content = clipper == null
        ? ClipRRect(borderRadius: shape ?? BorderRadius.circular(radius), child: content)
        : ClipPath(clipper: clipper, child: content);
    if (apply) content = RepaintBoundary(child: content);
    // A badge belongs in the cutout. Clip only the material behind the row.
    return clipper == null ? content : Stack(children: [
      Positioned.fill(child: content), layer,
    ]);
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
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Focus(
      canRequestFocus: false,
      onFocusChange: (v) => setState(() => focused = v),
      child: FlatGlass(radius: widget.radius, opacity: dark ? (focused ? .16 : .08) : (focused ? .70 : .45), child: widget.child),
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
