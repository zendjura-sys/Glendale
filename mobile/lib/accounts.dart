import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'account_store.dart';
import 'alert_widget.dart';
import 'family_widget.dart';
import 'i18n.dart';
import 'pulse_widget.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'voice_room.dart';
import 'widgets.dart';

/// Збережені акаунти — як `AccountSwitcher variant="menu"` на сайті, плюс «прибрати».
/// Повертає `account:N`, `forget:N` чи `add-account`.
Future<String?> showAccountsSheet(BuildContext context, Session session) async {
  final others = session.otherAccounts;
  if (others.isEmpty && !session.canAddAccount) return null;
  return showGcSheet<String>(
    context,
    title: tr('Змінити акаунт'),
    builder: (sheet) => SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 4),
      child: MenuGroup(children: [
        for (final account in others)
          MenuTile(
            leading: Avatar(url: account.avatarUrl, name: account.name, size: 36),
            label: account.name,
            trailing: IconButton(
              tooltip: tr('Прибрати акаунт'),
              onPressed: () => Navigator.pop(sheet, 'forget:${account.id}'),
              icon: Icon(LucideIcons.x, size: 17, color: muted),
            ),
            onTap: () => Navigator.pop(sheet, 'account:${account.id}'),
          ),
        if (session.canAddAccount) MenuTile(icon: LucideIcons.userPlus, label: tr('Додати акаунт'), onTap: () => Navigator.pop(sheet, 'add-account')),
      ]),
    ),
  );
}

Future<void> switchStoredAccount(
  BuildContext context,
  Session session,
  TrackPlayer? player,
  int id, {
  VoidCallback? onClose,
}) async {
  final router = GoRouter.of(context);
  onClose?.call();
  if (VoiceCall.instance.active) await VoiceCall.instance.leave();
  if (player != null) await player.stop();
  final ok = await session.switchTo(id);
  if (!ok) {
    if (context.mounted) {
      toast(context, tr('Цей акаунт більше не збережено на пристрої — увійдіть ще раз.'));
    }
    return;
  }
  _refreshHome(session);
  router.go('/feed');
}

Future<void> beginAddingAccount(
  BuildContext context,
  Session session,
  TrackPlayer player, {
  VoidCallback? onClose,
}) async {
  final router = GoRouter.of(context);
  onClose?.call();
  if (VoiceCall.instance.active) await VoiceCall.instance.leave();
  await player.stop();
  await session.prepareAddAccount();
  router.go('/login');
}

Future<void> removeStoredAccount(
  BuildContext context,
  Session session,
  TrackPlayer? player,
  StoredAccount account, {
  VoidCallback? onClose,
}) async {
  final router = GoRouter.of(context);
  final current = account.id == session.myId;
  final ok = await confirm(
    context,
    tr('Прибрати {name} з цього пристрою?', {'name': account.name}),
    text: tr('Увійти знову доведеться паролем.'),
    action: tr('Прибрати акаунт'),
    danger: true,
  );
  if (!ok || !context.mounted) return;
  onClose?.call();
  if (current) {
    if (VoiceCall.instance.active) await VoiceCall.instance.leave();
    if (player != null) await player.stop();
  }
  await session.removeAccount(account.id);
  if (current) router.go('/login');
}

/// Віджети головного екрана читають поточний токен — після зміни акаунта оновити їх.
void refreshHomeWidgets(Session session) => _refreshHome(session);

void _refreshHome(Session session) {
  final api = session.token == null ? null : session.api;
  unawaited(
    FamilyWidget.refresh(api, session.prefs).then((_) {}, onError: (_, _) {}),
  );
  unawaited(PulseWidget.refresh(api).then((_) {}, onError: (_, _) {}));
  unawaited(AlertWidget.refresh(api).then((_) {}, onError: (_, _) {}));
}
