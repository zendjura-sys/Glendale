import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat_fun.dart';
import 'package:gamecon/voice_room.dart';

void main() {
  testWidgets('власні емодзі групи стають картинками, решта — текст', (tester) async {
    final widget = emojiText('gg :fam_gg: wp', {'fam_gg': 'https://example.com/e.png'}, const TextStyle());
    expect(widget, isA<Text>());
    final span = (widget as Text).textSpan! as TextSpan;
    expect(span.children!.length, 3);
    expect(span.children![1], isA<WidgetSpan>());
    expect(emojiText('просто текст', const {}, const TextStyle()), isA<Text>());
  });

  test('ключ живої кімнати й рація', () {
    final call = VoiceCall.instance;
    expect(call.liveKey, isNull);
    expect(call.pttActive, isFalse);
    call.ptt = true;
    expect(call.pttActive, isTrue);
    call.ptt = false;
    expect(call.volumeOf('u5'), 100);
  });
}
