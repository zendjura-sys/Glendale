// Звіти про помилки: черга на телефоні, пачки, повтор після збою мережі, без мережевого «шуму».
import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/error_reporter.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<ErrorReporter> _reporter(List<List<Map<String, dynamic>>> sent, {bool fail = false}) async {
  SharedPreferences.setMockInitialValues({});
  return ErrorReporter(
    prefs: await SharedPreferences.getInstance(),
    version: '1.2612.6.5',
    platform: 'android',
    route: () => '/feed?tab=friends',
    live: true,
    send: (reports) async {
      if (fail) throw const SocketException('offline');
      sent.add(reports);
    },
  );
}

void main() {
  test('помилка йде в чергу й надсилається з версією, платформою й розділом без параметрів', () async {
    final sent = <List<Map<String, dynamic>>>[];
    final reporter = await _reporter(sent);
    reporter.record(StateError('Зламалося'), StackTrace.current, kind: 'crash');
    await reporter.flush();

    expect(sent, hasLength(1));
    final report = sent.single.single;
    expect(report['platform'], 'android');
    expect(report['app_version'], '1.2612.6.5');
    expect(report['kind'], 'crash');
    expect(report['route'], '/feed');
    expect(report['message'], contains('Зламалося'));
    expect(reporter.prefs.getString(ErrorReporter.queueKey), isNull);
  });

  test('мережеві збої не надсилаються', () async {
    final sent = <List<Map<String, dynamic>>>[];
    final reporter = await _reporter(sent);
    reporter.record(const SocketException('Failed host lookup'), null, kind: 'crash');
    reporter.record(TimeoutException('повільно'), null, kind: 'error');
    await reporter.flush();
    expect(sent, isEmpty);
  });

  test('однакова помилка — не більше трьох разів за запуск; черга обмежена', () async {
    final sent = <List<Map<String, dynamic>>>[];
    final reporter = await _reporter(sent);
    for (var i = 0; i < 10; i++) {
      reporter.record(StateError('Та сама'), null, kind: 'error');
    }
    for (var i = 0; i < 30; i++) {
      reporter.record(StateError('Різна $i'), null, kind: 'error');
    }
    await reporter.flush();
    final all = [for (final batch in sent) ...batch];
    expect(all, hasLength(ErrorReporter.maxQueue));
    expect(sent.every((batch) => batch.length <= 10), isTrue);
  });

  test('без мережі черга лишається до наступної спроби', () async {
    final sent = <List<Map<String, dynamic>>>[];
    final offline = await _reporter(sent, fail: true);
    offline.record(StateError('Офлайн'), null, kind: 'crash');
    await offline.flush();
    expect(offline.prefs.getString(ErrorReporter.queueKey), contains('Офлайн'));

    final online = ErrorReporter(prefs: offline.prefs, version: '1', platform: 'android', live: true, send: (r) async => sent.add(r));
    await online.flush();
    expect(sent.single.single['message'], contains('Офлайн'));
    expect(online.prefs.getString(ErrorReporter.queueKey), isNull);
  });

  test('вильоти від системи: перший запуск лише запам’ятовує час, далі кожен випадок іде у звіт', () async {
    final sent = <List<Map<String, dynamic>>>[];
    final reporter = await _reporter(sent);
    final info = {
      'device': 'Xiaomi M2101',
      'now': 1000,
      'exits': [
        {'reason': 'anr', 'description': 'Input dispatching timed out', 'trace': 'main: online.gamecon', 'memory_mb': 300},
      ],
    };
    reporter.recordExits(info);
    await reporter.flush();
    expect(sent, isEmpty);
    expect(reporter.prefs.getInt(ErrorReporter.exitsKey), 1000);

    reporter.recordExits(info);
    await reporter.flush();
    final report = sent.single.single;
    expect(report['kind'], 'crash');
    expect(report['device'], 'Xiaomi M2101');
    expect(report['message'], contains('anr: Input dispatching timed out'));
    expect(report['stack'], contains('online.gamecon'));
  });
}
