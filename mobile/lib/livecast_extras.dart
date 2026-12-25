import 'core/safe_state.dart';
import 'ui/flat_glass.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'streamer_media.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';

/// LiveCast, група 8: цілі, «Ставка ефіру», гості, рейд, підсумок і розклад — як на сайті.

typedef StateCb = void Function(Map<String, dynamic> state);

Future<void> _run(BuildContext context, Future<Map<String, dynamic>> Function() call, StateCb onState) async {
  try {
    final data = await call();
    onState(data);
  } catch (e) {
    if (context.mounted) toast(context, e);
  }
}

String _pct(num value, num total) => total <= 0 ? '0' : '${(value / total * 100).round()}';

/// Смужки цілей ефіру.
class LiveGoalBars extends StatelessWidget {
  const LiveGoalBars({required this.goals, super.key});
  final List<Map<String, dynamic>> goals;

  @override
  Widget build(BuildContext context) {
    if (goals.isEmpty) return const SizedBox.shrink();
    return Column(
      children: [
        for (final g in goals)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Glass(
              radius: 14,
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(tr(text(g['label']) ?? ''), style: body(13, weight: FontWeight.w700)),
                      ),
                      Text(
                        '${intOf(g['value'])} / ${intOf(g['target'])}',
                        style: body(12, color: g['done'] == true ? const Color(0xFF34D399) : muted, weight: FontWeight.w700),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(99),
                    child: LinearProgressIndicator(
                      value: (intOf(g['value']) / (intOf(g['target']) == 0 ? 1 : intOf(g['target']))).clamp(0.0, 1.0),
                      minHeight: 6,
                      backgroundColor: soft,
                      color: g['done'] == true ? const Color(0xFF34D399) : accent,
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

/// Ведучий: шторка цілей + посилання на віджет для студії.
Future<void> editLiveGoals(BuildContext context, Api api, int id, Map<String, dynamic> state, StateCb onState) async {
  final kinds = mapOf(state['goal_kinds']).map((k, v) => MapEntry(k, text(v) ?? k));
  final rows = [
    for (final g in maps(state['goals'])) {'kind': text(g['kind']) ?? 'likes', 'target': intOf(g['target'])},
  ];
  final widget = '${Api.root}/embed/livecast/$id/goals';
  await showGcSheet<void>(
    context,
    form: true,
    title: tr('Цілі ефіру'),
    subtitle: tr('До 3 цілей — глядачі бачать прогрес, а віджет можна додати в студію.'),
    builder: (sheet) => StatefulBuilder(
      builder: (sheet, setSheet) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < rows.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                children: [
                  Expanded(
                    child: GlassDropdown<String>(
                      value: rows[i]['kind'] as String,
                      items: [for (final e in kinds.entries) DropdownMenuItem(value: e.key, child: Text(tr(e.value)))],
                      onChanged: (v) => setSheet(() => rows[i]['kind'] = v ?? 'likes'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  SizedBox(
                    width: 90,
                    child: GlassTextField(child: TextFormField(initialValue: '${rows[i]['target']}', keyboardType: TextInputType.number, onChanged: (v) => rows[i]['target'] = int.tryParse(v) ?? 1)),
                  ),
                  IconButton(icon: const Icon(LucideIcons.x, size: 18), tooltip: tr('Прибрати'), onPressed: () => setSheet(() => rows.removeAt(i))),
                ],
              ),
            ),
          if (rows.length < 3)
            GhostButton(
              label: tr('Додати ціль'),
              icon: LucideIcons.plus,
              onPressed: () => setSheet(() => rows.add({'kind': kinds.keys.firstWhere((k) => !rows.any((r) => r['kind'] == k), orElse: () => 'likes'), 'target': 50})),
            ),
          const SizedBox(height: 8),
          PrimaryButton(
            label: tr('Зберегти'),
            onPressed: () async {
              await _run(sheet, () => api.put(Api.site('/livecast/$id/goals'), {'goals': rows}), onState);
              if (sheet.mounted) Navigator.of(sheet).pop();
            },
          ),
          const SizedBox(height: 8),
          GhostButton(
            label: tr('Віджет для студії'),
            icon: LucideIcons.copy,
            onPressed: () {
              Clipboard.setData(ClipboardData(text: widget));
              toast(sheet, tr('Посилання на віджет скопійовано'));
            },
          ),
        ],
      ),
    ),
  );
}

/// «Ставка ефіру»: голосування глядачів.
class LivePollBox extends StatelessWidget {
  const LivePollBox({required this.api, required this.id, required this.poll, required this.isHost, required this.onState, super.key});
  final Api api;
  final int id;
  final Map<String, dynamic> poll;
  final bool isHost;
  final StateCb onState;

  @override
  Widget build(BuildContext context) {
    final open = poll['open'] == true;
    final total = intOf(poll['total']);
    final mine = poll['mine'];
    final options = maps(poll['options']);
    return Glass(
      radius: 16,
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(LucideIcons.vote, size: 16, color: accent),
              const SizedBox(width: 8),
              Expanded(
                child: Text(text(poll['question']) ?? '', style: body(14, weight: FontWeight.w700)),
              ),
              Text(open ? tr('{n} голосів', {'n': '$total'}) : tr('Завершено'), style: body(12, color: muted)),
            ],
          ),
          const SizedBox(height: 8),
          for (var i = 0; i < options.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: open && mine == null && !isHost ? () => _run(context, () => api.post(Api.site('/livecast/$id/poll/vote'), {'option': i}), onState) : null,
                child: Container(
                  height: 38,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(
                    color: mine == i ? activeGlass : raised,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      if (!open && text(poll['winner']) == text(options[i]['label'])) ...[const Icon(LucideIcons.trophy, size: 14, color: Color(0xFF34D399)), const SizedBox(width: 6)],
                      Expanded(child: Text(text(options[i]['label']) ?? '', style: body(13))),
                      Text(
                        '${_pct(intOf(options[i]['votes']), total)}%',
                        style: body(12, color: muted, weight: FontWeight.w700),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          if (isHost && open) GhostButton(label: tr('Підбити підсумок зараз'), compact: true, onPressed: () => _run(context, () => api.delete(Api.site('/livecast/$id/poll')), onState)),
        ],
      ),
    );
  }
}

/// Ведучий: запустити «Ставку ефіру».
Future<void> openLivePoll(BuildContext context, Api api, int id, StateCb onState) async {
  final question = TextEditingController();
  final options = TextEditingController();
  await showGcSheet<void>(
    context,
    form: true,
    title: tr('«Ставка ефіру»'),
    subtitle: tr('Глядачі голосують 3 хвилини, переможець — у чаті.'),
    builder: (sheet) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        GlassTextField(child: TextField(
          controller: question,
          maxLength: 120,
          decoration: InputDecoration(hintText: tr('У що граю далі?')),
        )),
        GlassTextField(child: TextField(
          controller: options,
          decoration: InputDecoration(hintText: tr('Варіанти через кому: Dota 2, CS2, Minecraft')),
        )),
        const SizedBox(height: 12),
        PrimaryButton(
          label: tr('Запустити на 3 хв'),
          onPressed: () async {
            final list = options.text.split(RegExp(r'[\n,]')).map((o) => o.trim()).where((o) => o.isNotEmpty).take(5).toList();
            if (list.length < 2) {
              toast(sheet, tr('Потрібно 2–5 варіантів'));
              return;
            }
            await _run(sheet, () => api.post(Api.site('/livecast/$id/poll'), {'question': question.text, 'options': list, 'minutes': 3}), onState);
            if (sheet.mounted) Navigator.of(sheet).pop();
          },
        ),
      ],
    ),
  );
}

/// Гості в ефірі: глядач проситься, ведучий кличе (до 3 одночасно).
class LiveGuestsBox extends StatelessWidget {
  const LiveGuestsBox({required this.api, required this.id, required this.guests, required this.isHost, required this.onState, super.key});
  final Api api;
  final int id;
  final Map<String, dynamic> guests;
  final bool isHost;
  final StateCb onState;

  @override
  Widget build(BuildContext context) {
    final onAir = maps(guests['on_air']);
    final queue = maps(guests['queue']);
    final mine = text(guests['mine']);
    Widget person(Map<String, dynamic> g, Widget? action) {
      final u = mapOf(g['user']);
      return Padding(
        padding: const EdgeInsets.only(top: 6),
        child: Row(
          children: [
            Avatar(url: text(u['avatar_url']), name: text(u['name']) ?? '?', size: 30),
            const SizedBox(width: 8),
            Expanded(
              child: Text([text(u['name']), text(g['note'])].whereType<String>().join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13)),
            ),
            ?action,
          ],
        ),
      );
    }

    return Glass(
      radius: 16,
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(LucideIcons.mic, size: 16, color: accent),
              const SizedBox(width: 8),
              Text(tr('Гості в ефірі'), style: body(14, weight: FontWeight.w700)),
            ],
          ),
          for (final g in onAir)
            person(
              g,
              isHost
                  ? IconButton(
                      icon: const Icon(LucideIcons.x, size: 16),
                      tooltip: tr('Прибрати з ефіру'),
                      onPressed: () => _run(context, () => api.delete(Api.site('/livecast/$id/guests/${intOf(mapOf(g['user'])['id'])}')), onState),
                    )
                  : null,
            ),
          if (isHost) ...[
            if (queue.isEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(tr('Поки ніхто не проситься в ефір.'), style: body(12, color: muted)),
              ),
            for (final g in queue)
              person(
                g,
                GhostButton(
                  label: tr('Покликати'),
                  compact: true,
                  expand: false,
                  onPressed: () => _run(context, () => api.post(Api.site('/livecast/$id/guests/${intOf(mapOf(g['user'])['id'])}')), onState),
                ),
              ),
          ] else ...[
            const SizedBox(height: 8),
            if (mine == 'on_air')
              GhostButton(label: tr('Вийти з ефіру'), icon: LucideIcons.logOut, compact: true, onPressed: () => _run(context, () => api.delete(Api.site('/livecast/$id/guests')), onState))
            else if (mine == 'waiting')
              GhostButton(label: tr('Ви в черзі — скасувати'), compact: true, onPressed: () => _run(context, () => api.delete(Api.site('/livecast/$id/guests')), onState))
            else
              GhostButton(
                label: tr('Проситися в ефір'),
                icon: LucideIcons.userPlus,
                compact: true,
                onPressed: () => _run(context, () => api.post(Api.site('/livecast/$id/guests'), {'camera': false}), onState),
              ),
          ],
        ],
      ),
    );
  }
}

