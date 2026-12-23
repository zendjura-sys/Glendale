import 'ui/flat_glass.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'ai_tools.dart';
import 'api.dart';
import 'data_saver.dart';
import 'catch_up.dart';
import 'chat_bots.dart';
import 'chat_cards.dart';
import 'chat_extras.dart';
import 'chat_fun.dart';
import 'listen_together.dart';
import 'offline.dart';
import 'screenshot_editor.dart';
import 'posts.dart';
import 'push.dart';
import 'role_mentions.dart';
import 'state.dart';
import 'theme.dart';
import 'video_note.dart';
import 'voice_note.dart';
import 'voice_room.dart';
import 'widgets.dart';
import 'window_mode.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'media_pick.dart';

/// Чернетка незакінченого повідомлення — лише на цьому пристрої (як `gc-draft:chat:{id}` у localStorage сайту).
/// Порожній текст прибирає запис. Список бесід слухає [changed], щоб показати «Чернетка: …».
class ChatDrafts {
  static final changed = ValueNotifier<int>(0);
  static final _tails = <int, Future<void>>{};

  static String key(int id) => 'gc-draft:chat:$id';

  static String read(SharedPreferences prefs, int id) => prefs.getString(key(id)) ?? '';

  /// Записи одного чату йдуть чергою, щоб старіший текст не перезаписав новіший.
  static Future<void> write(SharedPreferences prefs, int id, String text) {
    final previous = _tails[id] ?? Future<void>.value();
    final next = previous.then((_) => _commit(prefs, id, text), onError: (_, _) => _commit(prefs, id, text));
    _tails[id] = next;
    return next;
  }

  static Future<void> _commit(SharedPreferences prefs, int id, String text) async {
    final store = text.trim().isEmpty ? null : text;
    if (store == prefs.getString(key(id))) return;
    if (store == null) {
      await prefs.remove(key(id));
    } else {
      await prefs.setString(key(id), store);
    }
    changed.value++;
  }
}

// ───────────────────────── Список бесід ─────────────────────────

class MessagesScreen extends StatefulWidget {
  const MessagesScreen({this.selected, super.key});

  /// Планшет чи розкладний (доступно ≥ 680): відкрита бесіда праворуч, список ліворуч.
  final int? selected;

  /// З якої доступної ширини чати — дві панелі (планшет, розкладний телефон).
  static const splitWidth = 680.0;

  /// Чи вистачить місця на дві панелі: ширина екрана мінус бічне меню оболонки.
  static bool splits(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final wide = useSideNavigation(width, AppScope.read(context).session.singleWindow);
    return width - (wide ? sideNavWidth + 44 : 0) >= splitWidth;
  }

  /// Ширина списку бесід у двох панелях: ~38 % місця, у межах 300–380.
  static double listWidth(double available) => (available * 0.38).clamp(300.0, 380.0);

  @override
  State<MessagesScreen> createState() => _MessagesScreenState();
}

class _MessagesScreenState extends State<MessagesScreen> {
  final query = TextEditingController();
  late int? selected = widget.selected;
  String filter = 'all';
  List<Map<String, dynamic>> conversations = [];
  bool loading = true;
  Timer? poll;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    // На сайті список оновлює Reverb; у застосунку — легке опитування, поки екран відкритий.
    poll = Timer.periodic(const Duration(seconds: 12), (_) => _load(quiet: true));
  }

  @override
  void dispose() {
    poll?.cancel();
    query.dispose();
    super.dispose();
  }

  Future<void> _load({bool quiet = false}) async {
    final session = AppScope.read(context).session;
    try {
      final data = await session.api.get('/api/v1/messages');
      if (!mounted) return;
      setState(() {
        conversations = maps(data['conversations']);
        loading = false;
      });
      final unread = intOf(data['unread']);
      if (unread != session.unreadChats) unawaited(session.refreshCounters());
    } catch (e) {
      if (!mounted) return;
      setState(() => loading = false);
      if (!quiet) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (context, box) {
      final split = box.maxWidth >= MessagesScreen.splitWidth;
      if (!split) {
        // Місця на дві панелі забракло (повернули чи склали екран) — відкрита бесіда на весь екран.
        return selected == null ? _list(context, split: false) : ChatScreen(key: ValueKey('single-$selected'), id: selected!);
      }
      return _split(context, MessagesScreen.listWidth(box.maxWidth));
    });
  }

  Widget _split(BuildContext context, double listWidth) {
    // Планшет: список | бесіда. Вибір бесіди не відкриває новий екран, а міняє праву панель.
    return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SizedBox(width: listWidth, child: _list(context, split: true)),
      VerticalDivider(width: 1, thickness: 1, color: fg.withValues(alpha: 0.08)),
      Expanded(
        child: selected == null
            ? Center(
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Icon(LucideIcons.messagesSquare, size: 42, color: muted),
                  const SizedBox(height: 10),
                  Text(tr('Оберіть бесіду ліворуч'), style: body(15, color: muted)),
                ]),
              )
            : ChatScreen(key: ValueKey('split-$selected'), id: selected!),
      ),
    ]);
  }

  Widget _list(BuildContext context, {required bool split}) {
    final q = query.text.trim().toLowerCase();
    final shown = conversations.where((c) {
      final matches = switch (filter) {
        'unread' => intOf(c['unread']) > 0,
        'direct' => c['type'] == 'direct',
        'group' => c['type'] == 'group',
        _ => true,
      };
      if (!matches || q.isEmpty) return matches;
      final username = text(mapOf(c['peer'])['username']);
      return (text(c['title']) ?? '').toLowerCase().contains(q) ||
          (username != null && '@$username'.toLowerCase().contains(q));
    }).toList();
    return ScreenScroll(
      onRefresh: _load,
      children: [
        Row(children: [
          Expanded(child: Text(tr('Чати'), style: display(24))),
          if (AppScope.of(context).session.pluginOn('hub'))
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: RoundIcon(icon: LucideIcons.layoutPanelLeft, tooltip: tr('Хаб'), color: soft, onTap: () => context.push('/hub')),
            ),
          RoundIcon(icon: LucideIcons.squarePen, tooltip: tr('Нове повідомлення'), onTap: () => showNewConversation(context)),
        ]),
        const SizedBox(height: 12),
        GcField(controller: query, label: tr('Пошук за назвою або @ніком'), icon: LucideIcons.search, dense: true, pill: true, onChanged: (_) => setState(() {})),
        const SizedBox(height: 12),
        ChipRow(
          compact: true,
          options: [('all', tr('Усі')), ('unread', tr('Непрочитані')), ('group', tr('Групи')), ('direct', tr('Особисті'))],
          selected: filter,
          onSelect: (value) => setState(() => filter = value),
        ),
        const SizedBox(height: 12),
        Glass(
          padding: const EdgeInsets.all(8),
          radius: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (loading)
                const ListSkeleton(id: 'messages', like: SkeletonLike.conversations)
              else if (conversations.isEmpty)
                EmptyState(
                  boxed: false,
                  icon: LucideIcons.messageCircle,
                  title: tr('Повідомлень поки немає'),
                  text: tr('Напишіть другу або створіть бесіду для своєї компанії.'),
                  action: tr('Нове повідомлення'),
                  actionIcon: LucideIcons.pencil,
                  onAction: () => showNewConversation(context),
                )
              else if (shown.isEmpty)
                QuietEmpty(icon: LucideIcons.searchX, text: q.isEmpty && filter == 'unread' ? tr('Усі повідомлення прочитано') : tr('Нічого не знайдено'))
              else
                for (final conversation in shown)
                  _ConversationRow(
                    key: ValueKey(conversation['id']),
                    conversation: conversation,
                    active: split && intOf(conversation['id']) == selected,
                    onOpen: split ? () => setState(() => selected = intOf(conversation['id'])) : null,
                  ),
            ],
          ),
        ),
      ],
    );
  }
}

class _ConversationRow extends StatefulWidget {
  const _ConversationRow({required this.conversation, this.active = false, this.onOpen, super.key});
  final Map<String, dynamic> conversation;
  final bool active;
  final VoidCallback? onOpen;

  @override
  State<_ConversationRow> createState() => _ConversationRowState();
}

class _ConversationRowState extends State<_ConversationRow> {
  String draft = '';

  @override
  void initState() {
    super.initState();
    ChatDrafts.changed.addListener(_onDrafts);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    draft = _read();
  }

  @override
  void didUpdateWidget(_ConversationRow oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.conversation['id'] != widget.conversation['id']) draft = _read();
  }

  @override
  void dispose() {
    ChatDrafts.changed.removeListener(_onDrafts);
    super.dispose();
  }

  String _read() => ChatDrafts.read(AppScope.read(context).session.prefs, intOf(widget.conversation['id']));

  void _onDrafts() {
    if (!mounted) return;
    final next = _read();
    if (next != draft) setState(() => draft = next);
  }

  @override
  Widget build(BuildContext context) {
    final conversation = widget.conversation;
    final last = conversation['last_message'] is Map ? mapOf(conversation['last_message']) : null;
    final peer = conversation['peer'] is Map ? mapOf(conversation['peer']) : null;
    final group = conversation['type'] == 'group';
    final unread = intOf(conversation['unread']);
    final title = text(conversation['title']) ?? tr('Бесіда');
    final prefix = last == null ? '' : (last['is_own'] == true ? tr('Ви: ') : (group && text(last['author']) != null ? '${last['author']}: ' : ''));
    final preview = draft.trim().isNotEmpty
        ? TextSpan(children: [
            TextSpan(text: tr('Чернетка:'), style: body(13, color: danger, weight: FontWeight.w600)),
            TextSpan(text: ' ${draft.split('\n').first}'),
          ])
        : TextSpan(children: [
            TextSpan(text: prefix, style: body(13, color: soft.withValues(alpha: 0.8))),
            TextSpan(text: text(last?['preview']) ?? tr('Немає повідомлень')),
          ]);
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: widget.onOpen ?? () => context.push('/messages/${conversation['id']}'),
      child: Container(
        decoration: BoxDecoration(
          color: widget.active ? primary.withValues(alpha: .14) : unread > 0 ? const Color(0xff7487ff).withValues(alpha: .12) : null,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 8),
        child: Row(
          children: [
            group && text(conversation['avatar_url']) == null
                ? Avatar(name: title.replaceAll(RegExp(r'\[[^\]]+\]\s*'), '').trim(), size: 48, square: true)
                : Avatar(url: text(conversation['avatar_url']), name: title, square: group, size: 48, online: peer?['is_online'] == true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(children: [
                    Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w700))),
                    if (conversation['pinned'] == true)
                      Padding(padding: const EdgeInsets.only(right: 4), child: Icon(LucideIcons.pin, size: 14, color: soft)),
                    if (conversation['is_muted'] == true) Padding(padding: EdgeInsets.only(right: 4), child: Icon(LucideIcons.bellOff, size: 14, color: faint)),
                    if (last != null) Text(shortStamp(last['created_at']), style: body(11.5, color: muted)),
                  ]),
                  const SizedBox(height: 3),
                  Row(children: [
                    Expanded(
                      child: Private(
                        child: Text.rich(
                          preview,
                          maxLines: 2,
                          overflow: TextOverflow.fade,
                          style: body(13, color: muted),
                        ),
                      ),
                    ),
                    if (unread > 0)
                      Padding(
                        padding: const EdgeInsets.only(left: 8),
                        child: UnreadBadge(unread, silent: conversation['is_muted'] == true),
                      ),
                  ]),
                ],
              ),
            ),
          ],
        ),
      ),
      ),
    );
  }
}

// ───────────────────────── Нова бесіда ─────────────────────────

Future<void> showNewConversation(BuildContext context) async {
  final id = await showGcSheet<int>(
    context,
    title: tr('Нове повідомлення'),
    subtitle: tr('Оберіть друга, якому хочете написати, або створіть груповий чат.'),
    height: MediaQuery.sizeOf(context).height * 0.82,
    builder: (sheet) => _NewConversation(onOpen: (id) => Navigator.pop(sheet, id)),
  );
  if (id != null && context.mounted) context.push('/messages/$id');
}

class _NewConversation extends StatefulWidget {
  const _NewConversation({required this.onOpen});
  final ValueChanged<int> onOpen;

  @override
  State<_NewConversation> createState() => _NewConversationState();
}

class _NewConversationState extends State<_NewConversation> {
  String mode = 'direct';
  final query = TextEditingController();
  final title = TextEditingController();
  List<Map<String, dynamic>> friends = [];
  final picked = <Map<String, dynamic>>[];
  bool loading = true;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await AppScope.read(context).session.api.get('/api/v1/messages/contacts');
        if (mounted) setState(() => friends = maps(data['users']));
      } catch (e) {
        if (mounted) toast(context, e);
      } finally {
        if (mounted) setState(() => loading = false);
      }
    });
  }

  @override
  void dispose() {
    query.dispose();
    title.dispose();
    super.dispose();
  }

  Future<void> _direct(Map<String, dynamic> user) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post('/api/v1/messages/with/${user['username']}');
      widget.onOpen(intOf(data['id']));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _group() async {
    if (busy || title.text.trim().isEmpty || picked.isEmpty) return;
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post('/api/v1/messages/groups', {
        'title': title.text.trim(),
        'user_ids': [for (final user in picked) user['id']],
      });
      widget.onOpen(intOf(data['id']));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = query.text.trim().toLowerCase();
    final shown = friends.where((f) => q.isEmpty || '${f['name']} ${f['username']}'.toLowerCase().contains(q)).toList();
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 4, 16, 16),
      child: Column(
        children: [
          Segmented(
            options: [SegmentOption('direct', tr('Повідомлення'), icon: LucideIcons.messageCircle), SegmentOption('group', tr('Нова бесіда'), icon: LucideIcons.usersRound)],
            selected: mode,
            onSelect: (value) => setState(() => mode = value),
          ),
          const SizedBox(height: 12),
          if (mode == 'group') ...[
            GcField(controller: title, label: tr('Назва бесіди'), dense: true, onChanged: (_) => setState(() {})),
            if (picked.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Wrap(spacing: 6, runSpacing: 6, children: [
                    for (final user in picked)
                      InputChip(
                        avatar: Avatar(url: text(user['avatar_url']), name: text(user['name']) ?? '?', size: 22),
                        label: Text(text(user['first_name']) ?? text(user['name']) ?? '', style: body(12.5)),
                        onDeleted: () => setState(() => picked.remove(user)),
                        backgroundColor: fg.withValues(alpha: 0.06),
                      ),
                  ]),
                ),
              ),
            const SizedBox(height: 10),
          ],
          GcField(controller: query, label: tr('Пошук серед друзів'), icon: LucideIcons.search, dense: true, onChanged: (_) => setState(() {})),
          const SizedBox(height: 8),
          Expanded(
            child: loading
                ? const LoadingSkeleton(id: 'new_chat', like: SkeletonLike.people)
                : shown.isEmpty
                    ? QuietEmpty(icon: LucideIcons.usersRound, text: tr('Друзів не знайдено. Писати можна друзям і тим, хто приймає повідомлення від усіх.'))
                    : ListView(
                        children: [
                          for (final user in shown)
                            UserTile(
                              user: user,
                              onTap: () {
                                if (mode == 'direct') {
                                  _direct(user);
                                } else {
                                  setState(() => picked.any((p) => p['id'] == user['id']) ? picked.removeWhere((p) => p['id'] == user['id']) : picked.add(user));
                                }
                              },
                              trailing: mode == 'group'
                                  ? Icon(
                                      picked.any((p) => p['id'] == user['id']) ? LucideIcons.circleCheck : LucideIcons.circle,
                                      color: picked.any((p) => p['id'] == user['id']) ? primary : faint,
                                    )
                                  : null,
                            ),
                        ],
                      ),
          ),
          if (mode == 'group')
            PrimaryButton(label: tr('Створити бесіду'), busy: busy, onPressed: title.text.trim().isNotEmpty && picked.isNotEmpty ? _group : null),
        ],
      ),
    );
  }
}

