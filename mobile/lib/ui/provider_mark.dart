import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

/// Vector outlines from resources/js/components/auth/brand-icons.tsx.
/// Only the mark is painted. The surrounding control provides its own surface.
class ProviderMark extends StatelessWidget {
  const ProviderMark(this.provider, {this.size = 24, super.key});
  final String provider;
  final double size;
  @override
  Widget build(BuildContext context) {
    if (provider != 'discord' && provider != 'google') return Icon(LucideIcons.link, size: size);
    return CustomPaint(size: Size.square(size), painter: _BrandPainter(provider, Theme.of(context).brightness));
  }
}

class _BrandPainter extends CustomPainter {
  const _BrandPainter(this.provider, this.brightness);
  final String provider;
  final Brightness brightness;

  @override
  bool shouldRepaint(_BrandPainter old) => old.provider != provider || old.brightness != brightness;

  @override
  void paint(Canvas canvas, Size size) {
    final brush = Paint();
    canvas.save();
    if (provider == 'discord') {
      canvas.scale(size.width / 24);
      canvas.drawPath(_discord, brush..color = brightness == Brightness.dark ? Colors.white : const Color(0xff5865f2));
    } else {
      canvas.scale(size.width / 40);
      canvas.translate(-4, -4);
      canvas.drawPath(_yellow, brush..color = const Color(0xfffbbc05));
      canvas.drawPath(_red, brush..color = const Color(0xffea4335));
      canvas.drawPath(_green, brush..color = const Color(0xff34a853));
      canvas.drawPath(_blue, brush..color = const Color(0xff4285f4));
    }
    canvas.restore();
  }