/// Ведучий: рейд — повести глядачів до іншого стримера.
Future<void> startLiveRaid(BuildContext context, Api api, int id) async {
  List<Map<String, dynamic>> targets;
  try {
    targets = maps((await api.get(Api.site('/livecast/$id/raid-targets')))['targets']);
  } catch (e) {
    if (context.mounted) toast(context, e);
    return;
  }
  if (!context.mounted) return;
  final target = await showGcSheet<int>(
    context,
    title: tr('Рейд'),
    subtitle: tr('Ваш ефір завершиться, глядачі побачать перехід, а стример — «вас рейдять».'),
    builder: (sheet) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (targets.isEmpty) Text(tr('Зараз більше ніхто не в ефірі.'), style: body(13, color: muted)),
        for (final t in targets)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Glass(
              radius: 14,
              padding: const EdgeInsets.all(10),
              onTap: () => Navigator.of(sheet).pop(intOf(t['id'])),
              child: Row(
                children: [
                  Avatar(url: text(mapOf(t['host'])['avatar_url']), name: text(mapOf(t['host'])['name']) ?? '?', size: 36),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          text(t['title']) ?? '',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: body(14, weight: FontWeight.w700),
                        ),
                        Text([text(mapOf(t['host'])['name']), if (t['friend'] == true) tr('друг')].whereType<String>().join(' · '), style: body(12, color: muted)),
                      ],
                    ),
                  ),
                  Icon(LucideIcons.rocket, size: 18, color: accent),
                ],
              ),
            ),
          ),
      ],
    ),
  );
  if (target == null || !context.mounted) return;
  try {
    await api.post(Api.site('/livecast/$id/raid'), {'target': target});
    if (context.mounted) context.pushReplacement('/livecast/$target');
  } catch (e) {
    if (context.mounted) toast(context, e);
  }
}

