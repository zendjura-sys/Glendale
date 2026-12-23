import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/privacy_check.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Api extends Api {
  _Api() : super(() => null);
  final sent = <Map<String, dynamic>>[];
  bool private = false;
  String calls = 'everyone';

  Map<String, dynamic> get state => {
    'tips': 1,
    'groups': [
      {
        'key': 'page',
        'title': 'Ваша сторінка',
        'cards': [
          {
            'key': 'profile',
            'title': 'Хто бачить профіль',
            'state': private ? 'Бачать друзі.' : 'Бачать усі.',
            'tip': null,
            'controls': [
              {'type': 'switch', 'field': 'private', 'label': 'Закритий профіль', 'value': private},
            ],
            'link': null,
          },
        ],
      },
      {
        'key': 'contact',
        'title': 'Зв’язок з вами',
        'cards': [
          {
            'key': 'calls',
            'title': 'Хто може дзвонити вам',
            'state': 'Дзвінки: $calls',
            'tip': null,
            'controls': [
              {
                'type': 'choice',
                'field': 'calls',
                'label': 'Хто може дзвонити вам',
                'value': calls,
                'options': [
                  {'value': 'everyone', 'label': 'Усі'},
                  {'value': 'friends', 'label': 'Лише друзі'},
                  {'value': 'nobody', 'label': 'Ніхто'},
                ],
              },
            ],
            'link': null,
          },
          {
            'key': 'second_factor',
            'title': 'Другий крок входу',
            'state': 'Для входу досить пароля.',
            'tip': 'Додайте код підтвердження або ключ доступу.',
            'controls': <Map<String, dynamic>>[],
            'link': {'href': '/settings/security', 'label': 'Відкрити безпеку'},
          },
        ],
      },
    ],
  };

  @override
  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) async => path.endsWith('/settings/privacy-check') ? state : {};

  @override
  Future<Map<String, dynamic>> put(String path, Map<String, dynamic> body) async {
    expect(path, '/api/v1/site/settings/privacy-check');
    sent.add(body);
    if (body['private'] is bool) private = body['private'] as bool;
    if (body['calls'] is String) calls = body['calls'] as String;
    return state;
  }
}

class _Session extends Session {
  _Session(super.prefs);
  final _api = _Api();
  int refreshed = 0;
  @override
  _Api get api => _api;
  @override
  Future<void> refreshMe() async => refreshed++;
}

void main() {
  testWidgets('Перевірка приватності: стан, порада й перемикачі, що зберігаються одразу', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 900 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final session = _Session(await SharedPreferences.getInstance());
    await tester.pumpWidget(
      MaterialApp(
        theme: gameConTheme(),
        home: Scaffold(
          body: AppScope(session: session, player: TrackPlayer(), child: const PrivacyCheckScreen()),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.text('Бачать усі.'), findsOneWidget);
    expect(find.text('Додайте код підтвердження або ключ доступу.'), findsOneWidget);
    expect(find.text('Відкрити безпеку'), findsOneWidget);

    await tester.tap(find.byType(Switch));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Бачать друзі.'), findsOneWidget);

    await tester.tap(find.text('Ніхто'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Дзвінки: nobody'), findsOneWidget);
    expect(session.api.sent, [
      {'private': true},
      {'calls': 'nobody'},
    ]);
    expect(session.refreshed, 2);
    expect(tester.takeException(), isNull);
    await tester.pump(const Duration(seconds: 6));
  });
}
