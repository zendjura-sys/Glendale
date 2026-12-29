import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat.dart';

void main() {
  test('дві панелі чатів від 680 точок, список 300–380', () {
    expect(MessagesScreen.splitWidth, 680);
    // Розкладний телефон (~700): список не вужчий за 300.
    expect(MessagesScreen.listWidth(700), 300);
    // Вертикальний планшет (~800): пропорційно.
    expect(MessagesScreen.listWidth(800), closeTo(304, 0.1));
    // Великий планшет: не ширший за 380.
    expect(MessagesScreen.listWidth(1400), 380);
  });
}
