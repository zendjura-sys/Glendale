import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/password_reset.dart';
import 'package:gamecon/theme.dart';

class _Api extends Api {
  _Api() : super(() => null);
  final requests = <String>[];
  @override
  Future<Map<String, dynamic>> post(
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    requests.add(path);
    expect(body?['email'], 'demo@example.org');
    if (path.endsWith('reset')) {
      expect(body?['code'], '123456');
      expect(body?['password_confirmation'], body?['password']);
      throw ApiException('Код недійсний');
    }
    return {'ok': true};
  }
}

void main() {
  testWidgets('Відновлення пароля без браузера', (tester) async {
    final api = _Api();
    await tester.pumpWidget(
      MaterialApp(
        theme: gameConTheme(),
        home: Scaffold(
          body: SingleChildScrollView(
            child: PasswordResetForm(api: api, email: 'demo@example.org'),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Надіслати код'));
    await tester.pumpAndSettle();
    final fields = find.byType(EditableText);
    expect(fields, findsNWidgets(4));
    await tester.enterText(fields.at(1), '123456');
    await tester.enterText(fields.at(2), 'TestPassword1!');
    await tester.tap(find.text('Змінити пароль'));
    await tester.pumpAndSettle();
    expect(api.requests, ['/api/v1/auth/password/code']);
    await tester.enterText(fields.at(3), 'TestPassword1!');
    await tester.tap(find.text('Змінити пароль'));
    await tester.pumpAndSettle();
    expect(api.requests.last, '/api/v1/auth/password/reset');
    expect(find.text('Код недійсний'), findsOneWidget);
  });
}
