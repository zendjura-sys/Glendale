import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../theme/glass_theme.dart';
import '../theme/motion_tokens.dart';

/// Рівні скла зі спеки: bento — картки стрічки (без розмиття, щоб не гальмувати
/// скрол), optical — плаваючі шари (док, листи, меню) з розмиттям, nested — контроли
/// всередині скла, recessed — «вдавлені» поля вводу.
enum GlassTier { bento, optical, nested, recessed }

/// Ахроматична скляна поверхня — одна на весь застосунок (Фаза 1 обох спек).
/// Пласке матове скло (вказівка власника): супереліптичні кути, заливка й BackdropFilter.grouped
/// (sigma 16) для [GlassTier.optical]; без кромок, hairline, об'єму й тіней.
/// Висока контрастність → суцільна заливка.
/// [onTap] вмикає пружинне натискання з тактильним відгуком.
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
    final g = GlassThemeExtension.of(context);
    final solid = context.highContrast;
    final r = BorderRadius.circular(_radius);
    final shape = RoundedSuperellipseBorder(borderRadius: r);

    final Color fillColor = switch (widget.tier) {
      _ when solid => g.solidFallback,
      GlassTier.optical => Color.alphaBlend(g.opticalVeil, g.opticalFillStart),
      GlassTier.bento => g.bentoFill,
      GlassTier.nested => _pressed ? g.nestedPressed : g.nestedFill,
      GlassTier.recessed => g.recessed,
    };

    Widget body = DecoratedBox(
      decoration: ShapeDecoration(color: fillColor, shape: shape),
      child: Padding(padding: widget.padding ?? EdgeInsets.zero, child: widget.child),
    );

    if (widget.tier == GlassTier.optical && !solid) {
      body = ClipRSuperellipse(
        borderRadius: r,
        child: BackdropFilter.grouped(filter: ui.ImageFilter.blur(sigmaX: GlassThemeExtension.sigmaMedium, sigmaY: GlassThemeExtension.sigmaMedium), child: body),
      );
    }

    body = RepaintBoundary(child: body);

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

