// «Мій GameCon» у застосунку: вибір режиму чи цілей, залежності «додано автоматично», «Застосувати»
// шле той самий вибір, що й сайт; «Ще в GameCon» додає розділ; схований режимом розділ пропонує «Додати».
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/sections.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> _state({String mode = 'classic', List<String> goals = const [], List<String> extra = const []}) => {
  'presets': [
    {
      'id': 'classic',
      'name': 'Класика',
      'description': 'Друзі й чати',
      'icon': 'feather',
      'modules': ['messages', 'photos'],
      'features': {},
    },
    {
      'id': 'gamer',
      'name': 'Геймер',
      'description': 'Ігри й паті',
      'icon': 'gamepad-2',
      'modules': ['games', 'party'],
      'features': {},
    },
  ],
  'goals': [
    {
      'id': 'family',
      'name': 'Сім’я та RP',
      'description': 'Сім’ї й звіти',
      'icon': 'users-round',
      'modules': ['families'],
      'features': [],
    },
    {
      'id': 'music',
      'name': 'Музика',
      'description': 'Радіо',
      'icon': 'music-2',
      'modules': ['music'],
      'features': [],
    },
  ],
  'choice': {'mode': mode, 'goals': goals, 'extra': extra},
  'depends': {
    'families': ['messages', 'events'],
  },
  'module_names': {'messages': 'Повідомлення', 'events': 'Події', 'families': 'Сім’ї', 'music': 'Музика', 'cinema': 'Кіно','servers':'Сервери', 'photos': 'Фото'},
  'feature_names': {'live': 'Ефіри'},
  'own_plugins': [
    {'key': 'streaks', 'name': 'Серія днів', 'description': ''},
  ],
  'catalog': [
    {'key': 'cinema', 'name': 'Кіно', 'description': 'Фільми й серіали'},
    {'key':'servers','name':'Сервери','description':'Сервери GTA'},
  ],
};

http.Response _json(Object body, [int status = 200]) => http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: {'content-type': 'application/json; charset=utf-8'});

Future<void> _pump(WidgetTester tester, Widget child, http.Client client, List<http.Request> log) async {
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  final session = Session(prefs)..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'role': 'user'};
  final player = TrackPlayer()..session = session;
  tester.view.physicalSize = const Size(1170, 2800);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    AppScope(
      session: session,
      player: player,
      child: MaterialApp(
        theme: gameConTheme(),
        home: Scaffold(
          body: SingleChildScrollView(
            child: Padding(padding: const EdgeInsets.all(16), child: child),
          ),
        ),
      ),
    ),
  );
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 50));
}

