import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// «Підпис на фото» (T112): кнопка поруч із завантаженням. Вибір один для сайту й застосунку — підписує сервер.
class PhotoSignButton extends StatefulWidget {
  const PhotoSignButton({required this.value, this.sample, super.key});
  final Map<String, dynamic> value;

  /// Фото для прикладу; без нього — світле й темне тло.
  final String? sample;

  @override
  State<PhotoSignButton> createState() => _PhotoSignButtonState();
}

class _PhotoSignButtonState extends SafeState<PhotoSignButton> {
  late Map<String, dynamic> now = {...widget.value};

  Future<void> _save(Map<String, dynamic> patch, StateSetter sheet) async {
    final before = now;
    void put(Map<String, dynamic> next) {
      now = next;
      sheet(() {});
      if (mounted) setState(() {});
    }

    put({...now, ...patch});
    final api = AppScope.read(context).session.api;
    if (!await attempt(context, () => api.put(Api.site('/photos/signature'), {'on': now['on'] == true, 'corner': now['corner'], 'bold': now['bold'] == true}))) put(before);
  }

  Future<void> _open() => showGcSheet<void>(
        context,
        title: tr('Підпис на фото'),
        subtitle: tr('Ставимо на нові фото в альбомах. Копію без підпису зможете завантажити лише ви.'),
        builder: (sheet) => StatefulBuilder(
          builder: (context, set) {
            final on = now['on'] == true;
            final bold = now['bold'] == true;
            final corner = text(now['corner']) ?? 'br';
            Widget choice(String label, bool selected, Map<String, dynamic> patch) =>
                ChoiceChip(label: Text(label), selected: selected, onSelected: on ? (_) => _save(patch, set) : null);
            return SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                MergeSemantics(
                  child: Row(children: [
                    Expanded(child: Text(tr('Додавати мій нік'), style: body(15, weight: FontWeight.w700))),
                    GcSwitch(value: on, onChanged: (v) => _save({'on': v}, set)),
                  ]),
                ),
                const SizedBox(height: 10),
                Semantics(
                  image: true,
                  label: tr('Приклад'),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(14),
                    child: AspectRatio(
                      aspectRatio: 16 / 9,
                      child: Stack(fit: StackFit.expand, children: [
                        if (widget.sample != null)
                          NetImage(widget.sample)
                        else
                          const Row(children: [Expanded(child: ColoredBox(color: Color(0xFFF1F3F7), child: SizedBox.expand())), Expanded(child: ColoredBox(color: Color(0xFF10131C), child: SizedBox.expand()))]),
                        if (on)
                          Align(
                            alignment: switch (corner) {
                              'tl' => Alignment.topLeft,
                              'tr' => Alignment.topRight,
                              'bl' => Alignment.bottomLeft,
                              _ => Alignment.bottomRight,
                            },
                            child: FractionallySizedBox(
                              widthFactor: 0.6,
                              child: Padding(
                                padding: const EdgeInsets.all(8),
                                child: Text(
                                  text(now['text']) ?? '',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  textScaler: TextScaler.noScaling,
                                  textAlign: corner.endsWith('l') ? TextAlign.left : TextAlign.right,
                                  style: TextStyle(
                                    color: Colors.white.withValues(alpha: bold ? 1 : 0.62),
                                    fontSize: bold ? 14 : 10,
                                    fontWeight: bold ? FontWeight.w700 : FontWeight.w500,
                                    shadows: const [Shadow(blurRadius: 2), Shadow(blurRadius: 2, offset: Offset(0, 1))],
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ]),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(spacing: 8, runSpacing: 6, children: [
                  choice(tr('Угорі ліворуч'), corner == 'tl', {'corner': 'tl'}),
                  choice(tr('Угорі праворуч'), corner == 'tr', {'corner': 'tr'}),
                  choice(tr('Унизу ліворуч'), corner == 'bl', {'corner': 'bl'}),
                  choice(tr('Унизу праворуч'), corner == 'br', {'corner': 'br'}),
                ]),
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 6, children: [
                  choice(tr('Непомітний'), !bold, {'bold': false}),
                  choice(tr('Виразний'), bold, {'bold': true}),
                ]),
                const SizedBox(height: 10),
                Text(tr('GIF і дуже малі картинки лишаються без підпису.'), style: body(12.5, color: muted)),
              ]),
            );
          },
        ),
      );

  @override
  Widget build(BuildContext context) => GhostButton(
        label: now['on'] == true ? tr('Підпис: {name}', {'name': text(now['text']) ?? ''}) : tr('Підпис на фото'),
        icon: LucideIcons.signature,
        onPressed: _open,
      );
}
