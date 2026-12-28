import 'core/back_swipe.dart';
import 'dart:math' as math;
import 'color_vision.dart';
import 'ui/flat_glass.dart';
import 'package:material_ui/material_ui.dart';

import 'core/theme/arctic_glass_theme.dart';
import 'core/theme/glass_theme.dart';
import 'core/theme/motion_tokens.dart';

// Палітра та сама, що в resources/css/app.css сайту (стиль «GameCon»): дві теми —
// темна і світла. Кольори нижче — геттери поточної палітри,
// тож після перемикання теми застосунок перебудовується й бере нові значення (див. ThemeController).

class GcPalette {
  const GcPalette({
    required this.brightness,
    required this.voidColor,
    required this.abyss,
    required this.deep,
    required this.popover,
    required this.ink,
    required this.soft,
    required this.muted,
    required this.faint,
    required this.primary,
    required this.card,
    required this.cardTop,
    required this.raised,
    required this.field,
    required this.bar,
    required this.line,
    required this.lineStrong,
    required this.fg,
    required this.brand,
  });

  final Brightness brightness;
  final Color voidColor, abyss, deep, popover, ink, soft, muted, faint, primary;
  final Color card, cardTop, raised, field, bar, line, lineStrong;

  /// «Білий» інтерфейсу (як --color-white на сайті): білий у темній темі, чорнило — у світлій.
  /// Напівпрозорі заливки й підкладки беруть його з альфою.
  final Color fg;
  final List<Color> brand;

  bool get isLight => brightness == Brightness.light;
}

/// «Лобі» — темна й світла палітри (як на сайті, DESIGN.md): графіт і один акцент індиго.
const neonPalette = GcPalette(
  brightness: Brightness.dark,
  // Темна — нейтральний графіт без кольору: колір дають лише фото й шпалери під склом.
  voidColor: Color(0xFF0E0F11),
  abyss: Color(0xFF17181B),
  deep: Color(0xFF16181D),
  popover: Color(0xFF242424),
  ink: AppColors.textPrimary,
  soft: Color(0xFFE3E4E6),
  muted: Color(0xFFE0E0E0),
  faint: Color(0xFFC9C9C9),
  primary: Color(0xFFFFFFFF),
  card: Color(0x1FFFFFFF),
  cardTop: Color(0xFF242424),
  raised: Color(0xFF343434),
  field: Color(0x14FFFFFF),
  bar: Color.fromRGBO(22, 22, 22, 0.80),
  line: Color.fromRGBO(255, 255, 255, 0.08),
  lineStrong: Color.fromRGBO(255, 255, 255, 0.12),
  fg: Color(0xFFF3F4F6),
  brand: [AppColors.accentPrimary, Color(0xFF818CF8), AppColors.accentCyan],
);

const arcticPalette = GcPalette(
  brightness: Brightness.light,
  // «Лобі v2» (світла): полотно #F4F5F8, картки білі, підняте #ECEEF3, індиго #6366F1.
  voidColor: Color(0xFFECEEF2),
  abyss: Color(0xFFF1F2F5),
  deep: Color(0xFFFFFFFF),
  popover: Color(0xFFFFFFFF),
  ink: AppColors.lightTitle,
  soft: AppColors.lightBody,
  muted: AppColors.lightMuted,
  faint: Color(0xFF6B7280),
  primary: Color(0xFF111827),
  card: Color(0xFFFFFFFF),
  cardTop: Color(0xFFFFFFFF),
  raised: Color(0xFFEEEEEE),
  field: Color(0x73FFFFFF),
  bar: Color.fromRGBO(255, 255, 255, 0.85),
  line: Color(0x140F172A),
  lineStrong: Color(0x1F0F172A),
  fg: AppColors.lightTitle,
  brand: [Color(0xFF6366F1), Color(0xFF4F46E5), Color(0xFF818CF8)],
);

GcPalette palette = neonPalette;

Color get voidColor => palette.voidColor;
Color get abyss => palette.abyss;
Color get deep => palette.deep;
Color get popover => palette.popover;
Color get ink => palette.ink;
Color get soft => palette.soft;
Color get muted => palette.muted;
Color get faint => palette.faint;

/// Акцентний текст та іконки (`text-gc-lilac-400` на сайті): у світлій темі темніший, щоб читався на білому.
Color get accent => ink;
Color get primary => palette.primary;

