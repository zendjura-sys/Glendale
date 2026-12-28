part of 'posts.dart';

/// Спільний пост: запрошення під шапкою запису — кому відповідати чи кого чекаємо.
class CoauthorInviteBar extends StatefulWidget {
  const CoauthorInviteBar({required this.post, required this.onChanged, super.key});
  final Map<String, dynamic> post;

  /// Свіжа картка з сервера або null, коли людина відмовилась.
  final ValueChanged<Map<String, dynamic>?> onChanged;

  @override
  State<CoauthorInviteBar> createState() => _CoauthorInviteBarState();
}

class _CoauthorInviteBarState extends SafeState<CoauthorInviteBar> {
  bool busy = false;

  Future<void> _answer(bool yes) async {
    final api = AppScope.read(context).session.api;
    final path = Api.site('/posts/${widget.post['id']}/coauthor');
    setState(() => busy = true);
    Map<String, dynamic>? fresh;
    final ok = await attempt(context, () async {
      final r = yes ? await api.post('$path/accept') : await api.delete(path);
      fresh = r['post'] is Map ? mapOf(r['post']) : null;
    }, success: yes ? tr('Запис тепер і на вашій сторінці.') : null);
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) widget.onChanged(fresh);
  }

  @override
  Widget build(BuildContext context) {
    final invite = mapOf(widget.post['coauthor_invite']);
    final mine = invite['mine'] == true;
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(LucideIcons.userPlus, size: 17, color: muted),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              mine
                  ? tr('{name} кличе вас у співавтори. Запис побачать і ваші друзі.', {'name': text(mapOf(widget.post['author'])['name']) ?? ''})
                  : tr('{name} ще не відповідає на запрошення.', {'name': text(invite['name']) ?? ''}),
              style: body(13.5, color: soft),
            ),
          ),
        ]),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          if (mine) PrimaryButton(label: tr('Погодитися'), icon: LucideIcons.check, compact: true, expand: false, busy: busy, onPressed: busy ? null : () => _answer(true)),
          GhostButton(label: mine ? tr('Відмовитися') : tr('Скасувати запрошення'), compact: true, expand: false, onPressed: busy ? null : () => _answer(false)),
        ]),
      ]),
    );
  }
}

/// Кого з друзів покликати: повертає id друга.
Future<int?> pickCoauthor(BuildContext context, int postId) => showGcSheet<int>(
      context,
      title: tr('Кого покликати в співавтори?'),
      subtitle: tr('Після згоди запис з’явиться на обох сторінках. Редагувати й видаляти його зможете лише ви.'),
      builder: (_) => _CoauthorPicker(postId: postId),
    );

class _CoauthorPicker extends StatefulWidget {
  const _CoauthorPicker({required this.postId});
  final int postId;

  @override
  State<_CoauthorPicker> createState() => _CoauthorPickerState();
}

class _CoauthorPickerState extends SafeState<_CoauthorPicker> {
  final search = TextEditingController();
  String q = '';

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SearchField(controller: search, hint: tr('Знайти друга'), onSearch: (v) => setState(() => q = v)),
        const SizedBox(height: 10),
        Remote(id: 'post_coauthor', key: ValueKey(q), like: SkeletonLike.listing,
          load: () => api.get(Api.site('/posts/${widget.postId}/coauthor?q=${Uri.encodeQueryComponent(q)}')),
          builder: (d, _) {
            final friends = maps(d['friends']);
            if (friends.isEmpty) {
              return Padding(
                padding: const EdgeInsets.symmetric(vertical: 18),
                child: Text(q.isEmpty ? tr('Покликати можна лише друга, а список порожній.') : tr('Такого друга немає.'), textAlign: TextAlign.center, style: body(14, color: muted)),
              );
            }
            return Column(children: [
              for (final f in friends)
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                  leading: Avatar(url: text(f['avatar_url']), name: text(f['name']) ?? '', size: 40, online: f['is_online'] == true),
                  title: Text(text(f['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w600)),
                  onTap: () => Navigator.pop(context, intOf(f['id'])),
                ),
            ]);
          },
        ),
      ]),
    );
  }
}
