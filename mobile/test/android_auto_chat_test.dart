import 'dart:convert';

import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/push.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Notifications extends Fake implements FlutterLocalNotificationsPlugin {
  late AndroidNotificationDetails details;
  late String data;

  @override
  Future<void> show({
    required int id,
    String? title,
    String? body,
    NotificationDetails? notificationDetails,
    String? payload,
  }) async {
    details = notificationDetails!.android!;
    data = payload!;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final (group, bot) in [
    ('0', '0'),
    ('1', '0'),
    ('0', '1'),
    (null, null),
  ]) {
    test(
      'Android Auto chat notification actions, group=$group bot=$bot',
      () async {
        SharedPreferences.setMockInitialValues({});
        final local = _Notifications();
        final chats = ChatNotifications(
          local,
          await SharedPreferences.getInstance(),
        );
        await chats.incoming({
          'conversation_id': '42',
          'message_id': '10',
          'group': group,
          'bot': bot,
          'author': 'Alex',
          'title': group == '1' ? 'Team' : 'Alex',
          'text': 'Hello',
        });
        final details = local.details;
        if (group != '0' || bot != '0') {
          expect(details.category, isNull);
          expect(details.styleInformation, isA<InboxStyleInformation>());
          expect(details.actions!.map((a) => a.id), ['reply', 'read']);
          expect(
            details.actions!.every(
              (a) => a.semanticAction == SemanticAction.none,
            ),
            isTrue,
          );
          expect(jsonDecode(local.data)['bot'], bot);
          return;
        }
        expect(details.category, AndroidNotificationCategory.message);
        final style = details.styleInformation as MessagingStyleInformation;
        expect(style.groupConversation, isFalse);
        expect(style.messages!.single.text, 'Hello');
        expect(style.messages!.single.person!.name, 'Alex');
        final reply = details.actions!.singleWhere(
          (a) => a.semanticAction == SemanticAction.reply,
        );
        expect(reply.inputs.single.allowFreeFormInput, isTrue);
        expect(reply.showsUserInterface, isFalse);
        final read = details.actions!.singleWhere(
          (a) => a.semanticAction == SemanticAction.markAsRead,
        );
        expect(read.showsUserInterface, isFalse);
        final data = jsonDecode(local.data) as Map;
        expect(data['conversation_id'], '42');
        expect(data['message_id'], '10');
      },
    );
  }
}
