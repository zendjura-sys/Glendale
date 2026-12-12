import 'package:flutter/material.dart';

/// Ахроматичне скло — docs/ACHROMATIC_GLASS_DESIGN_SPEC.md (Фаза 1).
/// Нуль колірного відтінку у склі: лише білий/чорний з прозорістю. Акцент індиго
/// лишається тільки на суцільних головних кнопках і активних станах.
/// Значення збігаються з `resources/css/foundation.css`.
@immutable
class GlassThemeExtension extends ThemeExtension<GlassThemeExtension> {
  const GlassThemeExtension({
    required this.bentoFill,
    required this.opticalFillStart,
    required this.opticalFillEnd,
    required this.opticalVeil,
    required this.nestedFill,
    required this.nestedHover,
    required this.nestedPressed,
    required this.recessed,
    required this.rimHighlight,
    required this.rimMid,
    required this.rimShadow,
    required this.outerHairline,
    required this.shadows,
    required this.blurBento,
    required this.blurOptical,
    required this.textPrimary,
    required this.textSecondary,
    required this.focus,
    required this.solidFallback,
  });

  final Color bentoFill;
  final Color opticalFillStart;
  final Color opticalFillEnd;
  final Color opticalVeil;
  final Color nestedFill;
  final Color nestedHover;
  final Color nestedPressed;
  final Color recessed;
  final Color rimHighlight;
  final Color rimMid;
  final Color rimShadow;
  final Color outerHairline;
  final List<BoxShadow> shadows;
  final double blurBento;
  final double blurOptical;
  final Color textPrimary;
  final Color textSecondary;
  final Color focus;
  final Color solidFallback;

  /// Радіуси: панель / картка / контрол. Вкладений = зовнішній − відступ.
  static const radiusPanel = 28.0;
  static const radiusCard = 20.0;
  static const radiusControl = 14.0;

  static double innerRadius(double outer, double padding) => (outer - padding).clamp(4.0, outer);

  static const dark = GlassThemeExtension(
    bentoFill: Color.fromRGBO(24, 26, 30, 0.72),
    opticalFillStart: Color.fromRGBO(30, 32, 38, 0.56),
    opticalFillEnd: Color.fromRGBO(26, 28, 34, 0.48),
    opticalVeil: Color.fromRGBO(255, 255, 255, 0.04),
    nestedFill: Color.fromRGBO(255, 255, 255, 0.08),
    nestedHover: Color.fromRGBO(255, 255, 255, 0.13),
    nestedPressed: Color.fromRGBO(255, 255, 255, 0.05),
    recessed: Color.fromRGBO(0, 0, 0, 0.28),
    rimHighlight: Color.fromRGBO(255, 255, 255, 0.26),
    rimMid: Color.fromRGBO(255, 255, 255, 0.08),
    rimShadow: Color.fromRGBO(255, 255, 255, 0.03),
    outerHairline: Color.fromRGBO(0, 0, 0, 0.40),
    shadows: [
      BoxShadow(color: Color.fromRGBO(0, 0, 0, 0.55), offset: Offset(0, 16), blurRadius: 40, spreadRadius: -10),
      BoxShadow(color: Color.fromRGBO(0, 0, 0, 0.35), offset: Offset(0, 2), blurRadius: 10),
    ],
    blurBento: 16,
    blurOptical: 28,
    textPrimary: Color(0xFFF5F6F8),
    textSecondary: Color.fromRGBO(245, 246, 248, 0.62),
    focus: Color.fromRGBO(255, 255, 255, 0.70),
    solidFallback: Color.fromRGBO(22, 24, 28, 0.94),
  );

  static const light = GlassThemeExtension(
    bentoFill: Color.fromRGBO(255, 255, 255, 0.68),
    opticalFillStart: Color.fromRGBO(255, 255, 255, 0.56),
    opticalFillEnd: Color.fromRGBO(255, 255, 255, 0.44),
    opticalVeil: Color.fromRGBO(255, 255, 255, 0),
    nestedFill: Color.fromRGBO(255, 255, 255, 0.58),
    nestedHover: Color.fromRGBO(255, 255, 255, 0.78),
    nestedPressed: Color.fromRGBO(255, 255, 255, 0.42),
    recessed: Color.fromRGBO(0, 0, 0, 0.045),
    rimHighlight: Color.fromRGBO(255, 255, 255, 0.92),
    rimMid: Color.fromRGBO(255, 255, 255, 0.35),
    rimShadow: Color.fromRGBO(255, 255, 255, 0.12),
    outerHairline: Color.fromRGBO(15, 17, 21, 0.08),
    shadows: [
      BoxShadow(color: Color.fromRGBO(0, 0, 0, 0.10), offset: Offset(0, 12), blurRadius: 36, spreadRadius: -8),
      BoxShadow(color: Color.fromRGBO(0, 0, 0, 0.04), offset: Offset(0, 2), blurRadius: 8),
    ],
    blurBento: 14,
    blurOptical: 26,
    textPrimary: Color(0xFF0F1115),
    textSecondary: Color.fromRGBO(15, 17, 21, 0.62),
    focus: Color.fromRGBO(15, 17, 21, 0.60),
    solidFallback: Color.fromRGBO(250, 250, 251, 0.94),
  );

  static GlassThemeExtension of(BuildContext context) =>
      Theme.of(context).extension<GlassThemeExtension>() ?? (Theme.of(context).brightness == Brightness.light ? light : dark);

  @override
  GlassThemeExtension copyWith({Color? bentoFill, Color? solidFallback}) => GlassThemeExtension(
        bentoFill: bentoFill ?? this.bentoFill,
        opticalFillStart: opticalFillStart,
        opticalFillEnd: opticalFillEnd,
        opticalVeil: opticalVeil,
        nestedFill: nestedFill,
        nestedHover: nestedHover,
        nestedPressed: nestedPressed,
        recessed: recessed,
        rimHighlight: rimHighlight,
        rimMid: rimMid,
        rimShadow: rimShadow,
        outerHairline: outerHairline,
        shadows: shadows,
        blurBento: blurBento,
        blurOptical: blurOptical,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        focus: focus,
        solidFallback: solidFallback ?? this.solidFallback,
      );

  @override
  GlassThemeExtension lerp(GlassThemeExtension? other, double t) {
    if (other == null) return this;
    Color c(Color a, Color b) => Color.lerp(a, b, t)!;
    return GlassThemeExtension(
      bentoFill: c(bentoFill, other.bentoFill),
      opticalFillStart: c(opticalFillStart, other.opticalFillStart),
      opticalFillEnd: c(opticalFillEnd, other.opticalFillEnd),
      opticalVeil: c(opticalVeil, other.opticalVeil),
      nestedFill: c(nestedFill, other.nestedFill),
      nestedHover: c(nestedHover, other.nestedHover),
      nestedPressed: c(nestedPressed, other.nestedPressed),
      recessed: c(recessed, other.recessed),
      rimHighlight: c(rimHighlight, other.rimHighlight),
      rimMid: c(rimMid, other.rimMid),
      rimShadow: c(rimShadow, other.rimShadow),
      outerHairline: c(outerHairline, other.outerHairline),
      shadows: BoxShadow.lerpList(shadows, other.shadows, t) ?? other.shadows,
      blurBento: blurBento + (other.blurBento - blurBento) * t,
      blurOptical: blurOptical + (other.blurOptical - blurOptical) * t,
      textPrimary: c(textPrimary, other.textPrimary),
      textSecondary: c(textSecondary, other.textSecondary),
      focus: c(focus, other.focus),
      solidFallback: c(solidFallback, other.solidFallback),
    );
  }
}
