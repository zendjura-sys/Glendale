import 'package:flutter/material.dart';

// Дизайн-система «Лобі» (графіт і один акцент індиго, як на сайті — DESIGN.md): токени застосунку.
// Графіт #131313 / #22252c / #2e333d, акцент #6b8afd; лічильники — #ff7a55. Палітра теми (theme.dart)
// та віджети core/widgets/arctic_glass беруть кольори звідси; відмінності темної й світлої
// теми — в ArcticGlassThemeExtension.

abstract final class AppColors {
  // Тло
  static const bgBase = Color(0xFF0B0D11);
  static const bgElevated = Color(0xFF13161D);

  // Скло: tier1 — елементи списків, tier2 — картки й поля, tier3 — шторки та поповери.
  static const glassTier1 = Color.fromRGBO(255, 255, 255, 0.04);
  static const glassTier2 = Color.fromRGBO(255, 255, 255, 0.07);
  static const glassTier3 = Color.fromRGBO(19, 22, 29, 0.85);

  // Рамки
  static const borderHairline = Color.fromRGBO(255, 255, 255, 0.08);
  static const borderSpecularTop = Color.fromRGBO(255, 255, 255, 0.32);
  static const borderSapphire = Color.fromRGBO(99, 102, 241, 0.45);

  // Акценти
  static const accentPrimary = Color(0xFF6366F1);
  static const accentCyan = Color(0xFF818CF8);
  static const accentGradient = LinearGradient(colors: [accentPrimary, accentCyan], begin: Alignment.topLeft, end: Alignment.bottomRight);

  /// Кораловий бейдж (лічильники сповіщень), як на сайті.
  static const badge = Color(0xFFF43F5E);

  // Текст темної теми
  static const textPrimary = Color(0xFFF3F4F6);
  static const textSecondary = Color(0xFF9CA3AF);
  static const textMuted = Color(0xFF6B7280);

  // Текст світлої теми
  static const lightTitle = Color(0xFF111827);
  static const lightBody = Color(0xFF374151);
  static const lightMuted = Color(0xFF4B5563);

  /// Мерехтіння скелетонів: графіт → ледь світліший → графіт.
  static const shimmer = [Color.fromRGBO(255, 255, 255, 0.03), Color.fromRGBO(255, 255, 255, 0.08), Color.fromRGBO(255, 255, 255, 0.03)];
}

/// Радіуси: картки — 12 (майже квадратні), вкладені — 10, док, шапка й шторки — 28, кнопки й поля — 14.
abstract final class AppRadii {
  static const card = 20.0;
  static const inner = 14.0;
  static const dock = 28.0;
  static const control = 14.0;
}

/// Розмиття скла (docs/ACHROMATIC_GLASS_DESIGN_SPEC.md, пресет Medium).
abstract final class AppBlur {
  // Пресет «Liquid Glass — Medium»: sigma 16 ≈ CSS blur(20px) — однаково для всіх шарів.
  static const card = 16.0;
  static const control = 16.0;
  static const fixed = 16.0;
  static const dock = 16.0;
  static const sheet = 16.0;
  static const menu = 16.0;
}

/// Пляма світла на тлі: центр (Alignment), радіус градієнта, колір і прозорість.
class ArcticGlow {
  const ArcticGlow(this.center, this.radius, this.color, this.alpha);
  final Alignment center;
  final double radius;
  final Color color;
  final double alpha;
}

/// Токени скла для поточної теми: «Deep Arctic Void» (темна) і «Alpine Glacier Daylight» (світла).
@immutable
class ArcticGlassThemeExtension extends ThemeExtension<ArcticGlassThemeExtension> {
  const ArcticGlassThemeExtension({
    required this.light,
    required this.background,
    required this.glows,
    required this.glassFill,
    required this.pressedFill,
    required this.innerFill,
    required this.border,
    required this.outline,
    required this.specular,
    required this.shadows,
    required this.barFill,
    required this.sheetFill,
    required this.title,
    required this.body,
    required this.muted,
    this.solidCards = false,
    this.cardBorder,
    this.barBorder,
    this.barShadows = const [],
    this.rim,
    this.innerGlow,
  });

  /// Кант-блік Liquid Glass (Medium): світліший угорі ліворуч, згасає до правого низу.
  final Color? rim;

  /// М'яке внутрішнє світіння біля країв скла.
  final Color? innerGlow;

  /// Картки суцільні, без розмиття (темна iOS 27: читабельність без просвічування).
  final bool solidCards;

  /// Тонкий кант карток (1px).
  final Color? cardBorder;

  /// Грань нерухомих панелей (шапка, док, міні-плеєр).
  final Color? barBorder;
  final List<BoxShadow> barShadows;

  final bool light;

  /// Тло під усім застосунком (вертикальний градієнт).
  final List<Color> background;
  final List<ArcticGlow> glows;
  final Gradient glassFill;

  /// Картка під пальцем — світліший лід (замість тіні чи обводки).
  final Gradient pressedFill;

  /// Картка в картці — легка внутрішня плашка без розмиття.
  final Color innerFill;

  /// Грань скла (1px).
  final Color border;

  /// Зовнішній контур 0.5px — щоб край читався на світлому тлі (у темній темі немає).
  final Color? outline;

  /// Верхній дзеркальний блік (1px, згасає до країв).
  final Color specular;
  final List<BoxShadow> shadows;

  /// Нерухомі панелі (шапка, док) — щільніше скло під розмиттям.
  final Gradient barFill;
  final Color sheetFill;
  final Color title;
  final Color body;
  final Color muted;

