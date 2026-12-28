import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/offline.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  late Directory tmp;

  setUp(() {
    tmp = Directory.systemTemp.createTempSync('gc_offline');
    OfflineCache.dir = tmp;
    OfflineCache.setOwner('token-a');
    Api.online.value = true;
    Outbox.instance.reset();
  });

  tearDown(() => tmp.deleteSync(recursive: true));

  test('читання чекає останній запис своєї стрічки, інший акаунт ізольовано', () async {
    const path = '/api/v1/feed';
    final first = OfflineCache.save(path, {'id': 1});
    final second = OfflineCache.save(path, {'id': 2});
    final read = OfflineCache.read(path);
    OfflineCache.setOwner('token-b');
    expect(await OfflineCache.read(path), isNull);
    expect((await read)?['id'], 2);
    await Future.wait([first, second]);
  });

  test('стрічка, чати й сім’я кешуються, решта — ні', () {
    expect(OfflineCache.cacheable('/api/v1/feed?page=1'), isTrue);
    expect(OfflineCache.cacheable('/api/v1/messages/5'), isTrue);
    expect(OfflineCache.cacheable('/api/v1/site/f/clan/reports'), isTrue);
    expect(OfflineCache.cacheable('/api/v1/messages/5/history?before=3'), isFalse);
    expect(OfflineCache.cacheable('/api/v1/site/u/tonny'), isTrue);
    expect(OfflineCache.cacheable('/api/v1/site/music/library/favorites?page=1'), isTrue);
    expect(OfflineCache.cacheable('/api/v1/site/clans/wolves'), isTrue);
    expect(OfflineCache.cacheable('/api/v1/site/music/search?scope=all&q=x'), isFalse);
    expect(OfflineCache.cacheable('/api/v1/messages/5/shared?kind=links&q=x'), isFalse);
    expect(OfflineCache.cacheable('/api/v1/search?q=x'), isFalse);
    expect(OfflineCache.fingerprint('abc'), OfflineCache.fingerprint('abc'));
  });

  test('сайт оновлюється — збережене й черга, а звичайна відмова 503 режиму не вмикає', () async {
    final api = Api(() => 'token-a');
    Future<Map<String, dynamic>> ask(String path, http.Response answer) => http.runWithClient(() => api.get(path), () => MockClient((_) async => answer));
    const json = {'content-type': 'application/json'};
    await ask('/api/v1/feed', http.Response('{"posts":[1]}', 200, headers: json));
    final cached = await ask('/api/v1/feed', http.Response('{"message":"Service Unavailable"}', 503, headers: json));
    expect(cached['_offline'], isTrue);
    expect((Api.updating, Api.online.value), (true, false));
    await expectLater(ask('/api/v1/friends', http.Response('<html>', 503)), throwsA(predicate((e) => e is ApiException && Outbox.waits(e))));

    await ask('/api/v1/feed', http.Response('{"posts":[2]}', 200, headers: json));
    expect((Api.updating, Api.online.value), (false, true));
    await expectLater(ask('/api/v1/calls', http.Response('{"message":"calls are off"}', 503, headers: json)), throwsA(isA<ApiException>()));
    expect(Api.updating, isFalse);
  });

  test('без мережі GET віддає збережене з позначкою _offline', () async {
    final api = Api(() => 'token-a');
    await http.runWithClient(() => api.get('/api/v1/feed'), () => MockClient((_) async => http.Response('{"posts":[{"id":1}]}', 200, headers: {'content-type': 'application/json'})));
    final cached = await http.runWithClient(() => api.get('/api/v1/feed'), () => MockClient((_) async => throw const SocketException('offline')));
    expect(cached['posts'], [
      {'id': 1},
    ]);
    expect(cached['_offline'], isTrue);
    expect(Api.online.value, isFalse);

    // Інший акаунт чужого кешу не бачить.
    final other = Api(() => 'token-b');
    expect(
      () => http.runWithClient(() => other.get('/api/v1/feed'), () => MockClient((_) async => throw const SocketException('offline'))),
      throwsA(isA<ApiException>()),
    );
  });

  test('черга: без мережі чекає, зі зв’язком надсилає, відмову сервера прибирає', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final api = Api(() => 'token-a');
    await Outbox.instance.attach(api, prefs, listen: false);
    final proof = File('${tmp.path}/proof.png')..writeAsBytesSync([1, 2, 3]);
    await Outbox.instance.add(kind: 'report', path: '/api/v1/site/f/clan/reports', fields: {'type': 'contract'}, files: [(field: 'proofs[]', path: proof.path, name: 'proof.png')], label: 'Звіт');
    await Outbox.instance.add(kind: 'message', path: '/api/v1/messages/7', fields: {'body': 'привіт'});
    expect(prefs.getString('gc_outbox_v1'), contains('привіт'));

    var sent = await http.runWithClient(() => Outbox.instance.flush(), () => MockClient((_) async => throw const SocketException('offline')));
    expect(sent, 0);
    expect(Outbox.instance.jobs, hasLength(2));

    final seen = <String>[];
    sent = await http.runWithClient(Outbox.instance.flush, () => MockClient((request) async {
          seen.add(request.url.path);
          if (request.url.path.endsWith('/messages/7')) return http.Response.bytes(utf8.encode('{"message":"Чат закрито"}'), 403, headers: {'content-type': 'application/json'});
          return http.Response.bytes(utf8.encode('{"message":"Звіт надіслано."}'), 200);
        }));
    expect(sent, 1);
    expect(seen, ['/api/v1/site/f/clan/reports', '/api/v1/messages/7']);
    expect(Outbox.instance.jobs, isEmpty);
    expect(Outbox.instance.results.value, contains('Чат закрито'));
  });

  testWidgets('черга бесіди видна в розмові, її можна скасувати', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.runAsync(() async {
      await Outbox.instance.attach(Api(() => 'token-a'), prefs, listen: false);
      await Outbox.instance.add(kind: 'message', path: '/api/v1/messages/7', fields: {'body': 'до зустрічі'}, label: 'до зустрічі');
      await Outbox.instance.add(kind: 'message', path: '/api/v1/messages/8', fields: {'body': 'інша бесіда'}, label: 'інша бесіда');
    });
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: QueuedMessages(path: '/api/v1/messages/7'))));
    expect(find.text('до зустрічі'), findsOneWidget);
    expect(find.text('інша бесіда'), findsNothing);
    expect(find.text('Очікує мережі'), findsOneWidget);

    await tester.runAsync(() async {
      await tester.tap(find.byTooltip('Скасувати'));
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    await tester.pump();
    expect(find.text('до зустрічі'), findsNothing);
    expect(Outbox.instance.of('message').map((j) => j.label), ['інша бесіда']);
  });

  test('відповідь зі шторки без мережі лягає в чергу застосунку', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await Outbox.enqueueStored(prefs, token: 'token-a', path: '/api/v1/messages/9', fields: {'body': 'буду'}, label: 'буду');
    await Outbox.instance.attach(Api(() => 'token-a'), prefs, listen: false);
    final job = Outbox.instance.of('message', '/api/v1/messages/9').single;
    expect(job.fields['body'], 'буду');
    expect(job.owner, OfflineCache.owner);
  });

  test('збій сервера лишає запис у черзі, повтор іде з тим самим client_key', () async {
    SharedPreferences.setMockInitialValues({});
    final sent = <String>[];
    var status = 503;
    MockClient client() => MockClient((request) async {
          sent.add(RegExp(r'name="client_key"\r\n\r\n(\w+)').firstMatch(request.body)?.group(1) ?? '');
          return http.Response('{"message":"x"}', status, headers: {'content-type': 'application/json'});
        });
    final outbox = Outbox.instance;
    await outbox.attach(Api(() => 'token-a'), await SharedPreferences.getInstance(), listen: false);
    await outbox.add(kind: 'message', path: '/api/v1/messages/5', fields: {'body': 'привіт'});
    await http.runWithClient(outbox.flush, client);
    expect(outbox.jobs, hasLength(1));
    status = 201;
    await http.runWithClient(outbox.flush, client);
    expect(outbox.jobs, isEmpty);
    expect(sent.first, isNotEmpty);
    expect(sent.toSet(), hasLength(1));
  });
}
