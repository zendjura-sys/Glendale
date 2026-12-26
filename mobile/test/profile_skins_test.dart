import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/profile_skins.dart';

void main() {
  test('підказка, як відкрити закритий скін', () {
    expect(skinLockHint({'unlock': 'plus'}), 'У GameCon+');
    expect(skinLockHint({'unlock': 'level', 'level': 20}), 'З 20 рівня профілю');
  });
}
