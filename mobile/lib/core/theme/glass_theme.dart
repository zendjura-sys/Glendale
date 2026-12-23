import 'package:material_ui/material_ui.dart';

typedef GlassThemeExtension = FrostedGlassTheme;

@immutable
class FrostedGlassTheme extends ThemeExtension<FrostedGlassTheme> {
  const FrostedGlassTheme({
    required this.surface,
    required this.nestedFill,
    required this.nestedHover,
    required this.nestedPressed,
    required this.active,
    required this.popupBase,
    required this.popupVeil,
    required this.textPrimary,
    required this.solidFallback,
  });

  final Color surface, nestedFill, nestedHover, nestedPressed, active;
  final Color popupBase, popupVeil, textPrimary, solidFallback;
  Color get popup => Color.alphaBlend(popupVeil, popupBase);

  /// Limit only highlights before the wallpaper scrim so white labels retain AA.
  static const wallpaperPeak = Color(0xFF8E8E8E);
  static const sigmaMedium = 18.0;
  static const sigmaPopup = 20.0;
  static const radiusPanel = 26.0;
  static const radiusCard = 24.0;
  static const radiusControl = 14.0;

  static const dark = FrostedGlassTheme(
    surface: Color.fromRGBO(255, 255, 255, .10),
    nestedFill: Color.fromRGBO(255, 255, 255, .08),
    nestedHover: Color.fromRGBO(255, 255, 255, .13),
    nestedPressed: Color.fromRGBO(255, 255, 255, .05),
    active: Color.fromRGBO(255, 255, 255, .22),
    popupBase: Color.fromRGBO(20, 22, 27, .42),
    popupVeil: Color.fromRGBO(255, 255, 255, .08),
    textPrimary: Color(0xFFF5F6F8),
    solidFallback: Color(0xFF181818),
  );

  static const light = FrostedGlassTheme(
    surface: Color.fromRGBO(255, 255, 255, .52),
    nestedFill: Color.fromRGBO(255, 255, 255, .64),
    nestedHover: Color.fromRGBO(255, 255, 255, .78),
    nestedPressed: Color.fromRGBO(255, 255, 255, .42),
    active: Color.fromRGBO(255, 255, 255, .88),
    popupBase: Color.fromRGBO(255, 255, 255, .62),
    popupVeil: Color.fromRGBO(255, 255, 255, 0),
    textPrimary: Color(0xFF0F1115),
    solidFallback: Color(0xFFFAFAFA),
  );

  static FrostedGlassTheme of(BuildContext context) =>
      Theme.of(context).extension<FrostedGlassTheme>() ??
      (Theme.of(context).brightness == Brightness.light ? light : dark);

  @override
  FrostedGlassTheme copyWith({Color? surface, Color? solidFallback}) =>
      FrostedGlassTheme(
        surface: surface ?? this.surface,
        nestedFill: nestedFill,
        nestedHover: nestedHover,
        nestedPressed: nestedPressed,
        active: active,
        popupBase: popupBase,
        popupVeil: popupVeil,
        textPrimary: textPrimary,
        solidFallback: solidFallback ?? this.solidFallback,
      );

  @override
  FrostedGlassTheme lerp(FrostedGlassTheme? other, double t) {
    if (other == null) return this;
    Color c(Color a, Color b) => Color.lerp(a, b, t)!;
    return FrostedGlassTheme(
      surface: c(surface, other.surface),
      nestedFill: c(nestedFill, other.nestedFill),
      nestedHover: c(nestedHover, other.nestedHover),
      nestedPressed: c(nestedPressed, other.nestedPressed),
      active: c(active, other.active),
      popupBase: c(popupBase, other.popupBase),
      popupVeil: c(popupVeil, other.popupVeil),
      textPrimary: c(textPrimary, other.textPrimary),
      solidFallback: c(solidFallback, other.solidFallback),
    );
  }
}
