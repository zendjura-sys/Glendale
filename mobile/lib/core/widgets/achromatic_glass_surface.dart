import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../theme/glass_theme.dart';
import '../theme/motion_tokens.dart';

/// Рівні скла зі спеки: bento — картки стрічки (без розмиття, щоб не гальмувати
/// скрол), optical — плаваючі шари (док, листи, меню) з розмиттям, nested — контроли
/// всередині скла, recessed — «вдавлені» поля вводу.
enum GlassTier { bento, optical, nested, recessed }

/// Ахроматична скляна поверхня — одна на весь застосунок (Фаза 1 обох спек).
/// BackdropFilter — лише для [GlassTier.optical]; висока контрастність → суцільна заливка.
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

    final Decoration fill = switch (widget.tier) {
      _ when solid => BoxDecoration(color: g.solidFallback, borderRadius: r, border: Border.all(color: g.focus)),
      GlassTier.optical => BoxDecoration(
          borderRadius: r,
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color.alphaBlend(g.opticalVeil, g.opticalFillStart), g.opticalFillEnd],
          ),
          boxShadow: [BoxShadow(color: g.outerHairline, spreadRadius: 1), ...g.shadows],
        ),
      GlassTier.bento => BoxDecoration(color: g.bentoFill, borderRadius: r, boxShadow: [BoxShadow(color: g.outerHairline, spreadRadius: 1)]),
      GlassTier.nested => BoxDecoration(color: _pressed ? g.nestedPressed : g.nestedFill, borderRadius: r),
      GlassTier.recessed => BoxDecoration(color: g.recessed, borderRadius: r),
    };

    Widget body = DecoratedBox(
      decoration: fill,
      child: CustomPaint(
        foregroundPainter: solid || widget.tier == GlassTier.recessed ? null : SpecularRimPainter(radius: _radius, glass: g),
        child: Padding(padding: widget.padding ?? EdgeInsets.zero, child: widget.child),
      ),
    );

    if (widget.tier == GlassTier.optical && !solid) {
      body = ClipRRect(
        borderRadius: r,
        child: BackdropFilter(filter: ui.ImageFilter.blur(sigmaX: g.blurOptical / 2, sigmaY: g.blurOptical / 2), child: body),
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

/// Дзеркальний обідок: зверху світліше, донизу згасає — без кольору, лише білий з альфою.
class SpecularRimPainter extends CustomPainter {
  SpecularRimPainter({required this.radius, required this.glass});

  final double radius;
  final GlassThemeExtension glass;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final rrect = RRect.fromRectAndRadius(rect.deflate(0.5), Radius.circular(radius));
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1
      ..shader = LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [glass.rimHighlight, glass.rimMid, glass.rimShadow],
        stops: const [0, 0.45, 1],
      ).createShader(rect);
    canvas.drawRRect(rrect, paint);
  }

  @override
  bool shouldRepaint(SpecularRimPainter old) => old.radius != radius || old.glass != glass;
}
