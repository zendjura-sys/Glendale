import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../community_admin.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../state.dart';
import '../theme.dart';
import '../voice_room.dart';
import '../widgets.dart';
import 'community_pages.dart';

/// Канали за категоріями: спершу без категорії, далі в порядку сервера.
List<(String?, List<Map<String, dynamic>>)> communityChannelGroups(Map<String, dynamic> d) {
  final tree = mapOf(d['tree']);
  return [
    if (maps(tree['uncategorized']).isNotEmpty) (null, maps(tree['uncategorized'])),
    for (final c in maps(tree['categories'])) (text(c['name']), maps(c['channels'])),
  ];
}

IconData communityChannelIcon(Map<String, dynamic> ch) => switch (text(ch['type'])) {
      'voice' => LucideIcons.volume2,
      'announcement' => LucideIcons.megaphone,
      'forum' => LucideIcons.messagesSquare,
      _ => LucideIcons.hash,
    };

/// Текстовий канал — у звичайному чаті застосунку, голосовий — у голосовій кімнаті.
Future<void> openCommunityChannel(BuildContext context, Api api, String slug, Map<String, dynamic> channel) async {
  if (channel['type'] == 'voice' && channel['voice_room_id'] != null) {
    await VoiceCall.instance.join(api, {'id': channel['voice_room_id'], 'name': channel['name']}, label: text(channel['name']) ?? tr('Голосовий канал'), route: '/communities/$slug/channels');
    return;
  }
  if (channel['type'] == 'forum') {
    await context.push('/communities/$slug/channels/${channel['id']}');
    return;
  }
  try {
    final d = await api.get(Api.site('/c/$slug/channels/${channel['id']}'));
    final id = intOf(mapOf(d['active'])['id']);
    if (id > 0 && context.mounted) context.push('/messages/$id');
  } catch (e) {
    if (context.mounted) toast(context, e);
  }
}

/// Однакове дерево каналів у спільноті й на окремому екрані.
class ChannelCategory extends StatefulWidget {
  const ChannelCategory({required this.title, required this.channels, required this.onOpen, super.key});
  final String? title;
  final List<Map<String, dynamic>> channels;
  final ValueChanged<Map<String, dynamic>> onOpen;

  @override
  State<ChannelCategory> createState() => _ChannelCategoryState();
}

class _ChannelCategoryState extends SafeState<ChannelCategory> {
  bool expanded = true;

  @override
  Widget build(BuildContext context) {
    final title = widget.title;
    final unread = widget.channels.fold<int>(0, (total, ch) => total + intOf(ch['unread']));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (title != null)
        Semantics(
          button: true,
          expanded: expanded,
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => setState(() => expanded = !expanded),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 12),
              child: Row(children: [
                AnimatedRotation(turns: expanded ? .25 : 0, duration: const Duration(milliseconds: 180),
                  child: Icon(LucideIcons.chevronRight, color: soft, size: 17)),
                const SizedBox(width: 6),
                Expanded(child: Text(title, style: body(14, color: soft, weight: FontWeight.w700))),
                if (!expanded && unread > 0) _UnreadCount(unread)
                else Text('${widget.channels.length}', style: body(13, color: muted)),
              ]),
            ),
          ),
        ),
      AnimatedSize(
        duration: MediaQuery.disableAnimationsOf(context) ? sizeStill : const Duration(milliseconds: 190),
        alignment: Alignment.topCenter,
        child: Column(children: [
          if (expanded || title == null)
            for (final channel in widget.channels)
              _ChannelRow(channel: channel, onTap: () => widget.onOpen(channel)),
        ]),
      ),
    ]);
  }
}

class _UnreadCount extends StatelessWidget {
  const _UnreadCount(this.count);
  final int count;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
    decoration: BoxDecoration(color: const Color(0xffc62b57), borderRadius: BorderRadius.circular(12)),
    child: Text(count > 99 ? '99+' : '$count', style: body(12, color: Colors.white, weight: FontWeight.w700)),
  );
}

class _ChannelRow extends StatelessWidget {
  const _ChannelRow({required this.channel, required this.onTap});
  final Map<String, dynamic> channel;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final unread = intOf(channel['unread']);
    final inVoice = channel['voice'] is List ? maps(channel['voice']) : const <Map<String, dynamic>>[];
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        constraints: const BoxConstraints(minHeight: 48),
        alignment: Alignment.centerLeft,
        decoration: BoxDecoration(
          color: unread > 0 ? const Color(0xff7786ff).withValues(alpha: .18) : null,
          borderRadius: BorderRadius.circular(12),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(communityChannelIcon(channel), size: 18, color: unread > 0 ? null : muted),
            const SizedBox(width: 10),
            Expanded(child: Text(text(channel['name']) ?? '', style: body(14.5, color: unread > 0 ? null : soft, weight: unread > 0 ? FontWeight.w700 : FontWeight.w500), maxLines: 1, overflow: TextOverflow.ellipsis)),
            if (channel['is_private'] == true)
              Padding(padding: const EdgeInsets.only(right: 6), child: Icon(LucideIcons.lock, size: 14, color: soft)),
            if (unread > 0) _UnreadCount(unread),
          ]),
          if (text(channel['topic']) case final String topic)
            Padding(
              padding: const EdgeInsets.only(left: 28, top: 3),
              child: Text(topic, style: body(12, color: muted), maxLines: 2, overflow: TextOverflow.ellipsis),
            ),
          if (inVoice.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(left: 28, top: 6),
              child: Wrap(spacing: 8, runSpacing: 6, children: [
                for (final u in inVoice.take(6))
                  Row(mainAxisSize: MainAxisSize.min, children: [
                    Avatar(url: text(u['avatar_url']), name: text(u['name']) ?? '?', size: 20),
                    const SizedBox(width: 5),
                    Flexible(child: Text(text(u['first_name']) ?? text(u['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: soft))),
                  ]),
                if (inVoice.length > 6) Text('+${inVoice.length - 6}', style: body(12, color: muted)),
              ]),
            ),
        ]),
      ),
    );
  }
}

