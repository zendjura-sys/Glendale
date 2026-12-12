import 'package:flutter/material.dart';

/// Ахроматичне скло — docs/ACHROMATIC_GLASS_DESIGN_SPEC.md, пресет «Liquid Glass — Medium».
/// Вигляд плаский (вказівка власника): без тіней, кромок, hairline й об'єму —
/// лише заливка й розмиття (rim*/hairline/innerVolume лишаються токенами, але не малюються).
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
    required this.blurBento,
    required this.blurOptical,
    required this.textPrimary,
    required this.textSecondary,
    required this.focus,
    required this.solidFallback,
    required this.rimStart,
    required this.rimMid,
    required this.rimEnd,
    required this.outerHairline,
    required this.innerVolume,
  });

  final Color bentoFill;
  final Color opticalFillStart;
  final Color opticalFillEnd;
  final Color opticalVeil;
  final Color nestedFill;
  final Color nestedHover;
  final Color nestedPressed;
  final Color recessed;
  final double blurBento;
  final double blurOptical;
  final Color textPrimary;
  final Color textSecondary;
  final Color focus;
  final Color solidFallback;

  /// Подвійна діагональна кромка 135°: блік угорі-ліворуч → майже нуль → вторинний відблиск унизу-праворуч.
  final Color rimStart;
  final Color rimMid;
  final Color rimEnd;

  /// Зовнішня мікро-грань (лише світла тема; у темній — прозора).
  final Color outerHairline;

  /// Внутрішній об'єм лінзи (inset 0 0 14px).
  final Color innerVolume;

  /// Розмиття Medium: CSS blur(20px) ≈ sigma 16 в Impeller.
  static const sigmaMedium = 16.0;

  /// Радіуси: панель / картка / контрол. Вкладений = зовнішній − відступ.
  static const radiusPanel = 28.0;
  static const radiusCard = 20.0;
  static const radiusControl = 14.0;

  static double innerRadius(double outer, double padding) => (outer - padding).clamp(4.0, outer);

  static const dark = GlassThemeExtension(
    bentoFill: Color.fromRGBO(28, 30, 34, 0.68),
    opticalFillStart: Color.fromRGBO(34, 36, 40, 0.50),
    opticalFillEnd: Color.fromRGBO(34, 36, 40, 0.50),
    opticalVeil: Color.fromRGBO(255, 255, 255, 0.04),
    nestedFill: Color.fromRGBO(255, 255, 255, 0.08),
    nestedHover: Color.fromRGBO(255, 255, 255, 0.13),
    nestedPressed: Color.fromRGBO(255, 255, 255, 0.05),
    recessed: Color.fromRGBO(0, 0, 0, 0.28),
    blurBento: 20,
    blurOptical: 20,
    textPrimary: Color(0xFFF5F6F8),
    textSecondary: Color.fromRGBO(245, 246, 248, 0.62),
    focus: Color.fromRGBO(255, 255, 255, 0.70),
    solidFallback: Color.fromRGBO(22, 24, 28, 0.94),
    rimStart: Color.fromRGBO(255, 255, 255, 0.30),
    rimMid: Color.fromRGBO(255, 255, 255, 0.04),
    rimEnd: Color.fromRGBO(255, 255, 255, 0.16),
    outerHairline: Color.fromRGBO(255, 255, 255, 0),
    innerVolume: Color.fromRGBO(255, 255, 255, 0.05),
  );

  static const light = GlassThemeExtension(
    bentoFill: Color.fromRGBO(255, 255, 255, 0.64),
    opticalFillStart: Color.fromRGBO(255, 255, 255, 0.48),
    opticalFillEnd: Color.fromRGBO(255, 255, 255, 0.48),
    opticalVeil: Color.fromRGBO(255, 255, 255, 0),
    nestedFill: Color.fromRGBO(255, 255, 255, 0.58),
    nestedHover: Color.fromRGBO(255, 255, 255, 0.78),
    nestedPressed: Color.fromRGBO(255, 255, 255, 0.42),
    recessed: Color.fromRGBO(0, 0, 0, 0.045),
    blurBento: 20,
    blurOptical: 20,
    textPrimary: Color(0xFF0F1115),
    textSecondary: Color.fromRGBO(15, 17, 21, 0.62),
    focus: Color.fromRGBO(15, 17, 21, 0.60),
    solidFallback: Color.fromRGBO(250, 250, 251, 0.94),
    rimStart: Color.fromRGBO(255, 255, 255, 0.92),
    rimMid: Color.fromRGBO(255, 255, 255, 0.20),
    rimEnd: Color.fromRGBO(255, 255, 255, 0.60),
    outerHairline: Color.fromRGBO(15, 23, 42, 0.07),
    innerVolume: Color.fromRGBO(255, 255, 255, 0.35),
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
        blurBento: blurBento,
        blurOptical: blurOptical,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        focus: focus,
        solidFallback: solidFallback ?? this.solidFallback,
        rimStart: rimStart,
        rimMid: rimMid,
        rimEnd: rimEnd,
        outerHairline: outerHairline,
        innerVolume: innerVolume,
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
      blurBento: blurBento + (other.blurBento - blurBento) * t,
      blurOptical: blurOptical + (other.blurOptical - blurOptical) * t,
      textPrimary: c(textPrimary, other.textPrimary),
      textSecondary: c(textSecondary, other.textSecondary),
      focus: c(focus, other.focus),
      solidFallback: c(solidFallback, other.solidFallback),
      rimStart: c(rimStart, other.rimStart),
      rimMid: c(rimMid, other.rimMid),
      rimEnd: c(rimEnd, other.rimEnd),
      outerHairline: c(outerHairline, other.outerHairline),
      innerVolume: c(innerVolume, other.innerVolume),
    );
  }
}
