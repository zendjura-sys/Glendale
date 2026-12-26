import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

/// Токени руху — docs/MOTION_ZERO_LOADING_SPEC.md (Фаза 1). Ті самі числа, що й у
/// `resources/css/foundation.css` та `resources/js/lib/motion.ts`, щоб сайт, застосунок
/// і ПК рухалися однаково.
abstract final class MotionDurations {
  /// Натискання, перемикачі, дрібні стани.
  static const micro = Duration(milliseconds: 120);

  /// Типова зміна стану/розміру.
  static const standard = Duration(milliseconds: 210);

  /// Зникнення завжди коротше за появу.
  static const exit = Duration(milliseconds: 170);

  /// Перехід між екранами.
  static const screen = Duration(milliseconds: 270);

  /// Великі «геройські» переходи (shared element).
  static const hero = Duration(milliseconds: 310);

  /// Підміна скелета на вміст — без «стрибка».
  static const crossfade = Duration(milliseconds: 110);
}

abstract final class MotionCurves {
  static const easeOutCubic = Cubic(0.33, 1, 0.68, 1);
  static const emphasizedDecelerate = Cubic(0.05, 0.7, 0.1, 1);
  static const emphasizedAccelerate = Cubic(0.3, 0, 0.8, 0.15);
}

/// Пружини без «відскоку» за замовчуванням: жорсткість/тертя як у motion/react.
abstract final class MotionSprings {
  /// Кнопки, чипи, перемикачі.
  static const snappy = SpringDescription(mass: 1, stiffness: 450, damping: 34);

  /// Картки, листи, панелі.
  static const smooth = SpringDescription(mass: 1, stiffness: 320, damping: 30);

  /// Великі поверхні й фон.
  static const gentle = SpringDescription(mass: 1, stiffness: 220, damping: 26);
}

/// Рух з урахуванням системного «зменшити анімацію».
extension MotionContext on BuildContext {
  bool get reduceMotion => MediaQuery.maybeDisableAnimationsOf(this) ?? false;

  /// Тривалість або нуль, якщо людина вимкнула анімації.
  Duration motion(Duration d) => reduceMotion ? Duration.zero : d;

  /// Висока контрастність — скло стає суцільним.
  bool get highContrast => MediaQuery.maybeHighContrastOf(this) ?? false;
}

/// Тактильний відгук за подіями — одна точка, щоб вібрація була послідовною.
abstract final class Haptics {
  /// Вибір, перемикач, чип.
  static Future<void> select() => HapticFeedback.selectionClick();

  /// Підтверджена дія (надіслано, збережено).
  static Future<void> success() => HapticFeedback.lightImpact();

  /// Важлива дія (видалити, завершити зміну).
  static Future<void> heavy() => HapticFeedback.mediumImpact();

  /// Помилка — подвійний легкий удар.
  static Future<void> error() async {
    await HapticFeedback.lightImpact();
    await Future<void>.delayed(const Duration(milliseconds: 70));
    await HapticFeedback.lightImpact();
  }
}