// ───────────────────────── Бесіда ─────────────────────────

class ChatScreen extends StatefulWidget {
  const ChatScreen({required this.id, super.key});
  final int id;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  Map<String, dynamic>? conversation;
  final messages = <Map<String, dynamic>>[];
  bool hasMore = false;
  bool loadingOlder = false;
  Object? error;
  Timer? poll;
  final scroll = ScrollController();
  final input = TextEditingController();
  final focus = FocusNode();
  SharedPreferences? _prefs;
  String? _draftCache;
  bool _drafts = false;
  bool _draftListening = false;
  Timer? _draftTimer;
  Map<String, dynamic>? replyTo;
  Map<String, dynamic>? editing;
  final images = <XFile>[];
  final files = <PlatformFile>[];
  bool sending = false;
  int lastRead = 0;

  final recorder = VoiceRecorder();
  bool holding = false;
  bool locked = false;
  Offset drag = Offset.zero;
  final bubbleKeys = <int, GlobalKey>{};
  int? flashId;
  bool catchUpClosed = false;
  final _reacting = <int>{};
  List<Map<String, dynamic>> botCommands = const [];

  Api get api => AppScope.read(context).session.api;
  int? get myId => AppScope.read(context).session.myId;

  @override
  void initState() {
    super.initState();
    recorder.addListener(_onRecorder);
    recorder.onLimit = () => _stopVoice(send: true);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _armDrafts();
      _load();
    });
    unawaited(Push.instance?.seenChat(widget.id));
    Outbox.instance.addListener(_onOutbox);
    _queued = Outbox.instance.of('message', '/api/v1/messages/${widget.id}').length;
    poll = Timer.periodic(const Duration(seconds: 4), (_) => _refresh());
    scroll.addListener(() {
      if (scroll.position.pixels > scroll.position.maxScrollExtent - 300) _older();
    });
  }

  /// Скільки повідомлень цієї бесіди чекало в черзі; черга поменшала — підтягуємо надіслане.
  int _queued = 0;

  void _onOutbox() {
    final now = Outbox.instance.of('message', '/api/v1/messages/${widget.id}').length;
    final sent = now < _queued;
    _queued = now;
    if (sent && mounted) unawaited(_load());
  }

  @override
  void dispose() {
    Outbox.instance.removeListener(_onOutbox);
    poll?.cancel();
    _draftTimer?.cancel();
    if (_draftListening) input.removeListener(_scheduleDraft);
    // Останні символи могли ще не встигнути зберегтися (пауза 300 мс). Редагування чужого тексту не пишемо.
    if (_drafts && editing == null && _prefs != null) unawaited(ChatDrafts.write(_prefs!, widget.id, input.text));
    scroll.dispose();
    input.dispose();
    focus.dispose();
    recorder
      ..removeListener(_onRecorder)
      ..dispose();
    super.dispose();
  }

  void _onRecorder() {
    if (mounted) setState(() {});
  }

  /// Як useDraft на сайті: підставити збережене, якщо поле порожнє, далі писати з паузою 300 мс.
  /// Ключа `local_drafts` у профілі застосунку може не бути — тоді чернетки увімкнені, як дефолт сайту.
  void _armDrafts() {
    if (!mounted || _prefs != null) return;
    final session = AppScope.read(context).session;
    _prefs = session.prefs;
    final plugins = session.me?['plugins'];
    _drafts = plugins is! Map || !plugins.containsKey('local_drafts') || plugins['local_drafts'] == true;
    if (!_drafts) return;
    final saved = ChatDrafts.read(session.prefs, widget.id);
    _draftCache = saved;
    if (saved.isNotEmpty && input.text.trim().isEmpty && editing == null) {
      input.value = TextEditingValue(text: saved, selection: TextSelection.collapsed(offset: saved.length));
      setState(() {});
    }
    input.addListener(_scheduleDraft);
    _draftListening = true;
  }

  void _scheduleDraft() {
    if (!_drafts || editing != null) return;
    // Пам’ять одразу, SharedPreferences — з паузою, як localStorage на сайті.
    _draftCache = input.text;
    _draftTimer?.cancel();
    _draftTimer = Timer(const Duration(milliseconds: 300), _flushDraft);
  }

  void _flushDraft() {
    _draftTimer?.cancel();
    if (!_drafts || editing != null) return;
    _draftCache ??= input.text;
    final prefs = _prefs;
    if (prefs == null) return;
    unawaited(ChatDrafts.write(prefs, widget.id, _draftCache!));
  }

  /// Повернути чернетку в поле (після редагування повідомлення поле знову порожнє).
  void _fillDraft() {
    final saved = _drafts ? (_draftCache ?? '') : '';
    input.value = TextEditingValue(text: saved, selection: TextSelection.collapsed(offset: saved.length));
  }

  Future<void> _load() async {
    try {
      final data = await api.get('/api/v1/messages/${widget.id}');
      if (!mounted) return;
      final history = mapOf(data['history']);
      setState(() {
        conversation = mapOf(data['conversation']);
        messages
          ..clear()
          ..addAll(maps(history['messages']));
        hasMore = history['has_more'] == true;
        error = null;
      });
      _markRead();
      if (devBotsOn(context)) {
        unawaited(loadBotCommands(api, widget.id).then((list) {
          if (mounted) setState(() => botCommands = list);
        }));
      }
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  /// Нові повідомлення й межа прочитаного (на сайті — через Reverb).
  Future<void> _refresh() async {
    if (conversation == null || sending) return;
    try {
      final data = await api.get('/api/v1/messages/${widget.id}');
      if (!mounted) return;
      final fresh = maps(mapOf(data['history'])['messages']);
      final freshIds = {for (final m in fresh) '${m['id']}'};
      final oldest = fresh.isEmpty ? 0 : intOf(fresh.first['id']);
      setState(() {
        conversation = mapOf(data['conversation']);
        // Замінюємо «вікно» останніх повідомлень, залишаючи старіші, підвантажені раніше.
        messages.removeWhere((m) => intOf(m['id']) >= oldest || freshIds.contains('${m['id']}'));
        messages.addAll(fresh);
      });
      _markRead();
    } catch (_) {}
  }

  Future<void> _older() async {
    if (!hasMore || loadingOlder || messages.isEmpty) return;
    loadingOlder = true;
    try {
      final data = await api.get('/api/v1/messages/${widget.id}/history?before=${messages.first['id']}');
      if (!mounted) return;
      setState(() {
        messages.insertAll(0, maps(data['messages']));
        hasMore = data['has_more'] == true;
      });
    } catch (_) {
    } finally {
      loadingOlder = false;
    }
  }

  void _markRead() {
    if (messages.isEmpty) return;
    final last = intOf(messages.last['id']);
    if (last <= lastRead) return;
    lastRead = last;
    final session = AppScope.read(context).session;
    unawaited(session.api.post('/api/v1/messages/${widget.id}/read', {'message_id': last}).then((_) => session.refreshCounters()).catchError((_) {}));
  }

  Future<void> _send({Map<String, String>? extra}) async {
    final value = input.text.trim();
    if (sending) return;
    if (editing != null) return _saveEdit(value);
    if (value.isEmpty && images.isEmpty && files.isEmpty && extra == null) return;
    setState(() => sending = true);
    try {
      final fields = <String, String>{
        if (value.isNotEmpty && extra == null) 'body': value,
        if (replyTo != null) 'reply_to_id': '${replyTo!['id']}',
        ...?extra,
      };
      final parts = <http.MultipartFile>[
        if (extra == null) for (final image in images) await http.MultipartFile.fromPath('images[]', image.path, filename: image.name),
        if (extra == null)
          for (final file in files)
            if (file.path != null) await http.MultipartFile.fromPath('files[]', file.path!, filename: file.name),
      ];
      final Map<String, dynamic> data;
      try {
        data = await api.upload('/api/v1/messages/${widget.id}', fields, parts);
      } on ApiException catch (e) {
        // Немає зв’язку — у чергу: піде саме, щойно з’явиться мережа (група 14D).
        if (e.status != null || extra != null) rethrow;
        await Outbox.instance.add(
          kind: 'message',
          path: '/api/v1/messages/${widget.id}',
          fields: fields,
          files: [
            for (final image in images) (field: 'images[]', path: image.path, name: image.name),
            for (final file in files)
              if (file.path != null) (field: 'files[]', path: file.path!, name: file.name),
          ],
          label: value.isEmpty ? tr('Вкладення') : value,
        );
        if (!mounted) return;
        setState(() {
          input.clear();
          images.clear();
          files.clear();
          _flushDraft();
          replyTo = null;
        });
        toast(context, tr('Немає мережі — повідомлення в черзі, надішлемо саме.'));
        return;
      }
      if (!mounted) return;
      setState(() {
        if (data['message'] is Map) messages.add(mapOf(data['message']));
        if (extra == null) {
          input.clear();
          images.clear();
          files.clear();
          _flushDraft();
        }
        replyTo = null;
      });
      if (scroll.hasClients) unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<void> _saveEdit(String value) async {
    final message = editing!;
    if (value.isEmpty) return;
    setState(() => sending = true);
    try {
      final data = await api.patch(Api.site('/messages/${widget.id}/messages/${message['id']}'), {'body': value});
      if (!mounted) return;
      setState(() {
        final index = messages.indexWhere((m) => m['id'] == message['id']);
        if (index >= 0 && data['message'] is Map) messages[index] = mapOf(data['message']);
        editing = null;
        _fillDraft();
      });
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  // ── Голосові ──

  Future<void> _startVoice({required bool hold}) async {
    if (recorder.active || sending) return;
    holding = hold;
    locked = !hold;
    drag = Offset.zero;
    final player = AppScope.read(context).player;
    if (player.engine.playing) unawaited(player.engine.pause());
    final ok = await recorder.start(bitRate: DataSaver.voiceBitrate(AppScope.read(context).session.me?['prefs']));
    if (!mounted) return;
    if (!ok) {
      toast(context, tr('Дозвольте доступ до мікрофона в налаштуваннях, щоб записувати голосові.'));
      return;
    }
    // Палець відпустили, поки система питала дозвіл.
    if (hold && !holding) {
      await recorder.cancel();
      return;
    }
    unawaited(HapticFeedback.mediumImpact());
  }

  Future<void> _stopVoice({required bool send}) async {
    if (!recorder.active) return;
    final tooShort = recorder.elapsed < const Duration(milliseconds: 700);
    holding = false;
    locked = false;
    drag = Offset.zero;
    if (!send || tooShort) {
      await recorder.cancel();
      if (send && tooShort && mounted) toast(context, tr('Утримуйте мікрофон, щоб записати голосове.'));
      return;
    }
    final note = await recorder.finish();
    if (note != null) await _sendVoice(note);
  }

  /// Відеокружок: системна камера або коротке відео з галереї (окремого пакета камери немає).
  Future<void> _videoNote() async {
    if (recorder.active || sending) return;
    final choice = await showGcSheet<String>(
      context,
      title: tr('Відеокружок'),
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          _AttachOption(icon: LucideIcons.camera, color: const Color(0xFFEF4444), title: tr('Зняти'), subtitle: tr('Фронтальна камера, до 60 с'), onTap: () => Navigator.pop(sheet, 'camera')),
          _AttachOption(icon: LucideIcons.image, color: const Color(0xFF38BDF8), title: tr('З галереї'), subtitle: tr('Коротке відео до 60 с'), onTap: () => Navigator.pop(sheet, 'gallery')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    final XFile? file;
    try {
      file = await MediaPick.video(
        source: choice == 'camera' ? ImageSource.camera : ImageSource.gallery,
        preferredCameraDevice: CameraDevice.front,
        maxDuration: const Duration(seconds: videoNoteMaxSeconds),
      );
    } catch (_) {
      if (mounted) toast(context, tr('Немає доступу до камери або мікрофона.'));
      return;
    }
    if (file == null || !mounted) return;
    final prepared = await prepareVideoNote(path: file.path, name: file.name, mime: file.mimeType);
    if (!mounted) return;
    if (prepared.error != null) {
      toast(context, prepared.error!);
      return;
    }
    await _sendVideoNote(prepared);
  }

  Future<void> _sendVideoNote(PreparedVideoNote note) async {
    final path = note.path;
    final filename = note.filename;
    final seconds = note.seconds;
    if (path == null || filename == null || seconds == null) return;
    setState(() => sending = true);
    try {
      final data = await api.upload(
        '/api/v1/messages/${widget.id}',
        {
          'video_duration': '$seconds',
          if (replyTo != null) 'reply_to_id': '${replyTo!['id']}',
        },
        [await http.MultipartFile.fromPath('video_note', path, filename: filename)],
      );
      if (!mounted) return;
      setState(() {
        if (data['message'] is Map) messages.add(mapOf(data['message']));
        replyTo = null;
      });
      if (scroll.hasClients) unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<void> _sendVoice(VoiceNote note) async {
    setState(() => sending = true);
    try {
      final data = await api.upload(
        '/api/v1/messages/${widget.id}',
        {
          'voice_duration': '${note.seconds}',
          'voice_waveform': jsonEncode(note.waveform),
          if (replyTo != null) 'reply_to_id': '${replyTo!['id']}',
        },
        [await http.MultipartFile.fromPath('voice', note.path, filename: 'voice.m4a')],
      );
      if (!mounted) return;
      setState(() {
        if (data['message'] is Map) messages.add(mapOf(data['message']));
        replyTo = null;
      });
      if (scroll.hasClients) unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  void _onHoldMove(LongPressMoveUpdateDetails details) {
    if (!recorder.active || locked) return;
    setState(() => drag = details.offsetFromOrigin);
    if (drag.dx < -110) {
      unawaited(HapticFeedback.lightImpact());
      unawaited(_stopVoice(send: false));
    } else if (drag.dy < -80) {
      unawaited(HapticFeedback.selectionClick());
      setState(() {
        locked = true;
        holding = false;
        drag = Offset.zero;
      });
    }
  }

  void _onHoldEnd() {
    if (locked) return;
    holding = false;
    if (recorder.active) unawaited(_stopVoice(send: true));
  }

  // ── Відповіді ──

  void _reply(Map<String, dynamic> message) {
    unawaited(HapticFeedback.lightImpact());
    setState(() {
      final wasEditing = editing != null;
      editing = null;
      if (wasEditing) _fillDraft();
      replyTo = message;
    });
    focus.requestFocus();
  }

  /// Прокручує до повідомлення, на яке відповіли, підвантажуючи старіші за потреби.
  Future<void> _jumpTo(int id) async {
    for (var attempt = 0; attempt < 40 && mounted; attempt++) {
      final target = bubbleKeys[id]?.currentContext;
      if (target != null && target.mounted) {
        await Scrollable.ensureVisible(target, alignment: 0.4, duration: const Duration(milliseconds: 350), curve: Curves.easeOutCubic);
        if (!mounted) return;
        setState(() => flashId = id);
        await Future<void>.delayed(const Duration(milliseconds: 1200));
        if (mounted && flashId == id) setState(() => flashId = null);
        return;
      }
      if (!scroll.hasClients) return;
      final position = scroll.position;
      final known = messages.any((m) => intOf(m['id']) == id);
      if (position.pixels >= position.maxScrollExtent - 1 && !hasMore && !known) break;
      scroll.jumpTo(math.min(position.pixels + position.viewportDimension * 0.8, position.maxScrollExtent));
      if (!known) await _older();
      await WidgetsBinding.instance.endOfFrame;
    }
    if (mounted) toast(context, tr('Повідомлення не знайдено.'));
  }

  Future<void> _attach() async {
    final group = mapOf(conversation)['type'] == 'group';
    final modules = AppScope.read(context).session.modules;
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          _AttachOption(icon: LucideIcons.image, color: Color(0xFF38BDF8), title: tr('Фото'), subtitle: 'JPG, PNG, WebP, GIF', onTap: () => Navigator.pop(sheet, 'photo')),
          if (AppScope.read(context).session.pluginOn('view_once'))
            _AttachOption(icon: LucideIcons.eye, color: Color(0xFFF59E0B), title: tr('Фото на один перегляд'), subtitle: tr('Відкриється лише раз'), onTap: () => Navigator.pop(sheet, 'once')),
          _AttachOption(icon: LucideIcons.file, color: violet, title: tr('Файл'), subtitle: tr('до 50 МБ'), onTap: () => Navigator.pop(sheet, 'file')),
          _AttachOption(icon: LucideIcons.userRound, color: Color(0xFF2DD4BF), title: tr('Контакт'), subtitle: tr('Пошук на GameCon'), onTap: () => Navigator.pop(sheet, 'contact')),
          if (group)
            _AttachOption(icon: LucideIcons.chartBar, color: Color(0xFFFBBF24), title: tr('Опитування'), subtitle: tr('Голосування в групі'), onTap: () => Navigator.pop(sheet, 'poll')),
          if (modules == null || modules.contains('music'))
            _AttachOption(icon: LucideIcons.music2, color: Color(0xFFEC4899), title: tr('Музика'), subtitle: tr('Пісня з обкладинкою'), onTap: () => Navigator.pop(sheet, 'track')),
          if (modules == null || modules.contains('games'))
            _AttachOption(icon: LucideIcons.gamepad2, color: Color(0xFF22C55E), title: tr('Гра'), subtitle: tr('Назва, жанри й постер'), onTap: () => Navigator.pop(sheet, 'game')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    switch (choice) {
      case 'photo':
        final picked = await MediaPick.images(imageQuality: 88);
        if (picked.isNotEmpty) setState(() => images.addAll(picked.take(10 - images.length - files.length)));
      case 'file':
        final result = await MediaPick.files(allowMultiple: true);
        if (result != null) setState(() => files.addAll(result.files.take(10 - images.length - files.length)));
      case 'once':
        final picked = await MediaPick.image(imageQuality: 88);
        if (picked != null) await _sendOnce(picked);
      case 'contact':
        final user = await _pickContact();
        if (user != null) await _send(extra: {'contact_id': '${user['id']}'});
      case 'poll':
        await _createPoll();
      case 'track' || 'game':
        final card = await showGcSheet<Map<String, dynamic>>(
          context,
          title: switch (choice) { 'track' => tr('Музика в чат'), _ => tr('Гра в чат') },
          height: MediaQuery.sizeOf(context).height * 0.75,
          builder: (sheet) => ChatCardPicker(kind: choice, onPick: (card) => Navigator.pop(sheet, card)),
        );
        if (card != null) await _send(extra: {'card[kind]': '${card['kind']}', 'card[id]': '${card['id']}'});
    }
  }

  /// Нове опитування в групі: питання, 2–10 варіантів, кілька відповідей, анонімно.
  Future<void> _createPoll() async {
    final question = TextEditingController();
    final options = [TextEditingController(), TextEditingController()];
    final retired = <TextEditingController>[];
    var multiple = false;
    var anonymous = false;
    var busy = false;
    final created = await showGcSheet<Map<String, dynamic>>(
      context,
      title: tr('Опитування'),
      height: MediaQuery.sizeOf(context).height * 0.78,
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) {
          final filled = [for (final o in options) if (o.text.trim().isNotEmpty) o.text.trim()];
          final ready = question.text.trim().length >= 2 && filled.length >= 2;
          Future<void> submit() async {
            if (busy || !ready) return;
            setSheet(() => busy = true);
            try {
              final data = await api.post(Api.site('/messages/${widget.id}/polls'), {
                'question': question.text.trim(),
                'options': filled,
                'multiple': multiple,
                'anonymous': anonymous,
              });
              if (sheet.mounted && data['message'] is Map) Navigator.pop(sheet, mapOf(data['message']));
            } catch (e) {
              if (sheet.mounted) {
                setSheet(() => busy = false);
                toast(sheet, e);
              }
            }
          }

          return SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              GlassTextField(child: TextField(
                controller: question,
                maxLength: 200,
                autofocus: true,
                onChanged: (_) => setSheet(() {}),
                decoration: InputDecoration(hintText: tr('Питання'), counterText: ''),
              )),
              for (var i = 0; i < options.length; i++)
                Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
                  Expanded(
                    child: GlassTextField(child: TextField(
                      controller: options[i],
                      maxLength: 80,
                      onChanged: (_) => setSheet(() {}),
                      decoration: InputDecoration(hintText: tr('Варіант {n}', {'n': '${i + 1}'}), counterText: ''),
                    )),
                  ),
                  if (options.length > 2)
                    IconButton(
                      tooltip: tr('Прибрати варіант'),
                      onPressed: () {
                        final removed = options[i];
                        setSheet(() {
                          options.removeAt(i);
                          retired.add(removed);
                        });
                      },
                      icon: NeonIcon(LucideIcons.x, size: 18, color: muted),
                    ),
                ]),
              if (options.length < 10)
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () => setSheet(() => options.add(TextEditingController())),
                    icon: const Icon(LucideIcons.plus, size: 16),
                    label: Text(tr('Додати варіант')),
                  ),
                ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: multiple,
                onChanged: busy ? null : (v) => setSheet(() => multiple = v),
                title: Text(tr('Можна обрати кілька'), style: body(14)),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: anonymous,
                onChanged: busy ? null : (v) => setSheet(() => anonymous = v),
                title: Text(tr('Анонімне — не показувати, хто як голосував'), style: body(14)),
              ),
              const SizedBox(height: 8),
              PrimaryButton(
                label: tr('Надіслати опитування'),
                icon: LucideIcons.chartBar,
                busy: busy,
                onPressed: busy || !ready ? null : () => unawaited(submit()),
              ),
            ]),
          );
        },
      ),
    );
    question.dispose();
    for (final o in [...options, ...retired]) {
      o.dispose();
    }
    if (created != null && mounted) {
      setState(() => messages.add(created));
      if (scroll.hasClients) unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
    }
  }

  /// Одне фото «на один перегляд» — одразу, без підпису.
  Future<void> _sendOnce(XFile image) async {
    setState(() => sending = true);
    try {
      final data = await api.upload('/api/v1/messages/${widget.id}', {'view_once': '1'}, [await http.MultipartFile.fromPath('images[]', image.path, filename: image.name)]);
      if (mounted && data['message'] is Map) setState(() => messages.add(mapOf(data['message'])));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<Map<String, dynamic>?> _pickContact() {
    return showGcSheet<Map<String, dynamic>>(
      context,
      title: tr('Надіслати контакт'),
      height: MediaQuery.sizeOf(context).height * 0.7,
      builder: (sheet) => _ContactPicker(onPick: (user) => Navigator.pop(sheet, user)),
    );
  }

  Future<void> _stickers() async {
    final sticker = await showGcSheet<Map<String, dynamic>>(
      context,
      height: MediaQuery.sizeOf(context).height * 0.55,
      builder: (sheet) => _StickerPicker(
        onSticker: (sticker) => Navigator.pop(sheet, sticker),
        onEmoji: (emoji) {
          final selection = input.selection;
          final at = selection.isValid ? selection.start : input.text.length;
          input.text = input.text.replaceRange(at, selection.isValid ? selection.end : at, emoji);
          input.selection = TextSelection.collapsed(offset: at + emoji.length);
          setState(() {});
        },
      ),
    );
    if (sticker != null) await _send(extra: {'sticker_id': '${sticker['id']}'});
  }

  Future<void> _messageMenu(Map<String, dynamic> message) async {
    final own = intOf(mapOf(message['user'])['id']) == myId;
    final hasText = (text(message['body']) ?? '').isNotEmpty;
    final session = AppScope.read(context).session;
    final chat = conversation ?? const {};
    final group = chat['type'] == 'group';
    final threads = group && session.pluginOn('chat_threads');
    final canPin = session.pluginOn('chat_pins') && (chat['can_pin'] == true || (!group && chat['can_pin'] != false));
    final pinned = maps(chat['pins']).any((p) => intOf(p['id']) == intOf(message['id']));
    final reactionsOn = session.pluginOn('message_reactions') && message['type'] != 'system';
    final canBan = canOfferGuestBan(chat, message, ipBansOn: session.pluginOn('ip_bans'), isAdmin: session.isAdmin, myRole: text(chat['my_role']));
    final canRestrict = !own && canOfferChatRestrict(chat, message, restrictionsOn: session.pluginOn('chat_restrictions'));
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (reactionsOn) _ReactionPicker(mine: _myReaction(message), onPick: (emoji) => Navigator.pop(sheet, emoji)),
          SheetAction(icon: LucideIcons.reply, label: tr('Відповісти'), onTap: () => Navigator.pop(sheet, 'reply')),
          if (threads) SheetAction(icon: LucideIcons.messagesSquare, label: tr('Відповісти в гілці'), onTap: () => Navigator.pop(sheet, 'thread')),
          if (canPin) SheetAction(icon: LucideIcons.pin, label: pinned ? tr('Відкріпити') : tr('Закріпити'), onTap: () => Navigator.pop(sheet, 'pin')),
          if (hasText) SheetAction(icon: LucideIcons.copy, label: tr('Копіювати текст'), onTap: () => Navigator.pop(sheet, 'copy')),
          if (own && hasText && message['type'] == 'text') SheetAction(icon: LucideIcons.pencil, label: tr('Редагувати'), onTap: () => Navigator.pop(sheet, 'edit')),
          if (own) SheetAction(icon: LucideIcons.trash2, label: tr('Видалити'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
          if (!own && hasText && I18n.translate) SheetAction(icon: LucideIcons.languages, label: tr('Перекласти'), onTap: () => Navigator.pop(sheet, 'translate')),
          if (canRestrict) SheetAction(icon: LucideIcons.gavel, label: tr('Тайм-аут або виключення'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'restrict')),
          if (canBan) SheetAction(icon: LucideIcons.ban, label: tr('Заблокувати гостя'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'ban')),
          if (!own) SheetAction(icon: LucideIcons.flag, label: tr('Поскаржитися'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'report')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    if (_messageReactions.contains(choice)) {
      final mine = _myReaction(message);
      await _react(message, choice == mine ? null : choice);
      return;
    }
    switch (choice) {
      case 'thread':
        await _openThread(message);
      case 'pin':
        try {
          final r = await api.post(Api.site('/messages/${widget.id}/messages/${message['id']}/pin'));
          if (mounted) setState(() => conversation?['pins'] = r['pins']);
        } catch (e) {
          if (mounted) toast(context, e);
        }
      case 'reply':
        _reply(message);
      case 'copy':
        await Clipboard.setData(ClipboardData(text: text(message['body']) ?? ''));
        if (mounted) toast(context, tr('Скопійовано.'));
      case 'edit':
        _flushDraft();
        setState(() {
          replyTo = null;
          editing = message;
          input.text = text(message['body']) ?? '';
        });
        focus.requestFocus();
      case 'delete':
        if (!await confirm(context, tr('Видалити повідомлення?'), text: tr('Його не побачить ніхто з учасників.'), action: tr('Видалити'), danger: true)) return;
        if (!mounted) return;
        if (await attempt(context, () => api.delete(Api.site('/messages/${widget.id}/messages/${message['id']}')))) {
          setState(() => messages.removeWhere((m) => m['id'] == message['id']));
        }
      case 'report':
        await _report(message);
      case 'ban':
        await _banGuest(message);
      case 'restrict':
        final user = mapOf(message['user']);
        if (await showChatRestrict(context, conversationId: widget.id, user: user) && mounted) await _refresh();
      case 'translate':
        await _translate(message);
    }
  }

  /// Емодзі, який поставила ця людина (одна реакція на повідомлення).
  String? _myReaction(Map<String, dynamic> message) {
    final me = myId;
    if (me == null) return null;
    for (final reaction in maps(message['reactions'])) {
      final ids = reaction['user_ids'];
      if (ids is List && ids.any((id) => intOf(id) == me)) return text(reaction['emoji']);
    }
    return null;
  }

  /// Поставити або замінити реакцію. null — зняти (той самий емодзі ще раз).
  Future<void> _react(Map<String, dynamic> message, String? emoji) async {
    final id = intOf(message['id']);
    if (message['type'] == 'system' || _reacting.contains(id)) return;
    _reacting.add(id);
    try {
      final data = await api.post(Api.site('/messages/${widget.id}/messages/$id/react'), {'emoji': emoji});
      if (!mounted) return;
      final updated = data['message'];
      if (updated is Map) {
        setState(() {
          final index = messages.indexWhere((m) => intOf(m['id']) == id);
          if (index >= 0) messages[index] = mapOf(updated);
        });
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      _reacting.remove(id);
    }
  }

  Future<void> _openReactions(Map<String, dynamic> message) async {
    final mine = _myReaction(message);
    final picked = await showGcSheet<String>(
      context,
      title: tr('Реакція'),
      builder: (sheet) => _ReactionPicker(mine: mine, onPick: (emoji) => Navigator.pop(sheet, emoji)),
    );
    if (!mounted || picked == null) return;
    await _react(message, picked == mine ? null : picked);
  }

  /// Гілка під повідомленням групи — у шторці; після закриття оновлюємо лічильник.
  Future<void> _openThread(Map<String, dynamic> message) async {
    await showGcSheet<void>(
      context,
      title: tr('Гілка'),
      height: MediaQuery.sizeOf(context).height * 0.8,
      builder: (sheet) => Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: ThreadSheet(conversationId: widget.id, rootId: intOf(message['id']))),
    );
    unawaited(_refresh());
  }

  Future<void> _editNote() async {
    final saved = await editChatNote(context, widget.id, text(conversation?['note']));
    if (saved != null && mounted) setState(() => conversation?['note'] = saved.isEmpty ? null : saved);
  }

  /// Переклад повідомлення мовою інтерфейсу (DeepL, кешується на сервері).
  Future<void> _translate(Map<String, dynamic> message) async {
    try {
      final result = await api.post('/api/v1/translate', {'type': 'message', 'id': message['id']});
      if (!mounted) return;
      if (result['same'] == true) {
        toast(context, tr('Текст уже вашою мовою.'));
        return;
      }
      await showGcSheet<void>(
        context,
        title: tr('Переклад'),
        builder: (sheet) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          child: SelectableText(text(result['translation']) ?? '', style: body(15, color: ink).copyWith(height: 1.45)),
        ),
      );
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  /// Бан гостя гостьового чату: той самий строк і «на всьому сайті», що в діалозі сайту. Повідомлення зникає.
  Future<void> _banGuest(Map<String, dynamic> message) async {
    final session = AppScope.read(context).session;
    final staff = session.isAdmin || session.me?['role'] == 'moderator';
    final channelId = int.tryParse('${conversation?['community_channel_id']}');
    final guestChat = conversation?['guest_chat'] == true || (channelId != null && channelId > 0);
    final banned = await confirmGuestBan(
      context,
      conversationId: widget.id,
      messageId: intOf(message['id']),
      guestName: messageGuestName(message),
      canEverywhere: staff,
      preferEverywhere: staff && !guestChat,
    );
    if (banned && mounted) setState(() => messages.removeWhere((m) => m['id'] == message['id']));
  }

  /// Скарга на повідомлення — потрапляє в Адмінку → Модерація (а в чаті сім’ї — ще й керівництву).
  Future<void> _report(Map<String, dynamic> message) async {
    final reasons = [('spam', tr('Спам або реклама')), ('abuse', tr('Образи чи мат')), ('scam', tr('Шахрайство')), ('child_safety', tr('Загроза дитині, сексуальна експлуатація')), ('other', tr('Інше'))];
    final reason = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          for (final r in reasons) SheetAction(icon: LucideIcons.flag, label: r.$2, onTap: () => Navigator.pop(sheet, r.$1)),
        ]),
      ),
    );
    if (!mounted || reason == null) return;
    await attempt(
      context,
      () => api.post(Api.site('/messages/${widget.id}/messages/${message['id']}/report'), {'reason': reason}),
      success: tr('Дякуємо! Скаргу надіслано модераторам.'),
    );
  }

  Future<void> _toggleMute() async {
    final next = conversation?['is_muted'] != true;
    if (await attempt(context, () => api.post('/api/v1/messages/${widget.id}/mute', {'muted': next}), success: next ? tr('Сповіщення вимкнено.') : tr('Сповіщення увімкнено.'))) {
      setState(() => conversation?['is_muted'] = next);
    }
  }

  @override
  Widget build(BuildContext context) {
    final chat = conversation;
    if (chat == null) {
      return error != null
          ? Center(child: Padding(padding: const EdgeInsets.all(20), child: EmptyState(icon: LucideIcons.messageCircle, title: tr('Бесіда недоступна'), text: '$error', action: tr('Назад'), onAction: () => context.go('/messages'))))
          : const ScreenSkeleton(id: 'chat', like: SkeletonLike.chat);
    }
    final channel = intOf(chat['community_channel_id']) > 0;
    final group = chat['type'] == 'group';
    final session = AppScope.of(context).session;
    final backgroundsOn = session.pluginOn('chat_backgrounds');
    final timeout = chatTimeoutText(chat['timeout_until']);
    final locked = chat['can_write'] == false || timeout != null;
    final peer = chat['peer'] is Map ? mapOf(chat['peer']) : null;
    final readUpTo = intOf(chat['read_up_to']);
    final reversed = messages.reversed.toList();
    final subtitle = group
        ? '${chat['members_count']} ${plural(intOf(chat['members_count']), 'учасник', 'учасники', 'учасників')}'
        : (peer?['is_online'] == true ? tr('онлайн') : (text(peer?['last_seen_at']) != null ? lastActivity(peer?['gender'], ago(peer?['last_seen_at'])) : ''));

    return Padding(
      padding: EdgeInsets.fromLTRB(10, siteHeaderInset(context) + 4, 10, 0),
      child: Glass(
        padding: EdgeInsets.zero,
        radius: 24,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 8, 6, 8),
              child: Row(children: [
                IconButton(tooltip: tr('Назад'), onPressed: () => context.canPop() ? context.pop() : context.go('/messages'), icon: NeonIcon(LucideIcons.arrowLeft, color: soft)),
                Expanded(
                  child: GestureDetector(
                    onTap: () => group ? _showMembers() : (peer != null ? context.push('/u/${peer['username']}') : null),
                    child: Row(children: [
                      channel
                          ? Icon(LucideIcons.hash, size: 25, color: accent)
                          : group && text(chat['avatar_url']) == null
                          ? Container(width: 38, height: 38, decoration: BoxDecoration(gradient: buttonGradient, shape: BoxShape.circle), child: const Icon(LucideIcons.usersRound, size: 20, color: Colors.white))
                          : Avatar(url: text(chat['avatar_url']), name: text(chat['title']) ?? '?', size: 38, online: peer?['is_online'] == true),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          // Один рядок і «…»: назва не ламається по літерах, коли праворуч кілька кнопок.
                          Text(text(chat['title']) ?? tr('Бесіда'), maxLines: 1, overflow: TextOverflow.ellipsis, softWrap: false, style: body(15, weight: FontWeight.w700)),
                          if (subtitle.isNotEmpty) Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, softWrap: false, style: body(12, color: peer?['is_online'] == true ? green : muted)),
                        ]),
                      ),
                    ]),
                  ),
                ),
                if (!group && session.pluginOn('chat_streaks')) StreakFlame(conversationId: widget.id),
                IconButton(
                  visualDensity: VisualDensity.compact,
                  tooltip: chat['is_muted'] == true ? tr('Увімкнути сповіщення') : tr('Вимкнути сповіщення'),
                  onPressed: _toggleMute,
                  icon: Icon(chat['is_muted'] == true ? LucideIcons.bellOff : LucideIcons.bell, color: muted),
                ),
                IconButton(
                  visualDensity: VisualDensity.compact,
                  tooltip: tr('Слухати музику разом'),
                  onPressed: () => startListening(context, trackId: AppScope.read(context).player.current?.id, conversationId: widget.id),
                  icon: Icon(LucideIcons.headphones, color: muted),
                ),
                _CallButton(chat: chat, conversation: widget.id),
                if (session.pluginOn('chat_notes'))
                  IconButton(
                    tooltip: tr('Нотатка до чату'),
                    onPressed: _editNote,
                    icon: Icon(LucideIcons.stickyNote, color: text(chat['note']) != null ? ink : muted),
                  ),
                IconButton(tooltip: tr('Меню бесіди'), onPressed: _chatMenu, icon: Icon(LucideIcons.ellipsisVertical, color: muted)),
              ]),
            ),
            Divider(height: 1, color: line),
            if (session.pluginOn('chat_pins')) PinnedBar(pins: maps(chat['pins']), onJump: _jumpTo),
            if (session.pluginOn('chat_notes') && text(chat['note']) != null)
              InkWell(
                onTap: _editNote,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  child: Row(children: [
                    Icon(LucideIcons.stickyNote, size: 14, color: ink),
                    const SizedBox(width: 8),
                    Expanded(child: FitText(text(chat['note'])!, style: body(12.5, color: muted))),
                  ]),
                ),
              ),
            _CallBanner(chat: chat, conversation: widget.id),
            Expanded(
              child: Stack(
                children: [
                  if (backgroundsOn)
                    Positioned.fill(
                      child: IgnorePointer(child: ChatBackdrop(background: chat['background'] is Map ? mapOf(chat['background']) : null)),
                    ),
                  Positioned.fill(
                    child: messages.isEmpty
                        ? QuietEmpty(icon: LucideIcons.hand, text: tr('Напишіть перше повідомлення'))
                        : ListView.builder(
                            controller: scroll,
                            reverse: true,
                            padding: const EdgeInsets.fromLTRB(10, 12, 10, 12),
                            itemCount: reversed.length,
                            itemBuilder: (context, i) {
                              final message = reversed[i];
                              final previous = i + 1 < reversed.length ? reversed[i + 1] : null;
                              final day = _dayOf(message['created_at']);
                              final showDay = previous == null || _dayOf(previous['created_at']) != day;
                              final id = intOf(message['id']);
                              final reactionsOn = session.pluginOn('message_reactions') && message['type'] != 'system';
                              final bubble = _Bubble(
                                message: message,
                                own: intOf(mapOf(message['user'])['id']) == myId,
                                group: group,
                                channel: channel,
                                read: id <= readUpTo,
                                onMenu: id <= 0 ? () {} : () => _messageMenu(message),
                                onQuote: _jumpTo,
                                onBotResult: _botResult,
                                conversationId: widget.id,
                                onThread: () => _openThread(message),
                                canReact: reactionsOn,
                                canClosePoll: chat['can_pin'] == true,
                                mine: _myReaction(message),
                                onToggle: reactionsOn ? (emoji) => _react(message, emoji) : null,
                                onAdd: reactionsOn ? () => _openReactions(message) : null,
                              );
                              return Column(key: bubbleKeys.putIfAbsent(id, GlobalKey.new), children: [
                                if (showDay) _DayLabel(iso: message['created_at']),
                                AnimatedContainer(
                                  duration: const Duration(milliseconds: 300),
                                  decoration: BoxDecoration(color: flashId == id ? primary.withValues(alpha: 0.16) : Colors.transparent, borderRadius: BorderRadius.circular(14)),
                                  child: message['type'] == 'system' || locked ? bubble : _SwipeToReply(onReply: () => _reply(message), child: bubble),
                                ),
                              ]);
                            },
                          ),
                  ),
                  if (!catchUpClosed && group && session.pluginOn('chat_catch_up') && chat['catch_up'] is Map && intOf(mapOf(chat['catch_up'])['count']) > 0)
                    Positioned(
                      left: 8,
                      right: 8,
                      top: 8,
                      child: CatchUpCard(
                        data: mapOf(chat['catch_up']),
                        onClose: () => setState(() => catchUpClosed = true),
                        onJump: (id) {
                          setState(() => catchUpClosed = true);
                          _jumpTo(id);
                        },
                      ),
                    ),
                ],
              ),
            ),
            if (chat['bot'] is Map) DirectBotBar(conversationId: widget.id, bot: mapOf(chat['bot']), onChanged: () => unawaited(_refresh())),
            QueuedMessages(path: '/api/v1/messages/${widget.id}'),
            if (timeout != null)
              Padding(
                padding: EdgeInsets.fromLTRB(16, 14, 16, 16 + ShellChrome.bottomOf(context)),
                child: Text(timeout, textAlign: TextAlign.center, style: body(13, color: muted)),
              )
            else if (chat['can_write'] == false)
              Padding(
                padding: const EdgeInsets.all(16),
                child: Text(tr('Ви не можете написати цьому користувачу.'), textAlign: TextAlign.center, style: body(13, color: muted)),
              )
            else ...[
              if (session.pluginOn('smart_replies'))
                SmartReplyChips(
                  conversationId: widget.id,
                  lastId: intOf(messages.lastWhere((m) => m['user_id'] != session.myId && mapOf(m['user'])['id'] != session.myId && m['type'] != 'system', orElse: () => const <String, dynamic>{})['id']),
                  onPick: (reply) {
                    input.text = reply;
                    input.selection = TextSelection.collapsed(offset: reply.length);
                  },
                ),
              _composer(),
            ],
          ],
        ),
      ),
    );
  }

  String _dayOf(dynamic iso) {
    final date = DateTime.tryParse('$iso')?.toLocal();
    return date == null ? '' : '${date.year}-${date.month}-${date.day}';
  }

  /// Відповідь бота на команду чи кнопку: ефемерну показуємо одразу (її немає в історії), решта прийде з оновленням.
  void _botResult(Map<String, dynamic> result) {
    final ephemeral = result['ephemeral'];
    if (ephemeral is Map) {
      setState(() => messages.add(mapOf(ephemeral)));
    } else {
      unawaited(_refresh());
    }
  }

  Future<void> _pickBotCommand(Map<String, dynamic> command) async {
    input.clear();
    setState(() {});
    final values = await askBotOptions(context, command);
    if (values == null || !mounted) return;
    try {
      final result = await api.post(Api.site('/messages/${widget.id}/commands/${command['id']}'), {'options': values});
      if (!mounted) return;
      if (result['pending'] == true && result['ephemeral'] is! Map) {
        toast(context, tr('{name} обробляє команду…', {'name': text(mapOf(command['bot'])['name']) ?? ''}));
      }
      _botResult(result);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Widget _composer() {
    final roleHits = roleMatches(maps(conversation?['mention_roles']), input.value);
    final slash = botCommands.isEmpty ? const <Map<String, dynamic>>[] : slashMatches(botCommands, input.text);
    final banner = editing != null
        ? (tr('Редагування'), text(editing!['body']) ?? '', LucideIcons.pencil)
        : replyTo != null
            ? (tr('Відповідь {v}', {'v': text(mapOf(replyTo!['user'])['first_name']) ?? ''}), text(replyTo!['preview']) ?? '', LucideIcons.reply)
            : null;
    return FlatGlass(
      radius: 24,
      padding: EdgeInsets.fromLTRB(10, 8, 10, 8 + math.max(ShellChrome.bottomOf(context), 8)),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (roleHits.isNotEmpty) RoleMentionBar(roles: roleHits, onPick: (role) => setState(() => input.value = withRole(input.value, role))),
          if (editing == null && slash.isNotEmpty) BotSlashMenu(commands: slash, onPick: _pickBotCommand),
          if (banner != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 2, 0, 6),
              child: Row(children: [
                Icon(banner.$3, size: 16, color: primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(banner.$1, style: body(12, color: primary, weight: FontWeight.w700)),
                    FitText(banner.$2, style: body(12.5, color: muted)),
                  ]),
                ),
                IconButton(tooltip: tr('Скасувати'), 
                  visualDensity: VisualDensity.compact,
                  onPressed: () => setState(() {
                    final wasEditing = editing != null;
                    editing = null;
                    replyTo = null;
                    if (wasEditing) _fillDraft();
                  }),
                  icon: NeonIcon(LucideIcons.x, size: 18, color: muted),
                ),
              ]),
            ),
          if (images.isNotEmpty || files.isNotEmpty)
            SizedBox(
              height: 64,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.only(bottom: 6, left: 4),
                children: [
                  for (var i = 0; i < images.length; i++)
                    _Pending(
                      onRemove: () => setState(() => images.removeAt(i)),
                      child: TapLabel(tr('Редагувати фото'), child: GestureDetector(
                        // Тап по фото — редактор скріншота: розмити ніки, стрілки, текст, обрізка.
                        onTap: AppScope.read(context).session.pluginOn('screenshot_editor')
                            ? () async {
                                final edited = await editScreenshot(context, images[i]);
                                if (edited != null && mounted) setState(() => images[i] = edited);
                              }
                            : null,
                        child: ClipRRect(borderRadius: BorderRadius.circular(10), child: Image(image: XFileImage(images[i]), width: 56, height: 56, fit: BoxFit.cover)),
                      )),
                    ),
                  for (var i = 0; i < files.length; i++)
                    _Pending(
                      onRemove: () => setState(() => files.removeAt(i)),
                      child: Container(
                        width: 120,
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(10)),
                        child: Row(children: [
                          const Icon(LucideIcons.file, size: 18, color: violet),
                          const SizedBox(width: 6),
                          Expanded(child: FitText(files[i].name, style: body(11), maxLines: 2)),
                        ]),
                      ),
                    ),
                ],
              ),
            ),
          // Три елементи: вкладення · капсула тексту · мікрофон/надіслати
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              if (editing == null && !recorder.active) ...[
                RoundIcon(icon: LucideIcons.paperclip, onTap: _attach, color: soft, size: 42, tooltip: tr('Вкладення')),
                const SizedBox(width: 8),
              ],
              Expanded(child: recorder.active ? _recordingBar() : _field()),
              const SizedBox(width: 8),
              _trailing(),
            ],
          ),
        ],
      ),
    );
  }

  Widget _trailing() {
    final empty = input.text.trim().isEmpty && images.isEmpty && files.isEmpty;
    if (recorder.active && locked) {
      return RoundIcon(icon: LucideIcons.send, onTap: sending ? null : () => _stopVoice(send: true), filled: true, size: 44, tooltip: tr('Надіслати голосове'));
    }
    if (editing != null || !empty) {
      return RoundIcon(icon: editing != null ? LucideIcons.check : LucideIcons.send, onTap: sending || empty ? null : _send, filled: true, size: 44);
    }
    final recording = recorder.active;
    final notes = AppScope.read(context).session.pluginOn('video_notes');
    return Row(mainAxisSize: MainAxisSize.min, children: [
      if (notes && !recording) ...[
        RoundIcon(icon: LucideIcons.camera, onTap: sending ? null : _videoNote, color: soft, size: 44, tooltip: tr('Відеокружок')),
        const SizedBox(width: 6),
      ],
      Tooltip(
        message: tr('Утримуйте, щоб записати голосове'),
        child: GestureDetector(
          onTap: sending ? null : () => _startVoice(hold: false),
          onLongPressStart: sending ? null : (_) => _startVoice(hold: true),
          onLongPressMoveUpdate: _onHoldMove,
          onLongPressEnd: (_) => _onHoldEnd(),
          onLongPressCancel: _onHoldEnd,
          child: AnimatedScale(
            scale: recording ? 1.3 : 1,
            duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 160),
            child: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(gradient: buttonGradient, shape: BoxShape.circle),
              child: const Icon(LucideIcons.mic, color: Colors.white, size: 21),
            ),
          ),
        ),
      ),
    ]);
  }

  Widget _recordingBar() {
    final seconds = recorder.elapsed.inSeconds;
    final recent = recorder.levels.length > 34 ? recorder.levels.sublist(recorder.levels.length - 34) : recorder.levels;
    final cancelHint = (1 + drag.dx / 110).clamp(0.25, 1.0);
    return Container(
      height: 44,
      padding: const EdgeInsets.symmetric(horizontal: 6),
      decoration: BoxDecoration(color: field, borderRadius: BorderRadius.circular(22)),
      child: Row(children: [
        if (locked)
          IconButton(
            visualDensity: VisualDensity.compact,
            tooltip: tr('Скасувати'),
            onPressed: () => _stopVoice(send: false),
            icon: const Icon(LucideIcons.trash2, size: 19, color: dangerSoft),
          )
        else
          const SizedBox(width: 8),
        _RecDot(),
        const SizedBox(width: 6),
        Text(duration(seconds), style: body(13.5, weight: FontWeight.w700).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
        const SizedBox(width: 8),
        Expanded(
          child: locked
              ? Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  for (final level in recent)
                    Container(
                      width: 2.4,
                      height: 4 + level / 100 * 22,
                      margin: const EdgeInsets.symmetric(horizontal: 1),
                      decoration: BoxDecoration(color: primary, borderRadius: BorderRadius.circular(2)),
                    ),
                ])
              : Opacity(
                  opacity: cancelHint,
                  child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                    Icon(LucideIcons.chevronLeft, size: 16, color: muted),
                    Flexible(child: FitText(tr('Вліво — скасувати'), style: body(12.5, color: muted))),
                    const SizedBox(width: 8),
                    Icon(LucideIcons.lock, size: 14, color: faint),
                    Icon(LucideIcons.chevronUp, size: 14, color: faint),
                    const SizedBox(width: 4),
                  ]),
                ),
        ),
      ]),
    );
  }

  Widget _field() {
    final aiWriter = AppScope.read(context).session.aiOn('ai_writer');
    return GlassTextField(child: TextField(
      textAlignVertical: TextAlignVertical.center,
      controller: input,
      focusNode: focus,
      minLines: 1,
      maxLines: 5,
      textCapitalization: TextCapitalization.sentences,
      onChanged: (_) => setState(() {}),
      style: body(15),
      decoration: InputDecoration(
        hintText: tr('Повідомлення...'),
        hintStyle: body(15, color: faint),
        filled: false,
        isDense: true,
        contentPadding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
        border: InputBorder.none,
        suffixIcon: editing == null || aiWriter
            ? Row(mainAxisSize: MainAxisSize.min, children: [
                if (aiWriter) AiWriterButton(input: input),
                if (editing == null)
                  IconButton(tooltip: tr('Стікери'), 
                    visualDensity: VisualDensity.compact,
                    onPressed: _stickers,
                    icon: Icon(LucideIcons.smile, size: 20, color: muted),
                  ),
              ])
            : null,
      ),
    ));
  }

  /// Меню бесіди: матеріали, фон, боти (групи), «Підсумок від ШІ» і відомості про бесіду.
  Future<void> _chatMenu() async {
    final session = AppScope.read(context).session;
    final chat = conversation ?? const <String, dynamic>{};
    final group = chat['type'] == 'group';
    final summary = session.aiOn('ai_summary') && group;
    final shared = session.pluginOn('chat_media_panel');
    final backgrounds = session.pluginOn('chat_backgrounds');
    final bots = group && chatCanModerate(chat) && chatBotsOn(session);
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          SheetAction(icon: LucideIcons.search, label: tr('Пошук у чаті'), onTap: () => Navigator.pop(sheet, 'search')),
          if (session.pluginOn('chat_games') && chat['can_write'] != false) SheetAction(icon: LucideIcons.gamepad2, label: tr('Міні-гра'), onTap: () => Navigator.pop(sheet, 'game')),
          if (shared) SheetAction(icon: LucideIcons.folderOpen, label: tr('Матеріали чату'), onTap: () => Navigator.pop(sheet, 'shared')),
          if (backgrounds) SheetAction(icon: LucideIcons.wallpaper, label: tr('Фон чату'), onTap: () => Navigator.pop(sheet, 'background')),
          if (bots) SheetAction(icon: LucideIcons.bot, label: tr('Боти бесіди'), onTap: () => Navigator.pop(sheet, 'bots')),
          if (summary) SheetAction(icon: LucideIcons.sparkles, label: tr('Підсумок від ШІ'), color: cyan, onTap: () => Navigator.pop(sheet, 'summary')),
          if (group) SheetAction(icon: LucideIcons.info, label: tr('Учасники й налаштування'), onTap: () => Navigator.pop(sheet, 'members')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == 'search') return showChatSearch(context, conversationId: widget.id, onJump: (id) => unawaited(_jumpTo(id)));
    if (choice == 'game') {
      return startChatGame(context, widget.id, (message) {
        if (mounted && !messages.any((m) => m['id'] == message['id'])) setState(() => messages.add(message));
      });
    }
    if (choice == 'shared') await showChatShared(context, conversationId: widget.id, onJump: _jumpTo);
    if (!mounted) return;
    if (choice == 'background') {
      final saved = await showChatBackground(
        context,
        conversationId: widget.id,
        current: text(conversation?['my_background']),
        shared: text(conversation?['shared_background']),
        canShare: chatCanModerate(conversation ?? chat),
      );
      if (saved != null && mounted && conversation != null) setState(() => applyChatBackground(conversation!, saved));
    }
    if (!mounted) return;
    if (choice == 'bots') await showChatBots(context, widget.id);
    if (!mounted) return;
    if (choice == 'summary') await showAiSummary(context, widget.id);
    if (!mounted) return;
    if (choice == 'members') await _showMembers();
  }

  // ── Учасники групи ──

  Future<void> _showMembers() async {
    final chat = conversation;
    if (chat == null || chat['type'] != 'group') return;
    await showGcSheet<void>(
      context,
      title: text(chat['title']) ?? tr('Бесіда'),
      subtitle: '${chat['members_count']} ${plural(intOf(chat['members_count']), 'учасник', 'учасники', 'учасників')}',
      height: MediaQuery.sizeOf(context).height * 0.8,
      builder: (sheet) => _GroupInfo(
        conversation: chat,
        myId: myId,
        onJump: _jumpTo,
        onChanged: () async {
          await _load();
        },
        onLeft: () {
          Navigator.pop(sheet);
          context.go('/messages');
        },
      ),
    );
    await _load();
  }
}

