part of 'chat.dart';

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

class MessagesScreen extends StatefulWidget {
  const MessagesScreen({this.selected, this.message, this.save = false, super.key});

  /// Планшет чи розкладний (доступно ≥ 680): відкрита бесіда праворуч, список ліворуч.
  final int? selected;

  /// Повідомлення, на якому відкрити бесіду.
  final int? message;
  final bool save;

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

class _MessagesScreenState extends SafeState<MessagesScreen> {
  final query = TextEditingController();
  late int? selected = widget.selected;
  String filter = 'all';
  List<Map<String, dynamic>> conversations = [];

  /// Запити на листування від незнайомих — окремо від бесід.
  List<Map<String, dynamic>> requests = [];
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
        requests = maps(data['requests']);
        loading = false;
      });
      unawaited(ShareIn.showChats(session, conversations));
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
    // Вкладка доку живе весь час: перемикач у налаштуваннях має подіяти й без нового відкриття.
    return ListenableBuilder(listenable: AppScope.of(context).session, builder: (context, _) => _layout());
  }

  Widget _layout() {
    return LayoutBuilder(builder: (context, box) {
      final split = box.maxWidth >= MessagesScreen.splitWidth;
      if (!split) {
        // Місця на дві панелі забракло (повернули чи склали екран) — відкрита бесіда на весь екран.
        return selected == null ? _list(context, split: false) : ChatScreen(key: ValueKey('single-$selected'), id: selected!, message: widget.message, save: widget.save);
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
                  Text(tr('Оберіть чат ліворуч'), style: body(15, color: muted)),
                ]),
              )
            : ChatScreen(key: ValueKey('split-$selected'), id: selected!, message: widget.message, save: widget.save),
      ),
    ]);
  }

  /// Відкрита папка: чи мовчить вона вся і кнопка це змінити.
  Widget _folderSound(String folder) {
    final label = pauseLabel(conversations.where((c) => c['folder'] == folder).firstOrNull?['folder_muted']);
    final quiet = label != null;
    return MenuTile(
      icon: quiet ? LucideIcons.bellOff : LucideIcons.bell,
      label: quiet ? '${tr('Папка мовчить')} $label'.trim() : tr('Вимкнути сповіщення папки'),
      hint: quiet ? tr('Натисніть, щоб увімкнути') : null,
      onTap: () async {
        if (await muteChatFolder(context, folder, muted: quiet) && mounted) await _load(quiet: true);
      },
    );
  }

  Widget _list(BuildContext context, {required bool split}) {
    final q = query.text.trim().toLowerCase();
    final folders = AppScope.of(context).session.pluginOn('chat_folders') ? chatFolders(conversations) : const <String>[];
    // Папку щойно спорожнили — показуємо всі бесіди.
    final gone = (this.filter.startsWith('/') && !folders.contains(this.filter.substring(1))) || (this.filter == 'requests' && requests.isEmpty);
    final filter = gone ? 'all' : this.filter;
    final shown = (filter == 'requests' ? requests : conversations).where((c) {
      final matches = switch (filter) {
        'unread' => intOf(c['unread']) > 0,
        'direct' => c['type'] == 'direct',
        'group' => c['type'] == 'group',
        _ => !filter.startsWith('/') || c['folder'] == filter.substring(1),
      };
      if (!matches || q.isEmpty) return matches;
      final username = text(mapOf(c['peer'])['username']);
      return (text(c['title']) ?? '').toLowerCase().contains(q) ||
          (username != null && '@$username'.toLowerCase().contains(q));
    }).toList();
    final thumb = !split && ThumbBar.shows(context);
    final hub = AppScope.of(context).session.pluginOn('hub');
    final search = GcField(controller: query, label: thumb ? tr('Пошук у чатах') : tr('Пошук за назвою або @ніком'), icon: LucideIcons.search, dense: true, pill: true, onChanged: (_) => setState(() {}));
    final filters = ChipRow(
      compact: true,
      bleed: thumb ? 14 : 0,
      options: [('all', tr('Усі')), if (requests.isNotEmpty) ('requests', tr('Запити · {n}', {'n': '${requests.length}'})), ('unread', tr('Непрочитані')), ('group', tr('Групи')), ('direct', tr('Особисті')), for (final name in folders) ('/$name', name)],
      selected: filter,
      onSelect: (value) => setState(() => this.filter = value),
    );
    final list = ScreenScroll(
      onRefresh: _load,
      children: [
        // Пошук і дії внизу — вгорі лишається один компактний рядок: назва й фільтри.
        if (thumb)
          Row(children: [
            Text(tr('Чати'), style: display(24)),
            const SizedBox(width: 12),
            Container(width: 2, height: 22, decoration: BoxDecoration(color: ink.withValues(alpha: .28), borderRadius: BorderRadius.circular(2))),
            const SizedBox(width: 10),
            Expanded(child: filters),
          ])
        else ...[
          Row(children: [
            Expanded(child: Text(tr('Чати'), style: display(24))),
            if (hub)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: RoundIcon(icon: LucideIcons.layoutPanelLeft, tooltip: tr('Хаб'), color: soft, onTap: () => context.push('/hub')),
              ),
            Builder(builder: (button) => RoundIcon(icon: LucideIcons.squarePen, tooltip: tr('Нове повідомлення'), onTap: () => showNewConversation(context, from: button))),
          ]),
          const SizedBox(height: 12),
          search,
          const SizedBox(height: 12),
          filters,
        ],
        const SizedBox(height: 12),
        Glass(
          padding: const EdgeInsets.all(8),
          radius: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (filter.startsWith('/')) _folderSound(filter.substring(1)),
              if (loading)
                const ListSkeleton(id: 'messages', like: SkeletonLike.conversations)
              else if (conversations.isEmpty && filter != 'requests')
                EmptyState(
                  boxed: false,
                  icon: LucideIcons.messageCircle,
                  title: tr('Повідомлень поки немає'),
                  text: tr('Напишіть другу або створіть чат для своєї компанії.'),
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
                    onActions: (card) async {
                      if (await showConversationActions(context, conversation, folders: folders, card: card) && mounted) await _load(quiet: true);
                    },
                    active: split && intOf(conversation['id']) == selected,
                    onOpen: split ? () => setState(() => selected = intOf(conversation['id'])) : null,
                  ),
            ],
          ),
        ),
      ],
    );
    if (split) return list;
    return ThumbBar(
      search: search,
      second: hub ? ThumbAction(LucideIcons.layoutPanelLeft, tr('Хаб'), (_) => context.push('/hub')) : null,
      action: ThumbAction(LucideIcons.squarePen, tr('Нове повідомлення'), (button) => showNewConversation(context, from: button)),
      body: list,
    );
  }
}

