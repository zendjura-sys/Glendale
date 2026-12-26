import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'data_saver.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';
import 'ui/big_text.dart';

/// Хто бачить кліп: ключ сервера → підпис.
String clipVisibilityLabel(String key) => switch (key) {
      'friends' => tr('Лише друзі'),
      'me' => tr('Лише я'),
      _ => tr('Усі'),
    };

/// Вітрина улюблених кліпів у профілі: до 6 своїх кліпів у вибраному порядку.
/// Порожню бачить лише власник. Відео відкривається після натискання, саме нічого не вантажиться.
class ClipShowcasePanel extends StatelessWidget {
  const ClipShowcasePanel({required this.clips, required this.isSelf, required this.onSaved, super.key});
  final List<Map<String, dynamic>> clips;
  final bool isSelf;
  final Future<void> Function() onSaved;

  Future<void> _edit(BuildContext context) async {
    final api = AppScope.read(context).session.api;
    Map<String, dynamic>? data;
    if (!await attempt(context, () async => data = mapOf(await api.get(Api.site('/profile/clips')))) || !context.mounted) return;
    final saved = await showGcSheet<bool>(
      context,
      title: tr('Вітрина кліпів'),
      subtitle: tr('До {n} кліпів. Перетягніть або посуньте кнопками. Кліп побачать лише ті, кому він відкритий.', {'n': intOf(data!['max'])}),
      builder: (sheet) => ClipShowcaseEditor(
        data: data!,
        onSave: (ids) async {
          if (await attempt(sheet, () => api.put(Api.site('/profile/clips'), {'ids': ids}), success: tr('Вітрину збережено.')) && sheet.mounted) Navigator.pop(sheet, true);
        },
      ),
    );
    if (saved == true) await onSaved();
  }

  @override
  Widget build(BuildContext context) {
    if (clips.isEmpty && !isSelf) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Glass(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Улюблені кліпи'), icon: LucideIcons.clapperboard, trailing: isSelf ? (clips.isEmpty ? tr('Вибрати') : tr('Змінити')) : null, onTrailing: isSelf ? () => _edit(context) : null),
          const SizedBox(height: 10),
          if (clips.isEmpty)
            Text(tr('Закріпіть до 6 своїх кліпів, щоб їх бачили першими. Порожню вітрину видно лише вам.'), style: body(13, color: muted))
          else
            SizedBox(
              height: grow(context, 172, 36),
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: clips.length,
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (_, i) => ClipTile(clip: clips[i]),
              ),
            ),
        ]),
      ),
    );
  }
}

class ClipTile extends StatelessWidget {
  const ClipTile({required this.clip, this.onOpen, super.key});
  final Map<String, dynamic> clip;
  final void Function(String url)? onOpen;

  @override
  Widget build(BuildContext context) {
    final url = absolute(clip['url']);
    final title = text(clip['title']) ?? '';
    // В економії трафіку обкладинка не вантажиться: лишаються знак і назва.
    final saver = DataSaver.on(context.getInheritedWidgetOfExactType<AppScope>()?.session.me?['prefs']);
    final cover = saver ? null : text(clip['thumbnail']);
    final visibility = text(clip['visibility']);
    final note = [if (visibility != null && visibility != 'all') clipVisibilityLabel(visibility), text(mapOf(clip['game'])['name']) ?? text(clip['provider_label']) ?? ''].join(' · ');
    return Semantics(
      button: true,
      label: tr('Дивитися «{title}»', {'title': title}),
      child: GestureDetector(
        onTap: url == null ? null : () => onOpen != null ? onOpen!(url) : launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
        child: SizedBox(
          width: 208,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SizedBox(
                height: 117,
                width: 208,
                child: Stack(fit: StackFit.expand, children: [
                  cover != null ? NetImage(cover) : ColoredBox(color: raised),
                  const Center(
                    child: DecoratedBox(
                      decoration: BoxDecoration(color: Colors.black54, shape: BoxShape.circle),
                      child: Padding(padding: EdgeInsets.all(12), child: Icon(LucideIcons.play, color: Colors.white, size: 20)),
                    ),
                  ),
                ]),
              ),
            ),
            const SizedBox(height: 8),
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
            Text(note, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
          ]),
        ),
      ),
    );
  }
}

/// Вибір і порядок: перетягування за ручку або кнопки вище й нижче.
class ClipShowcaseEditor extends StatefulWidget {
  const ClipShowcaseEditor({required this.data, required this.onSave, super.key});
  final Map<String, dynamic> data;
  final Future<void> Function(List<int> ids) onSave;

