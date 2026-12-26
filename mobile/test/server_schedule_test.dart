import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/player_path.dart';
import 'package:gamecon/server_schedule.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/shots.dart';

/// Рестарти й вайпи сервера (T120) і «Шлях гравця» (T123).
void main() {
  setUpAll(loadShotFonts);
  late List<String> sent;

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
  }

  Future<void> show(WidgetTester tester, Widget child, Future<void> Function() then, {Map<String, dynamic> reply = const {}, int status = 200}) async {
    sent = [];
    final client = MockClient((r) async {
      sent.add('${r.method} ${r.url.path.split('/site').last} ${r.body}');
      return http.Response.bytes(utf8.encode(jsonEncode(status == 200 ? reply : {'message': 'Не вдалося.'})), status, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    tester.view.physicalSize = const Size(780, 1500);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'username': 'tonny', 'plugins': <String, bool>{}};
      await tester.pumpWidget(RepaintBoundary(
        key: const ValueKey('shot'),
        child: AppScope(
          session: session,
          player: TrackPlayer()..session = session,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: gameConTheme(),
            home: Scaffold(backgroundColor: voidColor, body: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(14, 40, 14, 40), child: child)),
          ),
        ),
      ));
      await settle(tester);
      await then();
      await tester.pumpWidget(const SizedBox());
    }, () => client);
  }

  Map<String, dynamic> item(int id, String kind, String repeats, Duration left, {String? note}) => {'id': id, 'kind': kind, 'repeats': repeats, 'note': note, 'next_at': DateTime.now().add(left).toUtc().toIso8601String()};
  Map<String, dynamic> schedule({bool alerts = false}) => {
        'items': [item(1, 'restart', 'daily', const Duration(minutes: 42)), item(2, 'wipe', 'once', const Duration(days: 3, hours: 5, minutes: 1), note: 'Новий сезон, гроші обнулимо')],
        'alerts': alerts,
        'can_manage': true,
        'verified': true,
      };

  test('відлік: дні, години, секунди', () {
    final now = DateTime(2026, 12, 26, 10);
    expect(countdown(now.add(const Duration(days: 3, hours: 5)), now), '3 дн 5 год');
    expect(countdown(now.add(const Duration(hours: 26, minutes: 7)), now), '26 год 07 хв');
    expect(countdown(now.add(const Duration(minutes: 9, seconds: 41)), now), '09:41');
    expect(countdown(now, now), isNull);
    expect(pathPeriod('2026-03-10T12:00:00Z', '2026-03-20T12:00:00Z'), 'бер. 2026');
    expect(pathPeriod('2026-03-10T12:00:00Z', '2026-05-20T12:00:00Z'), 'бер. 2026 — трав. 2026');
    expect(pathPeriod('2026-03-10T12:00:00Z', null), 'з бер. 2026');
  });

  testWidgets('гравець бачить відлік і вмикає нагадування про вайп', (tester) async {
    await show(tester, ServerScheduleCard(slug: 'nova', data: schedule()), () async {
      await saveShot(tester, 't120-card');
      expect(find.text('3 дн 5 год'), findsOneWidget);
      await tester.tap(find.text('Нагадати про вайп'));
      await settle(tester);
      expect(sent.single, contains('/servers/nova/schedule/alerts {"on":true}'));
      expect(find.text('Не нагадувати про вайп'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    }, reply: {'schedule': schedule(alerts: true)});
  });

  testWidgets('власник: щоденний вайп неможливий, рестарт надсилається', (tester) async {
    await show(tester, ServerSchedulePanel(slug: 'nova', data: schedule()), () async {
      await saveShot(tester, 't120-owner');
      await tester.tap(find.text('Запланувати'));
      await settle(tester);
      expect(find.text('щодня'), findsNWidgets(1));
      await tester.tap(find.text('щодня').last);
      await settle(tester);
      await saveShot(tester, 't120-form');
      await tester.tap(find.text('Вайп').last);
      await settle(tester);
      expect(find.text('щодня'), findsNothing);
      await tester.tap(find.text('Зберегти'));
      await settle(tester);
      expect(sent.single, allOf(contains('POST /servers/nova/schedule'), contains('"kind":"wipe"'), contains('"repeats":"weekly"')));
      await tester.pump(const Duration(seconds: 5));
    }, reply: {'schedule': schedule()});
  });

  final rows = [
    {'id': 1, 'kind': 'family', 'name': 'Scaletta', 'closed': false, 'url': '/f/scaletta', 'logo': null, 'rank': 'Заступник', 'from': '2026-08-10T12:00:00Z', 'to': null, 'hidden': false},
    {'id': 2, 'kind': 'clan', 'name': 'Night Shift', 'closed': false, 'url': null, 'logo': null, 'rank': 'Офіцер', 'from': '2026-03-10T12:00:00Z', 'to': '2026-06-10T12:00:00Z', 'hidden': true},
    {'id': 3, 'kind': 'family', 'name': null, 'closed': true, 'url': null, 'logo': null, 'rank': null, 'from': '2025-11-10T12:00:00Z', 'to': '2026-02-10T12:00:00Z', 'hidden': false},
  ];

  testWidgets('шлях гравця в профілі: закрита сім’я без назви', (tester) async {
    await show(tester, PlayerPathCard(rows: rows), () async {
      await saveShot(tester, 't123-card');
      expect(find.text('Закрита сім’я'), findsOneWidget);
      expect(find.text('Заступник · з серп. 2026'), findsOneWidget);
    });
  });

  testWidgets('налаштування: сховати період, помилка повертає як було', (tester) async {
    await show(tester, PlayerPathSettings(data: {'on': true, 'items': rows}), () async {
      await saveShot(tester, 't123-settings');
      await tester.tap(find.byTooltip('Сховати: Scaletta'));
      await settle(tester);
      expect(sent.single, contains('PATCH /settings/social/path/1 {"hidden":true}'));
      expect(find.byTooltip('Сховати: Scaletta'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    }, status: 422);
  });
}
