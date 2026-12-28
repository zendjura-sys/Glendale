// GC ID у застосунку: лого на вході, повна реєстрація поштою, крок «Завершіть реєстрацію» після
// Google/Discord і картка GC ID у налаштуваннях. Знімки — лише локально (GC_SHOTS=dir).
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/auth_screen.dart';
import 'package:gamecon/gcid.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  Future<void> shot(WidgetTester tester, GlobalKey key, String name) async {
    if (out == null) return;
    await tester.runAsync(() async {
      final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final image = await boundary.toImage(pixelRatio: 1);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      File('$out/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
    });
  }

  Future<GlobalKey> pump(WidgetTester tester, Widget child, {Size size = const Size(1170, 2532)}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final key = GlobalKey();
    await tester.pumpWidget(MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: gameConTheme(),
      home: RepaintBoundary(key: key, child: child),
    ));
    await tester.pump(const Duration(milliseconds: 400));
    // Картинки (щит і лого GC ID) декодуються поза фейковим часом тесту.
    await tester.runAsync(() async {
      for (final e in find.byType(Image).evaluate()) {
        await precacheImage((e.widget as Image).image, e);
      }
    });
    await tester.pump();
    return key;
  }

  testWidgets('вхід із лого GC ID і повна реєстрація поштою', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    final key = await pump(tester, AuthScreen(session: session));
    expect(find.bySemanticsLabel('GC ID Protect'), findsOneWidget);
    // Привітання — за часом доби, без імені: збережених акаунтів немає.
    expect(find.textContaining(RegExp(r'^(Доброго|Добрий|Нічна|Ще одна|Готові)')), findsOneWidget);
    expect(find.text('Соцмережа, де свої поруч'), findsNothing);
    final forgot = tester.getCenter(find.text('Забули пароль?'));
    final recovery = tester.getCenter(find.text('Інші способи'));
    expect(forgot.dy, closeTo(recovery.dy, 1));
    expect(forgot.dx, lessThan(recovery.dx));
    expect(forgot.dy, greaterThan(tester.getBottomLeft(find.text('Увійти')).dy));
    await shot(tester, key, 'app-login');

    await tester.tap(find.text('Реєстрація'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Дата народження'), findsOneWidget);
    expect(find.text('Створити GC ID'), findsOneWidget);
    await shot(tester, key, 'app-register');

    // Без дати народження й згоди форма не йде на сервер.
    await tester.ensureVisible(find.text('Створити GC ID'));
    await tester.tap(find.text('Створити GC ID'));
    await tester.pump();
    expect(find.text('Вкажіть дату народження.'), findsOneWidget);
  });

  testWidgets('обидва способи відновлення в один рядок на ширині 320', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    final key = await pump(tester, AuthScreen(session: session), size: const Size(960, 1920));
    final first = tester.getRect(find.text('Забули пароль?'));
    final second = tester.getRect(find.text('Інші способи'));
    expect(first.center.dy, closeTo(second.center.dy, 1));
    expect(first.right, lessThan(second.left));
    expect(second.right, lessThan(320));
    await shot(tester, key, 'app-login-small');
  });

  testWidgets('після Google/Discord — крок «Завершіть реєстрацію»', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance());
    final key = await pump(
      tester,
      AuthScreen(session: session, previewRegistration: const {
        'provider': 'discord',
        'label': 'Discord',
        'first_name': 'Олена',
        'last_name': '',
        'email': 'olena@example.com',
        'username': 'olena',
        'min_age': 13,
      }),
    );
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Завершіть реєстрацію'), findsOneWidget);
    expect(find.text('olena@example.com'), findsOneWidget);
    expect(find.text('Google'), findsNothing);
    await shot(tester, key, 'app-register-complete');
  });

  testWidgets('картка GC ID у налаштуваннях акаунта', (tester) async {
    final key = await pump(
      tester,
      Scaffold(
        body: Padding(
          padding: const EdgeInsets.all(16),
          child: GcIdCard(gcid: const {
            'id': 'GC-7K2Q-9M4X',
            'apps': ['Сайт', 'Android', 'Годинник', 'ПК-програма'],
            'methods': [
              {'provider': 'email', 'label': 'Пошта й пароль', 'connected': true},
              {'provider': 'google', 'label': 'Google', 'connected': true},
              {'provider': 'discord', 'label': 'Discord', 'connected': false},
            ],
          }),
        ),
      ),
      size: const Size(1170, 900),
    );
    expect(find.text('GC-7K2Q-9M4X'), findsOneWidget);
    await shot(tester, key, 'app-gcid-card');
  });
}