  @override
  State<ClipShowcaseEditor> createState() => _ClipShowcaseEditorState();
}

class _ClipShowcaseEditorState extends SafeState<ClipShowcaseEditor> {
  late final Map<int, Map<String, dynamic>> clips = {for (final c in maps(widget.data['clips'])) intOf(c['id']): c};
  late final List<int> ids = [
    for (final id in (widget.data['pinned'] as List? ?? const []))
      if (clips.containsKey(intOf(id))) intOf(id),
  ];
  late final int max = intOf(widget.data['max'], 6);
  bool busy = false;

  String _title(int id) => text(clips[id]?['title']) ?? '';
  void _move(int from, int to) => setState(() => ids.insert(to, ids.removeAt(from)));

  Future<void> _save() async {
    setState(() => busy = true);
    await widget.onSave(List.of(ids));
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final rest = [for (final id in clips.keys) if (!ids.contains(id)) id];
    final full = ids.length >= max;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (ids.isNotEmpty)
        ReorderableListView(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          buildDefaultDragHandles: false,
          onReorderItem: _move,
          children: [
            for (final (i, id) in ids.indexed)
              Row(key: ValueKey(id), children: [
                ReorderableDragStartListener(index: i, child: SizedBox(width: 36, height: 48, child: Icon(LucideIcons.gripVertical, size: 18, color: muted))),
                Expanded(child: Text(_title(id), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14.5))),
                IconButton(tooltip: tr('Вище: {title}', {'title': _title(id)}), onPressed: i == 0 ? null : () => _move(i, i - 1), icon: const Icon(LucideIcons.arrowUp, size: 18)),
                IconButton(tooltip: tr('Нижче: {title}', {'title': _title(id)}), onPressed: i == ids.length - 1 ? null : () => _move(i, i + 1), icon: const Icon(LucideIcons.arrowDown, size: 18)),
                IconButton(tooltip: tr('Прибрати: {title}', {'title': _title(id)}), onPressed: () => setState(() => ids.remove(id)), icon: const Icon(LucideIcons.x, size: 18)),
              ]),
          ],
        ),
      if (rest.isNotEmpty) ...[
        const SizedBox(height: 10),
        Text(full ? tr('Вітрина повна. Приберіть кліп, щоб додати інший') : tr('Ваші кліпи'), style: body(14, weight: FontWeight.w700)),
        for (final id in rest)
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: full ? null : () => setState(() => ids.add(id)),
            child: SizedBox(
              height: 48,
              child: Row(children: [
                Icon(LucideIcons.plus, size: 18, color: full ? faint : primary),
                const SizedBox(width: 12),
                Expanded(child: Text(_title(id), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, color: full ? muted : null))),
              ]),
            ),
          ),
      ] else if (ids.isEmpty)
        Text(tr('У вас ще немає кліпів. Додайте перший у розділі «Моменти».'), style: body(13.5, color: muted)),
      const SizedBox(height: 14),
      PrimaryButton(label: tr('Зберегти'), icon: LucideIcons.check, busy: busy, onPressed: _save),
    ]);
  }
}

/// «Хто бачить» під власним кліпом у «Моментах».
class ClipVisibilityPicker extends StatefulWidget {
  const ClipVisibilityPicker({required this.api, required this.moment, super.key});
  final Api api;
  final Map<String, dynamic> moment;

  @override
  State<ClipVisibilityPicker> createState() => _ClipVisibilityPickerState();
}

class _ClipVisibilityPickerState extends SafeState<ClipVisibilityPicker> {
  Future<void> _set(String? next) async {
    final before = widget.moment['visibility'];
    if (next == null || next == before) return;
    setState(() => widget.moment['visibility'] = next);
    final ok = await attempt(context, () => widget.api.patch(Api.site('/moments/${widget.moment['id']}/visibility'), {'visibility': next}));
    if (!ok && mounted) setState(() => widget.moment['visibility'] = before);
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
        child: Row(children: [
          Expanded(child: Text(tr('Хто бачить'), style: body(13, color: muted))),
          GlassDropdown<String>(
            value: text(widget.moment['visibility']) ?? 'all', expand: false,
            items: [for (final key in const ['all', 'friends', 'me']) DropdownMenuItem(value: key, child: Text(clipVisibilityLabel(key)))],
            onChanged: _set,
          ),
        ]),
      );
}
