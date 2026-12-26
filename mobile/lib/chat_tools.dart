import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'pause.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/flat_glass.dart';
import 'ui/lift_menu.dart';
import 'ui/menu.dart';
import 'widgets.dart';

// Інструменти чату, що були лише на сайті: закріпити бесіду, папка, «непрочитане», звіти про
// прочитання, пересилання, повільний режим і автомодерація групи.

/// Імена папок, які людина вже має, — за абеткою.
List<String> chatFolders(List<Map<String, dynamic>> conversations) =>
    {for (final c in conversations) ?text(c['folder'])}.toList()..sort((a, b) => _abc(a).compareTo(_abc(b)));

/// У Юнікоді «і», «ї», «є», «ґ» стоять після «я» — повертаємо їх на свої місця в абетці.
String _abc(String name) => name.toLowerCase().replaceAll('ґ', 'г~').replaceAll('є', 'е~').replaceAll('і', 'и~').replaceAll('ї', 'и~~');

/// Дії над бесідою зі списку (довгий дотик). Повертає true, якщо щось змінилося.
Future<bool> showConversationActions(BuildContext context, Map<String, dynamic> chat, {required List<String> folders, BuildContext? card}) async {
  final session = AppScope.read(context).session;
  final base = '/messages/${chat['id']}';
  final pinned = chat['pinned'] == true;
  // Власне заглушення чату; тишу папки вмикають і вимикають окремо.
  final muted = (chat['own_muted'] ?? chat['is_muted']) == true;
  final folder = text(chat['folder']);
  final folderMuted = pauseLabel(chat['folder_muted']);
  final choice = await showCardMenu<String>(
    context,
    card: card,
    peek: chat['last_message'] is Map ? _ChatPeek(intOf(chat['id'])) : null,
    title: text(chat['title']) ?? tr('Чат'),
    builder: (sheet) {
      Widget action(IconData icon, String label, String key) => SheetAction(icon: icon, label: label, onTap: () => Navigator.pop(sheet, key));
      return Padding(
        padding: cardMenuPadding(sheet),
        child: SheetActions(children: [
          action(pinned ? LucideIcons.pinOff : LucideIcons.pin, pinned ? tr('Відкріпити') : tr('Закріпити'), 'pin'),
          action(muted ? LucideIcons.bell : LucideIcons.bellOff, muted ? tr('Увімкнути сповіщення') : tr('Вимкнути сповіщення'), 'mute'),
          if (session.pluginOn('mark_unread') && intOf(chat['unread']) == 0 && chat['last_message'] is Map) action(LucideIcons.mailOpen, tr('Позначити непрочитаним'), 'unread'),
          if (session.pluginOn('chat_folders')) action(LucideIcons.folder, folder == null ? tr('Додати в папку') : tr('Папка: {name}', {'name': folder}), 'folder'),
          if (session.pluginOn('chat_folders') && folder != null)
            action(folderMuted != null ? LucideIcons.bell : LucideIcons.bellOff, folderMuted != null ? tr('Увімкнути сповіщення папки') : tr('Вимкнути сповіщення папки'), 'folder-mute'),
        ]),
      );
    },
  );
  if (choice == null || !context.mounted) return false;
  return switch (choice) {
    'pin' => attempt(context, () => session.api.post(Api.site('$base/pin'))),
    'mute' => attempt(context, () => session.api.post('/api/v1$base/mute', {'muted': !muted})),
    'unread' => attempt(context, () => session.api.post(Api.site('$base/unread'))),
    'folder-mute' => muteChatFolder(context, folder!, muted: folderMuted != null),
    _ => pickChatFolder(context, intOf(chat['id']), current: folder, folders: folders),
  };
}

/// Останні повідомлення над меню бесіди. Читаємо лише історію: «прочитано» ставить тільки відкритий чат.
class _ChatPeek extends StatefulWidget {
  const _ChatPeek(this.chat);
  final int chat;

  @override
  State<_ChatPeek> createState() => _ChatPeekState();
}

