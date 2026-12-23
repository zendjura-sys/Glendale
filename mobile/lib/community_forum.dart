import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'chat.dart';
import 'posts.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Адреса каналу спільноти: форум показує теми, текстовий канал відкриває звичайний чат.
class CommunityChannelScreen extends StatefulWidget {
  const CommunityChannelScreen({required this.slug, required this.channelId, this.topicId, super.key});
  final String slug;
  final int channelId;
  final int? topicId;

  @override
  State<CommunityChannelScreen> createState() => _CommunityChannelScreenState();
}

class _CommunityChannelScreenState extends State<CommunityChannelScreen> {
  int? chatId;
  bool forum = false;
  Object? error;

  @override
  void initState() {
    super.initState();
    forum = widget.topicId != null;
    if (!forum) WidgetsBinding.instance.addPostFrameCallback((_) => _open());
  }

  Future<void> _open() async {
    try {
      final d = await AppScope.read(context).session.api.get(Api.site('/c/${widget.slug}/channels/${widget.channelId}'));
      if (!mounted) return;
      final type = text(mapOf(d['channel'])['type']);
      if (type == 'voice') return context.replace('/communities/${widget.slug}/channels');
      setState(() {
        forum = type == 'forum';
        chatId = forum ? null : intOf(mapOf(d['active'])['id']);
      });
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (forum) {
      return widget.topicId != null
          ? ForumTopicScreen(slug: widget.slug, channelId: widget.channelId, topicId: widget.topicId!)
          : ForumScreen(slug: widget.slug, channelId: widget.channelId);
    }
    if (chatId case final id? when id > 0) return ChatScreen(id: id);
    if (error != null || chatId == 0) {
      return ScreenScroll(belowHeader: true, children: [EmptyState(icon: LucideIcons.lock, title: tr('Канал недоступний'), text: error == null ? tr('Канали — для учасників') : '$error')]);
    }
    return const ScreenSkeleton(id: 'community_channel', like: SkeletonLike.chat);
  }
}

/// Список тем форум-каналу: закріплені першими, пошук, активні або нові.
class ForumScreen extends StatefulWidget {
  const ForumScreen({required this.slug, required this.channelId, super.key});
  final String slug;
  final int channelId;

  @override
  State<ForumScreen> createState() => _ForumScreenState();
}

class _ForumScreenState extends State<ForumScreen> {
  final query = TextEditingController();
  Map<String, dynamic>? data;
  List<Map<String, dynamic>> topics = [];
  Object? error;
  String sort = 'active';
  bool busy = false;
  int request = 0;

  Api get api => AppScope.read(context).session.api;
  String get _base => '/c/${widget.slug}/channels/${widget.channelId}/topics';
  String get _route => '/communities/${widget.slug}/channels/${widget.channelId}';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  Future<void> _load([int page = 1]) async {
    final mine = ++request;
    if (page > 1) setState(() => busy = true);
    try {
      final d = await api.get(Api.site('$_base?sort=$sort&page=$page&q=${Uri.encodeQueryComponent(query.text.trim())}'));
      if (!mounted || mine != request) return;
      setState(() {
        data = d;
        error = null;
        topics = [if (page > 1) ...topics, ...maps(mapOf(d['topics'])['data'])];
      });
    } catch (e) {
      if (!mounted || mine != request) return;
      data == null ? setState(() => error = e) : toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _create() async {
    final title = TextEditingController();
    final about = TextEditingController();
    var sending = false;
    final id = await showGcSheet<int>(
      context,
      title: tr('Нова тема'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcField(controller: title, label: tr('Назва теми'), autofocus: true, onChanged: (_) => setSheet(() {})),
            const SizedBox(height: 10),
            GcField(controller: about, label: tr('Текст (необов’язково)'), minLines: 4, maxLines: 8),
            const SizedBox(height: 14),
            PrimaryButton(
              label: tr('Створити тему'),
              busy: sending,
              onPressed: title.text.trim().length < 4
                  ? null
                  : () async {
                      setSheet(() => sending = true);
                      try {
                        final r = await api.post(Api.site(_base), {'title': title.text.trim(), 'body': about.text.trim()});
                        if (sheet.mounted) Navigator.pop(sheet, intOf(r['id']));
                      } catch (e) {
                        if (sheet.mounted) {
                          toast(sheet, e);
                          setSheet(() => sending = false);
                        }
                      }
                    },
            ),
          ]),
        ),
      ),
    );
    title.dispose();
    about.dispose();
    if (id != null && mounted) await _openTopic(id);
  }

