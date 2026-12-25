part of 'posts.dart';

/// Коментарі гілками: відповідь на відповідь — у тій самій гілці, за часом. Порядок гілок — як прийшов із сервера.
List<(Map<String, dynamic>, List<Map<String, dynamic>>)> commentThreads(List<Map<String, dynamic>> comments) {
  final byId = {for (final c in comments) '${c['id']}': c};
  final threads = <String, (Map<String, dynamic>, List<Map<String, dynamic>>)>{};
  for (final comment in comments) {
    var top = comment;
    final seen = <String>{};
    while (top['parent_id'] != null && seen.add('${top['id']}')) {
      final parent = byId['${top['parent_id']}'];
      if (parent == null) break;
      top = parent;
    }
    final thread = threads.putIfAbsent('${top['id']}', () => (top, []));
    if (!identical(top, comment)) thread.$2.add(comment);
  }
  for (final (_, replies) in threads.values) {
    replies.sort((a, b) => intOf(a['id']).compareTo(intOf(b['id'])));
  }
  return threads.values.toList();
}

class CommentsThread extends StatefulWidget {
  const CommentsThread({required this.endpoint, required this.initial, required this.total, required this.canComment, required this.onCount, this.deletePath, this.likePath, super.key});

  /// GET/POST коментарів (`/api/v1/posts/1/comments`, `/api/v1/site/photos/3/comments`).
  final String endpoint;
  final List<Map<String, dynamic>> initial;
  final int total;
  final bool canComment;
  final ValueChanged<int> onCount;
  final String Function(dynamic id)? deletePath;
  final String Function(dynamic id)? likePath;

  @override
  State<CommentsThread> createState() => _CommentsThreadState();
}

class _CommentsThreadState extends SafeState<CommentsThread> {
  late List<Map<String, dynamic>> comments = [...widget.initial];
  late bool loadedAll = widget.initial.length >= widget.total;
  final input = TextEditingController();
  final focus = FocusNode();
  Map<String, dynamic>? replyTo;
  bool sending = false;
  final open = <String>{};

  /// Приховані (токсичність, автор допису) й спойлери — відкриваємо лише на прохання.
  final shown = <String>{};
  bool spoiler = false;
  static const _visibleReplies = 2;

  @override
  void initState() {
    super.initState();
    if (comments.isEmpty && widget.total > 0) _loadAll();
  }

  @override
  void dispose() {
    input.dispose();
    focus.dispose();
    super.dispose();
  }

  Api get api => AppScope.read(context).session.api;