  // Темна «iOS 27 Achromatic»: тло #07090E без кольорових плям; картки суцільні #0D1017 з кантом;
  // скло (розмиття) — лише в нерухомих панелей: шапки, доку, міні-плеєра й шторок.
  // Темна «Liquid Glass — Medium»: тло #07090E без кольорових плям; блоки — густе матове скло
  // (сильне розмиття + графітова молочна тонировка), тонкий світлий кант-блік, внутрішнє світіння
  // й м'яка зовнішня тінь. Шапка й док — щільніше безбарвне скло.
  // «Лобі» (темна): картки — суцільний графіт L1 #22252c, натиснуто — L2 #2e333d, кант ледь помітний;
  // док і шапка — матове скло над полотном #131313 (як на сайті).
  // «Ахроматичне скло» (docs/ACHROMATIC_GLASS_DESIGN_SPEC.md): графітове полотно #090A0C з ледь
  // помітними МОНОХРОМНИМИ плямами світла; картки — напівпрозоре матове скло з розмиттям тла
  // (спільний прохід BackdropGroup), панелі — оптичне скло. Пресет «Liquid Glass — Medium»: bento
  // rgba(28,30,34,.68), hero/капсули rgba(34,36,40,.50)+frost .04, sigma 16; без зовнішніх тіней,
  // кромка — подвійний діагональний блік (SpecularRimPainter). Жодного кольору в склі.
  static const dark = ArcticGlassThemeExtension(
    light: false,
    background: [Color(0xFF0C0D10), Color(0xFF090A0C)],
    glows: [
      ArcticGlow(Alignment(0.9, -1.0), 0.95, Color(0xFFFFFFFF), 0.055),
      ArcticGlow(Alignment(-1.0, 0.2), 0.8, Color(0xFFFFFFFF), 0.03),
    ],
    glassFill: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color.fromRGBO(28, 30, 34, 0.68), Color.fromRGBO(28, 30, 34, 0.68)]),
    pressedFill: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color.fromRGBO(40, 42, 47, 0.76), Color.fromRGBO(40, 42, 47, 0.76)]),
    innerFill: Color.fromRGBO(255, 255, 255, 0.08),
    border: Color.fromRGBO(255, 255, 255, 0),
    outline: null,
    specular: Color.fromRGBO(255, 255, 255, 0),
    shadows: [],
    barFill: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color.fromRGBO(51, 53, 57, 0.52), Color.fromRGBO(51, 53, 57, 0.52)]),
    sheetFill: Color.fromRGBO(22, 24, 28, 0.96),
    title: Color(0xFFF5F6F8),
    body: Color(0xFFD6D9DF),
    muted: Color.fromRGBO(245, 246, 248, 0.62),
    solidCards: false,
  );

  // Світла: нейтральне полотно #ECEEF2 (не білий — інакше скла не видно), молочне скло
  // з білим обідком і найтоншою зовнішньою гранню; той самий набір рівнів, що й у темній.
  static const daylight = ArcticGlassThemeExtension(
    light: true,
    background: [Color(0xFFF1F2F5), Color(0xFFECEEF2)],
    glows: [ArcticGlow(Alignment(0.9, -1.0), 0.95, Color(0xFFFFFFFF), 0.55)],
    glassFill: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color.fromRGBO(255, 255, 255, 0.64), Color.fromRGBO(255, 255, 255, 0.64)]),
    pressedFill: LinearGradient(colors: [Color.fromRGBO(255, 255, 255, 0.86), Color.fromRGBO(255, 255, 255, 0.80)]),
    innerFill: Color.fromRGBO(255, 255, 255, 0.58),
    border: Color.fromRGBO(15, 23, 42, 0),
    outline: null,
    specular: Color.fromRGBO(255, 255, 255, 0),
    shadows: [],
    barFill: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color.fromRGBO(255, 255, 255, 0.48), Color.fromRGBO(255, 255, 255, 0.48)]),
    sheetFill: Color.fromRGBO(250, 250, 251, 0.96),
    title: Color(0xFF0F1115),
    body: Color(0xFF2A2D33),
    muted: Color.fromRGBO(15, 17, 21, 0.62),
    solidCards: false,
  );

  /// Токени з теми; без теми (напр. у тестах окремих віджетів) — за яскравістю.
  static ArcticGlassThemeExtension of(BuildContext context) {
    final theme = Theme.of(context);
    return theme.extension<ArcticGlassThemeExtension>() ?? (theme.brightness == Brightness.light ? daylight : dark);
  }

  @override
  ArcticGlassThemeExtension copyWith() => this;

  @override
  ArcticGlassThemeExtension lerp(ArcticGlassThemeExtension? other, double t) => t < 0.5 || other == null ? this : other;
}

/// Крижане світіння навколо активного елемента (вкладка доку, кнопка ШІ).
List<BoxShadow> iceGlow({double strength = 1}) => [BoxShadow(color: AppColors.accentCyan.withValues(alpha: 0.45 * strength), blurRadius: 14, spreadRadius: -2)];

/// М'яке крижане (#00D2FF) світіння індикатора доку.
List<BoxShadow> sapphireGlow({double strength = 1}) => [
  BoxShadow(color: AppColors.accentCyan.withValues(alpha: 0.38 * strength), blurRadius: 16, spreadRadius: -4),
  BoxShadow(color: AppColors.accentPrimary.withValues(alpha: 0.22 * strength), blurRadius: 8, spreadRadius: -2),
];