class _ConversationRow extends StatefulWidget {
  const _ConversationRow({required this.conversation, this.onActions, this.active = false, this.onOpen, super.key});
  final Map<String, dynamic> conversation;
  final bool active;
  final VoidCallback? onOpen;
  final ValueChanged<BuildContext>? onActions;

  @override
  State<_ConversationRow> createState() => _ConversationRowState();
}

class _ConversationRowState extends SafeState<_ConversationRow> {
  String draft = '';
  final _card = GlobalKey();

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
    final title = text(conversation['title']) ?? tr('Чат');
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
    return RepaintBoundary(
      key: _card,
      child: InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: widget.onOpen ?? () => context.push('/messages/${conversation['id']}'),
      onLongPress: widget.onActions == null ? null : () => widget.onActions!(_card.currentContext!),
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
      ),
    );
  }
}

Future<void> showNewConversation(BuildContext context, {BuildContext? from}) async {
  final id = await showGcSheet<int>(
    context,
    from: from,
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

class _NewConversationState extends SafeState<_NewConversation> {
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
            options: [SegmentOption('direct', tr('Повідомлення'), icon: LucideIcons.messageCircle), SegmentOption('group', tr('Новий чат'), icon: LucideIcons.usersRound)],
            selected: mode,
            onSelect: (value) => setState(() => mode = value),
          ),
          const SizedBox(height: 12),
          if (mode == 'group') ...[
            GcField(controller: title, label: tr('Назва чату'), dense: true, onChanged: (_) => setState(() {})),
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
                        backgroundColor: raised,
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
          ), const SizedBox(height: 10),
          if (mode == 'group')
            PrimaryButton(label: tr('Створити чат'), busy: busy, onPressed: title.text.trim().isNotEmpty && picked.isNotEmpty ? _group : null),
        ],
      ),
    );
  }
}
