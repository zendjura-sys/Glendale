import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Посилання на повідомлення: копіювання з меню й картка, що гортає до нього в цьому ж чаті.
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

  testWidgets('меню копіює адресу; картка гортає до повідомлення', (tester) async {
    String? copied;
    binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('com.llfbandit.record/messages'), (_) async => null);
    binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
      return null;
    });
    final opened = <String>[];
    Map<String, dynamic> message(int id, String? body, {Map<String, dynamic>? card}) => {
          'id': id, 'conversation_id': 7, 'type': 'text', 'body': body, 'card': card,
          'user': {'id': 2, 'name': 'Олег', 'username': 'oleg'}, 'created_at': DateTime.utc(2026, 12, 26, 12).toIso8601String(),
          'attachments': <dynamic>[], 'reactions': <dynamic>[],
        };
    final list = [
      message(1, 'Збір о 20:00'),
      message(2, 'дивись вище', card: {'kind': 'message', 'id': 1, 'title': 'Повідомлення з чату', 'hint': 'Лише для учасників', 'href': '/messages/7?m=1', 'image': null}),
      message(3, null, card: {'kind': 'message', 'id': 5, 'title': 'Повідомлення з чату', 'hint': 'Лише для учасників', 'href': '/messages/9?m=5', 'image': null}),
    ];
    await http.runWithClient(() async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance())..me = {'id': 1, 'name': 'Тоні', 'username': 'tonny', 'plugins': <String, dynamic>{'message_links': true}};
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/messages/7', routes: [
        GoRoute(path: '/messages/:id', builder: (_, state) {
          opened.add('${state.uri}');
          return state.pathParameters['id'] == '7' ? const ChatScreen(id: 7) : const SizedBox();
        }),
      ]);
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router, builder: (_, child) => ColoredBox(color: const Color(0xFF0C0D10), child: AppScope(session: session, player: TrackPlayer()..session = session, child: child!))),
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
      await tester.longPress(find.text('Збір о 20:00'));
      await settle();
      await shot('link-menu');
      await tester.ensureVisible(find.text('Копіювати посилання'));
      await tester.tap(find.text('Копіювати посилання'));
      await settle();
      expect(copied, 'https://gamecon.online/messages/7?m=1');
      await tester.pump(const Duration(seconds: 5));

      await tester.tap(find.text('Відкрити').last);
      await settle(6);
      await shot('link-card');
      expect(opened.toSet(), {'/messages/7'});
      await settle(25);
      await tester.tap(find.text('Відкрити').first);
      await settle();
      expect(opened, contains('/messages/9?m=5'));
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    }, () => MockClient((request) async => http.Response(
          jsonEncode({
            'conversation': {'id': 7, 'type': 'direct', 'title': 'Олег', 'can_write': true, 'peer': {'id': 2, 'name': 'Олег', 'username': 'oleg'}},
            'history': {'messages': list, 'has_more': false},
          }),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        )));
  });
}