void main() {
  testWidgets('свій вигляд: ціль «Сім’я» вмикає чати й події, сховане й вигляд ідуть разом із вибором', (tester) async {
    final log = <http.Request>[];
    final client = MockClient((request) async {
      log.add(request);
      if (request.url.path.endsWith('/me')) {
        return _json({
          'user': {'id': 1, 'name': 'Тоні'},
        });
      }
      if (request.method == 'PUT') {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        return _json(_state(mode: body['mode'] as String, goals: [...(body['goals'] as List).cast<String>()]));
      }
      return _json(_state());
    });
    await http.runWithClient(() async {
      await _pump(tester, const SectionsPicker(), client, log);
      expect(find.text('Класика'), findsOneWidget);

      await tester.tap(find.text('Зібрати свій'));
      await tester.pump();
      await tester.tap(find.text('Сім’я та RP'));
      await tester.pump();
      // Чати потрібні сім’ї — вимкнути їх окремо не можна.
      expect(find.text('Потрібне для: Сім’ї'), findsNWidgets(2));
      await tester.tap(find.text('Фото'));
      await tester.pump();
      await tester.ensureVisible(find.text('Серія днів'));
      await tester.pump();
      await tester.tap(find.text('Серія днів'));
      await tester.pump();
      await tester.ensureVisible(find.text('Темна'));
      await tester.pump();
      await tester.tap(find.text('Темна'));
      await tester.pump();

      await tester.ensureVisible(find.text('Застосувати'));
      await tester.pump();
      await tester.tap(find.text('Застосувати'));
      await tester.pump(const Duration(milliseconds: 100));
      final put = log.firstWhere((r) => r.method == 'PUT');
      expect(put.url.path, '/api/v1/site/settings/sections');
      expect(jsonDecode(put.body), {
        'mode': 'custom',
        'goals': ['family'],
        'extra': ['photos'],
        'hidden': ['plugin:streaks'],
        'look': {'theme': 'dark', 'motion': true},
      });
      await tester.pump(const Duration(seconds: 5));
    }, () => client);
  });

  testWidgets('онбординг: «Далі» працює й без змін — типовий режим теж вибір', (tester) async {
    final log = <http.Request>[];
    final client = MockClient((request) async {
      log.add(request);
      if (request.url.path.endsWith('/me')) {
        return _json({
          'user': {'id': 1},
        });
      }
      return _json(_state());
    });
    await http.runWithClient(() async {
      await _pump(tester, const SectionsPicker(onboarding: true), client, log);
      expect(find.text('Застосувати'), findsNothing);
      await tester.tap(find.text('Далі'));
      await tester.pump(const Duration(milliseconds: 100));
      expect(jsonDecode(log.firstWhere((r) => r.method == 'PUT').body), {'mode': 'classic', 'goals': [], 'extra': []});
    }, () => client);
  });

  testWidgets('додаткові функції: те, що вже є в режимі, вимкнене; нове додається до вибору', (tester) async {
    final log = <http.Request>[];
    final client = MockClient((request) async {
      log.add(request);
      if (request.url.path.endsWith('/me')) {
        return _json({
          'user': {'id': 1},
        });
      }
      return _json(_state());
    });
    await http.runWithClient(() async {
      await _pump(tester, const SectionsPicker(), client, log);
      await tester.tap(find.text('Додаткові функції'));
      await tester.pump();
      final messages = tester.widget<FilterChip>(find.widgetWithText(FilterChip, 'Повідомлення'));
      expect(messages.onSelected, isNull, reason: 'чати вже є в «Класиці»');
      expect(find.widgetWithText(FilterChip,'Кіно'),findsNothing);
      await tester.tap(find.widgetWithText(FilterChip, 'Сервери'));
      await tester.pump();
      await tester.tap(find.text('Застосувати'));
      await tester.pump(const Duration(milliseconds: 100));
      expect(jsonDecode(log.firstWhere((r) => r.method == 'PUT').body)['extra'], ['servers']);
      await tester.pump(const Duration(seconds: 5));
    }, () => client);
  });

  testWidgets('«Ще в GameCon»: «Додати» вмикає схований розділ', (tester) async {
    final log = <http.Request>[];
    var added = false;
    final client = MockClient((request) async {
      log.add(request);
      if (request.url.path.endsWith('/me')) {
        return _json({
          'user': {'id': 1},
        });
      }
      if (request.method == 'POST') {
        added = true;
        return _json({
          ..._state(extra: ['servers']),
          'catalog': [],
        });
      }
      return _json(_state());
    });
    await http.runWithClient(() async {
      await _pump(tester, const MoreInGameCon(), client, log);
      expect(find.text('Ще в GameCon'), findsOneWidget);
      await tester.tap(find.text('Додати'));
      await tester.pump(const Duration(milliseconds: 100));
      expect(added, isTrue);
      expect(jsonDecode(log.firstWhere((r) => r.method == 'POST').body), {'key': 'servers'});
      expect(find.text('Ще в GameCon'), findsNothing, reason: 'більше нічого додавати');
    }, () => client);
  });

  testWidgets('схований режимом розділ: замість помилки — «Додати», після нього екран завантажується', (tester) async {
    final log = <http.Request>[];
    var hidden = true;
    final client = MockClient((request) async {
      log.add(request);
      if (request.url.path.endsWith('/me')) {
        return _json({
          'user': {'id': 1},
        });
      }
      if (request.method == 'POST') {
        hidden = false;
        return _json(_state());
      }
      if (hidden) {
        return _json({
          'message': 'Розділ «Музика» схований вашим режимом.',
          'code': 'section_hidden',
          'section': {'key': 'music', 'name': 'Музика', 'description': 'Радіо й плейлисти'},
        }, 403);
      }
      return _json({'title': 'Мої плейлисти'});
    });
    await http.runWithClient(() async {
      late Session session;
      await _pump(
        tester,
        Builder(
          builder: (context) {
            session = AppScope.read(context).session;
            return Remote(load: () => session.api.get('/api/v1/site/music'), builder: (data, _) => Text('${data['title']}'));
          },
        ),
        client,
        log,
      );
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.text('Розділ «Музика» схований вашим режимом'), findsOneWidget);
      expect(find.text('Радіо й плейлисти'), findsOneWidget);
      await tester.tap(find.text('Додати «Музика»'));
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump(const Duration(milliseconds: 100));
      expect(jsonDecode(log.firstWhere((r) => r.method == 'POST').body), {'key': 'music'});
      expect(find.text('Мої плейлисти'), findsOneWidget);
    }, () => client);
  });
  palette = neonPalette;
}
