// Реєстрація з увімкненим підтвердженням пошти: застосунок не викидає на вхід,
// а показує екран «Підтвердіть пошту» з повторним листом і виходом.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/verify_email.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);

  test('екран потрібен лише коли сайт вимагає підтвердження, а пошту ще не підтверджено', () async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    expect(session.needsEmailVerification, isFalse);
    session.me = {'email_verification_required': true, 'email_verified': false};
    expect(session.needsEmailVerification, isTrue);
    session.me = {'email_verification_required': true, 'email_verified': true};
    expect(session.needsEmailVerification, isFalse);
    session.me = {'email_verification_required': false, 'email_verified': false};
    expect(session.needsEmailVerification, isFalse);
  });

  testWidgets('екран підтвердження показує пошту й кнопки', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    session.me = {'email': 'olya@gamecon.test', 'email_verification_required': true, 'email_verified': false};
    var signedOut = false;
    await tester.pumpWidget(MaterialApp(
      theme: gameConTheme(),
      home: VerifyEmailScreen(session: session, onSignOut: () async => signedOut = true),
    ));
    expect(find.text('Підтвердіть пошту'), findsOneWidget);
    expect(find.textContaining('olya@gamecon.test'), findsOneWidget);
    expect(find.text('Я підтвердив пошту'), findsOneWidget);
    expect(find.text('Надіслати лист ще раз'), findsOneWidget);
    await tester.tap(find.text('Вийти'));
    await tester.pump();
    expect(signedOut, isTrue);
  });
}
