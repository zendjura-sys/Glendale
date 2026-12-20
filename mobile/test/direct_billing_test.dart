import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/direct_billing.dart';
import 'package:gamecon/play_billing.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'support/fonts.dart';

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(() async {
    if (out != null) await loadTestFonts();
  });
  testWidgets('канал збірки, згода, рахунок і підтвердження сервера', (tester) async {
    PlayBilling.debugSupported = true;
    addTearDown(() => PlayBilling.debugSupported = null);
    expect(PlayBilling.supported, !directApk);
    final requests = <http.Request>[];
    final api = Api(() => 'demo');
    final key = GlobalKey();
    bool? paid;
    await http.runWithClient(
      () async {
        await tester.binding.setSurfaceSize(const Size(390, 545));
        addTearDown(() => tester.binding.setSurfaceSize(null));
        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: gameConTheme(),
              home: Scaffold(
                body: Builder(
                  builder: (context) => TextButton(
                    onPressed: () async {
                      paid = await showGcSheet<bool>(
                        context,
                        title: 'Підтвердження покупки',
                        builder: (_) => DirectPayment(api: api, product: 'plus_month', input: const {}),
                      );
                    },
                    child: const Text('GameCon+'),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.tap(find.text('GameCon+'));
        await tester.pumpAndSettle();
        if (!directApk) {
          expect(requests, isEmpty);
          expect(find.byType(CheckboxListTile), findsNothing);
          return;
        }
        expect(requests.single.url.path, '/api/v1/direct/billing/plans/plus_month/quote');
        expect(requests.single.headers['X-GameCon-Distribution'], 'direct-apk');
        expect(find.text('GameCon+ · місяць'), findsOneWidget);
        expect(find.text('Підписатися'), findsOneWidget);
        expect(find.text('plata by mono · Visa / Mastercard'), findsOneWidget);
        expect(find.textContaining(RegExp('monobank', caseSensitive: false)), findsNothing);
        expect(find.textContaining('129,00'), findsOneWidget);
        expect(tester.widget<PrimaryButton>(find.byType(PrimaryButton)).onPressed, isNull);
        await tester.tap(find.byType(CheckboxListTile));
        await tester.pumpAndSettle();
        if (out != null) {
          await tester.runAsync(() async {
            final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 2);
            final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
            File('$out/plata-checkout.png').writeAsBytesSync(bytes!.buffer.asUint8List());
            image.dispose();
          });
        }
        await tester.tap(find.byType(PrimaryButton));
        await tester.pumpAndSettle();
        expect(jsonDecode(requests.last.body), {'consent': true, 'expected_amount': 12900, 'expected_credit': 1000});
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
          'quote' => {'name': 'GameCon+ · місяць', 'amount': 12900, 'discount': 1000, 'credit': 1000},
          'purchase' => {'id': 7, 'status': 'pending', 'redirect': 'https://pay.mbnk.biz.example.org'},
          '7' => {'status': 'paid'},
          _ => throw StateError(request.url.path),
        };
        return http.Response.bytes(utf8.encode(jsonEncode(response)), 200, headers: {'content-type': 'application/json; charset=utf-8'});
      }),
    );
  });
}
