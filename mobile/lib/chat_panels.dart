part of 'chat.dart';

class _AttachOption extends StatelessWidget {
  const _AttachOption({required this.icon, required this.title, required this.subtitle, required this.onTap});
  final IconData icon;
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

class _RecDot extends StatefulWidget {
  @override
  State<_RecDot> createState() => _RecDotState();
}

class _RecDotState extends SafeState<_RecDot> with SingleTickerProviderStateMixin {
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

class _ContactPicker extends StatefulWidget {
  const _ContactPicker({required this.onPick});
  final ValueChanged<Map<String, dynamic>> onPick;

  @override
  State<_ContactPicker> createState() => _ContactPickerState();
}

class _ContactPickerState extends SafeState<_ContactPicker> {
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

class _StickerPickerState extends SafeState<_StickerPicker> {
  List<Map<String, dynamic>> packs = [];
  String tab = 'emoji';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final data = await AppScope.read(context).session.api.get('/api/v1/messages/stickers');
      if (mounted) setState(() => packs = maps(data['packs']));
    } catch (_) {}
  }

  /// «Мої стікери»: створити з фото, прибрати; після закриття набір уже у виборі.
  Future<void> _mine() async {
    final id = AppScope.read(context).session.myId;
    if (id == null) return;
    await showGroupStickers(context, type: 'user', id: id);
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final pack = packs.where((p) => 'pack-${p['id']}' == tab).firstOrNull;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
      child: Column(children: [
        Row(children: [
          Expanded(
            child: Segmented(
              scroll: true,
              options: [
                SegmentOption('emoji', tr('Емодзі')),
                for (final p in packs) SegmentOption('pack-${p['id']}', text(p['name']) ?? tr('Стікери')),
              ],
              selected: tab,
              onSelect: (value) => setState(() => tab = value),
            ),
          ),
          if (AppScope.read(context).session.pluginOn('personal_stickers')) ...[
            const SizedBox(width: 8),
            RoundIcon(icon: LucideIcons.plus, onTap: _mine, size: 40, tooltip: tr('Мої стікери')),
          ],
        ]),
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

class _GroupInfoState extends SafeState<_GroupInfo> {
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
            ), const SizedBox(height: 10),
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

  Future<void> _role(Map<String, dynamic> member) async {
    final next = member['role'] == 'admin' ? 'member' : 'admin';
    if (!await attempt(context, () => api.post(Api.site('/messages/$id/members/${member['username']}/role'), {'role': next}), success: next == 'admin' ? tr('Тепер це адміністратор.') : tr('Більше не адміністратор.'))) return;
    if (!mounted) return;
    setState(() {
      final index = members.indexWhere((item) => item['id'] == member['id']);
      if (index >= 0) members[index] = {...members[index], 'role': next};
    });
    await widget.onChanged();
  }

  Widget? _memberTools(Map<String, dynamic> member) {
    final session = AppScope.read(context).session;
    final restrictions = session.pluginOn('chat_restrictions');
    final timedOut = text(member['timeout_until']) != null;
    final canRemove = manager && intOf(member['id']) != widget.myId && member['role'] != 'owner';
    final canRestrict = restrictions && _canRestrict(member);
    final canRole = session.pluginOn('chat_roles') && widget.conversation['my_role'] == 'owner' && intOf(member['id']) != widget.myId && member['role'] != 'owner' && text(member['username']) != null;
    if (!timedOut && !canRemove && !canRestrict && !canRole) return null;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      if (timedOut && restrictions && manager)
        TextButton(
          onPressed: () => _lift(member),
          style: TextButton.styleFrom(visualDensity: VisualDensity.compact, foregroundColor: const Color(0xFFFDE68A), padding: const EdgeInsets.symmetric(horizontal: 8)),
          child: Text(tr('Зняти'), style: body(12, color: const Color(0xFFFDE68A), weight: FontWeight.w700)),
        )
      else if (timedOut)
        Pill(label: tr('Тайм-аут'), icon: LucideIcons.clock, color: const Color(0xFFFDE68A)),
      if (canRole)
        IconButton(
          visualDensity: VisualDensity.compact,
          tooltip: member['role'] == 'admin' ? tr('Зняти адміністратора') : tr('Зробити адміністратором'),
          onPressed: () => _role(member),
          icon: Icon(member['role'] == 'admin' ? LucideIcons.shieldOff : LucideIcons.shieldPlus, color: muted, size: 18),
        ),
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
        if (manager && (session.pluginOn('slow_mode') || session.pluginOn('group_automod')))
          _tool(LucideIcons.shieldCheck, tr('Порядок у групі'), tr('Повільний режим і автомодерація'), () => showGcSheet<void>(
            context,
            title: tr('Порядок у групі'),
            builder: (_) => GroupRules(conversation: widget.conversation, onChanged: widget.onChanged),
          )),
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
              : ChatBubble.inside
              ? unawaited(GcChatBubbles.openApp('/messages/$conversation'))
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
                // Розмова живе в головному вікні: у бульбашки свій рушій, який зникає разом із нею.
                onPressed: () => ChatBubble.inside
                    ? unawaited(GcChatBubbles.openApp('/messages/$conversation'))
                    : voice.call(AppScope.read(context).session.api, conversation, text(chat['title']) ?? tr('Дзвінок'), onError: (e) {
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