  Future<void> _loadAll() async {
    try {
      final data = await api.get(widget.endpoint);
      if (mounted) {
        setState(() {
          comments = maps(data['comments']);
          loadedAll = true;
        });
      }
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _send() async {
    final value = input.text.trim();
    if (value.isEmpty || sending) return;
    setState(() => sending = true);
    try {
      final data = await api.post(widget.endpoint, {'body': value, 'parent_id': replyTo?['id'], if (spoiler) 'spoiler': true});
      if (data['comment'] is Map) comments.add(mapOf(data['comment']));
      widget.onCount(intOf(data['comments_count'], comments.length));
      input.clear();
      spoiler = false;
      replyTo = null;
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<void> _remove(Map<String, dynamic> comment) async {
    if (!await confirm(context, tr('Видалити коментар?'), action: tr('Видалити'), danger: true)) return;
    try {
      final path = widget.deletePath?.call(comment['id']) ?? Api.site('/comments/${comment['id']}');
      final data = await api.delete(path);
      setState(() => comments.removeWhere((c) => '${c['id']}' == '${comment['id']}'));
      widget.onCount(intOf(data['comments_count'], comments.length));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _pin(Map<String, dynamic> comment) async {
    try {
      final data = await api.post(Api.site('/comments/${comment['id']}/pin'));
      if (!mounted) return;
      setState(() {
        // Закріплений лише один.
        for (final c in comments) {
          c['is_pinned'] = '${c['id']}' == '${comment['id']}' && data['is_pinned'] == true;
        }
      });
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _hide(Map<String, dynamic> comment) async {
    try {
      final data = await api.post(Api.site('/comments/${comment['id']}/visibility'), {'hidden': comment['hidden'] is! Map});
      if (mounted) setState(() => comment['hidden'] = mapOf(data['comment'])['hidden']);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Widget _reveal(IconData icon, String label, String id) => TextButton.icon(
        onPressed: () => setState(() => shown.add(id)),
        icon: Icon(icon, size: 15, color: muted),
        label: Text(label, style: body(13, color: muted)),
      );

  Future<void> _like(Map<String, dynamic> comment) async {
    final was = comment['liked'] == true;
    setState(() {
      comment['liked'] = !was;
      comment['likes_count'] = intOf(comment['likes_count']) + (was ? -1 : 1);
    });
    try {
      final path = widget.likePath?.call(comment['id']) ?? Api.site('/comments/${comment['id']}/like');
      final data = await api.post(path);
      if (!mounted) return;
      setState(() {
        comment['liked'] = data['liked'] == true;
        comment['likes_count'] = intOf(data['likes_count'], intOf(comment['likes_count']));
      });
    } catch (e) {
      // Оптимістичний лайк: сервер не прийняв — повертаємо як було й кажемо чому.
      if (!mounted) return;
      setState(() {
        comment['liked'] = was;
        comment['likes_count'] = intOf(comment['likes_count']) + (was ? 1 : -1);
      });
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = AppScope.of(context).session.me ?? {};
    final byId = {for (final c in comments) '${c['id']}': c};
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Divider(height: 1, color: line),
        const SizedBox(height: 10),
        if (!loadedAll && widget.total > comments.length)
          TextButton(
            onPressed: _loadAll,
            child: Text(
              tr('Показати всі {total} {v}', {'total': widget.total, 'v': plural(widget.total, 'коментар', 'коментарі', 'коментарів')}),
              style: body(13, color: const Color(0xFF9AA8FF), weight: FontWeight.w600),
            ),
          ),
        for (final (root, replies) in commentThreads(comments)) ...[
          _comment(root, null, orphan: root['parent_id'] != null && loadedAll),
          // Згорнута гілка показує найновіші відповіді: там триває розмова.
          if (!open.contains('${root['id']}') && replies.length > _visibleReplies)
            Padding(
              padding: const EdgeInsets.only(left: 28, bottom: 6),
              child: TextButton.icon(
                onPressed: () => setState(() => open.add('${root['id']}')),
                icon: const Icon(LucideIcons.cornerDownRight, size: 15),
                label: Text(
                  tr('Ще {n} {word}', {'n': replies.length - _visibleReplies, 'word': plural(replies.length - _visibleReplies, 'відповідь', 'відповіді', 'відповідей')}),
                  style: body(13, color: const Color(0xFF9AA8FF), weight: FontWeight.w600),
                ),
              ),
            ),
          for (final reply in open.contains('${root['id']}') || replies.length <= _visibleReplies ? replies : replies.sublist(replies.length - _visibleReplies))
            _comment(reply, '${reply['parent_id']}' == '${root['id']}' ? null : byId['${reply['parent_id']}'], isReply: true),
        ],
        if (widget.canComment) ...[
          if (replyTo != null)
            Padding(
              padding: const EdgeInsets.only(left: 44, bottom: 4),
              child: Row(
                children: [
                  Icon(LucideIcons.cornerDownRight, size: 14, color: muted),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(tr('Відповідь {v}', {'v': text(mapOf(replyTo!['user'])['first_name']) ?? ''}), style: body(12, color: muted)),
                  ),
                  TapLabel(tr('Скасувати'), child: GestureDetector(
                    onTap: () => setState(() => replyTo = null),
                    child: Icon(LucideIcons.x, size: 16, color: muted),
                  )),
                ],
              ),
            ),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: 34),
              const SizedBox(width: 10),
              Expanded(
                child: GlassTextField(child: TextField(
                  controller: input,
                  focusNode: focus,
                  minLines: 1,
                  maxLines: 5,
                  style: body(16),
                  decoration: InputDecoration(
                    hintText: tr('Написати коментар…'),
                    hintStyle: body(14.5, color: faint),
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),

                  ),
                )),
              ),
              IconButton(
                tooltip: spoiler ? tr('Це спойлер') : tr('Позначити як спойлер'),
                isSelected: spoiler,
                onPressed: () => setState(() => spoiler = !spoiler),
                icon: Icon(spoiler ? LucideIcons.eyeOff : LucideIcons.eye, size: 20, color: spoiler ? primary : faint),
              ),
              RoundIcon(icon: LucideIcons.send, onTap: sending ? null : _send, filled: true, size: 40),
            ],
          ),
        ],
      ],
    );
  }

  Widget _comment(Map<String, dynamic> comment, Map<String, dynamic>? parent, {bool isReply = false, bool orphan = false}) {
    final user = mapOf(comment['user']);
    final name = text(user['name']) ?? tr('Гравець');
    return Padding(
      padding: EdgeInsets.only(bottom: 10, left: isReply ? 36 : 0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          GestureDetector(
            onTap: () => context.push('/u/${user['username']}'),
            child: SharedArt(tag: 'u:${user['username']}', child: Avatar(url: text(user['avatar_url']), name: name, size: 32)),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
                  decoration: BoxDecoration(
                    color: fg.withValues(alpha: 0.045),
                    borderRadius: const BorderRadius.only(topLeft: Radius.circular(6), topRight: Radius.circular(18), bottomLeft: Radius.circular(18), bottomRight: Radius.circular(18)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 4, children: [Text(name, style: body(13, weight: FontWeight.w700)), UserTitle(user: user), AffiliationBadges(user: user, size: 15)]),
                      const SizedBox(height: 2),
                      if (orphan) Text(tr('У відповідь на видалений коментар'), style: body(11.5, color: faint)),
                      if (comment['is_pinned'] == true)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 2),
                          child: Row(mainAxisSize: MainAxisSize.min, children: [
                            Icon(LucideIcons.pin, size: 12, color: muted),
                            const SizedBox(width: 4),
                            Text(tr('Закріплено'), style: body(11.5, color: muted)),
                          ]),
                        ),
                      if (text(comment['sticker']) case final sticker?) Text(sticker, style: const TextStyle(fontSize: 26)),
                      if (comment['hidden'] is Map && !shown.contains('${comment['id']}'))
                        _reveal(LucideIcons.eyeOff, [tr('Коментар приховано'), ?text(mapOf(comment['hidden'])['reason']), tr('Показати')].join(' · '), '${comment['id']}')
                      else if (comment['spoiler'] == true && !shown.contains('s${comment['id']}'))
                        _reveal(LucideIcons.eyeOff, tr('Спойлер — торкніться, щоб показати'), 's${comment['id']}')
                      else
                      Translatable(
                        api: AppScope.read(context).session.api,
                        type: 'comment',
                        id: intOf(comment['id']),
                        original: maskProfanity(text(comment['body']) ?? '', text(AppScope.read(context).session.me?['profanity_mask'])),
                        builder: (context, shownText) => Text.rich(
                          TextSpan(
                            children: [
                              if (parent != null)
                                TextSpan(
                                  text: '${text(mapOf(parent['user'])['first_name']) ?? ''}, ',
                                  style: body(14, color: const Color(0xFF9AA8FF)),
                                ),
                              ...formattedSpans(shownText),
                            ],
                          ),
                          style: body(14, color: ink.withValues(alpha: 0.88)).copyWith(height: 1.35),
                        ),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.only(left: 8, top: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Wrap(
                          spacing: 12,
                          runSpacing: 4,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(ago(comment['created_at']), style: body(11.5, color: faint)),
                            if (widget.canComment)
                              GestureDetector(
                                onTap: () {
                                  setState(() => replyTo = comment);
                                  focus.requestFocus();
                                },
                                child: Text(tr('Відповісти'), style: body(11.5, color: muted, weight: FontWeight.w600)),
                              ),
                            if (comment['can_pin'] == true)
                              GestureDetector(
                                onTap: () => _pin(comment),
                                child: Text(comment['is_pinned'] == true ? tr('Відкріпити') : tr('Закріпити'), style: body(11.5, color: muted, weight: FontWeight.w600)),
                              ),
                            if (comment['can_moderate'] == true && widget.likePath == null)
                              GestureDetector(
                                onTap: () => _hide(comment),
                                child: Text(comment['hidden'] is Map ? tr('Повернути') : tr('Приховати'), style: body(11.5, color: muted, weight: FontWeight.w600)),
                              ),
                            if (comment['can_thank'] == true)
                              ThanksButton(
                                key: ValueKey('thanks-${comment['id']}'),
                                kind: 'comment',
                                id: intOf(comment['id']),
                                thanked: comment['thanked'] == true,
                                compact: true,
                                onChanged: (thanked, _) => setState(() => comment['thanked'] = thanked),
                              ),
                            if (intOf(mapOf(comment['user'])['id']) != AppScope.read(context).session.myId)
                              TapLabel(tr('Поскаржитися'), child: GestureDetector(
                                onTap: () => reportContent(context, 'comment', intOf(comment['id'])),
                                child: Icon(LucideIcons.flag, size: 15, color: faint),
                              )),
                            if (comment['can_delete'] == true)
                              TapLabel(tr('Видалити'), child: GestureDetector(
                                onTap: () => _remove(comment),
                                child: Icon(LucideIcons.trash2, size: 15, color: faint),
                              )),
                          ],
                        ),
                      ),
                      GestureDetector(
                        onTap: () => _like(comment),
                        child: Row(
                          children: [
                            Icon(comment['liked'] == true ? LucideIcons600.heart : LucideIcons.heart, size: 15, color: comment['liked'] == true ? const Color(0xFFFB7185) : faint),
                            if (intOf(comment['likes_count']) > 0) ...[const SizedBox(width: 3), Text(compact(comment['likes_count']), style: body(11.5, color: muted))],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
