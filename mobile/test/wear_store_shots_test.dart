// Знімки екрана годинника для Google Play (Wear OS): квадрат 1:1, 908×908 px, без рамки пристрою.
// Запуск: SHOTS=1 flutter test test/wear_store_shots_test.dart --update-goldens → store/wear/*.png
// Без SHOTS тест пропускається (знімки залежать від шрифтів і не порівнюються в CI).
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/wear.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<void> _fonts() async {
  final onest = FontLoader('Onest');
  for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
    onest.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
  }
  await onest.load();
  final lucide = FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'));
  await lucide.load();
}

void main() {
  final shots = Platform.environment.containsKey('SHOTS');
  final now = DateTime.now();

  final screens = <String, Map<String, dynamic>>{
    // 1. Пульт музики: грає телефон, годинник керує.
    '1_music': {
      'name': 'Марк',
      'time': '19:24',
      'player': true,
      'music': {'device': 'Pixel 9 · GameCon', 'title': 'Нічний драйв', 'artist': 'Lumen Wave', 'playing': true, 'volume': 0.7},
      'pulse': {'messages': 0, 'notifications': 0, 'friends_online': 5},
    },
    // 6. Вхідний дзвінок просто на годиннику.
    '6_call': {
      'name': 'Марк',
      'time': '19:24',
      'calls': [
        {'id': 1, 'conversation_id': 1, 'caller': {'name': 'Олена'}},
      ],
      'pulse': {'messages': 0, 'notifications': 0, 'friends_online': 5},
    },
    // 2. Тривога, «Я в укритті» й непрочитані чати.
    '2_alert_chats': {
      'name': 'Марк',
      'time': '19:24',
      'alerts': {
        'unit': {'name': 'м. Київ'},
        'status': [
          {'name': 'Повітряна тривога', 'accent': '#EF4444', 'since': now.subtract(const Duration(minutes: 12)).toIso8601String()},
        ],
        'shelter': false,
      },
      'chats': [
        {'id': 1, 'title': 'Олена', 'unread': 2, 'last_message': {'preview': 'Заходиш на рейд о 21:00?'}},
        {'id': 2, 'title': 'Scaletta Family', 'unread': 5, 'last_message': {'preview': 'Збір біля мерії'}},
        {'id': 3, 'title': 'Андрій', 'unread': 1, 'last_message': {'preview': 'Глянь новий трек'}},
      ],
      'pulse': {'messages': 8, 'notifications': 4, 'friends_online': 5},
    },
    // 3. Сповіщення.
    '4_notifications': {
      'name': 'Марк',
      'time': '19:24',
      'notes': [
        {'text': 'Олена вподобала ваш допис', 'excerpt': 'Нарешті пройшов Elden Ring на 100%…'},
        {'text': 'Нова подія сім’ї: Турнір з дрифту', 'excerpt': 'Завтра о 20:00 · Quant RP'},
        {'text': 'Андрій хоче з вами дружити', 'excerpt': null},
      ],
      'pulse': {'messages': 0, 'notifications': 3, 'friends_online': 5},
    },
    // 4. Друзі в грі, завдання, сезон, сім’я й «Готовий грати».
    '5_play_family': {
      'name': 'Марк',
      'time': '19:24',
      'pulse': {
        'messages': 0,
        'notifications': 0,
        'friends_online': 5,
        'playing': [
          {'name': 'Олена', 'label': 'Counter-Strike 2'},
        ],
        'quests': {'done': 3, 'total': 4},
        'season': {'level': 12, 'max': 30},
      },
      'family': {
        'family': {'name': 'Scaletta Family', 'slug': 'scaletta'},
        'rating': {'place': 2},
        'balance': 125000,
        'next_event': {'title': 'Бізвар', 'starts_at': now.add(const Duration(hours: 3)).toIso8601String()},
      },
      'friends': [
        {'first_name': 'Олена'},
        {'first_name': 'Андрій'},
        {'first_name': 'Іра'},
      ],
    },
  };

  Future<void> frame(WidgetTester tester, Widget child, String name, {bool end = false}) async {
    // Екран годинника 227×227 dp (як Galaxy Watch), у знімку — ×4 = 908×908 px (Play: ≥ 384, 1:1).
    tester.view.physicalSize = const Size(908, 908);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: gameConTheme(),
      home: RepaintBoundary(
        key: const Key('wear'),
        child: FittedBox(
          child: SizedBox(
            width: 227,
            height: 227,
            child: Builder(
              builder: (context) => MediaQuery(
                data: MediaQuery.of(context).copyWith(size: const Size(227, 227), devicePixelRatio: 4),
                child: child,
              ),
            ),
          ),
        ),
      ),
    ));
    await tester.pump(const Duration(milliseconds: 300));
    if (end) {
      final position = tester.state<ScrollableState>(find.byType(Scrollable).first).position;
      position.jumpTo(position.maxScrollExtent);
      await tester.pump();
    }
    await expectLater(find.byKey(const Key('wear')), matchesGoldenFile('../store/wear/$name.png'));
  }

  for (final e in screens.entries) {
    testWidgets('Wear OS для Play: ${e.key}', skip: !shots, (tester) async {
      await _fonts();
      palette = neonPalette;
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance());
      await frame(tester, WearHome(session: session, demo: e.value), e.key, end: e.key == '5_play_family');
    });
  }

  testWidgets('Wear OS для Play: 3_chat_reply', skip: !shots, (tester) async {
    // Мікрофона на стенді немає: диктофон лише створюється.
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    await _fonts();
    palette = neonPalette;
    await frame(
      tester,
      WearChat(
        api: Api(() => null),
        chat: const {'id': 1, 'title': 'Олена'},
        demoMe: 1,
        demoMessages: const [
          {'user': {'id': 2}, 'body': 'Заходиш на рейд о 21:00?'},
          {'user': {'id': 1}, 'body': 'Так, беру рацію'},
          {'user': {'id': 2}, 'body': 'Супер, чекаю в голосовій'},
        ],
      ),
      '3_chat_reply',
    );
  });
}