class _AttachOption extends StatelessWidget {
  const _AttachOption({required this.icon, required this.color, required this.title, required this.subtitle, required this.onTap});
  final IconData icon;
  final Color color;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      onTap: onTap,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      leading: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(color: field, borderRadius: BorderRadius.circular(12)),
        child: Icon(icon, color: ink, size: 20),
      ),
      title: Text(title, style: body(15, weight: FontWeight.w600)),
      subtitle: Text(subtitle, style: body(12, color: muted)),
    );
  }
}

class _Pending extends StatelessWidget {
  const _Pending({required this.child, required this.onRemove});
  final Widget child;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Stack(children: [
        child,
        Positioned(
          right: 2,
          top: 2,
          child: TapLabel(tr('Прибрати'), child: GestureDetector(
            onTap: onRemove,
            child: Container(decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle), child: const Icon(LucideIcons.x, size: 14)),
          )),
        ),
      ]),
    );
  }
}

class _DayLabel extends StatelessWidget {
  const _DayLabel({required this.iso});
  final dynamic iso;

  @override
  Widget build(BuildContext context) {
    final date = DateTime.tryParse('$iso')?.toLocal();
    if (date == null) return const SizedBox.shrink();
    final now = DateTime.now();
    final label = DateUtils.isSameDay(date, now)
        ? tr('Сьогодні')
        : DateUtils.isSameDay(date, now.subtract(const Duration(days: 1)))
            ? tr('Вчора')
            : '${date.day} ${monthsGenitive[date.month - 1]}${date.year == now.year ? '' : ' ${date.year}'}';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Center(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
          child: Text(label, style: body(11.5, color: muted, weight: FontWeight.w600)),
        ),
      ),
    );
  }
}