class _ChatPeekState extends SafeState<_ChatPeek> {
  List<Map<String, dynamic>>? messages;
  bool failed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await AppScope.read(context).session.api.get('/api/v1/messages/${widget.chat}/history');
        final all = maps(data['messages']);
        if (mounted) setState(() => messages = all.sublist(all.length > 4 ? all.length - 4 : 0));
      } catch (_) {
        if (mounted) setState(() => failed = true);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    if (failed || messages?.isEmpty == true) return const SizedBox.shrink();
    final me = AppScope.read(context).session.myId;
    return FlatGlass(
      radius: 20,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      child: messages == null
          ? SizedBox(height: 72, child: Center(child: Text(tr('Завантаження…'), style: body(13, color: soft))))
          : Private(
              child: SingleChildScrollView(
                reverse: true,
                primary: false,
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, spacing: 7, children: [
                  for (final m in messages!)
                    Text.rich(
                      TextSpan(children: [
                        TextSpan(
                          text: '${_author(m, me)}: ',
                          style: body(13.5, weight: FontWeight.w700),
                        ),
                        TextSpan(text: text(m['preview']) ?? text(m['body']) ?? ''),
                      ]),
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: body(13.5),
                    ),
                ]),
              ),
            ),
    );
  }

  String _author(Map<String, dynamic> m, int? me) {
    final user = mapOf(m['user']);
    if (me != null && intOf(user['id']) == me) return tr('Ви');
    return text(mapOf(m['bot'])['name']) ?? text(mapOf(m['guest'])['name']) ?? text(user['first_name']) ?? text(user['name']) ?? tr('Гравець');
  }
}

Future<bool> pickChatFolder(BuildContext context, int conversation, {required String? current, required List<String> folders}) async {
  final api = AppScope.read(context).session.api;
  var choice = await showGcSheet<String>(
    context,
    title: tr('Папка для чату'),
    subtitle: tr('Папки бачите лише ви.'),
    builder: (sheet) => Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
      child: SheetActions(children: [
        for (final name in folders) SheetAction(icon: name == current ? LucideIcons.folderCheck : LucideIcons.folder, label: name, onTap: () => Navigator.pop(sheet, '=$name')),
        SheetAction(icon: LucideIcons.folderPlus, label: tr('Нова папка'), onTap: () => Navigator.pop(sheet, 'new')),
        if (current != null) SheetAction(icon: LucideIcons.folderMinus, label: tr('Прибрати з папки'), onTap: () => Navigator.pop(sheet, '=')),
      ]),
    ),
  );
  if (choice == null || !context.mounted) return false;
  if (choice == 'new') {
    final name = await askText(context, tr('Нова папка'), hint: tr('Назва, до 24 знаків'));
    if (name == null || name.isEmpty || !context.mounted) return false;
    choice = '=${name.characters.take(24)}';
  }
  final folder = choice.substring(1);
  return attempt(context, () => api.put(Api.site('/messages/$conversation/folder'), {'folder': folder.isEmpty ? null : folder}));
}

/// «Переслати»: список бесід із пошуком; повертає true, коли надіслано.
Future<bool> forwardMessages(BuildContext context, {required int conversation, required List<int> ids}) async {
  final target = await showGcSheet<Map<String, dynamic>>(
    context,
    title: ids.length > 1 ? '${tr('Переслати')} · ${ids.length}' : tr('Переслати'),
    height: MediaQuery.sizeOf(context).height * 0.75,
    builder: (sheet) => _ForwardPicker(onPick: (chat) => Navigator.pop(sheet, chat)),
  );
  if (target == null || !context.mounted) return false;
  final api = AppScope.read(context).session.api;
  return attempt(
    context,
    () => api.post(Api.site('/messages/$conversation/forward'), {'conversation_id': target['id'], 'ids': ids}),
    success: tr('Переслано: {name}', {'name': text(target['title']) ?? tr('Чат')}),
  );
}

class _ForwardPicker extends StatefulWidget {
  const _ForwardPicker({required this.onPick});
  final ValueChanged<Map<String, dynamic>> onPick;

  @override
  State<_ForwardPicker> createState() => _ForwardPickerState();
}