/// Глядачам завершеного ефіру: куди пішов рейд.
class LiveRaidBanner extends StatelessWidget {
  const LiveRaidBanner({required this.raid, super.key});
  final Map<String, dynamic> raid;

  @override
  Widget build(BuildContext context) => Glass(
    radius: 16,
    padding: const EdgeInsets.all(12),
    onTap: () => context.pushReplacement('/livecast/${intOf(raid['id'])}'),
    child: Row(
      children: [
        Icon(LucideIcons.rocket, size: 20, color: accent),
        const SizedBox(width: 10),
        Expanded(
          child: Text(tr('Рейд! Ефір продовжується у {name}', {'name': text(mapOf(raid['host'])['name']) ?? text(raid['title']) ?? ''}), style: body(13, weight: FontWeight.w700)),
        ),
        Text(
          tr('Перейти'),
          style: body(13, color: accent, weight: FontWeight.w700),
        ),
      ],
    ),
  );
}

/// Ведучому після ефіру: підсумок і «Поділитися в стрічці».
class LiveSummaryBox extends StatefulWidget {
  const LiveSummaryBox({required this.api, required this.id, super.key});
  final Api api;
  final int id;

  @override
  State<LiveSummaryBox> createState() => _LiveSummaryBoxState();
}

class _LiveSummaryBoxState extends SafeState<LiveSummaryBox> {
  Map<String, dynamic>? summary;
  String? posted;