/// Чорний чи білий — що читається краще на цьому тлі (WCAG).
Color badgeForeground(Color background) => background.computeLuminance() > .179 ? Colors.black : Colors.white;

/// Текст і значки на суцільному [primary] чи [accent]. У темній темі primary білий, тож Colors.white на ньому не видно.
Color get onPrimary => badgeForeground(primary);
Color get fg => palette.fg;
Color get fgSoft => palette.fg.withValues(alpha: 0.7);

// Акценти однакові в обох темах. Лише сапфір і крижаний ціан — без фіолетового й рожевого:
// старі імена (violet, pink) лишилися для сумісності, але ведуть у ту саму холодну гаму.
const neonBlue = AppColors.accentPrimary;
const indigo = Color(0xFF6366F1);
const violet = Color(0xFF818CF8);
const pink = Color(0xFFF43F5E);
const cyan = AppColors.accentCyan;
const gold = Color(0xFFF59E0B);
// «Добре» й «погано» залежать від режиму для дальтоників (color_vision.dart).
Color get green => cvdGood(palette.isLight ? const Color(0xFF047857) : const Color(0xFF10B981));
Color get danger => cvdBad(const Color(0xFFF43F5E));
const dangerSoft = Color(0xFFFFA0B1);

/// «Добре» дрібним текстом на склі: у темній темі звичайний зелений на світлій плямі фону блідне.
Color get greenSoft => palette.isLight ? green : Color.lerp(green, Colors.white, .55)!;

/// Скляна поверхня (`.glass` стилю «GameCon»): матове скло без рамки.
Color get card => palette.card;
Color get cardTop => palette.cardTop;
Color get raised => FrostedGlassTheme.styled(palette.isLight).nestedFill;
Color get field => raised;
Color get activeGlass => FrostedGlassTheme.styled(palette.isLight).active;
Color get popupGlass => FrostedGlassTheme.styled(palette.isLight).popup;
Color get bar => palette.bar;
Color get line => palette.line;
Color get lineStrong => palette.lineStrong;

/// `--gc-gradient` стилю «GameCon»: неоновий синій → блакить.
LinearGradient get brand => LinearGradient(
  colors: [ink, ink],
  begin: Alignment.topLeft,
  end: Alignment.bottomRight,
);

/// Кнопки — сапфіровий градієнт accentGradient.
/// Кнопки — чистий електричний сапфір, без діагональних переливів.

/// Скло карток — з токенів теми (ArcticGlassThemeExtension).
Gradient get glassGradient => (palette.isLight ? ArcticGlassThemeExtension.daylight : ArcticGlassThemeExtension.dark).glassFill;

/// Onest — той самий шрифт, що й на сайті («Лобі»), вбудований у застосунок. Цифри всюди моноширинні
/// (tabular-nums): таймери, онлайн, FPS і лічильники не «стрибають» при зміні значення.
const _tabular = [FontFeature.tabularFigures()];
///
/// «Легке читання» (Налаштування → Центр вигляду): GC Read з виразними літерами — замість Onest усюди в інтерфейсі,
/// з більшим проміжком між літерами й рядками. Вмикає ThemeController.
bool easyReading = false;
String get appFont => easyReading ? 'GC Read' : 'Onest';
TextStyle get onest => TextStyle(fontFamily: appFont, color: ink, fontFeatures: _tabular);
TextStyle get unbounded => TextStyle(fontFamily: appFont, color: ink, fontWeight: FontWeight.w700, fontFeatures: _tabular);

/// Заголовки — щільний трекінг (tracking-tight), що росте з розміром.
TextStyle display(double size, {Color? color}) => unbounded.copyWith(fontSize: size, color: color ?? ink, height: easyReading ? 1.25 : 1.15, letterSpacing: easyReading ? 0 : -0.022 * size);
TextStyle body(double size, {Color? color, FontWeight weight = FontWeight.w400}) => onest.copyWith(fontSize: size, color: color ?? ink, fontWeight: weight, height: easyReading ? 1.45 : null, letterSpacing: easyReading ? 0.025 * size : null);

