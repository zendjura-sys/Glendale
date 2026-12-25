import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/admin.dart';
import 'package:gamecon/admin_moderation.dart';
import 'package:gamecon/admin_people.dart';
import 'package:gamecon/admin_support.dart';
import 'package:gamecon/backgrounds.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

/// Адмінка в застосунку: черги відкривають потрібний розділ, кожне рішення питає причину й іде на сервер.
const _user = {'id': 7, 'name': 'Олег Коваль', 'username': 'oleg', 'avatar_url': null};
final _now = DateTime.now().toUtc().subtract(const Duration(hours: 2)).toIso8601String();

Map<String, dynamic> _paged(List<Object?> rows) => {'data': rows, 'current_page': 1, 'last_page': 1, 'total': rows.length};

final _pages = <String, Map<String, dynamic>>{
  'overview': {
    'sections': ['support', 'moderation', 'verification', 'users', 'posts', 'system'],
    'waiting': [
      {'key': 'child_safety', 'count': 1},
      {'key': 'reports', 'count': 4},
      {'key': 'support', 'count': 3},
      {'key': 'errors', 'count': 2},
    ],
    'stats': {'users': 12840, 'users_today': 36, 'online': 214, 'active_week': 3120, 'posts_today': 187, 'banned': 42},
  },
  'moderation': {
    'people': [
      {
        'user_id': 7, 'user': _user, 'count': 3, 'urgent': false, 'trusted': true, 'strikes': 1, 'created_at': _now,
        'reasons': ['Спам'], 'comments': ['Надсилає те саме всім підряд'], 'reporters': ['Аня', 'Ігор'],
        'ai': {'severity': 'medium', 'reason': 'Однакові посилання в кількох групах'},
        'items': [{'type': 'post', 'label': 'Запис', 'id': 5, 'excerpt': 'Дешева валюта, пишіть у приват', 'url': '/posts/5', 'removable': true}],
      },
    ],
    'reports': <Object>[], 'appeals': <Object>[], 'images': <Object>[], 'newcomers': <Object>[], 'muted': <Object>[], 'feedback': <Object>[],
    'mute_hours': [1, 24, 168],
  },
  'users': {
    'users': _paged([
      {..._user, 'email': 'oleg@example.com', 'role': 'user', 'posts_count': 12, 'created_at': _now, 'last_seen_at': _now, 'email_verified': true, 'two_factor': false, 'previous_usernames': ['olezhka']},
      {'id': 1, 'name': 'Тоні Старк', 'username': 'tonny', 'email': 't@example.com', 'role': 'admin', 'created_at': _now},
    ]),
  },
  'posts': {
    'posts': _paged([
      {'id': 5, 'body': 'Шукаємо гравців на вечір', 'author': _user, 'likes_count': 4, 'comments_count': 2, 'attachments_count': 1, 'created_at': _now},
    ]),
  },
  'system': {
    'backups': [{'name': 'a', 'created_at': _now}], 'backup_stale': false,
    'queue': {'pending': 3, 'failed_total': 1, 'failed': [{'uuid': 'abc', 'job': 'SendPush', 'error': 'Timeout'}]},
    'log': [{'id': 9, 'class': r'App\Exceptions\Broken', 'message': 'Undefined index', 'file': '/app/Http/X.php', 'line': 12, 'url': '/feed', 'count': 14, 'last_seen_at': '2026-12-25 10:00:00'}],
  },
  'verification': {
    'requests': _paged([
      {'id': 3, 'user': _user, 'kind_label': 'Стример', 'note': 'Веду канал три роки', 'links': ['https://example.com/oleg'], 'status': 'pending', 'has_document': true, 'created_at': _now},
    ]),
  },
  'support': {
    'tickets': _paged([
      {'id': 11, 'subject': 'Не приходить лист', 'status': 'open', 'priority': 'high', 'unread': true, 'user': _user, 'updated_at': _now, 'excerpt': {'body': 'Реєструюсь уже втретє, а листа немає.'}},
    ]),
  },
  'support/11': {
    'ticket': {'id': 11, 'subject': 'Не приходить лист', 'status': 'open', 'priority': 'high', 'category_label': 'Акаунт'},
    'requester': {..._user, 'email': 'oleg@example.com', 'tickets': 2},
    'messages': [
      {'id': 1, 'body': 'Реєструюсь уже втретє, а листа немає.', 'from_staff': false, 'author': _user, 'files': <String>[], 'created_at': _now},
      {'id': 2, 'body': 'Пошта в чорному списку', 'from_staff': true, 'internal': true, 'author': {'name': 'Тоні Старк'}, 'files': <String>[], 'created_at': _now},
    ],
    'templates': ['Вітаємо! Уже розбираємося.'],
    'ai_draft': true,
  },
};

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(loadTestFonts);

  Future<List<(String, Object?)>> open(WidgetTester tester, String start, Future<void> Function() run, {bool light = false}) async {
    final sent = <(String, Object?)>[];
    SharedPreferences.setMockInitialValues({});
    final session = Session(await SharedPreferences.getInstance())
      ..me = {'id': 1, 'name': 'Тоні Старк', 'username': 'tonny', 'role': 'admin'};
    palette = light ? arcticPalette : neonPalette;
    addTearDown(() => palette = neonPalette);
    tester.view.physicalSize = const Size(1170, 2700);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final client = MockClient((request) async {
      final path = request.url.path.split('/site/admin/').last;
      if (request.method != 'GET') {
        sent.add(('${request.method} $path', request.body.isEmpty ? null : jsonDecode(request.body)));
        return http.Response(jsonEncode({'ok': true, 'message': 'Готово'}), 200, headers: {'content-type': 'application/json'});
      }
      return http.Response(jsonEncode(_pages[path] ?? {}), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    await http.runWithClient(() async {
      final router = GoRouter(
        initialLocation: start,
        routes: [
          ShellRoute(
            builder: (_, _, child) => Scaffold(
              backgroundColor: palette.voidColor,
              body: Stack(children: [Positioned.fill(child: UserBackdrop(session: session)), child]),
            ),
            routes: [
              GoRoute(path: '/admin', builder: (_, _) => const AdminScreen(), routes: [
                GoRoute(path: 'moderation', builder: (_, _) => const AdminModerationScreen()),
                GoRoute(path: 'users', builder: (_, _) => const AdminUsersScreen()),
                GoRoute(path: 'posts', builder: (_, _) => const AdminPostsScreen()),
                GoRoute(path: 'system', builder: (_, _) => const AdminSystemScreen()),
                GoRoute(path: 'verification', builder: (_, _) => const AdminVerificationScreen()),
                GoRoute(path: 'support', builder: (_, _) => const AdminSupportScreen(), routes: [
                  GoRoute(path: ':id', builder: (_, s) => AdminTicketScreen(id: int.parse(s.pathParameters['id']!))),
                ]),
              ]),
            ],
          ),
        ],
      );
      final key = GlobalKey();
      await tester.pumpWidget(RepaintBoundary(
        key: key,
        child: AppScope(
          session: session,
          player: TrackPlayer(),
          child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router),
        ),
      ));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
      await tester.pumpAndSettle();
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
      await tester.pumpAndSettle();
      await expectReadable(tester);
      if (out != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$out/admin${start.replaceAll('/admin', '').replaceAll('/', '-')}${light ? '-light' : ''}.png').writeAsBytesSync(bytes!.buffer.asUint8List());
        });
      }
      await run();
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    }, () => client);
    return sent;
  }

  testWidgets('огляд: черги, числа й перехід у розділ', (tester) async {
    await open(tester, '/admin', () async {
      expect(find.text('Безпека дітей'), findsOneWidget);
      expect(find.text('Нових записів'), findsOneWidget);
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tester.tap(find.text('Скарги'));
      await tester.pumpAndSettle();
      expect(find.byType(AdminModerationScreen), findsOneWidget);
    });
  });

  testWidgets('скарга: блокування питає причину, вдруге не карає', (tester) async {
    final sent = await open(tester, '/admin/moderation', () async {
      await tester.tap(find.text('Вирішити'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Заблокувати'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(EditableText).last, 'Спам');
      await tester.tap(find.text('Готово'));
      await tester.pumpAndSettle();
    });
    expect(sent.single.$1, 'POST moderation/people/7');
    expect(sent.single.$2, {'action': 'ban', 'reason': 'Спам', 'pending': true});
  });

  testWidgets('люди: без причини не блокує, з причиною — так', (tester) async {
    final sent = await open(tester, '/admin/users', () async {
      Future<void> ban(String reason) async {
        await tester.tap(find.text('Олег Коваль'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Заблокувати'));
        await tester.tap(find.text('Заблокувати'));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(EditableText).last, reason);
        await tester.tap(find.text('Заблокувати').last);
        await tester.pumpAndSettle(const Duration(seconds: 4));
      }

      await ban('');
      await ban('Образи');
    });
    expect(sent.single.$1, 'PATCH users/oleg');
    expect(sent.single.$2, {'banned': true, 'ban_reason': 'Образи'});
  });

  testWidgets('підтримка: нотатка для своїх не йде людині', (tester) async {
    final sent = await open(tester, '/admin/support/11', () async {
      expect(find.textContaining('нотатка для своїх'), findsOneWidget);
      await tester.ensureVisible(find.text('Нотатка для своїх'));
      await tester.tap(find.text('Нотатка для своїх'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(EditableText).last, 'Перевірити пошту');
      await tester.ensureVisible(find.text('Зберегти нотатку'));
      await tester.tap(find.text('Зберегти нотатку'));
      await tester.pumpAndSettle();
    });
    expect(sent.single.$2, {'body': 'Перевірити пошту', 'internal': true, 'close': false});
  });

  testWidgets('система показує помилки сервера', (tester) async {
    await open(tester, '/admin/system', () async => expect(find.text('Undefined index'), findsOneWidget));
  });

  for (final path in ['/admin/posts', '/admin/verification', '/admin/support']) {
    testWidgets('відкривається $path', (tester) async {
      await open(tester, path, () async {
        expect(find.textContaining('Не вдалося'), findsNothing);
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      });
    });
  }

  testWidgets('світла тема', (tester) async {
    await open(tester, '/admin', () async => expect(find.text('Розділи'), findsOneWidget), light: true);
  });
}