class _RecDot extends StatefulWidget {
  @override
  State<_RecDot> createState() => _RecDotState();
}

class _RecDotState extends State<_RecDot> with SingleTickerProviderStateMixin {
  late final pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 700))..repeat(reverse: true);

  @override
  void dispose() {
    pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: Tween(begin: 0.35, end: 1.0).animate(pulse),
      child: Container(width: 10, height: 10, decoration: const BoxDecoration(color: Color(0xFFFF4D5E), shape: BoxShape.circle)),
    );
  }
}

/// Свайп повідомлення вліво — відповісти (як у Telegram).
class _SwipeToReply extends StatefulWidget {
  const _SwipeToReply({required this.onReply, required this.child});
  final VoidCallback onReply;
  final Widget child;

  @override
  State<_SwipeToReply> createState() => _SwipeToReplyState();
}

class _SwipeToReplyState extends State<_SwipeToReply> with SingleTickerProviderStateMixin {
  static const threshold = 64.0;
  static const reach = 90.0;
  late final back = AnimationController(vsync: this, duration: const Duration(milliseconds: 220));
  double offset = 0;
  double released = 0;
  bool armed = false;

  @override
  void initState() {
    super.initState();
    back.addListener(() => setState(() => offset = released * (1 - Curves.easeOutCubic.transform(back.value))));
  }