ThemeData gameConTheme() {
  WidgetStateProperty<Color?> pick(Color rest, Color off, {Color? on}) => WidgetStateProperty.resolveWith(
    (s) => s.contains(WidgetState.selected) ? on ?? rest : (s.contains(WidgetState.disabled) ? off : rest),
  );
  ButtonStyle button({bool primary = false}) => ButtonStyle(
    elevation: const WidgetStatePropertyAll(0),
    shadowColor: const WidgetStatePropertyAll(Colors.transparent),
    surfaceTintColor: const WidgetStatePropertyAll(Colors.transparent),
    overlayColor: const WidgetStatePropertyAll(Colors.transparent),
    backgroundColor: const WidgetStatePropertyAll(Colors.transparent),
    side: const WidgetStatePropertyAll(BorderSide.none),
    foregroundColor: WidgetStateProperty.resolveWith((states) => states.contains(WidgetState.disabled) ? faint : ink),
    shape: const WidgetStatePropertyAll(StadiumBorder()),
    backgroundBuilder: (context, states, child) => GlassButtonLayer(
      pressed: states.contains(WidgetState.pressed),
      active: !states.contains(WidgetState.disabled) && (primary || states.contains(WidgetState.selected)),
      focused: states.contains(WidgetState.focused),
      child: child ?? const SizedBox.shrink(),
    ),
  );
  final chosen = WidgetStateColor.resolveWith((s) => s.contains(WidgetState.selected) ? activeGlass : raised);
  final base = ThemeData(
    shadowColor: Colors.transparent,
    splashFactory: NoSplash.splashFactory,
    brightness: palette.brightness,
    useMaterial3: true,
    scaffoldBackgroundColor: Colors.transparent,
    colorScheme: palette.isLight
        ? ColorScheme.light(primary: primary, onPrimary: badgeForeground(primary), secondary: primary, surface: popover, onSurface: ink, error: danger, surfaceContainer: palette.card, surfaceContainerHigh: palette.raised, outlineVariant: palette.line)
        : ColorScheme.dark(primary: primary, onPrimary: badgeForeground(primary), secondary: primary, surface: popover, onSurface: ink, error: danger, surfaceContainer: palette.card, surfaceContainerHigh: palette.raised, outlineVariant: palette.line),
    fontFamily: appFont,
  );
  return base.copyWith(
    // Чипи й Material без власного кольору підкладали під скло щільний темний лист.
    canvasColor: Colors.transparent,
    extensions: [
      palette.isLight ? ArcticGlassThemeExtension.daylight : ArcticGlassThemeExtension.dark,
      FrostedGlassTheme.styled(palette.isLight),
    ],
    textTheme: base.textTheme
        .apply(fontFamily: appFont, bodyColor: ink, displayColor: ink)
        .copyWith(
          bodyLarge: base.textTheme.bodyLarge?.copyWith(fontSize: 14, height: 1.35),
          bodyMedium: base.textTheme.bodyMedium?.copyWith(fontSize: 13, height: 1.35),
          bodySmall: base.textTheme.bodySmall?.copyWith(fontSize: 11.5, height: 1.3),
          titleLarge: base.textTheme.titleLarge?.copyWith(fontSize: 17, height: 1.2, letterSpacing: -0.3),
          titleMedium: base.textTheme.titleMedium?.copyWith(fontSize: 14.5, height: 1.25, letterSpacing: -0.2),
          titleSmall: base.textTheme.titleSmall?.copyWith(fontSize: 13, height: 1.25, fontWeight: FontWeight.w600),
          labelLarge: base.textTheme.labelLarge?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w600),
        ),
    splashColor: ink.withValues(alpha: 0.10),
    highlightColor: Colors.white.withValues(alpha: 0.03),
    dividerColor: line,
    textSelectionTheme: TextSelectionThemeData(cursorColor: primary, selectionColor: primary.withValues(alpha: 0.40), selectionHandleColor: primary),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: Colors.transparent,
      contentTextStyle: onest.copyWith(color: ink),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
    bottomSheetTheme: BottomSheetThemeData(modalBarrierColor: Colors.black.withValues(alpha: .16), modalElevation: 0, backgroundColor: Colors.transparent, surfaceTintColor: Colors.transparent, showDragHandle: false, elevation: 0),
    appBarTheme: AppBarTheme(backgroundColor: Colors.transparent, surfaceTintColor: Colors.transparent, elevation: 0, scrolledUnderElevation: 0, foregroundColor: ink),
    inputDecorationTheme: InputDecorationTheme(
      border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none,
      hintStyle: body(15, color: ink.withValues(alpha: .45)),
      labelStyle: body(14, color: ink.withValues(alpha: .70)),
    ),
    filledButtonTheme: FilledButtonThemeData(style: button(primary: true)),
    elevatedButtonTheme: ElevatedButtonThemeData(style: button(primary: true)),
    outlinedButtonTheme: OutlinedButtonThemeData(style: button()),
    textButtonTheme: TextButtonThemeData(style: button()),
    // Кнопка-значок — сама іконка без підкладки; скло лише як видимий фокус із клавіатури чи пульта.
    iconButtonTheme: IconButtonThemeData(
      style: button().copyWith(
        backgroundBuilder: (context, states, child) => states.contains(WidgetState.focused)
            ? GlassButtonLayer(pressed: false, active: false, focused: true, child: child ?? const SizedBox.shrink())
            : AnimatedScale(
                scale: states.contains(WidgetState.pressed) && !MediaQuery.disableAnimationsOf(context) ? .88 : 1,
                duration: const Duration(milliseconds: 120),
                child: child,
              ),
      ),
    ),
    checkboxTheme: CheckboxThemeData(
      side: BorderSide.none,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
      fillColor: WidgetStateProperty.resolveWith((states) => states.contains(WidgetState.selected) ? activeGlass : raised),
      checkColor: WidgetStatePropertyAll(ink),
    ),
    // Чипи, перемикачі, календар і підказки — те саме пласке скло без рамок і тіней.
    chipTheme: ChipThemeData(
      elevation: 0, pressElevation: 0,
      shadowColor: Colors.transparent, selectedShadowColor: Colors.transparent, surfaceTintColor: Colors.transparent,
      side: BorderSide.none, shape: const StadiumBorder(),
      color: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? activeGlass : raised),
      labelStyle: body(13, weight: FontWeight.w600), secondaryLabelStyle: body(13, weight: FontWeight.w600),
      checkmarkColor: ink, deleteIconColor: muted, iconTheme: IconThemeData(color: ink, size: 16),
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(style: ButtonStyle(
      elevation: const WidgetStatePropertyAll(0),
      side: const WidgetStatePropertyAll(BorderSide.none),
      shape: const WidgetStatePropertyAll(StadiumBorder()),
      overlayColor: const WidgetStatePropertyAll(Colors.transparent),
      foregroundColor: WidgetStatePropertyAll(ink),
      backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? activeGlass : raised),
    )),
    datePickerTheme: DatePickerThemeData(
      elevation: 0, shadowColor: Colors.transparent, surfaceTintColor: Colors.transparent,
      backgroundColor: popupGlass, headerBackgroundColor: Colors.transparent, headerForegroundColor: ink,
      dividerColor: Colors.transparent, todayBorder: BorderSide.none,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26)),
      dayForegroundColor: pick(ink, faint), todayForegroundColor: WidgetStatePropertyAll(ink), yearForegroundColor: pick(ink, faint),
      dayBackgroundColor: pick(Colors.transparent, Colors.transparent, on: activeGlass),
      todayBackgroundColor: pick(raised, raised, on: activeGlass),
      yearBackgroundColor: pick(Colors.transparent, Colors.transparent, on: activeGlass),
    ),
    timePickerTheme: TimePickerThemeData(
      elevation: 0, backgroundColor: popupGlass, dialBackgroundColor: raised, dialHandColor: activeGlass,
      dialTextColor: ink, entryModeIconColor: ink, dayPeriodBorderSide: BorderSide.none,
      hourMinuteColor: chosen, hourMinuteTextColor: ink,
      dayPeriodColor: chosen, dayPeriodTextColor: ink,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26)),
      hourMinuteShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
    ),
    // Підказка надто мала для власного розмиття, тож її тло щільніше — інакше текст не прочитати.
    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(color: popover.withValues(alpha: .86), borderRadius: BorderRadius.circular(999)),
      textStyle: body(12),
    ),
    dialogTheme: DialogThemeData(
      elevation: 0,
      barrierColor: Colors.black.withValues(alpha: .16),
      backgroundColor: Colors.transparent,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadii.dock)),
      titleTextStyle: display(18),
      contentTextStyle: body(14, color: soft),
    ),
    // Меню без тіні й обводки — лише скляна заливка.
    popupMenuTheme: PopupMenuThemeData(
      elevation: 0,
      shadowColor: Colors.transparent,
      color: Colors.transparent,
      surfaceTintColor: Colors.transparent,
      textStyle: body(14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? base.colorScheme.onPrimary : ink),
      trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? primary : raised),
      trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
    ),
    sliderTheme: SliderThemeData(thumbShape: const RoundSliderThumbShape(elevation: 0, pressedElevation: 0), activeTrackColor: primary, thumbColor: Colors.white, inactiveTrackColor: raised, overlayColor: ink.withValues(alpha: .12)),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: primary),
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: _FadeThrough(),
      TargetPlatform.iOS: _FadeThrough(),
    }),
  );
}

