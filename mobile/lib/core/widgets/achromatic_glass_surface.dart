import '../../ui/flat_glass.dart';

import 'package:flutter/material.dart';

import '../theme/glass_theme.dart';
import '../theme/motion_tokens.dart';

enum GlassTier { bento, optical, nested, recessed }

/// Adapter for legacy tier names. Only nested controls reuse the parent blur.
class AchromaticGlassSurface extends StatefulWidget {
  const AchromaticGlassSurface({
    super.key,
    required this.child,
    this.tier = GlassTier.bento,
    this.radius,
    this.padding,
    this.onTap,
    this.semanticLabel,
  });

  final Widget child;
  final GlassTier tier;
  final double? radius;
  final EdgeInsetsGeometry? padding;
  final VoidCallback? onTap;
  final String? semanticLabel;

  @override
  State<AchromaticGlassSurface> createState() => _AchromaticGlassSurfaceState();
}

class _AchromaticGlassSurfaceState extends State<AchromaticGlassSurface> {
  bool _pressed = false;

  double get _radius =>
      widget.radius ??
      switch (widget.tier) {
        GlassTier.optical => GlassThemeExtension.radiusPanel,
        GlassTier.bento => GlassThemeExtension.radiusCard,
        _ => GlassThemeExtension.radiusControl,
      };

  void _press(bool v) {
    if (widget.onTap == null || _pressed == v) return;
    setState(() => _pressed = v);
  }

  @override
  Widget build(BuildContext context) {
    final body = FlatGlass(
      grouped: widget.tier == GlassTier.bento,
      floating: widget.tier == GlassTier.optical,
      secondary: widget.tier == GlassTier.nested || widget.tier == GlassTier.recessed,
      pressed: _pressed, radius: _radius, padding: widget.padding, child: widget.child,
    );

    if (widget.onTap == null) {
      return widget.semanticLabel == null ? body : Semantics(label: widget.semanticLabel, container: true, child: body);
    }

    return Semantics(
      button: true,
      label: widget.semanticLabel,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => _press(true),
        onTapUp: (_) => _press(false),
        onTapCancel: () => _press(false),
        onTap: () {
          Haptics.select();
          widget.onTap!();
        },
        child: AnimatedScale(
          scale: _pressed ? 0.97 : 1,
          duration: context.motion(MotionDurations.micro),
          curve: MotionCurves.easeOutCubic,
          child: body,
        ),
      ),
    );
  }
}

