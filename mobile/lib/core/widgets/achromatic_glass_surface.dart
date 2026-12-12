import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../theme/glass_theme.dart';
import '../theme/motion_tokens.dart';

/// Рівні скла зі спеки: bento — картки стрічки (без розмиття, щоб не гальмувати
/// скрол), optical — плаваючі шари (док, листи, меню) з розмиттям, nested — контроли
/// всередині скла, recessed — «вдавлені» поля вводу.
enum GlassTier { bento, optical, nested, recessed }

/// Ахроматична скляна поверхня — одна на весь застосунок (Фаза 1 обох спек).
/// Пресет «Liquid Glass — Medium»: супереліптичні кути, BackdropFilter.grouped (sigma 16) для
/// [GlassTier.optical], подвійна діагональна кромка й внутрішній об'єм ([SpecularRimPainter])
/// для bento/optical. Без зовнішніх тіней. Висока контрастність → суцільна заливка.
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
    final lens = widget.tier == GlassTier.optical || widget.tier == GlassTier.bento;

    Widget body = DecoratedBox(
      decoration: ShapeDecoration(color: fillColor, shape: shape),
      child: Padding(padding: widget.padding ?? EdgeInsets.zero, child: widget.child),
    );
    if (lens) body = CustomPaint(foregroundPainter: SpecularRimPainter(glass: g, borderRadius: r), child: body);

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

/// Оптика «Medium»: внутрішній об'єм (inset 0 0 14px), подвійна діагональна кромка 1px під 135°
/// (яскравий блік угорі-ліворуч → майже прозорі боки → м'який відблиск унизу-праворуч) і, у світлій
/// темі, зовнішній hairline. Кути — супереліпс, синхронний із формою поверхні.
class SpecularRimPainter extends CustomPainter {
  const SpecularRimPainter({required this.glass, required this.borderRadius, this.strength = 1});
  final GlassThemeExtension glass;
  final BorderRadius borderRadius;

  /// Множник яскравості кромки (натискання трохи підсвічує).
  final double strength;

  Color _a(Color c) => c.withValues(alpha: (c.a * strength).clamp(0, 1));

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final outer = borderRadius.toRSuperellipse(rect);
    if (glass.innerVolume.a > 0) {
      canvas.save();
      canvas.clipRSuperellipse(outer);
      canvas.drawRSuperellipse(
        outer,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 14
          ..color = glass.innerVolume
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 7),
      );
      canvas.restore();
    }
    canvas.drawRSuperellipse(
      borderRadius.toRSuperellipse(rect.deflate(0.5)),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [_a(glass.rimStart), _a(glass.rimMid), _a(glass.rimEnd)],
          stops: const [0, 0.5, 1],
        ).createShader(rect),
    );
    if (glass.outerHairline.a > 0) {
      canvas.drawRSuperellipse(
        borderRadius.toRSuperellipse(rect.inflate(0.25)),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 0.5
          ..color = glass.outerHairline,
      );
    }
  }

  @override
  bool shouldRepaint(SpecularRimPainter old) => old.glass != glass || old.borderRadius != borderRadius || old.strength != strength;
}