  @override
  void initState() {
    super.initState();
    widget.api
        .get(Api.site('/livecast/${widget.id}/summary'))
        .then((r) {
          if (mounted) setState(() => summary = mapOf(r['summary']));
        })
        .catchError((_) {});
  }

  @override
  Widget build(BuildContext context) {
    final s = summary;
    if (s == null) return const SizedBox.shrink();
    final stats = <(String, int)>[
      (tr('хвилин'), intOf(s['duration_minutes'])),
      (tr('глядачів на піку'), intOf(s['peak_viewers'])),
      (tr('вподобань'), intOf(s['likes'])),
      (tr('повідомлень'), intOf(s['chat'])),
      (tr('подарунків'), intOf(s['gifts'])),
      (tr('нових підписників'), intOf(s['subscribers'])),
    ];
    final recording = mapOf(s['recording']);
    return Glass(
      radius: 18,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(tr('Підсумок ефіру'), style: display(18)),
          const SizedBox(height: 10),
          GridView.count(
            crossAxisCount: 3,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 1.5,
            children: [
              for (final (label, n) in stats)
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(color: soft, borderRadius: BorderRadius.circular(12)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text('$n', style: display(18)),
                      Text(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: body(11, color: muted),
                      ),
                    ],
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          LiveGoalBars(goals: maps(s['goals'])),
          if (s['highlights'] is List) ...[
            const SizedBox(height: 10),
            LiveHighlightsBox(api: widget.api, id: widget.id, initial: maps(s['highlights'])),
          ],
          if (text(s['cover']) != null) ...[
            const SizedBox(height: 10),
            ClipRRect(borderRadius: BorderRadius.circular(12), child: AspectRatio(aspectRatio: 16 / 9, child: NetImage(text(s['cover'])))),
          ],
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              CoverButton(api: widget.api, target: 'livecast', id: widget.id, onDone: (url) => setState(() => summary = {...s, 'cover': url})),
              if (AppScope.read(context).session.pluginOn('media_kit'))
                GhostButton(label: tr('Медіакит'), icon: LucideIcons.briefcaseBusiness, compact: true, expand: false, onPressed: () => context.push('/media-kit')),
            ],
          ), const SizedBox(height: 8),
          if (recording.isNotEmpty) GhostButton(label: tr('Запис ефіру'), icon: LucideIcons.film, compact: true, onPressed: () => context.push('/recordings/${intOf(recording['id'])}')),
          const SizedBox(height: 8),
          if (posted != null)
            GhostButton(label: tr('Опубліковано — відкрити'), icon: LucideIcons.check, compact: true, onPressed: () => context.push(posted!))
          else
            PrimaryButton(
              label: tr('Поділитися в стрічці'),
              icon: LucideIcons.share2,
              onPressed: () async {
                try {
                  final r = await widget.api.post(Api.site('/livecast/${widget.id}/summary/publish'));
                  if (mounted) setState(() => posted = text(mapOf(r['post'])['url']));
                } catch (e) {
                  if (context.mounted) toast(context, e);
                }
              },
            ),
        ],
      ),
    );
  }
}

/// Розклад ефірів: найближчі + запланувати свій (автоанонс за годину).
class LiveScheduleBox extends StatefulWidget {
  const LiveScheduleBox({required this.api, required this.upcoming, super.key});
  final Api api;
  final List<Map<String, dynamic>> upcoming;

  @override
  State<LiveScheduleBox> createState() => _LiveScheduleBoxState();
}

class _LiveScheduleBoxState extends SafeState<LiveScheduleBox> {
  List<Map<String, dynamic>> mine = [];

  @override
  void initState() {
    super.initState();
    widget.api
        .get(Api.site('/livecast/schedule'))
        .then((r) {
          if (mounted) setState(() => mine = maps(r['mine']));
        })
        .catchError((_) {});
  }

