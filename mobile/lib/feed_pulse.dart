import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'extras.dart' show QuestsInline;
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/big_text.dart';



String _days(int n) => plural(n, tr('день'), tr('дні'), tr('днів'));

String _left(String? until) {
  final end = DateTime.tryParse(until ?? '');
  if (end == null) return '';
  final minutes = end.difference(DateTime.now()).inMinutes.clamp(1, 100000);
  if (minutes < 60) return tr('ще {n} хв', {'n': minutes});
  final rest = minutes % 60;
  return rest > 0
      ? tr('ще {h} год {m} хв', {'h': minutes ~/ 60, 'm': rest})
      : tr('ще {h} год', {'h': minutes ~/ 60});
}

bool _alive(Map<String, dynamic> r) =>
    DateTime.tryParse(text(r['until']) ?? '')?.isAfter(DateTime.now()) ?? false;

/// Рядок картки «Сьогодні»: значок, назва, значення; за потреби — тонка смужка поступу.
class TodayRow extends StatelessWidget {
  const TodayRow({required this.icon, required this.label, this.value = '', this.progress, this.dot, this.onTap, this.trailing, super.key});
  final IconData icon;
  final String label;
  final String value;
  final double? progress;

  /// Крапка стану біля значення: зелена — наживо, помаранчева — чекає на вас.
  final Color? dot;
  final VoidCallback? onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final big = bigText(context);
    final row = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 44),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        child: Row(children: [
          Icon(icon, size: 18, color: soft),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
                if (big && value.isNotEmpty) Text(value, style: body(13.5, weight: FontWeight.w700)),
                if (progress case final progress?) ...[
                  const SizedBox(height: 6),
                  ExcludeSemantics(child: LinearProgressIndicator(value: progress.clamp(0.0, 1.0), minHeight: 3, color: ink, backgroundColor: raised, borderRadius: BorderRadius.circular(3))),
                ],
              ],
            ),
          ),
          const SizedBox(width: 12),
          if (dot case final dot?) ...[
            DecoratedBox(decoration: BoxDecoration(color: dot, shape: BoxShape.circle), child: const SizedBox.square(dimension: 7)),
            const SizedBox(width: 6),
          ],
          if (!big && value.isNotEmpty)
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .36),
              child: Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13.5, weight: FontWeight.w700)),
            ),
          if (onTap != null) ...[const SizedBox(width: 6), trailing ?? Icon(LucideIcons.chevronRight, size: 16, color: muted)],
        ]),
      ),
    );
    return onTap == null ? row : TapLabel(null, child: InkWell(onTap: onTap, child: row));
  }
}

/// Картка «Сьогодні»: серія, завдання дня (розгортаються тут же), рядки лобі ([rows]) і «Я готовий грати».
class FeedPulse extends StatefulWidget {
  const FeedPulse({this.rows = const [], super.key});
  final List<Widget> rows;

  @override
  State<FeedPulse> createState() => FeedPulseState();
}

