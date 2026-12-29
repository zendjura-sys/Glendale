import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/notify_actions.dart';

void main() {
  test('мелодія сповіщення — коректний WAV', () {
    final bytes = NotifySounds.wav([(880, null, 0, 0.16, 'sine', 0.18), (1200, 380, 0.1, 0.2, 'square', 0.06)]);
    expect(String.fromCharCodes(bytes.sublist(0, 4)), 'RIFF');
    expect(String.fromCharCodes(bytes.sublist(8, 12)), 'WAVE');
    expect(bytes.length, greaterThan(44 + 22050 * 2 * 0.3));
  });

  test('звук категорії: свій, загальний або тиша', () {
    final prefs = {'notify_sound': 'pixel', 'notify_sounds': {'game': 'arcade', 'family': 'default', 'call': 'off'}};
    expect(NotifySounds.choose(prefs, 'game'), 'arcade');
    expect(NotifySounds.choose(prefs, 'family'), 'pixel');
    expect(NotifySounds.choose(prefs, 'call'), isNull);
    expect(NotifySounds.choose(prefs, null), 'pixel');
  });

  test('дії зі сповіщення читаються з JSON push', () {
    final actions = ActionNotifications.actionsOf({'actions': '[{"key":"reply","label":"Відповісти","input":"body"}]'});
    expect(actions.single['key'], 'reply');
    expect(ActionNotifications.actionsOf({'actions': 'зламано'}), isEmpty);
  });
}