  @override
  void dispose() {
    back.dispose();
    super.dispose();
  }

  void _update(DragUpdateDetails details) {
    back.stop();
    // Після порогу тягнеться туго, щоб було відчутно, що відповідь «спрацювала».
    final next = (offset + details.delta.dx * (offset.abs() > threshold ? 0.35 : 1)).clamp(-reach, 0.0);
    final nowArmed = next.abs() >= threshold;
    if (nowArmed && !armed) unawaited(HapticFeedback.lightImpact());
    setState(() {
      offset = next;
      armed = nowArmed;
    });
  }

  void _end() {
    if (armed) widget.onReply();
    armed = false;
    released = offset;
    unawaited(back.forward(from: 0));
  }

  @override
  Widget build(BuildContext context) {
    final progress = (offset.abs() / threshold).clamp(0.0, 1.0);
    return GestureDetector(
      behavior: HitTestBehavior.translucent,
      onHorizontalDragUpdate: _update,
      onHorizontalDragEnd: (_) => _end(),
      onHorizontalDragCancel: _end,
      child: Stack(
        alignment: Alignment.centerRight,
        children: [
          if (offset != 0)
            Positioned(
              right: 6,
              child: Opacity(
                opacity: progress,
                child: Transform.scale(
                  scale: 0.6 + 0.4 * progress,
                  child: Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(color: armed ? primary : fg.withValues(alpha: 0.12), shape: BoxShape.circle),
                    child: const Icon(LucideIcons.reply, size: 17, color: Colors.white),
                  ),
                ),
              ),
            ),
          Transform.translate(offset: Offset(offset, 0), child: widget.child),
        ],
      ),
    );
  }
}

/// Той самий набір, що `MessageReaction::EMOJI` і пікер реакцій на сайті.
const _messageReactions = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🎉', '👎'];