class _ForwardPickerState extends SafeState<_ForwardPicker> {
  final query = TextEditingController();

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
      child: Column(children: [
        GcField(controller: query, label: tr('Пошук чату'), icon: LucideIcons.search, dense: true, onChanged: (_) => setState(() {})),
        const SizedBox(height: 8),
        Expanded(
          child: Remote(id: 'chat.forward', like: SkeletonLike.conversations,
            load: () => api.get('/api/v1/messages'),
            builder: (data, _) {
              final q = query.text.trim().toLowerCase();
              final shown = maps(data['conversations']).where((c) => (text(c['title']) ?? '').toLowerCase().contains(q)).toList();
              if (shown.isEmpty) return QuietEmpty(icon: LucideIcons.searchX, text: tr('Нічого не знайдено'));
              return ListView(children: [
                for (final chat in shown)
                  Material(
                    type: MaterialType.transparency,
                    child: ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                      leading: Avatar(url: text(chat['avatar_url']), name: text(chat['title']) ?? '?', square: chat['type'] == 'group', size: 42),
                      title: Text(text(chat['title']) ?? tr('Чат'), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w600)),
                      onTap: () => widget.onPick(chat),
                    ),
                  ),
              ]);
            },
          ),
        ),
      ]),
    );
  }
}

/// «Порядок у групі»: повільний режим і автомодерація — для власника й адміністраторів.
class GroupRules extends StatefulWidget {
  const GroupRules({required this.conversation, required this.onChanged, super.key});
  final Map<String, dynamic> conversation;
  final Future<void> Function() onChanged;

  @override
  State<GroupRules> createState() => _GroupRulesState();
}

class _GroupRulesState extends SafeState<GroupRules> {
  late int slow = intOf(widget.conversation['slow_seconds']);
  late final Map<String, dynamic> saved = mapOf(widget.conversation['automod']);
  late final rules = {for (final key in ['links', 'caps', 'flood']) key: saved[key] == true};
  late final words = TextEditingController(text: saved['words'] is List ? (saved['words'] as List).join(', ') : '');
  bool busy = false;

  @override
  void dispose() {
    words.dispose();
    super.dispose();
  }

  String get _base => '/messages/${widget.conversation['id']}';

  Future<void> _slow(int seconds) async {
    final before = slow;
    setState(() => slow = seconds);
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => api.post(Api.site('$_base/slow'), {'seconds': seconds}))) {
      widget.conversation['slow_seconds'] = seconds;
      await widget.onChanged();
    } else if (mounted) {
      setState(() => slow = before);
    }
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final api = AppScope.read(context).session.api;
    final ok = await attempt(context, () => api.post(Api.site('$_base/automod'), {...rules, 'words': words.text}), success: tr('Збережено.'));
    if (ok) await widget.onChanged();
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.read(context).session;
    return ListView(
      shrinkWrap: true,
      padding: EdgeInsets.fromLTRB(16, 4, 16, 20 + MediaQuery.viewInsetsOf(context).bottom),
      children: [
        if (session.pluginOn('slow_mode')) ...[
          Text(tr('Повільний режим'), style: body(15, weight: FontWeight.w700)),
          const SizedBox(height: 2),
          Text(tr('Пауза між повідомленнями одного учасника.'), style: body(12.5, color: muted)),
          const SizedBox(height: 10),
          Segmented(
            options: [SegmentOption('0', tr('Вимк.')), for (final n in [10, 30, 60]) SegmentOption('$n', tr('{n} с', {'n': n}))],
            selected: '$slow',
            onSelect: (value) => _slow(int.parse(value)),
          ),
          const SizedBox(height: 22),
        ],
        if (session.pluginOn('group_automod')) ...[
          Text(tr('Автомодерація'), style: body(15, weight: FontWeight.w700)),
          const SizedBox(height: 2),
          Text(tr('Повідомлення, що порушують правила, не надсилаються.'), style: body(12.5, color: muted)),
          for (final (key, label) in [('links', tr('Посилання лише від адмінів')), ('caps', tr('Без капсу')), ('flood', tr('Не більше 5 повідомлень за 10 с'))])
            MergeSemantics(
              child: Row(children: [
                Expanded(child: Text(label, style: body(14.5))),
                GcSwitch(value: rules[key]!, onChanged: (value) => setState(() => rules[key] = value)),
              ]),
            ),
          const SizedBox(height: 8),
          GcField(controller: words, label: tr('Заборонені слова (через кому)'), maxLines: 4, minLines: 2),
          const SizedBox(height: 12),
          PrimaryButton(label: tr('Зберегти'), busy: busy, onPressed: busy ? null : _save),
        ],
      ],
    );
  }
}
