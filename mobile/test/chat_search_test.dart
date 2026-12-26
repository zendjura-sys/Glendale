import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/chat_fun.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _SearchApi extends Api {
  _SearchApi() : super(() => null);
  final photo = Completer<Map<String, dynamic>>();
  final requests = <Uri>[];

  @override
  Future<Map<String, dynamic>> get(
    String path, {
    Map<String, String>? headers,
  }) async {
    final uri = Uri.parse(path);
    requests.add(uri);
    if (uri.queryParameters['type'] == 'image') return photo.future;
    return {
      'messages': [
        {
          'id': 42,
          'created_at': '2026-12-19T12:00:00Z',
          'attachments': [
            {'type': 'image', 'name': 'cover.jpg'},
            {'type': 'file', 'name': 'report.pdf'},
          ],
        },
      ],
    };
  }
}

class _Session extends Session {
  _Session(super.prefs);

  @override
  _SearchApi get api => _api;

  final _api = _SearchApi();
}

void main() {
  testWidgets(
    'Attachment-only search ignores a late photo response and opens the file message',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final session = _Session(await SharedPreferences.getInstance());
      await tester.binding.setSurfaceSize(const Size(320, 640));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      int? selected;
      await tester.pumpWidget(
        AppScope(
          session: session,
          player: TrackPlayer(),
          child: MaterialApp(
            theme: gameConTheme(),
            home: Scaffold(
              body: Builder(
                builder: (context) => TextButton(
                  onPressed: () => showChatSearch(
                    context,
                    conversationId: 7,
                    onJump: (id) => selected = id,
                  ),
                  child: const Text('Open'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      expect(session.api.requests, isEmpty);
      await tester.tap(find.text('Фото'));
      await tester.pump(const Duration(milliseconds: 400));
      expect(session.api.requests.single.queryParameters['type'], 'image');
      await tester.tap(find.text('Файли'));
      await tester.pumpAndSettle();
      expect(session.api.requests.last.queryParameters['type'], 'file');
      session.api.photo.complete({'messages': []});
      await tester.pumpAndSettle();
      expect(find.text('cover.jpg'), findsNothing);
      expect(find.text('report.pdf'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'a & b');
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();
      expect(session.api.requests.last.queryParameters, {
        'type': 'file',
        'q': 'a & b',
      });
      await tester.tap(find.text('report.pdf'));
      await tester.pumpAndSettle();
      expect(selected, 42);
    },
  );
}
