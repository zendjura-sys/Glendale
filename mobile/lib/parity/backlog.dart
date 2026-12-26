import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../i18n.dart';
import '../posts.dart';
import '../skeletons.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

// ───────────────────────── Беклог ігор ─────────────────────────

class BacklogScreen extends StatefulWidget {
  const BacklogScreen({this.username, super.key});
  final String? username;

  @override
  State<BacklogScreen> createState() => _BacklogScreenState();
}

class _BacklogScreenState extends SafeState<BacklogScreen> {
  String tab = 'playing';

  static Map<String, (String, IconData)> get _statuses => {
    'want': (tr('Хочу'), LucideIcons.bookmark),
    'playing': (tr('Граю'), LucideIcons.gamepad2),
    'done': (tr('Пройшов'), LucideIcons.trophy),
    'dropped': (tr('Кинув'), LucideIcons.circleX),
  };

  Future<void> _move(Api api, Map<String, dynamic> game, Future<void> Function() reload) async {
    final choice = await showGcSheet<String>(
      context,
      title: text(game['name']),
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          for (final e in _statuses.entries) SheetAction(icon: e.value.$2, label: e.value.$1, onTap: () => Navigator.pop(sheet, e.key)),
          SheetAction(icon: LucideIcons.trash2, label: tr('Прибрати з беклогу'), color: dangerSoft, onTap: () => Navigator.pop(sheet, '')),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    await attempt(context, () => api.put(Api.site('/games/${game['slug']}/backlog'), {'status': choice.isEmpty ? null : choice}));
    await reload();
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'backlog', like: SkeletonLike.listing,
      load: () => api.get(Api.site(widget.username == null ? '/games/backlog' : '/games/backlog/${widget.username}')),
      builder: (d, reload) {
        final board = mapOf(d['board']);
        final mine = d['mine'] == true;
        final items = maps(board[tab]);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(mine ? tr('Мій беклог') : tr('Беклог {name}', {'name': text(mapOf(d['owner'])['first_name']) ?? ''}), subtitle: tr('Хочу — граю — пройшов — кинув.')),
            Segmented(
              scroll: true,
              options: [for (final e in _statuses.entries) SegmentOption(e.key, e.value.$1, icon: e.value.$2, count: maps(board[e.key]).length)],
              selected: tab,
              onSelect: (v) => setState(() => tab = v),
            ),
            const SizedBox(height: 12),
            if (items.isEmpty) QuietEmpty(icon: _statuses[tab]!.$2, text: tr('Тут поки порожньо. Позначте гру на її сторінці.')),
            for (final item in items)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Glass(
                  onTap: () => context.push('/games/${mapOf(item['game'])['slug']}'),
                  child: Row(children: [
                    ClipRRect(borderRadius: BorderRadius.circular(10), child: SizedBox(width: 44, height: 58, child: NetImage(text(mapOf(item['game'])['cover'])))),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(text(mapOf(item['game'])['name']) ?? '', style: body(15, weight: FontWeight.w700)),
                        Text(text(mapOf(item['game'])['category_label']) ?? '', style: body(12.5, color: faint)),
                      ]),
                    ),
                    if (mine) IconButton(tooltip: tr('Змінити статус'), onPressed: () => _move(api, mapOf(item['game']), reload), icon: Icon(LucideIcons.ellipsis, color: muted)),
                  ]),
                ),
              ),
          ],
        );
      },
    );
  }
}