/// Опитування в груповому чаті — як chat-poll на сайті.
class _ChatPollCard extends StatefulWidget {
  const _ChatPollCard({
    required this.conversationId,
    required this.messageId,
    required this.poll,
    required this.own,
    required this.canClose,
    required this.onUpdated,
    this.body,
  });
  final int conversationId;
  final int messageId;
  final Map<String, dynamic> poll;
  final bool own;
  final bool canClose;
  final String? body;
  final ValueChanged<Map<String, dynamic>> onUpdated;

  @override
  State<_ChatPollCard> createState() => _ChatPollCardState();
}

class _ChatPollCardState extends State<_ChatPollCard> {
  late Map<String, dynamic> poll = Map<String, dynamic>.from(widget.poll);
  late List<int> mine = _mineOf(poll);
  bool busy = false;

  List<int> _mineOf(Map<String, dynamic> source) {
    final raw = source['mine'];
    if (raw is! List) return [];
    return [for (final o in raw) intOf(o)];
  }

  @override
  void didUpdateWidget(covariant _ChatPollCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!busy && oldWidget.poll != widget.poll) {
      poll = Map<String, dynamic>.from(widget.poll);
      mine = _mineOf(poll);
    }
  }

  bool get closed => poll['closed'] == true;
  bool get multiple => poll['multiple'] == true;
  bool get reveal => closed || mine.isNotEmpty;

  Future<void> _vote(int index) async {
    if (busy || closed) return;
    final next = multiple
        ? (mine.contains(index) ? [for (final i in mine) if (i != index) i] : [...mine, index])
        : (mine.length == 1 && mine.first == index ? <int>[] : [index]);
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post(
            Api.site('/messages/${widget.conversationId}/messages/${widget.messageId}/vote'),
            {'options': next},
          );
      final message = mapOf(data['message']);
      final updated = message['poll'] is Map ? mapOf(message['poll']) : poll;
      if (!mounted) return;
      setState(() {
        poll = updated;
        mine = _mineOf(updated);
        busy = false;
      });
      widget.onUpdated(updated);
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        toast(context, e);
      }
    }
  }

  Future<void> _close() async {
    if (busy || closed || !widget.canClose) return;
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post(Api.site('/messages/${widget.conversationId}/messages/${widget.messageId}/close-poll'));
      final message = mapOf(data['message']);
      final updated = message['poll'] is Map ? mapOf(message['poll']) : poll;
      if (!mounted) return;
      setState(() {
        poll = updated;
        busy = false;
      });
      widget.onUpdated(updated);
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        toast(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final options = maps(poll['options']);
    final total = intOf(poll['total']);
    final tone = widget.own ? Colors.white : ink;
    final softTone = widget.own ? Colors.white70 : muted;
    final title = closed
        ? tr('Опитування закрито')
        : (poll['anonymous'] == true ? tr('Анонімне опитування') : tr('Опитування'));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Icon(LucideIcons.chartBar, size: 14, color: softTone),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            multiple ? '$title · ${tr('кілька відповідей')}' : title,
            style: body(11.5, color: softTone, weight: FontWeight.w700),
          ),
        ),
      ]),
      if (widget.body != null && widget.body!.isNotEmpty) ...[
        const SizedBox(height: 4),
        Text(widget.body!, style: body(15, color: tone, weight: FontWeight.w700)),
      ],
      const SizedBox(height: 8),
      for (var i = 0; i < options.length; i++) ...[
        if (i > 0) const SizedBox(height: 6),
        _option(options[i], i, total, tone, softTone),
      ],
      const SizedBox(height: 6),
      Row(children: [
        Text('$total ${plural(total, tr('голос'), tr('голоси'), tr('голосів'))}', style: body(12, color: softTone)),
        const Spacer(),
        if (widget.canClose && !closed)
          TextButton.icon(
            onPressed: busy ? null : () => unawaited(_close()),
            style: TextButton.styleFrom(visualDensity: VisualDensity.compact, padding: const EdgeInsets.symmetric(horizontal: 6)),
            icon: Icon(LucideIcons.lock, size: 14, color: softTone),
            label: Text(tr('Закрити'), style: body(12, color: widget.own ? Colors.white : soft, weight: FontWeight.w600)),
          ),
      ]),
    ]);
  }

  Widget _option(Map<String, dynamic> opt, int index, int total, Color tone, Color softTone) {
    final count = intOf(opt['count']);
    final percent = total > 0 ? ((count / total) * 100).round() : 0;
    final selected = mine.contains(index);
    final voters = maps(opt['voters']);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Material(
        color: widget.own ? Colors.white.withValues(alpha: 0.08) : fg.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(12),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: closed || busy ? null : () => unawaited(_vote(index)),
          child: Stack(children: [
            if (reveal)
              Positioned.fill(
                child: FractionallySizedBox(
                  alignment: Alignment.centerLeft,
                  widthFactor: (percent / 100).clamp(0.0, 1.0),
                  child: ColoredBox(color: selected ? primary.withValues(alpha: 0.45) : Colors.white.withValues(alpha: widget.own ? 0.16 : 0.08)),
                ),
              ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
              child: Row(children: [
                Container(
                  width: 16,
                  height: 16,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(multiple ? 4 : 8),
                    color: selected ? activeGlass : raised,
                  ),
                  child: selected ? Icon(LucideIcons.check, size: 11, color: ink) : null,
                ),
                const SizedBox(width: 8),
                Expanded(child: Text(text(opt['text']) ?? '', style: body(13.5, color: tone, weight: FontWeight.w600))),
                if (reveal) Text('$percent%', style: body(12, color: softTone, weight: FontWeight.w700).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
              ]),
            ),
          ]),
        ),
      ),
      if (reveal && poll['anonymous'] != true && voters.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 4, left: 2),
          child: Row(children: [
            for (final voter in voters.take(5))
              Padding(
                padding: const EdgeInsets.only(right: 3),
                child: Avatar(url: text(voter['avatar_url']), name: text(voter['name']) ?? '', size: 18),
              ),
          ]),
        ),
    ]);
  }
}

/// Повідомлення: текст, відповідь, фото, файли, голосове, відеокружок, стікер, контакт, системне.
/// Повідомлення, схоже на шахрайство: розмите з поясненням, відкривається на вимогу.
class _ScamGate extends StatefulWidget {
  const _ScamGate({required this.warning, required this.child});
  final String warning;
  final Widget child;

  @override
  State<_ScamGate> createState() => _ScamGateState();
}

class _ScamGateState extends State<_ScamGate> {
  bool shown = false;

