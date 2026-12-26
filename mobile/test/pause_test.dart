import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/pause.dart';

void main() {
  test('Строк паузи: час завершення, без строку або вже минула', () {
    final end = DateTime.now().add(const Duration(hours: 2));
    expect(pauseLabel(end.toUtc().toIso8601String()), contains(end.hour.toString().padLeft(2, '0')));
    expect(pauseLabel('on'), '');
    expect(pauseLabel(DateTime.now().subtract(const Duration(minutes: 1)).toUtc().toIso8601String()), isNull);
    expect(pauseLabel(null), isNull);
    expect(pauseOptions(folder: true).map((o) => o.$1), ['1h', 'morning', 'on']);
  });
}