  static final _discord = Path()
    ..moveTo(20.317, 4.37)
    ..cubicTo(18.7611, 3.65583, 17.119, 3.14657, 15.432, 2.855)
    ..cubicTo(15.4004, 2.84885, 15.3685, 2.86381, 15.353, 2.892)
    ..cubicTo(15.143, 3.267, 14.909, 3.757, 14.745, 4.142)
    ..cubicTo(12.9264, 3.86578, 11.0766, 3.86578, 9.258, 4.142)
    ..cubicTo(9.07548, 3.7143, 8.8695, 3.297, 8.641, 2.892)
    ..cubicTo(8.62487, 2.8645, 8.59345, 2.84979, 8.562, 2.855)
    ..cubicTo(6.87486, 3.14602, 5.23275, 3.6553, 3.677, 4.37)
    ..cubicTo(3.66383, 4.37552, 3.65266, 4.38495, 3.645, 4.397)
    ..cubicTo(0.533, 9.046, -0.32, 13.58, 0.099, 18.058)
    ..cubicTo(0.10132, 18.0801, 0.112507, 18.1003, 0.13, 18.114)
    ..cubicTo(1.9416, 19.4562, 3.96811, 20.4808, 6.123, 21.144)
    ..cubicTo(6.1541, 21.153, 6.18752, 21.1419, 6.207, 21.116)
    ..cubicTo(6.67023, 20.4865, 7.08031, 19.8195, 7.433, 19.122)
    ..cubicTo(7.44294, 19.1027, 7.44415, 19.08, 7.43632, 19.0598)
    ..cubicTo(7.42848, 19.0395, 7.41235, 19.0236, 7.392, 19.016)
    ..cubicTo(6.74541, 18.7686, 6.11945, 18.4703, 5.52, 18.124)
    ..cubicTo(5.49768, 18.1111, 5.4833, 18.0879, 5.48169, 18.0621)
    ..cubicTo(5.48009, 18.0364, 5.49146, 18.0116, 5.512, 17.996)
    ..cubicTo(5.638, 17.902, 5.764, 17.804, 5.884, 17.705)
    ..cubicTo(5.90593, 17.687, 5.93623, 17.6831, 5.962, 17.695)
    ..cubicTo(9.889, 19.488, 14.142, 19.488, 18.023, 17.695)
    ..cubicTo(18.0488, 17.6824, 18.0797, 17.6859, 18.102, 17.704)
    ..cubicTo(18.222, 17.804, 18.348, 17.902, 18.475, 17.996)
    ..cubicTo(18.4956, 18.0114, 18.5072, 18.0362, 18.5058, 18.0619)
    ..cubicTo(18.5044, 18.0876, 18.4902, 18.1109, 18.468, 18.124)
    ..cubicTo(17.8699, 18.4732, 17.2433, 18.7713, 16.595, 19.015)
    ..cubicTo(16.5746, 19.0228, 16.5585, 19.0389, 16.5506, 19.0594)
    ..cubicTo(16.5428, 19.0798, 16.544, 19.1025, 16.554, 19.122)
    ..cubicTo(16.914, 19.82, 17.326, 20.485, 17.779, 21.115)
    ..cubicTo(17.7978, 21.1417, 17.8317, 21.1534, 17.863, 21.144)
    ..cubicTo(20.0215, 20.4828, 22.0513, 19.4581, 23.865, 18.114)
    ..cubicTo(23.8829, 18.1014, 23.8945, 18.0817, 23.897, 18.06)
    ..cubicTo(24.397, 12.883, 23.059, 8.386, 20.348, 4.4)
    ..cubicTo(20.3417, 4.38656, 20.3306, 4.37589, 20.317, 4.37)
    ..lineTo(20.317, 4.37)
    ..close()
    ..moveTo(8.02, 15.331)
    ..cubicTo(6.837, 15.331, 5.863, 14.245, 5.863, 12.911)
    ..cubicTo(5.863, 11.579, 6.819, 10.493, 8.02, 10.493)
    ..cubicTo(9.23, 10.493, 10.196, 11.588, 10.177, 12.912)
    ..cubicTo(10.177, 14.245, 9.221, 15.331, 8.02, 15.331)
    ..close()
    ..moveTo(15.995, 15.331)
    ..cubicTo(14.812, 15.331, 13.838, 14.245, 13.838, 12.911)
    ..cubicTo(13.838, 11.579, 14.793, 10.493, 15.995, 10.493)
    ..cubicTo(17.205, 10.493, 18.171, 11.588, 18.152, 12.912)
    ..cubicTo(18.152, 14.245, 17.206, 15.331, 15.995, 15.331)
    ..lineTo(15.995, 15.331)
    ..close();
  static final _yellow = Path()
    ..moveTo(43.611, 20.083)
    ..lineTo(42, 20.083)
    ..lineTo(42, 20)
    ..lineTo(24, 20)
    ..lineTo(24, 28)
    ..lineTo(35.303, 28)
    ..cubicTo(33.654, 32.657, 29.223, 36, 24, 36)
    ..cubicTo(17.373, 36, 12, 30.627, 12, 24)
    ..cubicTo(12, 17.373, 17.373, 12, 24, 12)
    ..cubicTo(27.059, 12, 29.842, 13.154, 31.961, 15.039)
    ..lineTo(37.618, 9.382)
    ..cubicTo(34.046, 6.053, 29.268, 4, 24, 4)
    ..cubicTo(12.955, 4, 4, 12.955, 4, 24)
    ..cubicTo(4, 35.045, 12.955, 44, 24, 44)
    ..cubicTo(35.045, 44, 44, 35.045, 44, 24)
    ..cubicTo(44, 22.659, 43.862, 21.35, 43.611, 20.083)
    ..close();
  static final _red = Path()
    ..moveTo(6.306, 14.691)
    ..lineTo(12.877, 19.51)
    ..cubicTo(14.655, 15.108, 18.961, 12, 24, 12)
    ..cubicTo(27.059, 12, 29.842, 13.154, 31.961, 15.039)
    ..lineTo(37.618, 9.382)
    ..cubicTo(34.046, 6.053, 29.268, 4, 24, 4)
    ..cubicTo(16.318, 4, 9.656, 8.337, 6.306, 14.691)
    ..close();
  static final _green = Path()
    ..moveTo(24, 44)
    ..cubicTo(29.166, 44, 33.86, 42.023, 37.409, 38.808)
    ..lineTo(31.219, 33.57)
    ..cubicTo(29.1435, 35.1484, 26.6075, 36.0021, 24, 36)
    ..cubicTo(18.798, 36, 14.381, 32.683, 12.717, 28.054)
    ..lineTo(6.195, 33.079)
    ..cubicTo(9.505, 39.556, 16.227, 44, 24, 44)
    ..close();
  static final _blue = Path()
    ..moveTo(43.611, 20.083)
    ..lineTo(42, 20.083)
    ..lineTo(42, 20)
    ..lineTo(24, 20)
    ..lineTo(24, 28)
    ..lineTo(35.303, 28)
    ..cubicTo(34.5142, 30.2164, 33.0934, 32.1532, 31.216, 33.571)
    ..lineTo(37.406, 38.809)
    ..cubicTo(36.971, 39.205, 44, 34, 44, 24)
    ..cubicTo(44, 22.659, 43.862, 21.35, 43.611, 20.083)
    ..close();
}
