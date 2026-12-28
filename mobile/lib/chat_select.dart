part of 'chat.dart';

/// Вибір кількох повідомлень: галочки в рядках, внизу — переслати, скопіювати, видалити.
mixin _Selection on SafeState<ChatScreen> {
  /// Стільки сервер бере за один запит (MessageBatchController::LIMIT).
  static const limit = 50;

  Set<int>? picked;

  List<Map<String, dynamic>> get messages;
  List<Map<String, dynamic>> get shown;
  void dropMessages(Iterable<int> ids);
  Map<String, dynamic>? get conversation;
  int? get myId;

  bool pickable(Map<String, dynamic> message) => intOf(message['id']) > 0 && message['type'] != 'system';

  /// Копія пережила б оригінал: зникаюче, заплановане й «на один перегляд» не пересилаємо.
  static bool forwardable(Map<String, dynamic> message) =>
      !const {'system', 'call_plan', 'time_poll'}.contains(message['type']) &&
      message['expires_at'] == null &&
      message['publish_at'] == null &&
      !maps(message['attachments']).any((a) => a['view_once'] == true);

  void pick(Map<String, dynamic> message) {
    if (!pickable(message)) return;
    final id = intOf(message['id']);
    final next = {...?picked};
    if (!next.remove(id)) next.add(id);
    if (next.length > limit) return toast(context, tr('За раз — до {count} повідомлень.', {'count': limit}));
    unawaited(HapticFeedback.selectionClick());
    setState(() => picked = next);
  }

  void stopPicking() => setState(() => picked = null);

  bool _removable(Map<String, dynamic> message) {
    final chat = conversation ?? const {};
    return intOf(mapOf(message['user'])['id']) == myId || (chat['type'] == 'group' && const ['owner', 'admin'].contains(chat['my_role']));
  }

  Widget selectable(Map<String, dynamic> message, Widget child) {
    final set = picked;
    if (set == null) return child;
    final on = set.contains(intOf(message['id']));
    return Semantics(
      checked: on,
      button: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => pick(message),
        child: Row(children: [
          Padding(
            padding: const EdgeInsets.only(right: 6),
            child: SizedBox.square(dimension: 28, child: pickable(message) ? Icon(on ? LucideIcons.circleCheckBig : LucideIcons.circle, size: 22, color: on ? ink : muted) : null),
          ),
          Expanded(child: IgnorePointer(child: child)),
        ]),
      ),
    );
  }

  Widget selectionBar() {
    final session = AppScope.read(context).session;
    // Порядок — як у чаті, а не як торкалися.
    final list = [for (final m in shown) if (picked!.contains(intOf(m['id']))) m];
    final send = list.where(forwardable).toList();
    final gone = list.where(_removable).toList();
    final texts = [for (final m in list) if ((text(m['body']) ?? '').isNotEmpty) m];
    List<int> ids(List<Map<String, dynamic>> of) => [for (final m in of) intOf(m['id'])];
    Widget action(IconData icon, String label, VoidCallback? onTap) => IconButton(
          tooltip: label,
          onPressed: onTap,
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          icon: Icon(icon, size: 21, color: onTap == null ? muted.withValues(alpha: 0.4) : ink),
        );
    return Padding(
      padding: EdgeInsets.fromLTRB(8, 6, 8, 8 + ShellChrome.bottomOf(context)),
      child: Row(children: [
        action(LucideIcons.x, tr('Скасувати вибір'), stopPicking),
        Expanded(child: Text(tr('Обрано: {count}', {'count': list.length}), style: body(14, weight: FontWeight.w600))),
        if (session.pluginOn('forward_message'))
          action(LucideIcons.forward, tr('Переслати'), send.isEmpty
              ? null
              : () async {
                  if (await forwardMessages(context, conversation: widget.id, ids: ids(send)) && mounted) stopPicking();
                }),
        action(LucideIcons.copy, tr('Копіювати'), texts.isEmpty
            ? null
            : () async {
                final value = texts.length == 1
                    ? text(texts.first['body'])!
                    : texts.map((m) => '${text(mapOf(m['user'])['name']) ?? text(mapOf(m['bot'])['name']) ?? 'GameCon'}: ${m['body']}').join('\n');
                await Clipboard.setData(ClipboardData(text: value));
                if (!mounted) return;
                toast(context, tr('Скопійовано.'));
                stopPicking();
              }),
        action(LucideIcons.trash2, tr('Видалити'), gone.isEmpty
            ? null
            : () async {
                if (!await confirm(context, tr('Видалити повідомлень: {count}?', {'count': gone.length}), text: tr('Їх не побачить ніхто з учасників.'), action: tr('Видалити'), danger: true)) return;
                if (!mounted) return;
                final api = AppScope.read(context).session.api;
                final drop = ids(gone);
                if (await attempt(context, () => api.post(Api.site('/messages/${widget.id}/delete'), {'ids': drop})) && mounted) {
                  setState(() {
                    dropMessages(drop);
                    picked = null;
                  });
                }
              }),
      ]),
    );
  }
}
