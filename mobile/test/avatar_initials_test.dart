import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/widgets.dart';

void main() {
  test('літери на аватарі — без дужок тегу', () {
    expect(Avatar.initials('[SCL] Scaletta Family'), 'SS');
    expect(Avatar.initials('Олена Коваленко'), 'ОК');
    expect(Avatar.initials('Марк'), 'МА');
    expect(Avatar.initials('[]'), '?');
  });
}
