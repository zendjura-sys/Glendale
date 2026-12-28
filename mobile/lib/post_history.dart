import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Історія правок запису: теперішній текст і попередні. Бачать автор і модератори.
Future<void> showPostHistory(BuildContext context, int postId) => showGcSheet<void>(
      context,
      form: true,
      title: tr('Історія правок'),
      subtitle: tr('Її бачать лише автор і модератори.'),
      builder: (_) => _History(postId: postId),
    );

class _History extends StatefulWidget {
  const _History({required this.postId});
  final int postId;

  @override
  State<_History> createState() => _HistoryState();
}

class _HistoryState extends SafeState<_History> {
  List<Map<String, dynamic>>? versions;
  String? error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  Future<void> _load() async {
    setState(() => error = null);
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/posts/${widget.postId}/history'));
      setState(() => versions = maps(data['versions']));
    } catch (e) {
      setState(() => error = e is ApiException ? e.message : tr('Не вдалося завантажити.'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = versions;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      if (error != null) ...[
        Text(error!, style: body(14, color: dangerSoft)),
        const SizedBox(height: 10),
        GhostButton(label: tr('Спробувати ще раз'), onPressed: _load),
      ] else if (list == null)
        Padding(padding: const EdgeInsets.symmetric(vertical: 18), child: Text(tr('Завантажуємо…'), textAlign: TextAlign.center, style: body(14, color: soft)))
      else ...[
        for (final (i, version) in list.indexed)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: DecoratedBox(
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text(i == 0 ? '${tr('Зараз')} · ${ago(version['at'])}' : ago(version['at']), style: body(12.5, color: muted)),
                  const SizedBox(height: 4),
                  Text(text(version['body']) ?? '', style: body(14.5, color: ink)),
                ]),
              ),
            ),
          ),
        if (list.length == 1) Text(tr('Попередні версії цього запису не збереглися.'), style: body(13, color: muted)),
      ],
    ]);
  }
}
