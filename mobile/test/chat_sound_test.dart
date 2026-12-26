import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/notify_actions.dart';

void main() {
  test('канал Android — один на звук, лише для справжніх мелодій', () {
    expect(chatSoundChannel(null), isNull);
    expect(chatSoundChannel('off'), isNull);
    expect(chatSoundChannel('siren'), isNull);
    for (final key in soundNames.keys.where((k) => k != 'off')) {
      final channel = chatSoundChannel(key)!;
      expect(channel.id, 'chat_$key');
      expect(channel.sound!.sound, 'chat_$key');
      // Без файлу з такою назвою Android мовчав би.
      expect(File('android/app/src/main/res/raw/chat_$key.ogg').existsSync(), isTrue);
    }
  });
}