/// Сторінки прозорі (фон — спільне тло), тож замість зуму — м’який перехресний фейд зі зсувом
/// (MotionDurations.screen, крива emphasized decelerate; зникнення — коротше, accelerate).
class _FadeThrough extends PageTransitionsBuilder {
  const _FadeThrough();

  @override
  Duration get transitionDuration => MotionDurations.screen;

  @override
  Duration get reverseTransitionDuration => MotionDurations.exit;

  @override
  Widget buildTransitions<T>(PageRoute<T> route, BuildContext context, Animation<double> animation, Animation<double> secondaryAnimation, Widget child) {
    final enter = CurvedAnimation(parent: animation, curve: MotionCurves.emphasizedDecelerate, reverseCurve: MotionCurves.emphasizedAccelerate);
    final leave = CurvedAnimation(parent: secondaryAnimation, curve: MotionCurves.easeOutCubic);
    // Opacity замість FadeTransition: у спокої (повна видимість) сторінка без шару прозорості,
    // тож скло на ній розмиває спільне тло й сезонні прикраси під нею.
    return AnimatedBuilder(
      animation: Listenable.merge([enter, leave, BackSwipe.instance]),
      child: BackSwipeDetector(route: route, child: child),
      // Нова сторінка: прозорість 0 → 1, масштаб 0.985 → 1 і підйом на 6 px; під жестом «назад» — їде за пальцем.
      builder: (context, child) {
        final swipe = BackSwipe.instance.offsetOf(route);
        final still = swipe != null;
        return FractionalTranslation(
          translation: Offset(swipe ?? 0, 0),
          child: Opacity(
            opacity: still ? 1 : (enter.value * (1 - leave.value)).clamp(0, 1),
            child: Transform.translate(
              offset: Offset(0, still ? 0 : 6 * (1 - enter.value)),
              child: Transform.scale(scale: still ? 1 : 0.985 + 0.015 * enter.value, child: child),
            ),
          ),
        );
      },
    );
  }
}

