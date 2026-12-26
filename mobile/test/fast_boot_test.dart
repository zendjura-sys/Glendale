// Швидкий старт: зі збереженим профілем перший екран не чекає /api/v1/me — свіжий профіль
// приходить у фоні. Вихід з акаунта — лише коли сервер не визнає токен (401) чи заблокував (403).
import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response _json(Object body, [int status = 200]) => http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

Future<Session> _session({bool cached = true}) async {
  SharedPreferences.setMockInitialValues({
    'token': 'test',
    if (cached) 'me.cache': jsonEncode({'id': 7, 'name': 'Старе імʼя', 'username': 'tonny', 'role': 'user'}),
  });
  return Session(await SharedPreferences.getInstance());
}

Future<void> _settle() async {
  for (var i = 0; i < 20; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('з кешем профілю старт не чекає сервера, свіжий профіль — у фоні', () async {
    final me = Completer<http.Response>();
    await http.runWithClient(() async {
      final session = await _session();
      await session.boot();
      expect(session.ready, isTrue);
      expect(session.token, 'test');
      expect(session.me?['name'], 'Старе імʼя');

      me.complete(
        _json({
          'user': {'id': 7, 'name': 'Нове імʼя', 'username': 'tonny', 'role': 'user'},
        }),
      );
      await _settle();
      expect(session.me?['name'], 'Нове імʼя');
      session.dispose();
    }, () => MockClient((request) => request.url.path == '/api/v1/me' ? me.future : Future.value(_json({}, 404))));
  });

  test('збій сервера після швидкого старту не викидає з акаунта', () async {
    await http.runWithClient(() async {
      final session = await _session();
      await session.boot();
      await _settle();
      expect(session.token, 'test');
      expect(session.me?['name'], 'Старе імʼя');
      session.dispose();
    }, () => MockClient((request) async => _json({'message': 'Помилка'}, 500)));
  });

  test('сервер не визнав токен — вихід на екран входу', () async {
    await http.runWithClient(() async {
      final session = await _session();
      await session.boot();
      await _settle();
      expect(session.token, isNull);
      expect(session.me, isNull);
      session.dispose();
    }, () => MockClient((request) async => _json({'message': 'Сесія закінчилась. Увійдіть знову.'}, 401)));
  });

  test('без кешу старт, як і раніше, чекає профіль', () async {
    await http.runWithClient(
      () async {
        final session = await _session(cached: false);
        await session.boot();
        expect(session.ready, isTrue);
        expect(session.me?['name'], 'Тоні');
        session.dispose();
      },
      () => MockClient(
        (request) async => request.url.path == '/api/v1/me'
            ? _json({
                'user': {'id': 7, 'name': 'Тоні', 'username': 'tonny', 'role': 'user'},
              })
            : _json({}, 404),
      ),
    );
  });
}
