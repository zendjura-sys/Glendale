import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// «Кошик» (T121): свої видалені записи й фото. Повернути — разом із коментарями, або прибрати назавжди.
class TrashScreen extends StatefulWidget {
  const TrashScreen({super.key});

  @override
  State<TrashScreen> createState() => _TrashScreenState();
}

class _TrashScreenState extends SafeState<TrashScreen> {
  static const _url = '/settings/trash';
  bool busy = false;

  Api get _api => AppScope.read(context).session.api;
  String _path(Map<String, dynamic> item) => Api.site('$_url/${item['kind']}/${item['id']}');

  Future<void> _run(Future<Map<String, dynamic>> Function() send, Future<void> Function() reload) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final d = await send();
      if (mounted) toast(context, tr(text(d['message']) ?? 'Готово'), kind: ToastKind.success);
      await reload();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> _forever(String title, String path, Future<void> Function() reload) async {
    final sure = await confirm(context, title,
        text: tr('Разом зникнуть коментарі й уподобання. Повернути вже не вийде.'), action: 'Видалити назавжди', danger: true);
    if (sure) await _run(() => _api.delete(path), reload);
  }

  @override
  Widget build(BuildContext context) => Remote(id: 'trash', like: SkeletonLike.table,
        load: () => _api.get(Api.site(_url)),
        builder: (d, reload) {
          final rows = maps(d['items']);
          return ScreenScroll(onRefresh: reload, belowHeader: true, children: [
            PageTitle(tr('Кошик'),
                subtitle: tr('Видалені вами записи й фото лежать тут {days} днів, а потім зникають назавжди. Бачите їх лише ви.', {'days': d['days'] ?? 30})),
            if (rows.isEmpty)
              QuietEmpty(icon: LucideIcons.trash2, text: tr('Кошик порожній. Видалите запис чи фото — і ще місяць зможете все повернути.'))
            else ...[
              for (final r in rows) Padding(padding: const EdgeInsets.only(bottom: 8), child: _row(r, reload)),
              const SizedBox(height: 4),
              DangerButton(
                label: tr('Очистити кошик'),
                icon: LucideIcons.trash2,
                expand: true,
                onPressed: busy ? null : () => _forever(tr('Очистити кошик?'), Api.site(_url), reload),
              ),
            ],
          ]);
        },
      );

  Widget _row(Map<String, dynamic> r, Future<void> Function() reload) {
    final photo = r['kind'] == 'photo';
    final comments = intOf(r['comments_count']);
    final left = intOf(r['days_left']);
    final facts = [
      ?text(r['place']),
      tr('видалено {time}', {'time': ago(r['deleted_at'])}),
      if (comments > 0) '$comments ${plural(comments, 'коментар', 'коментарі', 'коментарів')}',
    ];
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          if (text(r['image']) != null)
            NetImage(text(r['image']), width: 56, height: 56, radius: 14)
          else
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(14)),
              child: Icon(photo ? LucideIcons.image : LucideIcons.fileText, color: muted, size: 22),
            ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(r['title']) ?? (photo ? tr('Фото') : tr('Запис без тексту')),
                  maxLines: 2, overflow: TextOverflow.ellipsis, style: body(14.5, weight: FontWeight.w600)),
              const SizedBox(height: 2),
              Text(facts.join(' · '), style: body(12.5, color: muted)),
              Text(tr('Зникне через {time}', {'time': '$left ${plural(left, 'день', 'дні', 'днів')}'}), style: body(12.5, color: muted)),
            ]),
          ),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
            child: GhostButton(
              label: tr('Повернути'),
              icon: LucideIcons.rotateCcw,
              compact: true,
              onPressed: busy ? null : () => _run(() => _api.post(_path(r)), reload),
            ),
          ),
          IconButton(
            tooltip: tr('Видалити назавжди'),
            onPressed: busy ? null : () => _forever(tr('Видалити назавжди?'), _path(r), reload),
            icon: Icon(LucideIcons.trash2, size: 20, color: muted),
          ),
        ]),
      ]),
    );
  }
}