  String _when(String? iso) {
    final d = DateTime.tryParse(iso ?? '')?.toLocal();
    if (d == null) return '';
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(d.day)}.${two(d.month)} ${two(d.hour)}:${two(d.minute)}';
  }

  Future<void> _add() async {
    final title = TextEditingController();
    final now = DateTime.now();
    final date = await pickGlassDate(context: context, initialDate: now, firstDate: now, lastDate: now.add(const Duration(days: 60)));
    if (date == null || !mounted) return;
    final time = await pickGlassTime(context: context, initialTime: TimeOfDay.fromDateTime(now.add(const Duration(hours: 2))));
    if (time == null || !mounted) return;
    final at = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    final ok = await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Запланувати ефір'),
      subtitle: tr('За годину до старту — анонс у стрічці, друзям — сповіщення.'),
      builder: (sheet) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(_when(at.toIso8601String()), style: body(14, weight: FontWeight.w700)),
          const SizedBox(height: 8),
          GlassTextField(child: TextField(
            controller: title,
            maxLength: 80,
            decoration: InputDecoration(hintText: tr('Назва ефіру')),
          )),
          const SizedBox(height: 8),
          PrimaryButton(label: tr('Запланувати'), onPressed: () => Navigator.of(sheet).pop(true)),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      final r = await widget.api.post(Api.site('/livecast/schedule'), {'title': title.text, 'starts_at': at.toUtc().toIso8601String()});
      if (mounted) {
        setState(() => mine = maps(r['mine']));
        toast(context, tr('Заплановано — анонс вийде за годину до старту'));
      }
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _remove(int id) async {
    try {
      final r = await widget.api.delete(Api.site('/livecast/schedule/$id'));
      if (mounted) setState(() => mine = maps(r['mine']));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final others = widget.upcoming.where((u) => !mine.any((m) => intOf(m['id']) == intOf(u['id']))).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Розклад ефірів'), trailing: tr('Запланувати'), onTrailing: _add),
        for (final s in [...mine, ...others])
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Glass(
              radius: 14,
              padding: const EdgeInsets.all(10),
              child: Row(
                children: [
                  Avatar(url: text(mapOf(s['host'])['avatar_url']), name: text(mapOf(s['host'])['name']) ?? '?', size: 34),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          text(s['title']) ?? '',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: body(14, weight: FontWeight.w700),
                        ),
                        Text(
                          [text(mapOf(s['host'])['name']), _when(text(s['starts_at'])), if (s['announced'] == true) tr('анонсовано')].whereType<String>().join(' · '),
                          style: body(12, color: muted),
                        ),
                      ],
                    ),
                  ),
                  if (mine.any((m) => intOf(m['id']) == intOf(s['id']))) IconButton(icon: const Icon(LucideIcons.trash2, size: 18), tooltip: tr('Скасувати'), onPressed: () => _remove(intOf(s['id']))),
                ],
              ),
            ),
          ),
        if (mine.isEmpty && others.isEmpty) Text(tr('Заплануйте ефір — за годину до старту ми сповістимо друзів.'), style: body(12, color: muted)),
      ],
    );
  }
}

/// Група 8C: спільний ефір 2–4 стримерів. Ведучий кличе друзів, ставить когось у фокус чи сітку;
/// запрошений приймає й виходить у той самий ефір зі своєю камерою чи екраном.
class LiveCoStreamBox extends StatelessWidget {
  const LiveCoStreamBox({required this.api, required this.id, required this.costream, required this.isHost, required this.onState, required this.onJoined, required this.onLeft, super.key});
  final Api api;
  final int id;
  final Map<String, dynamic> costream;
  final bool isHost;
  final StateCb onState;
  /// Співведучий прийняв — перепідключитися з правом транслювати.
  final VoidCallback onJoined;
  final VoidCallback onLeft;

