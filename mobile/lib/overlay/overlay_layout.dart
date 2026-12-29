import 'dart:math' as math;
import 'dart:ui' show Offset, Rect, Size;

/// Де й якого розміру вікно оверлею на екрані (dp). Екран — у поточній орієнтації.
class OverlayLayout {
  static const bubble = 68.0;
  static const _ringWidth = 340.0;
  static const _panelWidth = 440.0;

  /// Крапля завжди біля краю, а висота — частка екрана: так вона лишається на місці й після повороту.
  static Rect bubbleRect(Size screen, {required bool left, required double at}) =>
      Rect.fromLTWH(left ? 0 : screen.width - bubble, (screen.height - bubble) * at.clamp(0, 1), bubble, bubble);

  /// Картка вхідного дзвінка — поруч із краплею, а не на весь екран.
  static Rect ringRect(Size screen, {required bool left, required double at, double scale = 1}) {
    final width = math.min(_ringWidth, screen.width);
    final height = 84.0 * scale.clamp(1, 1.6);
    return Rect.fromLTWH(left ? 0 : screen.width - width, (screen.height - height) * at.clamp(0, 1), width, height);
  }

  /// Панель: у портреті — увесь екран, у широкій грі — колонка збоку, щоб гру було видно.
  /// Висота -1: до системних панелей, скільки їх є, знає лише Android.
  static Rect panelRect(Size screen, {required bool left}) {
    final wide = screen.width > screen.height && screen.width >= _panelWidth + 160;
    if (!wide) return const Rect.fromLTWH(0, 0, -1, -1);
    return Rect.fromLTWH(left ? 0 : screen.width - _panelWidth, 0, _panelWidth, -1);
  }

  static bool isSide(Size screen) => panelRect(screen, left: true).width > 0;

  /// З місця, куди краплю відтягнули, — край і частка висоти.
  static ({bool left, double at}) anchor(Size screen, Offset position) =>
      (left: position.dx + bubble / 2 < screen.width / 2, at: (position.dy / math.max(1, screen.height - bubble)).clamp(0, 1).toDouble());
}