  @override
  Widget build(BuildContext context) {
    if (shown) return widget.child;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        const Icon(LucideIcons.shieldAlert, size: 16, color: Color(0xFFFFC66B)),
        const SizedBox(width: 6),
        Flexible(child: Text('${tr('Схоже на шахрайство')}: ${widget.warning}', style: body(13, color: const Color(0xFFFFC66B), weight: FontWeight.w600))),
      ]),
      const SizedBox(height: 4),
      ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 5, sigmaY: 5), child: ExcludeSemantics(child: widget.child)),
      TextButton(onPressed: () => setState(() => shown = true), child: Text(tr('Однаково показати'))),
    ]);
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({
    required this.message,
    required this.own,
    required this.group,
    required this.channel,
    required this.read,
    required this.onMenu,
    required this.onQuote,
    required this.conversationId,
    this.onThread,
    this.canReact = false,
    this.canClosePoll = false,
    this.mine,
    this.onToggle,
    this.onAdd,
    this.onBotResult,
  });
  final Map<String, dynamic> message;
  final bool own;
  final bool group;
  final bool channel;
  final bool read;
  final VoidCallback onMenu;
  final ValueChanged<int> onQuote;
  final int conversationId;
  final VoidCallback? onThread;
  final bool canReact;
  final bool canClosePoll;
  final String? mine;
  final ValueChanged<String>? onToggle;
  final VoidCallback? onAdd;
  final ValueChanged<Map<String, dynamic>>? onBotResult;

  @override
  Widget build(BuildContext context) {
    final type = text(message['type']) ?? 'text';
    if (type == 'system') {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 20),
        child: Text(text(message['body']) ?? '', textAlign: TextAlign.center, style: body(12, color: muted)),
      );
    }
    final user = mapOf(message['user']);
    final rank = user['family_rank'] is Map ? mapOf(user['family_rank']) : null;
    final bot = messageIsBot(message);
    final guest = !bot && messageIsGuest(message);
    final authorName = bot ? messageBotName(message) : (guest ? messageGuestName(message) : (text(user['name']) ?? ''));
    final showAuthor = !channel && !own && (group || bot || guest);
    final attachments = maps(message['attachments']);
    final photos = attachments.where((a) => a['type'] == 'image' && a['view_once'] != true).toList();
    final once = attachments.where((a) => a['view_once'] == true).toList();
    final thread = message['thread'] is Map ? mapOf(message['thread']) : null;
    final docs = attachments.where((a) => a['type'] == 'file').toList();
    final voice = attachments.where((a) => a['type'] == 'voice').toList();
    final notes = attachments.where((a) => a['type'] == 'video_note').toList();
    final sticker = message['sticker'] is Map ? mapOf(message['sticker']) : null;
    final contact = message['contact'] is Map ? mapOf(message['contact']) : null;
    final reply = message['reply_to'] is Map ? mapOf(message['reply_to']) : null;
    final rawBody = text(message['body']);
    final bodyText = rawBody == null ? null : maskProfanity(rawBody, text(AppScope.read(context).session.me?['profanity_mask']));
    final bareNote = notes.length == 1 &&
        photos.isEmpty &&
        once.isEmpty &&
        docs.isEmpty &&
        voice.isEmpty &&
        contact == null &&
        reply == null &&
        (bodyText == null || bodyText.isEmpty) &&
        (thread == null || intOf(thread['count']) == 0);
    // Keep rich cards and their ownership-specific controls intact.
    final invite = partyInvite(rawBody);
    final flat = channel && type == 'text' && attachments.isEmpty && contact == null &&
        message['card'] == null && invite == null;
    final meta = Row(mainAxisSize: MainAxisSize.min, children: [
      if (message['edited_at'] != null) Text(tr('ред. '), style: body(11, color: own && !channel ? fg.withValues(alpha: 0.60) : muted)),
      Text(clock(message['created_at']), style: body(11, color: own && !channel ? fgSoft : muted)),
      if (own) ...[const SizedBox(width: 3), Icon(read ? LucideIcons.checkCheck : LucideIcons.check, size: 14, color: channel ? muted : fgSoft)],
    ]);

    final content = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (showAuthor)
          Padding(
            padding: const EdgeInsets.only(bottom: 3),
            child: Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text(authorName, style: body(12.5, color: guest ? muted : ink, weight: FontWeight.w700)),
              if (bot) Pill(label: tr('бот'), color: const Color(0xFF8FA5FF)),
              if (guest) Pill(label: tr('гість'), color: muted),
              if (rank != null && !bot && !guest) Pill(label: '${rank['rank']} ${rank['title'] ?? ''}'.trim(), color: muted),
              if (message['ephemeral'] == true) Text(tr('Бачите лише ви'), style: body(11, color: muted)),
            ]),
          ),
        if (message['interaction'] is Map) BotInteractionLine(interaction: mapOf(message['interaction'])),
        if (reply != null)
          GestureDetector(
            onTap: reply['deleted'] == true ? null : () => onQuote(intOf(reply['id'])),
            child: Container(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.fromLTRB(8, 4, 8, 4),
              decoration: BoxDecoration(
                color: Colors.black.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(reply['author']) ?? '', style: body(11.5, color: ink, weight: FontWeight.w700)),
                FitText(reply['deleted'] == true ? tr('Повідомлення видалено') : (text(reply['preview']) ?? ''), style: body(12, color: own && !flat ? fgSoft : muted), maxLines: 2),
              ]),
            ),
          ),
        if (type == 'poll' && message['poll'] is Map)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: _ChatPollCard(
              conversationId: conversationId,
              messageId: intOf(message['id']),
              poll: mapOf(message['poll']),
              body: bodyText,
              own: own,
              canClose: own || canClosePoll || message['can_close_poll'] == true,
              onUpdated: (next) => message['poll'] = next,
            ),
          )
        else if (photos.isNotEmpty)
          Padding(padding: const EdgeInsets.only(bottom: 4), child: SizedBox(width: 240, child: MediaGrid(items: photos))),
        if (type != 'poll') for (final a in once) ViewOnceChip(attachment: a, own: own),
        for (final doc in docs) _FileChip(file: doc, own: own),
        for (final clip in voice) _VoiceClip(clip: clip, own: own, conversationId: conversationId, messageId: intOf(message['id'])),
        if (!bareNote)
          for (final note in notes)
            Padding(padding: const EdgeInsets.only(bottom: 4), child: VideoNotePlayer(key: ValueKey('vn-${note['id']}'), note: note)),
        if (contact != null)
          GestureDetector(
            onTap: () => context.push('/u/${contact['username']}'),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Avatar(url: text(contact['avatar_url']), name: text(contact['name']) ?? '?', size: 38),
              const SizedBox(width: 10),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(contact['name']) ?? '', style: body(14, weight: FontWeight.w700)),
                Text('@${contact['username']}', style: body(12, color: own && !flat ? fgSoft : muted)),
              ]),
            ]),
          ),
        if (message['card'] is Map && mapOf(message['card'])['kind'] != 'gif')
          ChatLinkCard(card: mapOf(message['card']), own: own),
        if (type == 'game' && message['game'] is Map)
          ChatGameCard(key: ValueKey('game-${message['id']}'), message: message, conversationId: conversationId, own: own)
        else if (invite != null)
          _PartyInviteCard(invite: invite, own: own)
        else if (type != 'poll' && bodyText != null && bodyText.isNotEmpty)
          if (!own && text(message['scam']) != null)
            _ScamGate(
              warning: text(message['scam'])!,
              child: emojiText(bodyText, mapOf(message['emoji']), body(15, color: ink).copyWith(height: 1.35)),
            )
          else
            emojiText(bodyText, mapOf(message['emoji']), body(15, color: own && !flat ? Colors.white : ink).copyWith(height: 1.35)),
        if (message['loading'] == true) BotThinking(name: authorName),
        if (maps(message['embeds']).isNotEmpty) BotEmbeds(embeds: maps(message['embeds'])),
        if (maps(message['components']).isNotEmpty)
          BotComponents(message: message, onResult: (result) => onBotResult?.call(result)),
        if (thread != null && intOf(thread['count']) > 0)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onThread,
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(LucideIcons.messagesSquare, size: 14, color: own && !flat ? Colors.white : primary),
                const SizedBox(width: 6),
                Text(tr('{count} відп. у гілці', {'count': '${intOf(thread['count'])}'}), style: body(12.5, color: own && !flat ? Colors.white : primary, weight: FontWeight.w600)),
              ]),
            ),
          ),
        const SizedBox(height: 3),
        if (!channel) Align(alignment: Alignment.bottomRight, widthFactor: 1, child: meta),
      ],
    );

    final bubble = sticker != null
        ? Column(crossAxisAlignment: own && !channel ? CrossAxisAlignment.end : CrossAxisAlignment.start, children: [
            if (showAuthor)
              Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(authorName, style: body(12, color: ink, weight: FontWeight.w700)),
                if (bot) Pill(label: tr('бот'), color: const Color(0xFF8FA5FF)),
                if (guest) Pill(label: tr('гість'), color: muted),
              ]),
            SizedBox(width: 130, height: 130, child: StickerView(text(sticker['url']))),
            if (sticker['group'] is Map) Padding(padding: const EdgeInsets.only(bottom: 2), child: Pill(label: '${mapOf(sticker['group'])['name'] ?? ''}', icon: LucideIcons.shieldCheck)),
            if (!channel) meta,
          ])
        : bareNote
            ? Column(crossAxisAlignment: own && !channel ? CrossAxisAlignment.end : CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                if (showAuthor)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 3),
                    child: Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      Text(authorName, style: body(12.5, color: guest ? muted : ink, weight: FontWeight.w700)),
                      if (bot) Pill(label: tr('бот'), color: const Color(0xFF8FA5FF)),
                      if (guest) Pill(label: tr('гість'), color: muted),
                    ]),
                  ),
                VideoNotePlayer(key: ValueKey('vn-${notes.first['id']}'), note: notes.first),
                const SizedBox(height: 3),
                if (!channel) meta,
              ])
        : flat ? content : ConstrainedBox(
            constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.74),
            child: FlatGlass(
              radius: 22, grouped: true, pressed: own,
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
              child: content,
            ),
          );

    return Padding(
      padding: EdgeInsets.symmetric(vertical: channel ? 8 : 3),
      child: Row(
        mainAxisAlignment: own && !channel ? MainAxisAlignment.end : MainAxisAlignment.start,
        crossAxisAlignment: channel ? CrossAxisAlignment.start : CrossAxisAlignment.end,
        children: [
          if (channel || (showAuthor && group)) ...[
            if (bot)
              Container(
                width: 30,
                height: 30,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: primary.withValues(alpha: 0.2), shape: BoxShape.circle),
                child: const Icon(LucideIcons.bot, size: 16, color: Color(0xFF8FA5FF)),
              )
            else if (guest)
              Avatar(name: authorName, size: 30)
            else
              GestureDetector(onTap: text(user['username']) == null ? null : () => context.push('/u/${user['username']}'), child: Avatar(url: text(user['avatar_url']), name: authorName.isEmpty ? '?' : authorName, size: 30)),
            const SizedBox(width: 6),
          ],
          Flexible(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: own && !channel ? CrossAxisAlignment.end : CrossAxisAlignment.start,
              children: [
                if (channel)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      Text(authorName, style: body(14, color: own ? accent : ink, weight: FontWeight.w700)),
                      if (bot) Pill(label: tr('бот'), color: accent),
                      if (guest) Pill(label: tr('гість'), color: muted),
                      if (rank != null && !bot && !guest) Pill(label: '${rank['rank']} ${rank['title'] ?? ''}'.trim(), color: muted),
                      meta,
                    ]),
                  ),
                GestureDetector(onLongPress: onMenu, child: bubble),
                if (maps(message['role_pick']) case final picks when picks.isNotEmpty) RolePickButtons(items: picks, mine: mine, onPick: canReact ? onToggle : null),
                _ReactionRow(reactions: maps(message['reactions']), own: own && !channel, mine: mine, canReact: canReact, onToggle: onToggle, onAdd: onAdd),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Пікер із восьми емодзі чату. Повтор уже своєї реакції знімає її.
class _ReactionPicker extends StatelessWidget {
  const _ReactionPicker({required this.mine, required this.onPick});
  final String? mine;
  final ValueChanged<String> onPick;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
      child: Wrap(
        alignment: WrapAlignment.center,
        spacing: 2,
        runSpacing: 2,
        children: [
          for (final emoji in _messageReactions)
            GestureDetector(
              onTap: () => onPick(emoji),
              child: Semantics(
                button: true,
                selected: emoji == mine,
                label: tr('Реакція {emoji}', {'emoji': emoji}),
                child: Container(
                  width: 40,
                  height: 40,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: emoji == mine ? primary.withValues(alpha: 0.25) : null,
                    shape: BoxShape.circle,
                  ),
                  child: Text(emoji, style: const TextStyle(fontSize: 22)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Чіпи під повідомленням: емодзі й кількість. Своя реакція підсвічена; тап перемикає її.
class _ReactionRow extends StatelessWidget {
  const _ReactionRow({required this.reactions, required this.own, required this.mine, required this.canReact, this.onToggle, this.onAdd});
  final List<Map<String, dynamic>> reactions;
  final bool own;
  final String? mine;
  final bool canReact;
  final ValueChanged<String>? onToggle;
  final VoidCallback? onAdd;

  @override
  Widget build(BuildContext context) {
    final chips = [for (final reaction in reactions) if (text(reaction['emoji']) != null) reaction];
    if (chips.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Wrap(
        spacing: 4,
        runSpacing: 4,
        alignment: own ? WrapAlignment.end : WrapAlignment.start,
        children: [
          for (final reaction in chips)
            _ReactionChip(
              emoji: text(reaction['emoji'])!,
              count: intOf(reaction['count']),
              selected: text(reaction['emoji']) == mine,
              onTap: canReact && onToggle != null ? () => onToggle!(text(reaction['emoji'])!) : null,
            ),
          if (canReact && onAdd != null)
            Tooltip(
              message: tr('Реакція'),
              child: GestureDetector(
                onTap: onAdd,
                child: Container(
                  width: 28,
                  height: 28,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: fg.withValues(alpha: 0.07), shape: BoxShape.circle),
                  child: Icon(LucideIcons.smilePlus, size: 15, color: muted),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _ReactionChip extends StatelessWidget {
  const _ReactionChip({required this.emoji, required this.count, required this.selected, this.onTap});
  final String emoji;
  final int count;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final chip = Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: selected ? activeGlass : raised,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Text(emoji, style: const TextStyle(fontSize: 14, height: 1.2)),
        if (count > 1) ...[
          const SizedBox(width: 4),
          Text('$count', style: body(12, color: selected ? ink : muted, weight: FontWeight.w600)),
        ],
      ]),
    );
    if (onTap == null) return chip;
    return GestureDetector(
      onTap: onTap,
      child: Semantics(button: true, selected: selected, label: tr('Реакція {emoji}', {'emoji': emoji}), child: chip),
    );
  }
}

class _FileChip extends StatelessWidget {
  const _FileChip({required this.file, required this.own});
  final Map<String, dynamic> file;
  final bool own;

  Future<void> _save(BuildContext context) async {
    final api = AppScope.read(context).session.api;
    try {
      final bytes = await api.bytes('/api/v1/messages/attachments/${file['id']}');
      final saved = await MediaPick.saveFile(fileName: text(file['name']) ?? 'file', bytes: Uint8List.fromList(bytes));
      if (saved != null && context.mounted) toast(context, tr('Файл збережено.'));
    } catch (e) {
      if (context.mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final size = intOf(file['size']);
    final label = size > 1024 * 1024 ? tr('{v} МБ', {'v': (size / 1024 / 1024).toStringAsFixed(1)}) : tr('{v} КБ', {'v': (size / 1024).ceil()});
    return GestureDetector(
      onTap: () => _save(context),
      child: Container(
        margin: const EdgeInsets.only(bottom: 4),
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: own ? fg.withValues(alpha: 0.24) : violet.withValues(alpha: 0.25), borderRadius: BorderRadius.circular(10)),
            child: const Icon(LucideIcons.download, size: 18, color: Colors.white),
          ),
          const SizedBox(width: 10),
          Flexible(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FitText(text(file['name']) ?? tr('Файл'), style: body(13.5, weight: FontWeight.w600)),
              Text(label, style: body(11.5, color: own ? fgSoft : muted)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Голосове повідомлення: власний маленький програвач (не чіпає музичну чергу).
class _VoiceClip extends StatefulWidget {
  const _VoiceClip({required this.clip, required this.own, required this.conversationId, required this.messageId});
  final int conversationId;
  final int messageId;
  final Map<String, dynamic> clip;
  final bool own;

  @override
  State<_VoiceClip> createState() => _VoiceClipState();
}

class _VoiceClipState extends State<_VoiceClip> {
  AudioPlayer? player;
  bool playing = false;
  double progress = 0;

  @override
  void dispose() {
    player?.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    if (player == null) {
      final session = AppScope.read(context).session;
      // Без локального проксі just_audio: він працює через http://127.0.0.1, а Android блокує такий трафік.
      final audio = AudioPlayer(useProxyForRequestHeaders: false);
      player = audio;
      audio.playerStateStream.listen((state) {
        if (!mounted) return;
        setState(() => playing = state.playing && state.processingState != ProcessingState.completed);
        if (state.processingState == ProcessingState.completed) {
          audio.pause();
          audio.seek(Duration.zero);
        }
      });
      audio.positionStream.listen((position) {
        final total = audio.duration?.inMilliseconds ?? 0;
        if (mounted && total > 0) setState(() => progress = (position.inMilliseconds / total).clamp(0, 1));
      });
      final url = absolute(widget.clip['url']) ?? '${Api.root}/api/v1/messages/attachments/${widget.clip['id']}';
      try {
        await audio.setUrl(url, headers: {if (session.token != null) 'Authorization': 'Bearer ${session.token}'});
      } catch (e) {
        // Наступне натискання пробує ще раз з новим програвачем.
        player = null;
        await audio.dispose();
        if (mounted) toast(context, tr('Не вдалося відтворити запис.'));
        return;
      }
    }
    playing ? await player!.pause() : await player!.play();
  }

  /// Розшифровка (плагін voice_transcripts): сервер розпізнає раз і зберігає.
  late String? transcript = text(widget.clip['transcript']);
  bool transcribing = false;
  bool showText = false;

  Future<void> _transcribe() async {
    if (transcript != null) return setState(() => showText = !showText);
    setState(() => transcribing = true);
    try {
      final data = await AppScope.read(context).session.api.post(Api.site('/messages/${widget.conversationId}/messages/${widget.messageId}/transcribe'));
      if (mounted) setState(() => (transcript = '${data['text'] ?? ''}', showText = true));
    } catch (e) {
      if (mounted) toast(context, e is ApiException ? e.message : tr('Не вдалося розшифрувати.'));
    } finally {
      if (mounted) setState(() => transcribing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final canTranscribe = transcript != null || AppScope.read(context).session.pluginOn('voice_transcripts');
    final waveform = (widget.clip['waveform'] is List ? (widget.clip['waveform'] as List) : const []).map((v) => (v is num ? v / 100 : 0.3).clamp(0.08, 1.0)).toList();
    final bars = waveform.isEmpty ? List<double>.filled(28, 0.35) : waveform;
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(mainAxisSize: MainAxisSize.min, children: [
        TapLabel(playing ? tr('Пауза') : tr('Відтворити'), child: GestureDetector(
          onTap: _toggle,
          child: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: widget.own ? fg.withValues(alpha: 0.24) : primary, shape: BoxShape.circle),
            child: Icon(playing ? LucideIcons.pause : LucideIcons.play, color: Colors.white, size: 22),
          ),
        )),
        const SizedBox(width: 8),
        SizedBox(
          width: 130,
          height: 26,
          child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
            for (var i = 0; i < bars.length && i < 40; i++)
              Expanded(
                child: Center(
                  child: Container(
                    width: 2.2,
                    height: 4 + bars[i] * 20,
                    decoration: BoxDecoration(
                      color: (i / bars.length) <= progress ? Colors.white : fg.withValues(alpha: 0.35),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
              ),
          ]),
        ),
        const SizedBox(width: 8),
        Text(duration(widget.clip['duration']), style: body(11.5, color: widget.own ? fgSoft : muted)),
        if (canTranscribe) ...[
          const SizedBox(width: 4),
          IconButton(
            visualDensity: VisualDensity.compact,
            tooltip: tr('Текст'),
            onPressed: transcribing ? null : _transcribe,
            icon: transcribing
                ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                : Icon(LucideIcons.captions, size: 18, color: widget.own ? fgSoft : muted),
          ),
        ],
      ]),
      if (showText && transcript != null)
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 260),
          child: Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(transcript!.isEmpty ? tr('Слів не розпізнано.') : transcript!, style: body(13.5, color: widget.own ? Colors.white : null)),
          ),
        ),
      ]),
    );
  }
}

class _ContactPicker extends StatefulWidget {
  const _ContactPicker({required this.onPick});
  final ValueChanged<Map<String, dynamic>> onPick;

  @override
  State<_ContactPicker> createState() => _ContactPickerState();
}

class _ContactPickerState extends State<_ContactPicker> {
  final query = TextEditingController();
  List<Map<String, dynamic>> users = [];
  Timer? debounce;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await AppScope.read(context).session.api.get('/api/v1/messages/contacts');
        if (mounted && query.text.isEmpty) setState(() => users = maps(data['users']));
      } catch (_) {}
    });
  }

  @override
  void dispose() {
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Future<void> _search() async {
    final q = query.text.trim();
    if (q.length < 2) return;
    try {
      final data = await AppScope.read(context).session.api.get('/api/v1/search?q=${Uri.encodeQueryComponent(q)}');
      if (mounted) setState(() => users = maps(data['users']));
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
      child: Column(children: [
        GcField(
          controller: query,
          label: tr('Пошук на GameCon'),
          icon: LucideIcons.search,
          dense: true,
          onChanged: (_) {
            debounce?.cancel();
            debounce = Timer(const Duration(milliseconds: 300), _search);
          },
        ),
        const SizedBox(height: 8),
        Expanded(
          child: users.isEmpty
              ? QuietEmpty(icon: LucideIcons.userRoundSearch, text: tr('Введіть ім’я або нікнейм'))
              : ListView(children: [for (final user in users) UserTile(user: user, onTap: () => widget.onPick(user))]),
        ),
      ]),
    );
  }
}

const _emoji = ['😀', '😂', '🥹', '😍', '😎', '🤔', '😴', '😭', '😡', '🥳', '👍', '👎', '👏', '🙏', '💪', '🔥', '❤️', '💜', '💯', '🎉', '🎮', '🏆', '💰', '🚗', '🔫', '👀', '✅', '❌', '⚡', '🌙'];

class _StickerPicker extends StatefulWidget {
  const _StickerPicker({required this.onSticker, required this.onEmoji});
  final ValueChanged<Map<String, dynamic>> onSticker;
  final ValueChanged<String> onEmoji;

  @override
  State<_StickerPicker> createState() => _StickerPickerState();
}

class _StickerPickerState extends State<_StickerPicker> {
  List<Map<String, dynamic>> packs = [];
  String tab = 'emoji';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await AppScope.read(context).session.api.get('/api/v1/messages/stickers');
        if (mounted) setState(() => packs = maps(data['packs']));
      } catch (_) {}
    });
  }

  @override
  Widget build(BuildContext context) {
    final pack = packs.where((p) => 'pack-${p['id']}' == tab).firstOrNull;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
      child: Column(children: [
        Segmented(
          scroll: true,
          options: [
            SegmentOption('emoji', tr('Емодзі')),
            for (final p in packs) SegmentOption('pack-${p['id']}', text(p['name']) ?? tr('Стікери')),
          ],
          selected: tab,
          onSelect: (value) => setState(() => tab = value),
        ),
        const SizedBox(height: 12),
        Expanded(
          child: pack == null
              ? GridView.count(
                  crossAxisCount: 7,
                  children: [
                    for (final e in _emoji)
                      InkWell(borderRadius: BorderRadius.circular(10), onTap: () => widget.onEmoji(e), child: Center(child: Text(e, style: const TextStyle(fontSize: 26)))),
                  ],
                )
              : GridView.count(
                  crossAxisCount: 4,
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  children: [
                    for (final sticker in maps(pack['stickers']))
                      TapLabel(tr('Стікер'), child: InkWell(borderRadius: BorderRadius.circular(12), onTap: () => widget.onSticker(sticker), child: StickerView(text(sticker['url'])))),
                  ],
                ),
        ),
      ]),
    );
  }
}

/// Інформація про групу: назва, фото, учасники (додати / видалити), вихід.
class _GroupInfo extends StatefulWidget {
  const _GroupInfo({required this.conversation, required this.myId, required this.onChanged, required this.onLeft, required this.onJump});
  final Map<String, dynamic> conversation;
  final int? myId;
  final Future<void> Function() onChanged;
  final VoidCallback onLeft;
  final ValueChanged<int> onJump;

  @override
  State<_GroupInfo> createState() => _GroupInfoState();
}

class _GroupInfoState extends State<_GroupInfo> {
  late List<Map<String, dynamic>> members = maps(widget.conversation['members']);
  late String title = text(widget.conversation['title']) ?? '';

  int get id => intOf(widget.conversation['id']);
  bool get manager => ['owner', 'admin'].contains(widget.conversation['my_role']);
  Api get api => AppScope.read(context).session.api;

  Future<void> _rename() async {
    final next = await askText(context, tr('Назва бесіди'), initial: title);
    if (next == null || next.isEmpty || !mounted) return;
    if (await attempt(context, () => api.post(Api.site('/messages/$id/settings'), {'title': next}))) {
      setState(() => title = next);
      await widget.onChanged();
    }
  }

  Future<void> _photo() async {
    final picked = await MediaPick.image(imageQuality: 90, maxWidth: 800);
    if (picked == null || !mounted) return;
    final file = await http.MultipartFile.fromPath('avatar', picked.path, filename: picked.name);
    if (!mounted) return;
    if (await attempt(context, () => api.upload(Api.site('/messages/$id/settings'), {}, [file]), success: tr('Фото бесіди оновлено.'))) await widget.onChanged();
  }

  Future<void> _add() async {
    final data = await api.get('/api/v1/messages/contacts');
    if (!mounted) return;
    final present = {for (final m in members) '${m['id']}'};
    final candidates = maps(data['users']).where((u) => !present.contains('${u['id']}')).toList();
    final chosen = <Map<String, dynamic>>{};
    final ok = await showGcSheet<bool>(
      context,
      title: tr('Додати учасників'),
      height: MediaQuery.sizeOf(context).height * 0.7,
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          child: Column(children: [
            Expanded(
              child: candidates.isEmpty
                  ? QuietEmpty(icon: LucideIcons.usersRound, text: tr('Усі ваші друзі вже в бесіді'))
                  : ListView(children: [
                      for (final user in candidates)
                        UserTile(
                          user: user,
                          onTap: () => set(() => chosen.contains(user) ? chosen.remove(user) : chosen.add(user)),
                          trailing: Icon(chosen.contains(user) ? LucideIcons.circleCheck : LucideIcons.circle, color: chosen.contains(user) ? primary : faint),
                        ),
                    ]),
            ),
            PrimaryButton(label: tr('Додати'), onPressed: chosen.isEmpty ? null : () => Navigator.pop(sheet, true)),
          ]),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    if (await attempt(context, () => api.post(Api.site('/messages/$id/members'), {'user_ids': [for (final u in chosen) u['id']]}))) {
      await widget.onChanged();
      final fresh = await api.get('/api/v1/messages/$id');
      if (mounted) setState(() => members = maps(mapOf(fresh['conversation'])['members']));
    }
  }

  Future<void> _remove(Map<String, dynamic> member) async {
    final self = intOf(member['id']) == widget.myId;
    if (!await confirm(context, self ? tr('Вийти з бесіди?') : tr('Видалити {v} з бесіди?', {'v': member['name']}), action: self ? tr('Вийти') : tr('Видалити'), danger: true)) return;
    if (!mounted) return;
    if (await attempt(context, () => api.delete(Api.site('/messages/$id/members/${member['username']}')))) {
      if (self) return widget.onLeft();
      setState(() => members.removeWhere((m) => m['id'] == member['id']));
      await widget.onChanged();
    }
  }

  bool _canRestrict(Map<String, dynamic> member) {
    if (!manager || intOf(member['id']) == widget.myId || member['role'] == 'owner') return false;
    if (member['role'] == 'admin' && widget.conversation['my_role'] != 'owner') return false;
    return text(member['username']) != null;
  }

  Future<void> _lift(Map<String, dynamic> member) async {
    if (!await attempt(context, () => api.delete(Api.site('/messages/$id/members/${member['username']}/restrict')))) return;
    if (!mounted) return;
    setState(() {
      final index = members.indexWhere((item) => item['id'] == member['id']);
      if (index >= 0) members[index] = {...members[index], 'timeout_until': null};
    });
    await widget.onChanged();
  }

  Future<void> _restrict(Map<String, dynamic> member) async {
    if (!await showChatRestrict(context, conversationId: id, user: member) || !mounted) return;
    await widget.onChanged();
    if (!mounted) return;
    final fresh = await api.get('/api/v1/messages/$id');
    if (mounted) setState(() => members = maps(mapOf(fresh['conversation'])['members']));
  }

  Future<void> _background() async {
    final saved = await showChatBackground(
      context,
      conversationId: id,
      current: text(widget.conversation['my_background']),
      shared: text(widget.conversation['shared_background']),
      canShare: manager,
    );
    if (saved == null || !mounted) return;
    applyChatBackground(widget.conversation, saved);
    await widget.onChanged();
  }

  Widget _tool(IconData icon, String title, String subtitle, VoidCallback onTap) {
    return Material(
      type: MaterialType.transparency,
      child: ListTile(
        contentPadding: EdgeInsets.zero,
        leading: Icon(icon, color: accent),
        title: Text(title, style: body(15, weight: FontWeight.w600)),
        subtitle: Text(subtitle, style: body(12, color: muted)),
        trailing: Icon(LucideIcons.chevronRight, size: 18, color: faint),
        onTap: onTap,
      ),
    );
  }

  Widget? _memberTools(Map<String, dynamic> member) {
    final session = AppScope.read(context).session;
    final restrictions = session.pluginOn('chat_restrictions');
    final timedOut = text(member['timeout_until']) != null;
    final canRemove = manager && intOf(member['id']) != widget.myId && member['role'] != 'owner';
    final canRestrict = restrictions && _canRestrict(member);
    if (!timedOut && !canRemove && !canRestrict) return null;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      if (timedOut && restrictions && manager)
        TextButton(
          onPressed: () => _lift(member),
          style: TextButton.styleFrom(visualDensity: VisualDensity.compact, foregroundColor: const Color(0xFFFDE68A), padding: const EdgeInsets.symmetric(horizontal: 8)),
          child: Text(tr('Зняти'), style: body(12, color: const Color(0xFFFDE68A), weight: FontWeight.w700)),
        )
      else if (timedOut)
        Pill(label: tr('Тайм-аут'), icon: LucideIcons.clock, color: const Color(0xFFFDE68A)),
      if (canRestrict)
        IconButton(
          tooltip: tr('Тайм-аут або виключення'),
          onPressed: () => _restrict(member),
          icon: Icon(LucideIcons.gavel, color: muted, size: 18),
        ),
      if (canRemove) IconButton(tooltip: tr('Видалити учасника'), onPressed: () => _remove(member), icon: Icon(LucideIcons.userRoundMinus, color: muted, size: 20)),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final me = members.where((m) => intOf(m['id']) == widget.myId).firstOrNull;
    final session = AppScope.read(context).session;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      children: [
        if (session.pluginOn('chat_media_panel'))
          _tool(LucideIcons.images, tr('Матеріали чату'), tr('Фото, файли, посилання й голосові'), () => showChatShared(context, conversationId: id, onJump: widget.onJump)),
        if (session.pluginOn('chat_backgrounds'))
          _tool(LucideIcons.wallpaper, tr('Фон чату'), manager ? tr('Для мене або для всіх') : tr('Особистий фон бачите лише ви.'), _background),
        if (manager && chatBotsOn(session))
          _tool(LucideIcons.bot, tr('Боти бесіди'), tr('Привітання, автопости й ШІ-бот'), () => showChatBots(context, id)),
        if (manager)
          Row(children: [
            Expanded(child: GhostButton(label: tr('Назва'), icon: LucideIcons.pencil, compact: true, onPressed: _rename)),
            const SizedBox(width: 8),
            Expanded(child: GhostButton(label: tr('Фото'), icon: LucideIcons.camera, compact: true, onPressed: _photo)),
            const SizedBox(width: 8),
            Expanded(child: PrimaryButton(label: tr('Додати'), icon: LucideIcons.userRoundPlus, compact: true, onPressed: _add)),
          ]),
        const SizedBox(height: 10),
        for (final member in members)
          UserTile(
            user: member,
            subtitle: switch (member['role']) {
              'owner' => tr('Власник'),
              'admin' => tr('Адміністратор'),
              _ => '@${member['username']}',
            },
            trailing: _memberTools(member),
          ),
        const SizedBox(height: 12),
        if (me != null) DangerButton(label: tr('Вийти з бесіди'), icon: LucideIcons.logOut, expand: true, onPressed: () => _remove(me)),
      ],
    );
  }
}

/// Зателефонувати / покласти слухавку в шапці бесіди.
class _CallButton extends StatelessWidget {
  const _CallButton({required this.chat, required this.conversation});
  final Map<String, dynamic> chat;
  final int conversation;

  @override
  Widget build(BuildContext context) {
    final voice = VoiceCall.instance;
    return ListenableBuilder(
      listenable: voice,
      builder: (context, _) {
        final here = voice.kind == 'call' && voice.conversationId == conversation && voice.active;
        final canCall = chat['can_call'] == true && chat['calls_enabled'] == true;
        if (!here && !canCall) return const SizedBox.shrink();
        return IconButton(
          tooltip: here ? tr('Покласти слухавку') : (chat['call'] is Map ? tr('Приєднатися до дзвінка') : tr('Зателефонувати')),
          onPressed: () => here
              ? voice.leave()
              : voice.call(AppScope.read(context).session.api, conversation, text(chat['title']) ?? tr('Дзвінок'), onError: (e) {
                  if (context.mounted) toast(context, e);
                }),
          icon: Icon(here ? LucideIcons.phoneOff : LucideIcons.phone, color: here ? danger : muted),
        );
      },
    );
  }
}

/// «Іде дзвінок» під шапкою, поки в бесіді триває розмова, до якої ви ще не приєдналися.
class _CallBanner extends StatelessWidget {
  const _CallBanner({required this.chat, required this.conversation});
  final Map<String, dynamic> chat;
  final int conversation;

  @override
  Widget build(BuildContext context) {
    final voice = VoiceCall.instance;
    return ListenableBuilder(
      listenable: voice,
      builder: (context, _) {
        final call = chat['call'] is Map ? mapOf(chat['call']) : null;
        final joined = maps(call?['joined']);
        final here = voice.kind == 'call' && voice.conversationId == conversation && voice.active;
        if (call == null || joined.isEmpty || here) return const SizedBox.shrink();
        final canCall = chat['can_call'] == true && chat['calls_enabled'] == true;
        return Container(
          color: green.withValues(alpha: 0.08),
          padding: const EdgeInsets.fromLTRB(14, 8, 10, 8),
          child: Row(children: [
            Icon(LucideIcons.phone, size: 16, color: green),
            const SizedBox(width: 10),
            Expanded(
              child: FitText('${chat['type'] == 'group' ? 'Іде груповий дзвінок' : 'Іде дзвінок'} · ${joined.map((p) => text(p['name']) ?? '').join(', ')}', style: body(13, color: soft)),
            ),
            if (canCall)
              TextButton(
                onPressed: () => voice.call(AppScope.read(context).session.api, conversation, text(chat['title']) ?? tr('Дзвінок'), onError: (e) {
                  if (context.mounted) toast(context, e);
                }),
                style: TextButton.styleFrom(backgroundColor: green, foregroundColor: Colors.white, minimumSize: const Size(0, 34), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
                child: Text(tr('Приєднатися'), style: body(13, color: Colors.white, weight: FontWeight.w700)),
              ),
          ]),
        );
      },
    );
  }
}

/// Запрошення «слухати / дивитися разом» з чату: тип, назва й шлях кімнати в застосунку.
typedef PartyInvite = ({String kind, String title, String path});

final _partyPattern = RegExp(r'^\s*(?:🎧|🎬)?\s*(.+?):\s*https?://[^\s/]+/(listen)/([A-Za-z0-9_-]+)\s*$', unicode: true);

/// Повідомлення-запрошення — замість посилання показуємо картку з кнопкою «Приєднатися».
PartyInvite? partyInvite(String? body) {
  final match = body == null ? null : _partyPattern.firstMatch(body);
  if (match == null) return null;
  return (kind: match.group(2)!, title: match.group(1)!.trim(), path: '/${match.group(2)}/${match.group(3)}');
}

class _PartyInviteCard extends StatelessWidget {
  const _PartyInviteCard({required this.invite, required this.own});
  final PartyInvite invite;
  final bool own;

  @override
  Widget build(BuildContext context) {
    final listen = invite.kind == 'listen';
    final icon = listen ? LucideIcons.headphones : LucideIcons.clapperboard;
    return ConstrainedBox(
      constraints: const BoxConstraints(minWidth: 220),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
            child: Icon(icon, size: 20, color: const Color(0xFF38BDF8)),
          ),
          const SizedBox(width: 10),
          Flexible(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(listen ? tr('Запрошення слухати разом') : tr('Запрошення дивитися разом'), style: body(12, color: own ? Colors.white70 : muted)),
              Text(invite.title, style: body(14.5, color: own ? Colors.white : ink, weight: FontWeight.w600)),
            ]),
          ),
        ]),
        const SizedBox(height: 10),
        PrimaryButton(label: tr('Приєднатися'), icon: icon, compact: true, onPressed: () => context.push(invite.path)),
      ]),
    );
  }
}
