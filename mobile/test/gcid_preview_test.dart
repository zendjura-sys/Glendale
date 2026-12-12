// GC ID у застосунку: лого на вході, повна реєстрація поштою, крок «Завершіть реєстрацію» після
// Google/Discord і картка GC ID у налаштуваннях. Знімки — лише локально (GC_SHOTS=dir).
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/auth_screen.dart';
import 'package:gamecon/gcid.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<void> _font(String family, String path) async {
  final loader = FontLoader(family)..addFont(Future.value(ByteData.sublistView(File(path).readAsBytesSync())));
  await loader.load();
}

void main() {
  final out = Platform.environment['GC_SHOTS'];

  Future<void> fonts() async {
    if (out == null) return;
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold']) {
      await _font('Onest', 'fonts/Onest-$w.ttf');
    }
    final lucide = '${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/lucide_icons_flutter-3.1.21/assets';
    await _font('packages/lucide_icons_flutter/Lucide', '$lucide/lucide.ttf');
  }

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
    await fonts();
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final key = GlobalKey();
    await tester.pumpWidget(MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: ThemeData(brightness: Brightness.dark, fontFamily: 'Onest', scaffoldBackgroundColor: voidColor),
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
    await shot(tester, key, 'app-login');

    await tester.tap(find.text('Реєстрація'));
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
