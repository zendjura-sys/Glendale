import 'package:flutter/material.dart';

/// Android Liquid Glass Medium. The veil is composited over the base once.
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
  });

  Color get surface => Color.alphaBlend(opticalVeil, bentoFill);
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

  /// Розмиття Medium (як Liquid Glass Medium): фон під склом — м'які плями без деталей.
  static const sigmaMedium = 24.0;

  /// Тонка світла грань по краю скла (без кольору).
  Color get rim => textPrimary.computeLuminance() > 0.5 ? const Color.fromRGBO(255, 255, 255, 0.10) : const Color.fromRGBO(255, 255, 255, 0.60);

  /// Радіуси: панель / картка / контрол. Вкладений = зовнішній − відступ.
  static const radiusPanel = 28.0;
  static const radiusCard = 20.0;
  static const radiusControl = 14.0;

  static double innerRadius(double outer, double padding) => (outer - padding).clamp(4.0, outer);

  static const dark = GlassThemeExtension(
    // Безбарвне скло: нейтральна напівпрозора заливка, колір блоку дає лише фон під ним.
    bentoFill: Color.fromRGBO(0, 0, 0, 0.36),
    opticalFillStart: Color.fromRGBO(0, 0, 0, 0.36),
    opticalFillEnd: Color.fromRGBO(0, 0, 0, 0.36),
    opticalVeil: Color.fromRGBO(255, 255, 255, 0.04),
    nestedFill: Color.fromRGBO(255, 255, 255, 0.08),
    nestedHover: Color.fromRGBO(255, 255, 255, 0.13),
    nestedPressed: Color.fromRGBO(255, 255, 255, 0.05),
    recessed: Color.fromRGBO(0, 0, 0, 0.28),
    blurBento: sigmaMedium,
    blurOptical: sigmaMedium,
    textPrimary: Color(0xFFF5F6F8),
    textSecondary: Color.fromRGBO(245, 246, 248, 0.62),
    focus: Color.fromRGBO(255, 255, 255, 0.70),
    solidFallback: Color.fromRGBO(22, 24, 28, 0.94),
  );

  static const light = GlassThemeExtension(
    bentoFill: Color.fromRGBO(255, 255, 255, 0.48),
    opticalFillStart: Color.fromRGBO(255, 255, 255, 0.48),
    opticalFillEnd: Color.fromRGBO(255, 255, 255, 0.48),
    opticalVeil: Color.fromRGBO(255, 255, 255, 0),
    nestedFill: Color.fromRGBO(255, 255, 255, 0.62),
    nestedHover: Color.fromRGBO(255, 255, 255, 0.78),
    nestedPressed: Color.fromRGBO(255, 255, 255, 0.44),
    recessed: Color.fromRGBO(0, 0, 0, 0.045),
    blurBento: sigmaMedium,
    blurOptical: sigmaMedium,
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
      blurBento: blurBento + (other.blurBento - blurBento) * t,
      blurOptical: blurOptical + (other.blurOptical - blurOptical) * t,
      textPrimary: c(textPrimary, other.textPrimary),
      textSecondary: c(textSecondary, other.textSecondary),
      focus: c(focus, other.focus),
      solidFallback: c(solidFallback, other.solidFallback),
    );
  }
}
