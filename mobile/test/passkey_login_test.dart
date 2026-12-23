import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/auth_screen.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Api extends Api {
  _Api() : super(() => null);
  @override
  Future<Map<String, dynamic>> get(
    String path, {
    Map<String, String>? headers,
  }) async {
    expect(path, '/api/v1/auth/passkey/status');
    return {'enabled': true};
  }

  @override
  Future<Map<String, dynamic>> post(
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    if (path == '/api/v1/auth/passkey/options') {
      return {
        'ticket': 'example',
        'options': {'challenge': 'test'},
      };
    }
    expect(path, '/api/v1/auth/passkey/verify');
    expect(body?['ticket'], 'example');
    expect(body?['credential'], {'id': 'test'});
    return {'two_factor': true, 'ticket': 'second'};
  }
}

class _Session extends Session {
  _Session(super.prefs);
  final _api = _Api();
  @override
  Api get api => _api;
}

void main() {
  testWidgets('Ключ доступу передає відповідь у звичайний потік 2FA', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final session = _Session(await SharedPreferences.getInstance());
    const channel = MethodChannel('gamecon/app');
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (
      call,
    ) async {
      if (call.method == 'passkeyAvailable') return true;
      expect(call.method, 'passkeyLogin');
      expect(call.arguments, '{"challenge":"test"}');
      return '{"id":"test"}';
    });
    await tester.pumpWidget(
      MaterialApp(
        theme: gameConTheme(),
        home: AuthScreen(session: session),
      ),
    );
    await tester.pump(const Duration(milliseconds: 400));
    final button = find.text('Увійти з ключем доступу');
    await tester.ensureVisible(button);
    await tester.pump();
    await tester.tap(button);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Код підтвердження'), findsWidgets);
    expect(find.text('Увійти з ключем доступу'), findsNothing);
  });
}