  Future<void> _openTopic(int id) async {
    await context.push('$_route?topic=$id');
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error == null ? const ScreenSkeleton(id: 'forum', like: SkeletonLike.listing) : ScreenScroll(belowHeader: true, onRefresh: _load, children: [EmptyState(icon: LucideIcons.lock, title: tr('Канал недоступний'), text: '$error')]);
    }
    final channel = mapOf(d['channel']);
    final page = mapOf(d['topics']);
    return ScreenScroll(belowHeader: true, onRefresh: _load, children: [
      PageTitle(text(channel['name']) ?? tr('Форум'), subtitle: text(channel['topic'])),
      if (d['can_create'] == true) ...[PrimaryButton(label: tr('Нова тема'), icon: LucideIcons.plus, onPressed: _create), const SizedBox(height: 10)],
      GcField(controller: query, label: tr('Пошук теми'), icon: LucideIcons.search, dense: true, onSubmit: _load),
      const SizedBox(height: 10),
      Segmented(
        options: [SegmentOption('active', tr('Активні')), SegmentOption('new', tr('Нові'))],
        selected: sort,
        onSelect: (v) {
          setState(() => sort = v);
          _load();
        },
      ),
      const SizedBox(height: 12),
      if (topics.isEmpty)
        QuietEmpty(icon: LucideIcons.messagesSquare, text: query.text.trim().isEmpty ? tr('Тем поки немає') : tr('Нічого не знайдено')),
      for (final topic in topics) Padding(padding: const EdgeInsets.only(bottom: 8), child: ForumTopicTile(topic: topic, onTap: () => _openTopic(intOf(topic['id'])))),
      if (intOf(page['page']) < intOf(page['last'])) GhostButton(label: tr('Показати ще'), onPressed: busy ? null : () => _load(intOf(page['page']) + 1)),
    ]);
  }
}

class ForumTopicTile extends StatelessWidget {
  const ForumTopicTile({required this.topic, required this.onTap, super.key});
  final Map<String, dynamic> topic;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final user = mapOf(topic['user']);
    final name = text(user['name']) ?? tr('Видалений акаунт');
    return Glass(
      padding: const EdgeInsets.all(14),
      onTap: onTap,
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Avatar(url: text(user['avatar_url']), name: name, size: 36),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text.rich(
              TextSpan(children: [
                if (topic['is_pinned'] == true) WidgetSpan(alignment: PlaceholderAlignment.middle, child: Padding(padding: const EdgeInsets.only(right: 6), child: Icon(LucideIcons.pin, size: 15, color: accent, semanticLabel: tr('Закріплено')))),
                if (topic['is_locked'] == true) WidgetSpan(alignment: PlaceholderAlignment.middle, child: Padding(padding: const EdgeInsets.only(right: 6), child: Icon(LucideIcons.lock, size: 15, color: muted, semanticLabel: tr('Закрито')))),
                TextSpan(text: text(topic['title']) ?? ''),
              ]),
              style: body(15.5, weight: FontWeight.w700),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            if (text(topic['excerpt']) case final String excerpt) Padding(padding: const EdgeInsets.only(top: 3), child: Text(excerpt, style: body(13.5, color: soft), maxLines: 2, overflow: TextOverflow.ellipsis)),
            const SizedBox(height: 5),
            Text('$name · ${ago(topic['active_at'])}', style: body(12.5, color: muted), maxLines: 1, overflow: TextOverflow.ellipsis),
          ]),
        ),
        const SizedBox(width: 10),
        Semantics(
          label: tr('Відповідей: {n}', {'n': '${intOf(topic['replies_count'])}'}),
          excludeSemantics: true,
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(LucideIcons.messageSquare, size: 16, color: muted),
            const SizedBox(width: 4),
            Text('${intOf(topic['replies_count'])}', style: body(13.5, color: soft)),
          ]),
        ),
      ]),
    );
  }
}