  Future<void> _invite(BuildContext context) async {
    List<Map<String, dynamic>> friends;
    try {
      friends = maps((await api.get(Api.site('/livecast/$id/costream/friends')))['friends']);
    } catch (e) {
      if (context.mounted) toast(context, e);
      return;
    }
    if (!context.mounted) return;
    final pick = await showGcSheet<int>(
      context,
      title: tr('Покликати в спільний ефір'),
      subtitle: tr('До 4 стримерів в одному ефірі: чат і подарунки — спільні.'),
      builder: (sheet) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (friends.isEmpty) Text(tr('Немає друзів, яких можна покликати.'), style: body(13, color: muted)),
          for (final f in friends)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Glass(
                radius: 14,
                padding: const EdgeInsets.all(10),
                onTap: () => Navigator.of(sheet).pop(intOf(f['id'])),
                child: Row(
                  children: [
                    Avatar(url: text(f['avatar_url']), name: text(f['name']) ?? '?', size: 36),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        [text(f['name']), if (f['streaming'] == true) tr('в ефірі')].whereType<String>().join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: body(14, weight: FontWeight.w600),
                      ),
                    ),
                    Icon(LucideIcons.userPlus, size: 18, color: accent),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
    if (pick == null || !context.mounted) return;
    await _run(context, () => api.post(Api.site('/livecast/$id/costream/invite/$pick')), onState);
  }

  @override
  Widget build(BuildContext context) {
    final members = maps(costream['members']);
    final mine = text(costream['mine']);
    final layout = text(costream['layout']) ?? 'grid';
    final focus = intOf(costream['focus']);
    final max = intOf(costream['max']);
    return Glass(
      radius: 16,
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(LucideIcons.handshake, size: 16, color: accent),
              const SizedBox(width: 8),
              Expanded(child: Text(tr('Спільний ефір · {n}/{max}', {'n': '${intOf(costream['live'])}', 'max': '$max'}), style: body(14, weight: FontWeight.w700))),
              if (isHost)
                TextButton(
                  onPressed: () => _run(context, () => api.patch(Api.site('/livecast/$id/costream/layout'), {'layout': 'grid'}), onState),
                  child: Text(tr('Сітка'), style: body(12, color: layout == 'grid' ? accent : muted, weight: FontWeight.w600)),
                ),
            ],
          ),
          for (final m in members)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Row(
                children: [
                  Avatar(url: text(mapOf(m['user'])['avatar_url']), name: text(mapOf(m['user'])['name']) ?? '?', size: 30),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      [text(mapOf(m['user'])['name']), if (m['host'] == true) tr('ведучий'), if (text(m['status']) == 'invited') tr('чекаємо')].whereType<String>().join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: body(13, color: text(m['status']) == 'live' ? null : muted),
                    ),
                  ),
                  if (isHost && text(m['status']) == 'live')
                    TextButton(
                      onPressed: () => _run(context, () => api.patch(Api.site('/livecast/$id/costream/layout'), {'layout': 'focus', 'focus': intOf(mapOf(m['user'])['id'])}), onState),
                      child: Text(tr('У фокус'), style: body(12, color: layout == 'focus' && focus == intOf(mapOf(m['user'])['id']) ? accent : muted, weight: FontWeight.w600)),
                    ),
                  if (isHost && m['host'] != true)
                    IconButton(
                      icon: const Icon(LucideIcons.x, size: 16),
                      tooltip: tr('Прибрати зі спільного ефіру'),
                      onPressed: () => _run(context, () => api.delete(Api.site('/livecast/$id/costream/${intOf(mapOf(m['user'])['id'])}')), onState),
                    ),
                ],
              ),
            ),
          const SizedBox(height: 8),
          if (isHost && members.length < max)
            GhostButton(label: tr('Покликати друга в ефір'), icon: LucideIcons.userPlus, compact: true, onPressed: () => _invite(context))
          else if (mine == 'invited')
            Row(
              children: [
                Expanded(
                  child: PrimaryButton(
                    label: tr('Приєднатися до ефіру'),
                    icon: LucideIcons.radio,
                    onPressed: () async {
                      await _run(context, () => api.post(Api.site('/livecast/$id/costream/accept')), onState);
                      onJoined();
                    },
                  ),
                ),
                const SizedBox(width: 8),
                GhostButton(label: tr('Відхилити'), compact: true, expand: false, onPressed: () => _run(context, () => api.delete(Api.site('/livecast/$id/costream')), onState)),
              ],
            )
          else if (mine == 'live')
            GhostButton(
              label: tr('Вийти зі спільного ефіру'),
              icon: LucideIcons.logOut,
              compact: true,
              onPressed: () async {
                await _run(context, () => api.delete(Api.site('/livecast/$id/costream')), onState);
                onLeft();
              },
            ),
        ],
      ),
    );
  }
}

/// Де ще йде ефір (рестрім із ПК-студії).
class LiveRestreamBadges extends StatelessWidget {
  const LiveRestreamBadges({required this.items, super.key});
  final List<Map<String, dynamic>> items;

  @override
  Widget build(BuildContext context) => Wrap(
        spacing: 6,
        runSpacing: 6,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(tr('Також на'), style: body(12, color: muted)),
          for (final r in items)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(8)),
              child: Text(text(r['name']) ?? '', style: body(12, weight: FontWeight.w700)),
            ),
        ],
      );
}
