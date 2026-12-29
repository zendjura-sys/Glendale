// «Як мене бачать»: сторінка питає сервер очима обраного глядача, кнопки на ній не працюють, гортання працює.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/profile_preview.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

class _ProfileApi extends Api {
  _ProfileApi() : super(() => 'token');
  final asked = <String>[];
  final sent = <String>[];

  @override
  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body, String? idempotencyKey]) async {
    sent.add(path);
    return {};
  }

  @override
  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) async {
    asked.add(path);
    final friend = path.contains('as=friend') || path.contains('as=close');
    if (path.startsWith('/api/v1/users/')) {
      return {
        'posts': {
          'data': [
            for (var id = friend ? 6 : 3; id > 0; id--)
              {'id': id, 'body': 'Запис $id', 'author': {'id': 1, 'name': 'Марк Бондар', 'username': 'mark'}, 'created_at': '2026-12-26T10:00:00Z', 'attachments': <dynamic>[]},
          ],
          'current_page': 1, 'last_page': 1,
        },
      };
    }
    if (path.startsWith(Api.site('/u/mark?'))) {
      return {
        'relation': friend ? 'friends' : 'none', 'canSeeContent': true, 'canMessage': friend,
        'profile': {
          'id': 1, 'name': 'Марк Бондар', 'first_name': 'Марк', 'username': 'mark', 'is_online': friend,
          'about': 'Граю в кооперативи ввечері.', if (friend) 'city': 'Львів',
        },
        'stats': {'friends': 12, 'posts': 6, 'photos': friend ? 8 : 2, 'mutual': 0},
        'blockOrder': ['friends'],
      };
    }
    return {};
  }
}

class _ProfileSession extends Session {
  _ProfileSession(super.prefs, this.fake);
  final Api fake;

  @override
  Api get api => fake;
}

void main() {
  setUpAll(loadTestFonts);
  final out = Platform.environment['SHOTS'];

  testWidgets('очима учасника й друга; натискання нічого не роблять', (tester) async {
    SharedPreferences.setMockInitialValues({'token': 'token'});
    tester.view.physicalSize = const Size(786, 1704);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final api = _ProfileApi();
    final session = _ProfileSession(await SharedPreferences.getInstance(), api)
      ..me = {'id': 1, 'name': 'Марк Бондар', 'username': 'mark', 'modules': null, 'plugins': {'profile_preview': true}, 'prefs': <String, dynamic>{}};
    final key = GlobalKey();
    final router = GoRouter(routes: [
      GoRoute(path: '/', builder: (_, _) => const Scaffold(backgroundColor: Color(0xFF0C0D10), body: ProfilePreviewScreen())),
    ]);
    await tester.pumpWidget(RepaintBoundary(
      key: key,
      child: AppScope(
        session: session,
        player: TrackPlayer(),
        child: MaterialApp.router(
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          routerConfig: router,
          builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(disableAnimations: true), child: child!),
        ),
      ),
    ));
    Future<void> settle() async {
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    Future<void> shot(String name) async {
      if (out == null) return;
      await tester.runAsync(() async {
        final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        Directory(out).createSync(recursive: true);
        File('$out/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    }

    await settle();
    await shot('preview-member');
    expect(api.asked.where((p) => p.contains('/mark')), everyElement(contains('as=member')));
    expect(find.textContaining('Львів'), findsNothing);

    // «Додати в друзі» самому собі не надсилаємо.
    await tester.tapAt(tester.getCenter(find.textContaining('друзі').hitTestable().first));
    await settle();
    expect(api.sent, isEmpty);
    expect(find.textContaining('Це лише перегляд'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
    await settle();

    api.asked.clear();
    await tester.tap(find.text('Друг'));
    await settle();
    await shot('preview-friend');
    expect(api.asked.where((p) => p.contains('/mark')), everyElement(contains('as=friend')));
    expect(find.textContaining('Львів'), findsOneWidget);
    await tester.drag(find.text('Марк Бондар').first, const Offset(0, -500));
    await settle();
    await shot('preview-scrolled');
    expect(find.text('Запис 1').hitTestable().evaluate().length + find.text('Запис 5').hitTestable().evaluate().length, greaterThan(0));
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 10));
  });
}
