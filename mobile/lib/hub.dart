import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'shell.dart' show appPathFor;
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Хаб: ліворуч рейка просторів (сім’ї, клани, гільдії, спільноти), праворуч — їхні кімнати
/// або особисті повідомлення. Кімната відкривається звичайним чатом.
class HubScreen extends StatefulWidget {
  const HubScreen({super.key, this.space});

  /// `family-3`, `clan-7`, `guild-2`, `community-5`; null — особисті повідомлення.
  final String? space;

  @override
  State<HubScreen> createState() => _HubScreenState();
}

class _HubScreenState extends State<HubScreen> {
  late String? space = widget.space;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(
      load: () => api.get(Api.site('/hub/data')),
      builder: (data, reload) {
        final rail = maps(data['rail']);
        // Шапка застосунку прозора й плаває зверху: рейка й списки стартують під нею,
        // а прокручуються під скляні кнопки (як решта екранів).
        return MediaQuery.removePadding(
          context: context,
          removeTop: true,
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _Rail(rail: rail, active: space, onPick: (key) => setState(() => space = key)),
            Expanded(
              child: space == null
                  ? _Direct(conversations: maps(data['conversations']), onRefresh: reload)
                  : _Space(key: ValueKey(space), space: space!),
            ),
          ]),
        );
      },
    );
  }
}

class _Rail extends StatelessWidget {
  const _Rail({required this.rail, required this.active, required this.onPick});

  final List<Map<String, dynamic>> rail;
  final String? active;
  final ValueChanged<String?> onPick;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 68,
      decoration: BoxDecoration(border: Border(right: BorderSide(color: Colors.white.withValues(alpha: 0.06)))),
      child: ListView(padding: EdgeInsets.only(top: siteHeaderInset(context), bottom: ShellChrome.bottomOf(context) + 10), children: [
        _RailButton(
          active: active == null,
          tooltip: tr('Особисті повідомлення'),
          onTap: () => onPick(null),
          child: const Icon(LucideIcons.messageCircle, color: Colors.white, size: 22),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
          child: Divider(height: 1, color: Colors.white.withValues(alpha: 0.1)),
        ),
        for (final s in rail)
          _RailButton(
            active: active == text(s['key']),
            unread: intOf(s['unread']),
            tooltip: text(s['name']) ?? '',
            onTap: () => onPick(text(s['key'])),
            child: Avatar(name: text(s['name']) ?? '?', url: text(s['avatar_url']), size: 46, square: true),
          ),
        _RailButton(
          active: false,
          tooltip: tr('Знайти спільноту'),
          onTap: () => context.push('/communities'),
          child: Icon(LucideIcons.compass, color: accent, size: 22),
        ),
      ]),
    );
  }
}

class _RailButton extends StatelessWidget {
  const _RailButton({required this.active, required this.tooltip, required this.onTap, required this.child, this.unread = 0});

  final bool active;
  final String tooltip;
  final VoidCallback onTap;
  final Widget child;
  final int unread;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(children: [
        AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          width: 4,
          height: active ? 34 : 0,
          decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.horizontal(right: Radius.circular(4))),
        ),
        const SizedBox(width: 7),
        Tooltip(
          message: tooltip,
          child: Semantics(
            button: true,
            selected: active,
            label: tooltip,
            child: GestureDetector(
              onTap: onTap,
              child: Stack(clipBehavior: Clip.none, children: [
                AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  width: 46,
                  height: 46,
                  alignment: Alignment.center,
                  clipBehavior: Clip.antiAlias,
                  decoration: BoxDecoration(
                    color: active ? accent : Colors.white.withValues(alpha: 0.06),
                    borderRadius: BorderRadius.circular(active ? 15 : 23),
                  ),
                  child: child,
                ),
                if (unread > 0)
                  Positioned(
                    right: -3,
                    bottom: -3,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                      decoration: BoxDecoration(color: const Color(0xFFF0734A), borderRadius: BorderRadius.circular(10)),
                      child: Text(unread > 99 ? '99+' : '$unread', style: body(10, color: Colors.white, weight: FontWeight.w700)),
                    ),
                  ),
              ]),
            ),
          ),
        ),
      ]),
    );
  }
}

