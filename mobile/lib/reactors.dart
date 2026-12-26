import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/glass_controls.dart';
import 'widgets.dart';

/// Реакції записів приходять ключами, реакції повідомлень — самими емодзі.
const _glyphs = {'like': '❤️', 'fire': '🔥', 'laugh': '😂', 'gg': '🎮', 'sad': '😢', 'love': '😍', 'wow': '😮', 'clap': '👏', 'skull': '💀', 'crown': '👑'};

String reactionGlyphOf(String key) => _glyphs[key] ?? key;

/// Хто поставив реакцію: друзі вгорі, по 50 людей. [path] — `/posts/…/reactions` чи `/messages/…/reactions`.
Future<void> showReactors(BuildContext context, String path) => showGcSheet<void>(
      context,
      form: true,
      title: tr('Хто поставив реакцію'),
      builder: (_) => _Reactors(path: path),
    );

class _Reactors extends StatefulWidget {
  const _Reactors({required this.path});
  final String path;

  @override
  State<_Reactors> createState() => _ReactorsState();
}

class _ReactorsState extends SafeState<_Reactors> {
  List<Map<String, dynamic>> groups = const [];
  List<Map<String, dynamic>> people = const [];
  String? only;
  int? next;
  bool busy = true;
  String? error;
  int asked = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load(1);
    });
  }

  Future<void> _load(int page) async {
    final mine = ++asked;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('${widget.path}?page=$page${only == null ? '' : '&reaction=${Uri.encodeQueryComponent(only!)}'}'));
      if (mine != asked) return;
      setState(() {
        if (only == null && page == 1) groups = maps(data['groups']);
        people = page == 1 ? maps(data['people']) : [...people, ...maps(data['people'])];
        next = data['next'] is num ? intOf(data['next']) : null;
        busy = false;
      });
    } catch (e) {
      if (mine != asked) return;
      setState(() {
        error = e is ApiException ? e.message : tr('Не вдалося завантажити.');
        busy = false;
      });
    }
  }

  void _choose(String? key) {
    only = key;
    people = const [];
    _load(1);
  }

  Widget _tab(String? key, int count) => GlassOption(
        selected: only == key,
        radius: 14,
        onTap: () => _choose(key),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
          child: Text('${key == null ? tr('Усі') : reactionGlyphOf(key)} $count', style: body(14, weight: FontWeight.w600)),
        ),
      );

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        if (groups.length > 1) ...[
          Wrap(spacing: 6, runSpacing: 6, children: [
            _tab(null, groups.fold(0, (sum, g) => sum + intOf(g['count']))),
            for (final g in groups) _tab('${g['key']}', intOf(g['count'])),
          ]),
          const SizedBox(height: 8),
        ],
        for (final person in people)
          UserTile(
            user: person,
            size: 38,
            subtitle: person['friend'] == true ? tr('Друг') : null,
            trailing: Text(reactionGlyphOf('${person['reaction']}'), style: const TextStyle(fontSize: 20)),
            onTap: () {
              final router = GoRouter.of(context);
              Navigator.pop(context);
              router.push('/u/${person['username']}');
            },
          ),
        if (busy) Padding(padding: const EdgeInsets.symmetric(vertical: 18), child: Text(tr('Завантажуємо…'), textAlign: TextAlign.center, style: body(14, color: soft))),
        if (error != null) Padding(padding: const EdgeInsets.symmetric(vertical: 18), child: Text(error!, textAlign: TextAlign.center, style: body(14, color: dangerSoft))),
        if (!busy && error == null && people.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 18), child: Text(tr('Реакцій ще немає.'), textAlign: TextAlign.center, style: body(14, color: soft))),
        if (!busy && next != null) GhostButton(label: tr('Показати ще'), onPressed: () => _load(next!)),
      ]);
}