class FeedPulseState extends SafeState<FeedPulse> {
  Map<String, dynamic>? ready;
  List<Map<String, dynamic>> quests = const [];
  String? panel;
  bool busy = false;
  String? game;
  int minutes = 60;
  final note = TextEditingController();

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => reload());
  }

  @override
  void dispose() {
    note.dispose();
    super.dispose();
  }

  Future<void> reload() async {
    final modules = AppScope.read(context).session.modules;
    await Future.wait([
      api
          .get(Api.site('/ready'))
          .then<void>((d) => ready = d)
          .catchError((_) => ready = null),
      if (modules == null || modules.contains('quests'))
        api
            .get(Api.site('/quests'))
            .then<void>((d) => quests = maps(d['quests']))
            .catchError((_) => quests = const []),
    ]);
    if (mounted) setState(() {});
  }

  Future<void> _send(bool start) async {
    setState(() => busy = true);
    try {
      final next = start
          ? await api.put(Api.site('/ready'), {
              'game': game,
              'minutes': minutes,
              'note': note.text,
            })
          : await api.delete(Api.site('/ready'));
      if (!mounted) return;
      setState(() {
        ready = mapOf(next);
        if (start) panel = null;
      });
      toast(
        context,
        start
            ? tr('Друзі бачать, що ви готові грати.')
            : tr('Готовність знято.'),
      );
    } catch (_) {
      if (mounted) toast(context, tr('Не вдалося оновити статус.'), kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _toggle(String key) => setState(() => panel = panel == key ? null : key);

  @override
  Widget build(BuildContext context) {
    final me = AppScope.of(context).session.me ?? const {};
    final streak = intOf(mapOf(me['streak'])['days']);
    final state = ready;
    final mine =
        state != null && state['mine'] is Map && _alive(mapOf(state['mine']))
        ? mapOf(state['mine'])
        : null;
    final friends = state == null
        ? <Map<String, dynamic>>[]
        : maps(state['friends']).where(_alive).toList();
    final showQuests =
        quests.isNotEmpty && !quests.every((q) => q['claimed'] == true);
    final done = quests.where((q) => q['done'] == true).length;
    if (streak < 1 && state == null && !showQuests && widget.rows.isEmpty) return const SizedBox.shrink();
    final still = MediaQuery.disableAnimationsOf(context);
    final motion = still ? Duration.zero : const Duration(milliseconds: 220);

    Widget reveal(bool open, Widget Function() child) => AnimatedSize(
      duration: still ? sizeStill : motion,
      curve: Curves.easeOutCubic,
      alignment: Alignment.topCenter,
      child: open ? Padding(padding: const EdgeInsets.fromLTRB(12, 6, 12, 6), child: child()) : const SizedBox(width: double.infinity),
    );

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Glass(
        padding: const EdgeInsets.fromLTRB(0, 12, 0, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 0, 14, 4),
              child: Row(children: [
                Expanded(child: Text(tr('Сьогодні'), style: display(16))),
                if (streak > 0) ...[
                  Icon(LucideIcons.flame, size: 16, color: ink),
                  const SizedBox(width: 5),
                  Text('$streak ${_days(streak)}', style: body(13.5, weight: FontWeight.w700)),
                ],
              ]),
            ),
            if (showQuests) ...[
              TodayRow(
                icon: LucideIcons.target,
                label: tr('Завдання дня'),
                value: '$done/${quests.length}',
                progress: done / quests.length,
                onTap: () => _toggle('quests'),
                trailing: AnimatedRotation(turns: panel == 'quests' ? .5 : 0, duration: motion, child: Icon(LucideIcons.chevronDown, size: 16, color: muted)),
              ),
              reveal(panel == 'quests', () => Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  QuestsInline(quests: quests, onChanged: reload),
                  TextButton(onPressed: () => context.push('/season'), child: Text(tr('Сезонний пропуск'))),
                ],
              )),
            ],
            ...widget.rows,
            // «Я готовий грати» — на всю ширину окремим рядком: текст повністю, без «…».
            if (state != null) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                child: TapLabel(null, child: Material(
                  color: raised,
                  borderRadius: BorderRadius.circular(999),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () => _toggle('ready'),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 46),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Icon(mine != null ? LucideIcons.circleDot : LucideIcons.gamepad2, size: 17, color: ink),
                          const SizedBox(width: 8),
                          Flexible(
                            child: FitText(
                              mine != null ? '${tr('Готові')} · ${_left(text(mine['until']))}' : tr('Я готовий грати'),
                              style: body(14, weight: FontWeight.w700),
                            ),
                          ),
                          if (mine == null && friends.isNotEmpty) ...[
                            const SizedBox(width: 10),
                            for (final f in friends.take(3))
                              Align(
                                widthFactor: .7,
                                child: Avatar(name: text(mapOf(f['user'])['name']) ?? '', url: absolute(mapOf(f['user'])['avatar_url']), size: 24),
                              ),
                          ],
                        ]),
                      ),
                    ),
                  ),
                )),
              ),
              reveal(panel == 'ready', () => _readyPanel(state, mine, friends)),
            ],
          ],
        ),
      ),
    );
  }

  Widget _chip(String label, bool active, VoidCallback onTap) =>
      GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
          decoration: BoxDecoration(
            color: active ? ink : raised,
            borderRadius: BorderRadius.circular(10),
          ),
          child: Text(
            label,
            style: body(
              12.5,
              color: active ? badgeForeground(ink) : soft,
              weight: FontWeight.w600,
            ),
          ),
        ),
      );

  Widget _readyPanel(
    Map<String, dynamic> state,
    Map<String, dynamic>? mine,
    List<Map<String, dynamic>> friends,
  ) {
    final games = maps(state['games']);
    final durations = (state['durations'] as List? ?? const [30, 60, 120])
        .map((d) => intOf(d))
        .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (mine != null)
          Container(
            padding: const EdgeInsets.fromLTRB(12, 6, 6, 6),
            decoration: BoxDecoration(
              color: raised,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              children: [
                Expanded(
                  child: FitText(mapOf(mine['game'])['name'] != null
                        ? tr('Готові грати в {game}', {
                            'game': mapOf(mine['game'])['name'],
                          })
                        : tr('Готові грати'), style: body(14, weight: FontWeight.w600)),
                ),
                TextButton.icon(
                  onPressed: busy ? null : () => _send(false),
                  icon: Icon(LucideIcons.power, size: 15, color: soft),
                  label: Text(tr('Зняти'), style: body(13, color: soft)),
                ),
              ],
            ),
          )
        else ...[
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              _chip(
                tr('Будь-яка гра'),
                game == null,
                () => setState(() => game = null),
              ),
              for (final g in games)
                _chip(
                  text(g['name']) ?? '',
                  game == text(g['slug']),
                  () => setState(() => game = text(g['slug'])),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final d in durations)
                _chip(
                  d < 60
                      ? tr('{n} хв', {'n': d})
                      : tr('{n} год', {'n': d ~/ 60}),
                  minutes == d,
                  () => setState(() => minutes = d),
                ),
            ],
          ),
          const SizedBox(height: 8),
          GcField(
            controller: note,
            label: tr('Примітка: «є мікро, граю спокійно»'),
            dense: true,
          ),
          const SizedBox(height: 8),
          PrimaryButton(
            label: tr('Почати'),
            icon: LucideIcons.gamepad2,
            busy: busy,
            onPressed: busy ? null : () => _send(true),
          ),
        ],
        const SizedBox(height: 10),
        if (friends.isEmpty)
          Text(
            tr('Зараз ніхто з друзів не позначив, що вільний. Будьте першим.'),
            style: body(12.5, color: muted),
          )
        else
          for (final f in friends)
            InkWell(
              onTap: () => context.push('/u/${mapOf(f['user'])['username']}'),
              borderRadius: BorderRadius.circular(12),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(
                  children: [
                    Avatar(
                      name: text(mapOf(f['user'])['name']) ?? '',
                      url: absolute(mapOf(f['user'])['avatar_url']),
                      size: 34,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          FitText('${text(mapOf(f['user'])['first_name']) ?? ''}${mapOf(f['game'])['name'] != null ? ' · ${mapOf(f['game'])['name']}' : ''}', style: body(14, weight: FontWeight.w600)),
                          Text(
                            _left(text(f['until'])),
                            style: body(12, color: muted),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
      ],
    );
  }
}