/// Канали спільноти (категорії → текстові, оголошення, голосові). Текстовий канал відкривається
/// у звичайному чаті застосунку, голосовий — у голосовій кімнаті.
class CommunityChannelsScreen extends StatelessWidget {
  const CommunityChannelsScreen({required this.slug, super.key});
  final String slug;

  static List<Map<String, dynamic>> _textChannels(List<(String?, List<Map<String, dynamic>>)> groups) => [
        for (final (_, channels) in groups)
          for (final c in channels)
            if (c['type'] == 'text' || c['type'] == 'announcement') c,
      ];

  Future<void> _open(BuildContext context, Api api, Map<String, dynamic> channel) => openCommunityChannel(context, api, slug, channel);

  Future<void> _create(BuildContext context, Api api, Future<void> Function() reload) async {
    final name = TextEditingController();
    String type = 'text';
    final forums = AppScope.read(context).session.pluginOn('community_forums');
    final saved = await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Новий канал'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcField(controller: name, label: tr('Назва каналу')),
            const SizedBox(height: 10),
            Segmented(
              options: [SegmentOption('text', tr('Текстовий')), SegmentOption('announcement', tr('Оголошення')), SegmentOption('voice', tr('Голосовий')), if (forums) SegmentOption('forum', tr('Форум'))],
              scroll: true,
              selected: type,
              onSelect: (v) => setSheet(() => type = v),
            ),
            const SizedBox(height: 12),
            PrimaryButton(
              label: tr('Створити'),
              icon: LucideIcons.check,
              onPressed: () async {
                final ok = await attempt(sheet, () => api.post(Api.site('/c/$slug/channels'), {'name': name.text.trim(), 'type': type, 'is_private': false}));
                if (ok && sheet.mounted) Navigator.pop(sheet, true);
              },
            ),
          ]),
      ),
    );
    name.dispose();
    if (saved == true) await reload();
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'community_channels', like: SkeletonLike.channels,
      // Без активного каналу — лише дерево (запит першого каналу сервер відповідає переходом).
      load: () => loadCommunityChannels(api, slug),
      builder: (d, reload) {
        final groups = communityChannelGroups(d);
        return ScreenScroll(
          belowHeader: true,
          onRefresh: reload,
          children: [
            PageTitle(tr('Канали'), subtitle: text(mapOf(d['community'])['name'])),
            if (d['can_manage'] == true)
              ...[Wrap(spacing: 8, runSpacing: 8, children: [
                GhostButton(label: tr('Новий канал'), icon: LucideIcons.plus, expand: false, compact: true, onPressed: () => _create(context, api, reload)),
                GhostButton(label: tr('Категорії'), icon: LucideIcons.folderTree, expand: false, compact: true, onPressed: () => editChannelCategories(context, api, slug, maps(mapOf(d['tree'])['categories']), reload)),
                if (AppScope.read(context).session.pluginOn('community_roles') && _textChannels(groups).isNotEmpty)
                  GhostButton(
                    label: tr('Вибір ролей'),
                    icon: LucideIcons.tags,
                    expand: false,
                    compact: true,
                    onPressed: () => showGcSheet<void>(context, title: tr('Вибір ролей реакцією'), builder: (_) => RolePickSheet(slug: slug, channels: _textChannels(groups))),
                  ),
              ]), const SizedBox(height: 12)],
            if (d['joined'] != true) EmptyState(icon: LucideIcons.lock, title: tr('Канали — для учасників'), text: tr('Вступіть у спільноту, щоб бачити канали.')),
            if (d['joined'] == true && groups.isEmpty)
              QuietEmpty(icon: LucideIcons.hash, text: tr('Каналів поки немає.')),
            if (d['joined'] == true)
              for (final (i, (title, channels)) in groups.indexed) ...[
                Glass(
                  padding: const EdgeInsets.all(6),
                  child: ChannelCategory(
                    key: ValueKey((slug, i, title)),
                    title: title,
                    channels: channels,
                    onOpen: (ch) => _open(context, api, ch),
                  ),
                ),
                const SizedBox(height: 10),
              ],
          ],
        );
      },
    );
  }
}
