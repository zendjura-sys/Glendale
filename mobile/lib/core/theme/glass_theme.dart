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

  /// Насиченість і яскравість одним проходом: колір лишається собою, а не сіріє.
  static List<double> tone(double saturation, double gain, [double lift = 0]) {
    const r = .2126, g = .7152, b = .0722;
    final s = saturation, i = 1 - saturation, k = lift * 255;
    return [
      (i * r + s) * gain, i * g * gain, i * b * gain, 0, k,
      i * r * gain, (i * g + s) * gain, i * b * gain, 0, k,
      i * r * gain, i * g * gain, (i * b + s) * gain, 0, k,
      0, 0, 0, 1, 0,
    ];
  }

  /// Шпалери темної теми: тьмяніші, але з тими самими кольорами — білий текст читається й на снігу.
  static final wallpaperDark = ColorFilter.matrix(tone(1.15, .6));
  static final wallpaperLight = ColorFilter.matrix(tone(1.25, 1));

  /// Скло бере фон під собою: розмитий, насичений; у темній — трохи глибший, у світлій — світліший.
  static final backdropDark = ColorFilter.matrix(tone(1.7, .74));
  static final backdropLight = ColorFilter.matrix(tone(1.6, .8, .2));

  /// Світлова грань і відблиск згори — те, що робить поверхню склом, а не плівкою.
  static const rimDark = [Color(0x73FFFFFF), Color(0x1FFFFFFF), Color(0x0FFFFFFF), Color(0x40FFFFFF)];
  static const rimLight = [Color(0xF2FFFFFF), Color(0x8CFFFFFF), Color(0x66FFFFFF), Color(0xCCFFFFFF)];
  static const sigmaMedium = 18.0;
  static const sigmaPopup = 20.0;
  static const radiusPanel = 26.0;
  static const radiusCard = 24.0;
  static const radiusControl = 14.0;

  static const dark = FrostedGlassTheme(
    surface: Color.fromRGBO(255, 255, 255, .12),
    nestedFill: Color.fromRGBO(255, 255, 255, .10),
    nestedHover: Color.fromRGBO(255, 255, 255, .15),
    nestedPressed: Color.fromRGBO(255, 255, 255, .06),
    active: Color.fromRGBO(255, 255, 255, .22),
    popupBase: Color.fromRGBO(20, 22, 27, .42),
    popupVeil: Color.fromRGBO(255, 255, 255, .08),
    textPrimary: Color(0xFFF5F6F8),
    solidFallback: Color(0xFF181818),
  );

  static const light = FrostedGlassTheme(
    surface: Color.fromRGBO(255, 255, 255, .40),
    nestedFill: Color.fromRGBO(255, 255, 255, .46),
    nestedHover: Color.fromRGBO(255, 255, 255, .62),
    nestedPressed: Color.fromRGBO(255, 255, 255, .32),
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