class _Direct extends StatelessWidget {
  const _Direct({required this.conversations, required this.onRefresh});

  final List<Map<String, dynamic>> conversations;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(padding: EdgeInsets.fromLTRB(12, siteHeaderInset(context), 12, ShellChrome.bottomOf(context) + 16), children: [
        _Heading(tr('Особисті повідомлення')),
        if (conversations.isEmpty) QuietEmpty(icon: LucideIcons.messageCircle, text: tr('Ще немає бесід.')),
        for (final c in conversations)
          _Row(
            leading: Avatar(name: text(c['title']) ?? '?', url: text(c['avatar_url']), size: 38),
            title: text(c['title']) ?? '',
            subtitle: text(mapOf(c['last_message'])['body']) ?? text(mapOf(c['last_message'])['preview']),
            unread: intOf(c['unread']),
            onTap: () => context.push('/messages/${intOf(c['id'])}'),
          ),
      ]),
    );
  }
}

class _Space extends StatelessWidget {
  const _Space({super.key, required this.space});

  final String space;

  static const _icons = {'text': LucideIcons.hash, 'announcement': LucideIcons.megaphone, 'voice': LucideIcons.volume2};

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(
      load: () => api.get(Api.site('/hub/spaces/$space')),
      builder: (data, reload) {
        final tree = mapOf(data['space']);
        final href = text(tree['href']);
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: EdgeInsets.fromLTRB(12, siteHeaderInset(context), 12, ShellChrome.bottomOf(context) + 16), children: [
            GestureDetector(
              onTap: href == null ? null : () => context.push(appPathFor(href)),
              child: Row(children: [
                Expanded(child: Text(text(tree['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(17, color: ink, weight: FontWeight.w800))),
                Icon(LucideIcons.chevronRight, size: 18, color: muted),
              ]),
            ),
            const SizedBox(height: 10),
            for (final category in maps(tree['categories'])) ...[
              _Heading(text(category['name']) ?? ''),
              for (final room in maps(category['rooms']))
                _Row(
                  leading: Icon(_icons[text(room['type'])] ?? LucideIcons.hash, size: 18, color: muted),
                  title: text(room['name']) ?? '',
                  subtitle: text(room['type']) == 'voice'
                      ? (maps(room['people']).isEmpty ? null : maps(room['people']).map((p) => text(p['name']) ?? '').join(', '))
                      : text(room['topic']),
                  unread: intOf(room['unread']),
                  onTap: () {
                    final id = intOf(room['id']);
                    if (text(room['type']) == 'voice') {
                      // Голосова кімната — на сторінці простору, де вже є панель голосу.
                      final to = text(room['href']) ?? href;
                      if (to != null) context.push(appPathFor(to));
                    } else if (id > 0) {
                      context.push('/messages/$id');
                    }
                  },
                ),
              const SizedBox(height: 8),
            ],
          ]),
        );
      },
    );
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.label);

  final String label;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(6, 6, 6, 6),
        child: Text(label.toUpperCase(), style: body(11, color: muted, weight: FontWeight.w700)),
      );
}

class _Row extends StatelessWidget {
  const _Row({required this.leading, required this.title, required this.onTap, this.subtitle, this.unread = 0});

  final Widget leading;
  final String title;
  final String? subtitle;
  final int unread;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
        child: Row(children: [
          SizedBox(width: 38, child: Center(child: leading)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, color: ink, weight: unread > 0 ? FontWeight.w700 : FontWeight.w500)),
              if (subtitle != null && subtitle!.isNotEmpty)
                Text(subtitle!, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
            ]),
          ),
          if (unread > 0)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
              decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(10)),
              child: Text('$unread', style: body(11, color: Colors.white, weight: FontWeight.w700)),
            ),
        ]),
      ),
    );
  }
}
