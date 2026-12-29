import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Бінго вечора в чаті. Числа — як на сервері (`ChatBingo`).
const _confirm = 2;
const _min = 16;
const _max = 20;

List<int> _ids(Object? raw) => [for (final v in raw is List ? raw : const []) intOf(v)];

/// Знімок гри очима гравця [me].
class BingoGame {
  BingoGame(this.data, this.me);
  final Map<String, dynamic> data;
  final int? me;

  late final phrases = [for (final p in data['phrases'] is List ? data['phrases'] as List : const []) '$p'];
  late final players = mapOf(data['boards']).length;
  late final board = _ids(mapOf(data['boards'])['$me']);
  late final line = _ids(mapOf(data['lines'])['$me']);
  bool get done => data['done'] == true;
  bool get joined => board.isNotEmpty;

  List<int> marks(int phrase) => _ids(mapOf(data['marks'])['$phrase']);
  bool ready(int phrase) => marks(phrase).length >= _confirm;

  /// Чужа позначка, яку можна підтвердити, навіть коли цієї фрази немає на моєму полі.
  late final waiting = done
      ? const <int>[]
      : [
          for (var i = 0; i < phrases.length; i++)
            if (marks(i).isNotEmpty && !ready(i) && !marks(i).contains(me)) i,
        ];
}

/// Бульбашка: коротко, як іде гра. Поле відкривається окремо — 16 фраз у вузьку бульбашку не влізуть.
class BingoBubble extends StatelessWidget {
  const BingoBubble({required this.game, required this.color, required this.busy, required this.onOpen, super.key});
  final BingoGame game;
  final Color color;
  final bool busy;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: 220,
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Text(tr('Бінго вечора'), style: body(14, color: color, weight: FontWeight.w700)),
      const SizedBox(height: 4),
      Text(
        game.done
            ? '🏆 ${maps(game.data['winners']).map((w) => w['name']).join(', ')}'
            : tr('У грі: {n} · сталося: {m} з {k}', {'n': '${game.players}', 'm': '${[for (var i = 0; i < game.phrases.length; i++) if (game.ready(i)) i].length}', 'k': '${game.phrases.length}'}),
        style: body(12.5, color: color.withValues(alpha: 0.8)),
      ),
      if (game.joined || !game.done) ...[
        const SizedBox(height: 8),
        InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: busy ? null : onOpen,
          child: Container(
            constraints: const BoxConstraints(minHeight: 44),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
            child: Row(children: [
              Icon(LucideIcons.grid3x3, size: 18, color: color),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  !game.joined
                      ? tr('Взяти картку')
                      : game.waiting.isNotEmpty
                          ? tr('Поле · підтвердіть {n}', {'n': '${game.waiting.length}'})
                          : tr('Відкрити поле'),
                  style: body(13.5, color: color, weight: FontWeight.w600),
                ),
              ),
            ]),
          ),
        ),
      ],
    ]),
  );
}

