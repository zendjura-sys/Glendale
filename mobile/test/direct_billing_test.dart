import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/i18n.dart';
import 'package:gamecon/direct_billing.dart';
import 'package:gamecon/play_billing.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

void main() {
  test('Ukrainian agreement follows the actor, including private profiles', () {
    expect(lastActivity('female', 'вчора'), 'Була в мережі вчора');
    expect(lastActivity('male', 'вчора'), 'Був у мережі вчора');
    for (final value in [null, '', 'unknown']) {
      expect(lastActivity(value, 'вчора'), 'Остання активність вчора');
    }
  });
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    await loadTestFonts();
  });
  testWidgets('канал збірки, згода, рахунок і підтвердження сервера', (
    tester,
  ) async {
    PlayBilling.debugSupported = true;
    addTearDown(() => PlayBilling.debugSupported = null);
    expect(PlayBilling.supported, !directApk);
    final requests = <http.Request>[];
    final api = Api(() => 'demo');
    final key = GlobalKey();
    bool? paid;
    await http.runWithClient(
      () async {
        await tester.binding.setSurfaceSize(const Size(390, 720));
        addTearDown(() => tester.binding.setSurfaceSize(null));
        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: gameConTheme(),
              home: Scaffold(
                body: Container(
                  width: double.infinity,
                  height: double.infinity,
                  alignment: Alignment.topLeft,
                  decoration: const BoxDecoration(
                    image: DecorationImage(
                      image: AssetImage('assets/brand/lobby.webp'),
                      fit: BoxFit.cover,
                      colorFilter: ColorFilter.mode(
                        Colors.black45,
                        BlendMode.darken,
                      ),
                    ),
                  ),
                  child: Builder(
                    builder: (context) => TextButton(
                      onPressed: () async {
                        paid = await showGcSheet<bool>(
                          context,
                          title: 'Підтвердження покупки',
                          builder: (_) => DirectPayment(
                            gender: 'female',
                            api: api,
                            product: 'plus_month',
                            input: const {},
                          ),
                        );
                      },
                      child: const Text('GameCon+'),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        if (out != null) {
          await tester.runAsync(
            () => precacheImage(
              const AssetImage('assets/brand/lobby.webp'),
              tester.element(find.byType(Scaffold)),
            ),
          );
          await tester.pump();
        }
        await tester.tap(find.text('GameCon+'));
        await tester.pumpAndSettle();
        if (!directApk) {
          expect(requests, isEmpty);
          expect(find.byType(CheckboxListTile), findsNothing);
          return;
        }
        expect(find.textContaining('Згодна з умовами'), findsOneWidget);
        expect(find.textContaining('права на відмову'), findsNothing);
        expect(
          requests.single.url.path,
          '/api/v1/direct/billing/plans/plus_month/quote',
        );
        expect(requests.single.headers['X-GameCon-Distribution'], 'direct-apk');
        expect(find.text('GameCon+ · місяць'), findsOneWidget);
        expect(find.text('Підписатися'), findsOneWidget);
        expect(find.text('plata by mono · Visa / Mastercard'), findsOneWidget);
        expect(
          find.textContaining(RegExp('monobank', caseSensitive: false)),
          findsNothing,
        );
        expect(find.text('149,00 ₴'), findsOneWidget);
        expect(find.text('−10,00 ₴'), findsNWidgets(2));
        expect(find.text('129,00 ₴'), findsOneWidget);
        expect(
          tester.widget<PrimaryButton>(find.byType(PrimaryButton)).onPressed,
          isNull,
        );
        await tester.tap(find.byType(CheckboxListTile));
        await tester.pumpAndSettle();
        await expectReadable(tester);
        if (out != null) {
          await tester.runAsync(() async {
            final boundary =
                key.currentContext!.findRenderObject()!
                    as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 2);
            final bytes = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            File('$out/plata-checkout.png')
                .writeAsBytesSync(bytes!.buffer.asUint8List());
            image.dispose();
          });
        }
        await tester.tap(find.byType(PrimaryButton));
        await tester.pumpAndSettle();
        expect(jsonDecode(requests.last.body), {
          'consent': true,
          'expected_amount': 12900,
          'expected_credit': 1000,
        });
        expect(find.text('Відкрити рахунок'), findsNothing);
        await tester.tap(find.byType(PrimaryButton));
        await tester.pumpAndSettle();
        expect(requests.last.url.path, '/api/v1/direct/billing/orders/7');
        expect(paid, true);
        expect(requests.length, 3);
      },
      () => MockClient((request) async {
        requests.add(request);
        final response = switch (request.url.path.split('/').last) {
          'quote' => {
            'name': 'GameCon+ · місяць',
            'amount': 12900,
            'discount': 1000,
            'credit': 1000,
          },
          'purchase' => {
            'id': 7,
            'status': 'pending',
            'redirect': 'https://pay.mbnk.biz.example.org',
          },
          '7' => {'status': 'paid'},
          _ => throw StateError(request.url.path),
        };
        return http.Response.bytes(
          utf8.encode(jsonEncode(response)),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }),
    );
  });
}
