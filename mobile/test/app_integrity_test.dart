import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/app_integrity.dart';

class _Api extends Api {
  _Api(this.answer) : super(() => null);
  final Map<String, dynamic> answer;

  @override
  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body]) async {
    expect(path, '/api/v1/auth/integrity');
    expect(body, {'action': 'login'});
    return answer;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('gamecon/app');
  final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  tearDown(() => messenger.setMockMethodCallHandler(channel, null));
  final on = {'enabled': true, 'nonce': 'n', 'project': '123456789012'};

  test('Токен Google їде разом з одноразовим ключем', () async {
    messenger.setMockMethodCallHandler(channel, (call) async {
      expect(call.method, 'integrityToken');
      expect(call.arguments, {'project': '123456789012', 'data': 'login\na@b.c\nn'});
      return 'token';
    });
    expect(await integrityProof(_Api(on), 'login', 'a@b.c'), {'nonce': 'n', 'token': 'token'});
  });

  test('Вимкнено, немає сервісів Google, збій чи зависання: вхід іде без токена', () async {
    var asked = 0;
    messenger.setMockMethodCallHandler(channel, (call) async {
      asked++;
      return null;
    });
    expect(await integrityProof(_Api({'enabled': false}), 'login', 'a@b.c'), isNull);
    expect(asked, 0);
    expect(await integrityProof(_Api(on), 'login', 'a@b.c'), isNull);

    messenger.setMockMethodCallHandler(channel, (call) async => throw PlatformException(code: 'x'));
    expect(await integrityProof(_Api(on), 'login', 'a@b.c'), isNull);

    messenger.setMockMethodCallHandler(channel, (call) => Future<String>.delayed(const Duration(milliseconds: 200), () => 'late'));
    expect(await integrityProof(_Api(on), 'login', 'a@b.c', timeout: const Duration(milliseconds: 20)), isNull);
    await Future<void>.delayed(const Duration(milliseconds: 220));
  });
}
