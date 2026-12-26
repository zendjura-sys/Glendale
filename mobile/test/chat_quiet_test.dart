import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat.dart';
import 'package:gamecon/push.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// «Надіслати без звуку»: утримання кнопки, значок у повідомленні, тиха шторка в отримувача.
void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  final out = Platform.environment['SHOTS'];
  final key = GlobalKey();

  setUpAll(() async {
    if (out == null) return;
    final font = FontLoader('Onest');
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
      font.addFont(rootBundle.load('fonts/Onest-$w.ttf'));
    }
    await font.load();
    await (FontLoader('packages/lucide_icons_flutter/Lucide')..addFont(rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'))).load();
  });

  testWidgets('утримання «Надіслати» шле тихе повідомлення зі значком', (tester) async {
    binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    final sent = <String>[];
    final posted = <Map<String, dynamic>>[];
    Map<String, dynamic> message(int id, String body, {bool quiet = false}) => {
          'id': id, 'conversation_id': 7, 'type': 'text', 'body': body, 'quiet': quiet,
          'user': {'id': 1, 'name': 'Тоні', 'username': 'tonny'}, 'created_at': DateTime.utc(2026, 12, 26, 12).toIso8601String(),
          'attachments': <dynamic>[], 'reactions': <dynamic>[],
        };
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'plugins': <String, dynamic>{'quiet_messages': true}};
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/messages/7', routes: [GoRoute(path: '/messages/7', builder: (_, _) => const ChatScreen(id: 7))]);
      final player = TrackPlayer()..session = session;
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router, builder: (_, child) => ColoredBox(color: const Color(0xFF0C0D10), child: AppScope(session: session, player: player, child: child!))),
      ));
      Future<void> settle([int ticks = 12]) async {
        for (var i = 0; i < ticks; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      Future<void> shot(String name) async {
        if (out == null) return;
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
        });
      }

      await settle();
      expect(find.byIcon(LucideIcons.bellOff), findsNothing);
      await tester.enterText(find.byType(TextField).last, 'На добраніч');
      await settle(3);
      await tester.longPress(find.byIcon(LucideIcons.send));
      await settle();
      await shot('quiet-menu');
      await tester.tap(find.text('Надіслати без звуку'));
      await settle();
      expect(sent.single, contains('name="quiet"'));
      expect(find.byIcon(LucideIcons.bellOff), findsOneWidget);
      await shot('quiet-sent');

      // Звичайне надсилання — як було.
      await tester.enterText(find.byType(TextField).last, 'Добрий ранок');
      await settle(3);
      await tester.tap(find.byIcon(LucideIcons.send));
      await settle();
      expect(sent.last, isNot(contains('name="quiet"')));
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    }, () => MockClient((request) async {
          final path = request.url.path;
          http.Response json(Object body) => http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json; charset=utf-8'});
          if (request.method == 'POST' && path == '/api/v1/messages/7') {
            final body = utf8.decode(request.bodyBytes, allowMalformed: true);
            sent.add(body);
            posted.add(message(50 + sent.length, sent.length == 1 ? 'На добраніч' : 'Добрий ранок', quiet: body.contains('name="quiet"')));
            return json({'message': posted.last});
          }
          if (path == '/api/v1/messages/7') {
            return json({
              'conversation': {'id': 7, 'type': 'direct', 'title': 'Марта', 'can_write': true, 'unread': 0, 'members': <dynamic>[], 'pins': <dynamic>[]},
              'history': {'messages': [message(1, 'Привіт'), ...posted], 'has_more': false},
            });
          }
          return json(<String, dynamic>{});
        }));
  });

  test('тихе повідомлення у шторці без звуку, наступне — зі звуком', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    SharedPreferences.setMockInitialValues({});
    final silent = <bool>[];
    binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('dexterous.com/flutter/local_notifications'), (call) async {
      if (call.method == 'show' && '${(call.arguments as Map)['payload']}'.contains('conversation_id')) {
        silent.add(((call.arguments as Map)['platformSpecifics'] as Map)['silent'] == true);
      }
      return call.method == 'getActiveNotifications' ? <dynamic>[] : null;
    });
    final notes = ChatNotifications(FlutterLocalNotificationsPlugin(), await SharedPreferences.getInstance());
    final data = {'type': 'message', 'conversation_id': '7', 'message_id': '1', 'title': 'Марта', 'text': 'Спиш?', 'group': '1'};
    await notes.incoming({...data, 'quiet': '1'});
    await notes.incoming(data);
    expect(silent, [true, false]);
  });
}
