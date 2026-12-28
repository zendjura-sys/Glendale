import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';

/// Скляні малюнки для порожніх екранів. Власні, намальовані кодом: нуль кілобайтів, гострі на будь-якому екрані.
/// Свого кольору не мають — крізь скло проходить фон, а форму дають світлові грані й тінь.
enum GlassArtKind { chat, gamepad, vinyl }

class GlassArt extends StatelessWidget {
  const GlassArt(this.kind, {this.size = 132, super.key});
  final GlassArtKind kind;
  final double size;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: RepaintBoundary(
          child: CustomPaint(size: Size.square(size), painter: _GlassArtPainter(kind, Theme.of(context).brightness == Brightness.light)),
        ),
      );
}

class _GlassArtPainter extends CustomPainter {
  const _GlassArtPainter(this.kind, this.light);
  final GlassArtKind kind;
  final bool light;

  static const _white = Colors.white;

  /// Скляне тіло: тінь під ним, товща зі світлом згори, дві грані (зовнішня й внутрішня) та відблиск.
  void _body(Canvas canvas, Path path, {double power = 1, double bevel = 5}) {
    final box = path.getBounds();
    // Тінь лише зовні тіла: під прозорим склом вона б його забруднила.
    canvas.save();
    canvas.clipPath(Path.combine(PathOperation.difference, Path()..addRect(box.inflate(40)), path));
    canvas.drawPath(path.shift(const Offset(0, 7)), Paint()..color = Colors.black.withValues(alpha: light ? .20 : .34)..maskFilter = const MaskFilter.blur(BlurStyle.normal, 9));
    canvas.restore();

    canvas.drawPath(path, Paint()..shader = ui.Gradient.linear(box.topLeft, box.bottomRight, [
      _white.withValues(alpha: (light ? .82 : .46) * power),
      _white.withValues(alpha: (light ? .46 : .14) * power),
      _white.withValues(alpha: (light ? .64 : .26) * power),
    ], const [0, .55, 1]));

    canvas.save();
    canvas.clipPath(path);
    // Товщина скла: темніша кромка знизу, світла — згори.
    canvas.drawPath(path, Paint()..style = PaintingStyle.stroke..strokeWidth = bevel * 2.4..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3)
      ..shader = ui.Gradient.linear(box.topCenter, box.bottomCenter, [
        _white.withValues(alpha: light ? .95 : .55),
        _white.withValues(alpha: 0),
        Colors.black.withValues(alpha: light ? .16 : .26),
      ], const [0, .5, 1]));
    // Заломлене світло збирається біля нижнього краю.
    canvas.drawOval(
      Rect.fromCenter(center: Offset(box.center.dx + box.width * .12, box.bottom - box.height * .10), width: box.width * .62, height: box.height * .26),
      Paint()..color = _white.withValues(alpha: light ? .55 : .26)..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8),
    );
    canvas.restore();

    canvas.drawPath(path, Paint()..style = PaintingStyle.stroke..strokeWidth = 1.3
      ..shader = ui.Gradient.linear(box.topLeft, box.bottomRight, [
        _white.withValues(alpha: light ? 1 : .95),
        light ? Colors.black.withValues(alpha: .16) : _white.withValues(alpha: .20),
        light ? Colors.black.withValues(alpha: .10) : _white.withValues(alpha: .60),
      ], const [0, .55, 1]));
  }

  /// Виїмка в склі: кнопка, отвір, доріжка.
  void _dent(Canvas canvas, Path path) {
    final box = path.getBounds();
    canvas.drawPath(path, Paint()..shader = ui.Gradient.linear(box.topCenter, box.bottomCenter, [
      Colors.black.withValues(alpha: light ? .30 : .34),
      Colors.black.withValues(alpha: light ? .12 : .12),
    ]));
    canvas.drawPath(path, Paint()..style = PaintingStyle.stroke..strokeWidth = 1
      ..shader = ui.Gradient.linear(box.topCenter, box.bottomCenter, [Colors.black.withValues(alpha: .18), _white.withValues(alpha: light ? .95 : .60)]));
  }

  void _shine(Canvas canvas, Path arc, [double width = 4]) => canvas.drawPath(arc, Paint()..style = PaintingStyle.stroke..strokeCap = StrokeCap.round..strokeWidth = width
    ..color = _white.withValues(alpha: light ? .95 : .80)..maskFilter = const MaskFilter.blur(BlurStyle.normal, 1.2));

  Path _round(Rect rect, double r) => Path()..addRRect(RRect.fromRectAndRadius(rect, Radius.circular(r)));
  Path _circle(double x, double y, double r) => Path()..addOval(Rect.fromCircle(center: Offset(x, y), radius: r));

  void _turned(Canvas canvas, double x, double y, double degrees, VoidCallback paint) {
    canvas.save();
    canvas.translate(x, y);
    canvas.rotate(degrees * math.pi / 180);
    canvas.translate(-x, -y);
    paint();
    canvas.restore();
  }

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 160);
    switch (kind) {
      case GlassArtKind.chat:
        _turned(canvas, 104, 58, 7, () => _body(canvas, _bubble(const Rect.fromLTWH(64, 24, 78, 58), 22, right: true), power: .62));
        _turned(canvas, 66, 92, -5, () {
          _body(canvas, _bubble(const Rect.fromLTWH(16, 54, 100, 68), 26, right: false));
          for (final x in const [44.0, 66.0, 88.0]) {
            _dent(canvas, _circle(x, 88, 6.5));
          }
          _shine(canvas, Path()..moveTo(28, 76)..quadraticBezierTo(31, 63, 46, 62));
        });
      case GlassArtKind.gamepad:
        _turned(canvas, 80, 84, -9, () {
          _body(canvas, _round(const Rect.fromLTWH(34, 40, 30, 22), 10), power: .6);
          _body(canvas, _round(const Rect.fromLTWH(96, 40, 30, 22), 10), power: .6);
          _body(canvas, _pad(), bevel: 6);
          _dent(canvas, Path.combine(PathOperation.union, _round(const Rect.fromLTWH(36, 72, 28, 10), 3.5), _round(const Rect.fromLTWH(45, 63, 10, 28), 3.5)));
          for (final (x, y) in const [(110.0, 67.0), (110.0, 87.0), (100.0, 77.0), (120.0, 77.0)]) {
            _dent(canvas, _circle(x, y, 4.8));
          }
          for (final x in const [66.0, 94.0]) {
            _dent(canvas, _circle(x, 97, 8.5));
            _body(canvas, _circle(x, 96, 5.5), bevel: 2);
          }
          _shine(canvas, Path()..moveTo(25, 74)..quadraticBezierTo(30, 58, 46, 56.5));
        });
      case GlassArtKind.vinyl:
        _turned(canvas, 94, 80, 8, () {
          _body(canvas, Path.combine(PathOperation.difference, _circle(98, 80, 46), _circle(98, 80, 4)), power: .72);
          for (final r in const [40.0, 35.0, 30.0, 25.0]) {
            canvas.drawCircle(const Offset(98, 80), r, Paint()..style = PaintingStyle.stroke..strokeWidth = 1..color = (light ? Colors.black : _white).withValues(alpha: light ? .13 : .24));
          }
          _dent(canvas, Path.combine(PathOperation.difference, _circle(98, 80, 16), _circle(98, 80, 4)));
          _shine(canvas, Path()..addArc(Rect.fromCircle(center: const Offset(98, 80), radius: 38), -.9, .62), 5);
        });
        _turned(canvas, 60, 84, -6, () {
          _body(canvas, _round(const Rect.fromLTWH(16, 38, 88, 88), 18));
          final note = Path.combine(PathOperation.union, _round(const Rect.fromLTWH(51, 62, 5, 40), 2),
            Path.combine(PathOperation.union, _round(const Rect.fromLTWH(73, 57, 5, 38), 2), Path()..addPolygon(const [Offset(51, 62), Offset(78, 55), Offset(78, 65), Offset(51, 72)], true)));
          _dent(canvas, Path.combine(PathOperation.union, note, Path.combine(PathOperation.union, _circle(47, 101, 9), _circle(69, 95, 9))));
          _shine(canvas, Path()..moveTo(25, 62)..quadraticBezierTo(26, 47, 41, 46));
        });
    }
  }

  Path _bubble(Rect rect, double r, {required bool right}) {
    final x = right ? rect.right - 24 : rect.left + 24, k = right ? 1.0 : -1.0;
    final tail = Path()..moveTo(x - 12 * k, rect.bottom - 6)..lineTo(x + 8 * k, rect.bottom - 6)
      ..quadraticBezierTo(x + 8 * k, rect.bottom + 9, x + 15 * k, rect.bottom + 15)
      ..quadraticBezierTo(x - 6 * k, rect.bottom + 14, x - 12 * k, rect.bottom - 6)..close();
    return Path.combine(PathOperation.union, _round(rect, r), tail);
  }

  Path _pad() => Path()
    ..moveTo(46, 50)
    ..cubicTo(56, 50, 60, 54, 80, 54)..cubicTo(100, 54, 104, 50, 114, 50)
    ..cubicTo(138, 50, 146, 82, 148, 108)..cubicTo(149, 128, 130, 132, 120, 118)
    ..cubicTo(113, 108, 108, 108, 100, 108)..lineTo(60, 108)
    ..cubicTo(52, 108, 47, 108, 40, 118)..cubicTo(30, 132, 11, 128, 12, 108)
    ..cubicTo(14, 82, 22, 50, 46, 50)..close();

  @override
  bool shouldRepaint(_GlassArtPainter old) => old.kind != kind || old.light != light;
}
