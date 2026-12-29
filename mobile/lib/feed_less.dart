import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Запис, який щойно прибрали: повернути або показувати менше такого (автор, гра, тема).
class HiddenPost extends StatefulWidget {
  const HiddenPost({required this.post, required this.onRestore, super.key});
  final Map<String, dynamic> post;
  final VoidCallback onRestore;

  /// Перші три хештеги, що не є іграми.
  static List<String> topicsOf(Map<String, dynamic> post) {
    final games = {for (final g in maps(post['games'])) '${g['tag']}'.toLowerCase()};
    final found = RegExp(r'#([\p{L}\p{N}][\p{L}\p{N}_-]{1,39})', unicode: true).allMatches(text(post['body']) ?? '').map((m) => m[1]!.toLowerCase());
    return found.toSet().where((t) => !games.contains(t)).take(3).toList();
  }

  @override
  State<HiddenPost> createState() => _HiddenPostState();
}

class _HiddenPostState extends SafeState<HiddenPost> {
  final done = <String>{};

  String get _path => Api.site('/posts/${widget.post['id']}/hide');

  Future<void> _less(String scope, String value, String label) async {
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => api.post(_path, {'scope': scope, 'value': value})) && mounted) setState(() => done.add(label));
  }

  Future<void> _restore() async {
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => api.delete(_path)) && mounted) widget.onRestore();
  }

  @override
  Widget build(BuildContext context) {
    final choices = [
      ('author', '', text(mapOf(widget.post['author'])['name']) ?? ''),
      for (final g in maps(widget.post['games']).take(2)) ('game', '${g['slug']}', '${g['name']}'),
      for (final t in HiddenPost.topicsOf(widget.post)) ('topic', t, '#$t'),
    ].where((c) => c.$3.isNotEmpty);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Glass(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(LucideIcons.eyeOff, size: 17, color: muted),
                const SizedBox(width: 8),
                Expanded(child: Text(tr('Запис прибрано зі стрічки'), style: body(13.5, color: muted))),
                TextButton(onPressed: _restore, child: Text(tr('Повернути'))),
              ],
            ),
            Text(tr('Показувати менше:'), style: body(12, color: muted)),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                for (final (scope, value, label) in choices)
                  ActionChip(label: Text(done.contains(label) ? '$label · ${tr('Готово')}' : label), onPressed: done.contains(label) ? null : () => _less(scope, value, label)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Налаштування: чого людина просила показувати менше. Порожньо — блока немає.
class FeedLessCard extends StatefulWidget {
  const FeedLessCard({super.key});

  @override
  State<FeedLessCard> createState() => _FeedLessCardState();
}

class _FeedLessCardState extends SafeState<FeedLessCard> {
  List<Map<String, dynamic>> items = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/feed/less'));
      if (mounted) setState(() => items = maps(data['less']));
    } catch (_) {
      // Старий сервер чи немає мережі — блок просто не показується.
    }
  }

  Future<void> _restore(Map<String, dynamic> item) async {
    final api = AppScope.read(context).session.api;
    Map<String, dynamic>? data;
    if (await attempt(context, () async => data = await api.delete(Api.site('/feed/less'), {'kind': item['kind'], 'value': item['value']})) && mounted) {
      setState(() => items = maps(data?['less']));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) return const SizedBox.shrink();
    return Glass(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(tr('Показую менше'), style: body(14.5, weight: FontWeight.w600)),
          const SizedBox(height: 2),
          Text(tr('Автори, теми й ігри, які ви прибрали зі стрічки. Натисніть, щоб повернути.'), style: body(12.5, color: muted)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final item in items) ActionChip(label: Text('${item['label']}'), avatar: const Icon(LucideIcons.x, size: 15), tooltip: tr('Повернути: {name}', {'name': '${item['label']}'}), onPressed: () => _restore(item)),
            ],
          ),
        ],
      ),
    );
  }
}
