import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/tactic_board.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Дошка розмови: гість малює й скаржиться, а чистить і міняє тло лише ведучий.
void main() {
  Future<void> open(WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Я'};
    tester.view.physicalSize = const Size(1170, 4200);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(AppScope(session: session, player: TrackPlayer(), child: const MaterialApp(home: Scaffold(body: TacticBoardScreen(id: '5')))));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  http.Client client(bool host) => MockClient((_) async => http.Response(
        jsonEncode({'id': 5, 'title': 'Дошка розмови', 'map_label': 'Чиста дошка', 'version': 1, 'saved': false, 'mine': host, 'room': 'call-3', 'can_edit': true, 'can_clear': host, 'can_image': host, 'image': null, 'chat_id': 9, 'strokes': <dynamic>[]}),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      ));

  testWidgets('ведучий', (tester) => http.runWithClient(() async {
        await open(tester);
        expect(find.byTooltip('Очистити'), findsOneWidget);
        expect(find.text('Скріншот на тло'), findsOneWidget);
        expect(find.text('Надіслати в чат'), findsOneWidget);
        expect(find.text('Стрілка'), findsOneWidget);
        expect(find.text('Поскаржитися'), findsNothing);
      }, () => client(true)));

  testWidgets('гість', (tester) => http.runWithClient(() async {
        await open(tester);
        expect(find.byTooltip('Очистити'), findsNothing);
        expect(find.text('Скріншот на тло'), findsNothing);
        expect(find.text('Поскаржитися'), findsOneWidget);
      }, () => client(false)));
}