/// Тема форуму: перший запис, відповіді, поле відповіді; керівник закріплює, закриває й видаляє.
class ForumTopicScreen extends StatefulWidget {
  const ForumTopicScreen({required this.slug, required this.channelId, required this.topicId, super.key});
  final String slug;
  final int channelId;
  final int topicId;

  @override
  State<ForumTopicScreen> createState() => _ForumTopicScreenState();
}

class _ForumTopicScreenState extends State<ForumTopicScreen> {
  final input = TextEditingController();
  Map<String, dynamic>? data;
  List<Map<String, dynamic>> replies = [];
  Map<String, dynamic>? parent;
  Object? error;
  bool busy = false;

  Api get api => AppScope.read(context).session.api;
  String get _url => '/c/${widget.slug}/channels/${widget.channelId}/topics/${widget.topicId}';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    input.dispose();
    super.dispose();
  }

  Future<void> _load([int page = 1]) async {
    try {
      final d = await api.get(Api.site('$_url?page=$page'));
      if (!mounted) return;
      final fresh = maps(mapOf(d['replies'])['data']);
      final ids = fresh.map((r) => r['id']).toSet();
      setState(() {
        data = d;
        error = null;
        replies = [if (page > 1) ...replies.where((r) => !ids.contains(r['id'])), ...fresh];
      });
    } catch (e) {
      if (!mounted) return;
      data == null ? setState(() => error = e) : toast(context, e);
    }
  }

  Future<void> _send() async {
    final value = input.text.trim();
    if (value.isEmpty || busy) return;
    setState(() => busy = true);
    final total = intOf(mapOf(data!['replies'])['total']);
    final ok = await attempt(context, () => api.post(Api.site('$_url/replies'), {'body': value, 'parent_id': ?parent?['id']}));
    if (!mounted) return;
    if (ok) {
      input.clear();
      FocusManager.instance.primaryFocus?.unfocus();
      parent = null;
      // Нова відповідь — на останній сторінці.
      await _load(total ~/ 50 + 1);
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> _menu(Map<String, dynamic> topic) async {
    final pinned = topic['is_pinned'] == true;
    final locked = topic['is_locked'] == true;
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (topic['can_moderate'] == true) ...[
            SheetAction(icon: pinned ? LucideIcons.pinOff : LucideIcons.pin, label: pinned ? tr('Відкріпити') : tr('Закріпити'), onTap: () => Navigator.pop(sheet, 'pin')),
            SheetAction(icon: locked ? LucideIcons.lockOpen : LucideIcons.lock, label: locked ? tr('Відкрити тему') : tr('Закрити тему'), onTap: () => Navigator.pop(sheet, 'lock')),
          ],
          if (topic['can_delete'] == true) SheetAction(icon: LucideIcons.trash2, label: tr('Видалити тему'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    if (choice == 'delete') {
      if (!await confirm(context, tr('Видалити тему з усіма відповідями?'), action: tr('Видалити'), danger: true) || !mounted) return;
      if (await attempt(context, () => api.delete(Api.site(_url))) && mounted) context.pop();
      return;
    }
    if (await attempt(context, () => api.patch(Api.site(_url), choice == 'pin' ? {'pinned': !pinned} : {'locked': !locked}))) await _load();
  }

  Future<void> _removeReply(Map<String, dynamic> reply) async {
    if (!await confirm(context, tr('Видалити відповідь?'), action: tr('Видалити'), danger: true) || !mounted) return;
    if (await attempt(context, () => api.delete(Api.site('$_url/replies/${reply['id']}')))) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error == null ? const ScreenSkeleton(id: 'forum_topic', like: SkeletonLike.thread) : ScreenScroll(belowHeader: true, onRefresh: _load, children: [EmptyState(icon: LucideIcons.messagesSquare, title: tr('Тему не знайдено'), text: '$error')]);
    }
    final topic = mapOf(d['topic']);
    final page = mapOf(d['replies']);
    final can = d['can_reply'] == true;
    return ScreenScroll(belowHeader: true, onRefresh: _load, children: [
      PageTitle(
        text(topic['title']) ?? '',
        trailing: topic['can_moderate'] == true || topic['can_delete'] == true ? RoundIcon(icon: LucideIcons.ellipsisVertical, tooltip: tr('Дії з темою'), onTap: () => _menu(topic)) : null,
      ),
      Glass(padding: const EdgeInsets.all(14), child: ForumEntry(entry: topic)),
      const SizedBox(height: 14),
      Text(intOf(page['total']) > 0 ? tr('Відповідей: {n}', {'n': '${page['total']}'}) : tr('Відповідей ще немає — будьте першими.'), style: body(13, color: muted)),
      const SizedBox(height: 8),
      for (final reply in replies)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          child: ForumEntry(entry: reply, onReply: can ? () => setState(() => parent = reply) : null, onDelete: reply['can_delete'] == true ? () => _removeReply(reply) : null),
        ),
      if (intOf(page['page']) < intOf(page['last'])) GhostButton(label: tr('Показати ще'), onPressed: () => _load(intOf(page['page']) + 1)),
      const SizedBox(height: 12),
      if (!can)
        QuietEmpty(icon: LucideIcons.lock, text: tr('Тему закрито — нові відповіді не приймаються.'))
      else ...[
        if (parent case final to?)
          Row(children: [
            Icon(LucideIcons.cornerDownRight, size: 16, color: muted),
            const SizedBox(width: 6),
            Expanded(child: Text('${text(mapOf(to['user'])['name']) ?? ''}: ${text(to['body']) ?? ''}', style: body(13, color: soft), maxLines: 1, overflow: TextOverflow.ellipsis)),
            IconButton(tooltip: tr('Не відповідати на це'), icon: const Icon(LucideIcons.x, size: 18), onPressed: () => setState(() => parent = null)),
          ]),
        GcField(controller: input, label: tr('Ваша відповідь'), minLines: 2, maxLines: 6),
        const SizedBox(height: 8),
        PrimaryButton(label: tr('Надіслати відповідь'), icon: LucideIcons.send, busy: busy, onPressed: _send),
      ],
    ]);
  }
}

/// Запис теми або відповідь: автор, час, цитата, текст і дії.
class ForumEntry extends StatelessWidget {
  const ForumEntry({required this.entry, this.onReply, this.onDelete, super.key});
  final Map<String, dynamic> entry;
  final VoidCallback? onReply;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final user = mapOf(entry['user']);
    final name = text(user['name']) ?? tr('Видалений акаунт');
    final parent = entry['parent'] is Map ? mapOf(entry['parent']) : null;
    Widget action(String label, VoidCallback onTap, {Color? color}) => TextButton(
          style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 8), minimumSize: const Size(48, 44)),
          onPressed: onTap,
          child: Text(label, style: body(13, color: color ?? muted)),
        );
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Avatar(url: text(user['avatar_url']), name: name, size: 34),
      const SizedBox(width: 10),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text(name, style: body(14.5, weight: FontWeight.w700)),
            Text(ago(entry['created_at']), style: body(12.5, color: muted)),
          ]),
          if (parent != null)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(top: 6),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(10)),
              child: Text('${text(parent['author']) ?? ''}: ${text(parent['body']) ?? ''}', style: body(12.5, color: soft), maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
          if (text(entry['body']) case final String value) Padding(padding: const EdgeInsets.only(top: 5), child: SelectableText(value, style: body(14.5).copyWith(height: 1.45))),
          if (onReply != null || onDelete != null)
            Transform.translate(
              offset: const Offset(-8, 0),
              child: Wrap(spacing: 6, children: [
                if (onReply != null) action(tr('Відповісти'), onReply!),
                if (onDelete != null) action(tr('Видалити'), onDelete!, color: dangerSoft),
              ]),
            ),
        ]),
      ),
    ]);
  }
}