/// Поле 4×4 і чужі позначки, що чекають підтвердження. [game] — живий: оновлюється, поки аркуш відкритий.
class BingoBoard extends StatelessWidget {
  const BingoBoard({required this.game, required this.onMark, super.key});
  final ValueNotifier<Map<String, dynamic>> game;
  final Future<void> Function(int phrase) onMark;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
    valueListenable: game,
    builder: (context, data, _) {
      final g = BingoGame(data, AppScope.of(context).session.myId);
      return SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(14, 0, 14, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text(
            g.done ? tr('Гру завершено.') : tr('Сталося — натисніть клітинку. Коли підтвердить ще хтось, вона зарахується. Чотири в ряд — перемога.'),
            style: body(13.5, color: muted),
          ),
          const SizedBox(height: 12),
          GridView.count(
            crossAxisCount: 4,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 6,
            crossAxisSpacing: 6,
            childAspectRatio: 0.86,
            children: [for (final (cell, phrase) in g.board.indexed) _cell(g, cell, phrase)],
          ),
          if (g.waiting.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text(tr('Чекають підтвердження'), style: body(14.5, weight: FontWeight.w700)),
            for (final i in g.waiting)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Row(children: [
                  Expanded(child: Text(g.phrases[i], style: body(14))),
                  const SizedBox(width: 10),
                  GhostButton(label: tr('Так, було'), compact: true, expand: false, onPressed: () => onMark(i)),
                ]),
              ),
          ],
        ]),
      );
    },
  );

  Widget _cell(BingoGame g, int cell, int phrase) {
    final ready = g.ready(phrase);
    final marks = g.marks(phrase);
    final mine = marks.contains(g.me);
    final win = g.line.contains(cell);
    return Semantics(
      button: true,
      selected: ready || mine,
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: g.done || ready ? null : () => onMark(phrase),
        child: Container(
          padding: const EdgeInsets.all(5),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: win ? primary : (ready ? fg.withValues(alpha: 0.28) : fg.withValues(alpha: mine ? 0.16 : 0.08)),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Flexible(
              child: Text(
                g.phrases[phrase],
                textAlign: TextAlign.center,
                maxLines: 5,
                overflow: TextOverflow.ellipsis,
                style: body(11, color: win ? Colors.white : fg, weight: ready ? FontWeight.w700 : FontWeight.w500).copyWith(height: 1.15),
              ),
            ),
            if (ready) Icon(LucideIcons.check, size: 13, color: win ? Colors.white : fg) else if (marks.isNotEmpty) Text(mine ? tr('чекає ще 1') : tr('сталося?'), style: body(10, color: fg, weight: FontWeight.w700)),
          ]),
        ),
      ),
    );
  }
}

/// Нова гра: готовий набір чи свої фрази. Повертає тіло запиту або null.
Future<Map<String, dynamic>?> pickBingo(BuildContext context) =>
    showGcSheet<Map<String, dynamic>>(context, title: tr('Бінго вечора'), builder: (sheet) => BingoSetup(onStart: (body) => Navigator.pop(sheet, body)));

class BingoSetup extends StatefulWidget {
  const BingoSetup({required this.onStart, super.key});
  final ValueChanged<Map<String, dynamic>> onStart;

  @override
  State<BingoSetup> createState() => _BingoSetupState();
}

class _BingoSetupState extends SafeState<BingoSetup> {
  final text = TextEditingController();
  String set = 'friends';

  List<String> get own => {
    for (final line in text.text.split('\n'))
      if (line.trim().isNotEmpty) line.trim().toLowerCase(): line.trim(),
  }.values.toList();

  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    padding: const EdgeInsets.fromLTRB(14, 0, 14, 20),
    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(tr('У кожного своє поле 4×4 з тих самих фраз. Хто перший збере лінію — отримає XP сезону.'), style: body(13.5, color: muted)),
      const SizedBox(height: 12),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final (key, label) in [('friends', tr('Друзі')), ('family', tr('Сім’я чи клан')), ('stream', tr('Ефір')), ('own', tr('Свої фрази'))])
          SelectPill(label: label, selected: set == key, onTap: () => setState(() => set = key)),
      ]),
      if (set == 'own') ...[
        const SizedBox(height: 12),
        GcField(controller: text, label: tr('Кожна фраза з нового рядка, до 40 символів'), maxLines: 7, onChanged: (_) => setState(() {})),
        const SizedBox(height: 6),
        Text(tr('Фраз: {n}. Треба від {min} до {max}.', {'n': '${own.length}', 'min': '$_min', 'max': '$_max'}), style: body(12.5, color: muted)),
      ],
      const SizedBox(height: 14),
      PrimaryButton(
        label: tr('Почати гру'),
        icon: LucideIcons.play,
        onPressed: set == 'own' && own.length < _min ? null : () => widget.onStart(set == 'own' ? {'phrases': own} : {'set': set}),
      ),
    ]),
  );
}
