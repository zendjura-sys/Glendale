// «Це не ваш друг …» (T51): вигляд попередження й скарга з готовою причиною. Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/lookalike.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

class _Api extends Api {
  _Api() : super(() => 'token');
  final sent = <Object?>[];

  @override
  Future<Map<String, dynamic>> post(String path, [Object? body]) async {
    sent.addAll([path, body]);
    return {};
  }
}

class _Session extends Session {
  _Session(super.prefs);
  final fake = _Api();

  @override
  Api get api => fake;
}

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['GC_SHOTS'];

  for (final (name, light, width, scale) in [('dark', false, 393.0, 1.0), ('light', true, 393.0, 1.0), ('big320', true, 320.0, 1.5)]) {
    testWidgets('двійник: $name', (tester) async {
      palette = light ? arcticPalette : neonPalette;
      addTearDown(() => palette = neonPalette);
      SharedPreferences.setMockInitialValues({'token': 'token'});
      tester.view.physicalSize = Size(width * 2, 1700);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      final session = _Session(await SharedPreferences.getInstance());
      final key = GlobalKey();
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: AppScope(
          session: session,
          player: TrackPlayer(),
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale), disableAnimations: true),
              child: ColoredBox(color: light ? const Color(0xFFDCE4F0) : const Color(0xFF16233C), child: child!),
            ),
            home: Scaffold(
              backgroundColor: Colors.transparent,
              body: ListView(padding: const EdgeInsets.all(14), children: const [
                LookalikeNotice(lookalike: {'username': 'darkknight', 'name': 'Ігор Сомко', 'who': 'friend', 'by': 'both'}, username: 'darkkn1ght', name: 'Ігор Сомко'),
                SizedBox(height: 12),
                LookalikeNotice(lookalike: {'username': 'boss', 'name': 'Олена Вайнвуд', 'who': 'leader', 'by': 'avatar'}, username: 'qwerty', name: 'Лев'),
              ]),
            ),
          ),
        ),
      ));
      await tester.pump(const Duration(milliseconds: 300));
      expect(tester.takeException(), isNull);
      await expectReadable(tester);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/double-$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }
      if (name == 'dark') {
        await tester.tap(find.text('Поскаржитися: видає себе за іншого').first);
        await tester.pumpAndSettle();
        expect(find.text('Видає себе за @darkknight'), findsOneWidget);
        await tester.ensureVisible(find.text('Надіслати скаргу'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Надіслати скаргу'));
        await tester.pump(const Duration(seconds: 1));
        expect(session.fake.sent.first, '/api/v1/users/darkkn1ght/report');
        expect(session.fake.sent.last, {'reason': 'impersonation', 'comment': 'Видає себе за @darkknight'});
      }
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 11));
    });
  }
}