/// «Яблучна» прокрутка всюди: пружний відскок на краях, і список тягнеться навіть короткий.
class ArcticScrollBehavior extends MaterialScrollBehavior {
  const ArcticScrollBehavior();

  @override
  ScrollPhysics getScrollPhysics(BuildContext context) => const TapThroughScrollPhysics(parent: BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()));
}

/// Інерція прокрутки зупиняється, щойно рух стає непомітним (< 60 px/с). Поки список «доїжджає»,
/// Flutter ігнорує дотики до вмісту — через довгий хвіст інерції перший дотик по розділу губився,
/// і відкривати доводилося двічі.
class TapThroughScrollPhysics extends ScrollPhysics {
  const TapThroughScrollPhysics({super.parent});

  /// Швидкість, нижче якої інерцію вважаємо завершеною (логічні пікселі за секунду).
  static const settleVelocity = 60.0;

  @override
  TapThroughScrollPhysics applyTo(ScrollPhysics? ancestor) => TapThroughScrollPhysics(parent: buildParent(ancestor));

  @override
  Tolerance toleranceFor(ScrollMetrics metrics) {
    final base = super.toleranceFor(metrics);
    return Tolerance(velocity: math.max(base.velocity, settleVelocity), distance: math.max(base.distance, 0.5));
  }
}

/// Системний розмір шрифту, помножений на [density]: щільна типографіка GameCon за звичайного розміру
/// й справді більший текст, коли людина збільшила його в налаштуваннях телефона.
class DenseTextScaler extends TextScaler {
  const DenseTextScaler(this.system, this.density);
  final TextScaler system;
  final double density;

  // Android 14+ збільшує дрібний текст сильніше за великий, тож рахуємо для кожного розміру окремо.
  @override
  double scale(double fontSize) => system.scale(fontSize) * density;

  @override
  // ignore: deprecated_member_use
  double get textScaleFactor => system.textScaleFactor * density;

  @override
  bool operator ==(Object other) => other is DenseTextScaler && other.system == system && other.density == density;

  @override
  int get hashCode => Object.hash(system, density);
}
