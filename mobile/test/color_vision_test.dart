import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/color_vision.dart';
import 'package:gamecon/theme.dart';

void main() {
  tearDown(() => colorVision = 'none');

  test('звичайні кольори — зелений і червоний як були', () {
    colorVision = 'none';
    expect(green.toARGB32(), 0xFF34D399);
    expect(danger.toARGB32(), 0xFFFF4D6D);
    expect(cvdMarks, isFalse);
  });

  test('протанопія й дейтеранопія: «добре» — синє, «погано» — помаранчеве, статуси зі значком', () {
    for (final mode in ['protanopia', 'deuteranopia']) {
      colorVision = mode;
      expect(green.toARGB32(), 0xFF3B82F6);
      expect(danger.toARGB32(), 0xFFF97316);
      expect(cvdMarks, isTrue);
    }
  });
}
