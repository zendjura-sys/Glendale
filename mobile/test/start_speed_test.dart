import 'dart:math';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/start_speed.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Always implements Random {
  @override
  int nextInt(int max) => 0;
  @override
  bool nextBool() => false;
  @override
  double nextDouble() => 0;
}

class _Clock implements Stopwatch {
  int ms = 0;
  @override
  int get elapsedMilliseconds => ms;
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

void main() {
  test('міряємо лише людей з акаунтом і лише якщо статистику не вимкнено', () async {
    SharedPreferences.setMockInitialValues({'token': 't'});
    final prefs = await SharedPreferences.getInstance();
    expect(StartSpeed.wanted(prefs, random: _Always()), isTrue);
    await prefs.setBool(StartSpeed.prefKey, false);
    expect(StartSpeed.wanted(prefs, random: _Always()), isFalse);
    await prefs.setBool(StartSpeed.prefKey, true);
    await prefs.remove('token');
    expect(StartSpeed.wanted(prefs, random: _Always()), isFalse);
  });

  Future<List<Map<String, dynamic>>> run(WidgetTester tester, {required int age, required bool fresh}) async {
    final sent = <Map<String, dynamic>>[];
    final clock = _Clock();
    final speed = StartSpeed(version: '1.2.3', platform: 'android', send: (b) async => sent.add(b), clock: clock);
    clock.ms = 100;
    speed.native(age: age, memory: 3700, lowRam: false);
    clock.ms = 700;
    speed.firstScreen();
    clock.ms = 1500;
    if (fresh) speed.freshData();
    await tester.pump(const Duration(seconds: 31));
    // Другий прихід у стрічку нічого не додає.
    speed.freshData();
    await tester.pump(const Duration(seconds: 31));
    return sent;
  }

  testWidgets('один замір від початку процесу, без особи', (tester) async {
    await tester.pumpWidget(const SizedBox());
    expect(await run(tester, age: 400, fresh: true), [
      {'platform': 'android', 'version': '1.2.3', 'device': 'low', 'first_ms': 1000, 'fresh_ms': 1800},
    ]);
    expect(await run(tester, age: 400, fresh: false), [
      {'platform': 'android', 'version': '1.2.3', 'device': 'low', 'first_ms': 1000},
    ]);
    // Процес давно розбудило сповіщення — це не запуск.
    expect(await run(tester, age: 90000, fresh: true), isEmpty);
  });
}
