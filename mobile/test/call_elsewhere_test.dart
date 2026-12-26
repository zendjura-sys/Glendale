import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/voice_room.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Смужка «Ви в дзвінку на комп’ютері — перейти сюди».
void main() {
  for (final talking in [true, false]) {
    testWidgets(talking ? 'пропонує забрати розмову й ховається' : 'без дзвінка нічого немає', (tester) => http.runWithClient(() async {
          SharedPreferences.setMockInitialValues({});
          final session = Session(await SharedPreferences.getInstance())
            ..me = {'id': 1, 'name': 'Я'};
          await tester.pumpWidget(AppScope(session: session, player: TrackPlayer(), child: const MaterialApp(home: Scaffold(body: CallElsewhereBar()))));
          await tester.pump(const Duration(seconds: 2));
          await tester.pump(const Duration(milliseconds: 100));
          expect(find.text('Перейти сюди'), talking ? findsOneWidget : findsNothing);
          expect(tester.takeException(), isNull);
          if (!talking) return;
          expect(find.text('Ви в дзвінку на комп’ютері'), findsOneWidget);
          await tester.tap(find.byTooltip('Сховати'));
          await tester.pump();
          expect(find.text('Перейти сюди'), findsNothing);
        }, () => MockClient((_) async => http.Response(
              jsonEncode({'current': talking ? {'id': 7, 'conversation_id': 3, 'title': 'Олег Коваль', 'device_label': 'на комп’ютері'} : null}),
              200,
              headers: {'content-type': 'application/json; charset=utf-8'},
            ))));
  }
}
