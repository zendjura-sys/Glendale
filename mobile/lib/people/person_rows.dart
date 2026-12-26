import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import '../core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../posts.dart';
import '../state.dart';
import '../theme.dart';
import '../ui/lift_menu.dart';
import '../ui/shared_art.dart';
import '../widgets.dart';
import '../i18n.dart';
import 'friend_action.dart';

class PersonCard extends StatelessWidget {
  const PersonCard({required this.user, this.onChanged, super.key});
  final Map<String, dynamic> user;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final name = text(user['name']) ?? tr('Гравець');
    final mutual = intOf(user['mutual']);
    final subtitle = mutual > 0 ? '$mutual ${plural(mutual, 'спільний друг', 'спільні друзі', 'спільних друзів')}' : (text(user['city']) ?? '@${user['username']}');
    return Glass(
      padding: const EdgeInsets.fromLTRB(10, 14, 10, 12),
      onTap: () => context.push('/u/${user['username']}'),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SharedArt(tag: 'u:${user['username']}', child: Avatar(url: text(user['avatar_url']), name: name, size: 56, online: user['is_online'] == true)),
          const SizedBox(height: 8),
          FitText(
            name,
            style: body(13, weight: FontWeight.w700),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 2),
          FitText(subtitle, style: body(11, color: muted)),
          const SizedBox(height: 8),
          FriendAction(username: '${user['username']}', relation: text(user['relation']) ?? 'none', compact: true, onChanged: onChanged),
        ],
      ),
    );
  }
}

/// Компактна строка друга — еталон списку «Друзі».
class FriendListRow extends StatelessWidget {
  const FriendListRow({required this.user, this.onChanged, super.key});
  final Map<String, dynamic> user;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final name = text(user['alias']) ?? text(user['name']) ?? text(user['first_name']) ?? tr('Гравець');
    final note = text(user['note']);
    final mutual = intOf(user['mutual']);
    final playing = text(mapOf(user['playing'])['label']);
    final subtitle = playing ?? note ?? (mutual > 0 ? '$mutual ${plural(mutual, 'спільний друг', 'спільні друзі', 'спільних друзів')}' : (text(user['city']) ?? '@${user['username']}'));
    final relation = text(user['relation']) ?? 'none';
    final here = user['zone'] == 'playing' || user['zone'] == 'online';
    final canCall = relation == 'friends' && here && (AppScope.of(context).session.modules?.contains('party') ?? false);
    return RepaintBoundary(
      child: Builder(builder: (card) => Glass(
      onLongPress: () => _menu(context, card, name, relation),
      padding: const EdgeInsets.fromLTRB(10, 8, 8, 8),
      child: Row(
        children: [
          GestureDetector(
            onTap: () => context.push('/u/${user['username']}'),
            child: SharedArt(tag: 'u:${user['username']}', child: Avatar(url: text(user['avatar_url']), name: name, size: 48, online: user['is_online'] == true)),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: GestureDetector(
              onTap: () => context.push('/u/${user['username']}'),
              behavior: HitTestBehavior.opaque,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  FitText(name, style: body(15, weight: FontWeight.w700)),
                  const SizedBox(height: 2),
                  FitText(subtitle, style: body(12.5, color: playing != null ? green : muted)),
                ],
              ),
            ),
          ),
          if (canCall) ...[
            _CallFriend(key: ValueKey('call-${user['id']}'), username: '${user['username']}'),
            const SizedBox(width: 4),
          ],
          if (relation != 'incoming') ...[
            RoundIcon(
              icon: LucideIcons.messageCircle,
              size: 40,
              onTap: () => _write(context),
              tooltip: tr('Написати'),
            ),
            const SizedBox(width: 4),
          ],
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 122),
            child: FriendAction(username: '${user['username']}', user: user, relation: relation, compact: true, listMode: true, onChanged: onChanged),
          ),
        ],
      ),
      )),
    );
  }

  Future<void> _write(BuildContext context) async {
    try {
      final chat = await AppScope.read(context).session.api.post('/api/v1/messages/with/${user['username']}');
      if (context.mounted) context.push('/messages/${chat['id']}');
    } catch (e) {
      if (context.mounted) toast(context, e);
    }
  }

  /// Довге натискання: усе про людину поруч із її карткою.
  Future<void> _menu(BuildContext context, BuildContext? card, String name, String relation) async {
    final friends = relation == 'friends';
    final choice = await showCardMenu<String>(context, card: card, framed: true, title: name, builder: (menu) {
      SheetAction action(IconData icon, String label, String key, {Color? color}) => SheetAction(icon: icon, label: label, color: color, onTap: () => Navigator.pop(menu, key));
      return Padding(
        padding: cardMenuPadding(menu),
        child: SheetActions(children: [
          action(LucideIcons.userRound, tr('Відкрити профіль'), 'open'),
          if (relation != 'incoming') action(LucideIcons.messageCircle, tr('Написати'), 'write'),
          if (friends) action(LucideIcons.tag, tr('Нотатка й список'), 'mark'),
          if (friends) action(LucideIcons.userRoundMinus, tr('Видалити з друзів'), 'remove', color: dangerSoft),
        ]),
      );
    });
    if (choice == null || !context.mounted) return;
    switch (choice) {
      case 'open':
        await context.push('/u/${user['username']}');
      case 'write':
        await _write(context);
      case 'mark':
        final saved = await showGcSheet<bool>(context, title: tr('Нотатка й список'), subtitle: tr('Бачите лише ви.'), builder: (_) => FriendMarkForm(user: user));
        if (saved == true) onChanged?.call(relation);
      case 'remove':
        if (!await confirm(context, tr('Видалити з друзів?'), action: tr('Видалити'), danger: true) || !context.mounted) return;
        if (await attempt(context, () => AppScope.read(context).session.api.delete('/api/v1/friends/${user['username']}'))) onChanged?.call('none');
    }
  }
}

/// «Покликати» — запрошення в паті одним дотиком; далі кнопка веде в це паті.
class _CallFriend extends StatefulWidget {
  const _CallFriend({required this.username, super.key});
  final String username;

  @override
  State<_CallFriend> createState() => _CallFriendState();
}

class _CallFriendState extends SafeState<_CallFriend> {
  bool busy = false;
  int? party;

  Future<void> _call() async {
    if (party != null) {
      context.push('/party/$party');
      return;
    }
    setState(() => busy = true);
    try {
      final r = await AppScope.read(context).session.api.post(Api.site('/friends/${widget.username}/call'));
      if (!mounted) return;
      toast(context, text(r['message']) ?? tr('Запрошення надіслано.'));
      setState(() => party = intOf(r['party_id']));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => RoundIcon(
        icon: party != null ? LucideIcons.check : LucideIcons.swords,
        size: 40,
        onTap: busy ? null : _call,
        tooltip: party != null ? tr('До паті') : tr('Покликати'),
      );
}

/// Дві колонки карток без вкладеного скролу.
class TwoColumns extends StatelessWidget {
  const TwoColumns({required this.children, super.key});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final rows = <Widget>[];
    for (var i = 0; i < children.length; i += 2) {
      rows.add(
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          // Без IntrinsicHeight: у картках є LayoutBuilder (FitText), а він не вміє віддавати власну висоту
          // наперед — розкладка ламалась і кнопка внизу обрізалась. Картки однакової будови й так рівні.
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: children[i]),
              const SizedBox(width: 10),
              Expanded(child: i + 1 < children.length ? children[i + 1] : const SizedBox.shrink()),
            ],
          ),
        ),
      );
    }
    return Column(children: rows);
  }
}
