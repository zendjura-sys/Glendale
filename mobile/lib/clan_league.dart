import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'core/safe_state.dart';
import 'ui/flat_glass.dart';
import 'core/widgets/arctic_glass/arctic_glass_sheet.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'clans.dart' show ClanLogo;
import 'core/widgets/notched_card.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';

/// Ліга кланів: таблиця сезону за ELO (старт 1000, K = 32), матчі, заявка й виклики від імені свого клану.
/// Ті самі маршрути, що й на сайті (`/clans/league`, `/clans/{slug}/league/...`) — через міст /api/v1/site.

String leagueStatusLabel(String status) => switch (status) {
      'challenged' => tr('Виклик'),
      'accepted' => tr('Прийнято'),
      'declined' => tr('Відхилено'),
      'reported' => tr('Чекає підтвердження'),
      'confirmed' => tr('Зіграно'),
      'disputed' => tr('Спір'),
      'resolved' => tr('Вирішено модератором'),
      'cancelled' => tr('Скасовано'),
      _ => status,
    };

Color _statusDot(String status) => switch (status) {
      'challenged' => gold,
      'accepted' => primary,
      'reported' => const Color(0xFFA78BFA),
      'disputed' => danger,
      'confirmed' || 'resolved' => green,
      _ => faint,
    };

String _dates(Map<String, dynamic> season) => '${shortStamp(season['starts_at'])} — ${shortStamp(season['ends_at'])}';

String _phase(Map<String, dynamic> season) => season['status'] == 'finished'
    ? tr('Завершено')
    : season['is_live'] == true
        ? tr('Триває')
        : tr('Прийом заявок');

Widget _title(IconData icon, String value) => NotchTitle(value, icon: icon);

/// Екран «Ліга кланів».
class ClanLeagueScreen extends StatefulWidget {
  const ClanLeagueScreen({this.season, super.key});
  final int? season;

  @override
  State<ClanLeagueScreen> createState() => _ClanLeagueScreenState();
}

class _ClanLeagueScreenState extends SafeState<ClanLeagueScreen> with FirstLoad {
  Map<String, dynamic>? data;
  late int? season = widget.season;
  int? clanId;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final result = await AppScope.read(context).session.api.get(Api.site('/clans/league${season == null ? '' : '?season=$season'}'));
      if (mounted) setState(() => data = result);
    } catch (e) {
      if (mounted) loadFailed(e, first: data == null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return firstLoad(const ScreenSkeleton(id: 'clan_league', like: SkeletonLike.season), _load);
    final s = d['season'] is Map ? mapOf(d['season']) : null;
    final mine = maps(d['my_clans']);
    final active = mine.firstWhere((c) => intOf(c['id']) == clanId, orElse: () => mine.isEmpty ? <String, dynamic>{} : mine.first);
    final seasons = maps(d['seasons']);
    return ScreenScroll(
      onRefresh: _load,
      children: [
        HeroCard(
          badge: tr('Ліга кланів'),
          title: tr('Сезон'),
          accent: s == null ? tr('скоро') : (text(s['title']) ?? ''),
          text: s == null
              ? tr('Щойно адміністрація відкриє сезон, лідери й офіцери зможуть подати заявку клану.')
              : '${_dates(s)} · ${tr('Усі починають із рейтингу 1000. Результат зараховується, коли його підтвердить суперник.')}',
          children: [
            if (seasons.length > 1)
              ChipRow(
                options: [for (final x in seasons) ('${x['id']}', text(x['title']) ?? '')],
                selected: '${s?['id'] ?? ''}',
                onSelect: (v) {
                  setState(() => season = int.tryParse(v));
                  _load();
                },
              ),
          ],
        ),
        if (s != null) ...[
          const SizedBox(height: 12),
          NotchedCard(
            title: _title(LucideIcons.trophy, tr('Таблиця')),
            badge: NotchBadge(_phase(s), dot: s['is_live'] == true ? green : null),
            child: LeagueTable(rows: maps(d['table']), highlight: intOf(active['id'])),
          ),
          if (mine.length > 1) ...[
            const SizedBox(height: 12),
            ChipRow(
              options: [for (final c in mine) ('${c['id']}', '[${c['tag']}]')],
              selected: '${active['id']}',
              onSelect: (v) => setState(() => clanId = int.tryParse(v)),
            ),
          ],
          if (active['league'] is Map) ...[
            const SizedBox(height: 12),
            ClanLeaguePanel(clan: active, league: mapOf(active['league']), onChanged: _load, showTableLink: false),
          ] else if (mine.isEmpty) ...[
            const SizedBox(height: 12),
            NotchedCard(
              title: _title(LucideIcons.shield, tr('Ваш клан')),
              child: Text(tr('Заявку в лігу подає лідер або офіцер клану. Створіть клан чи вступіть до наявного.'), style: body(13.5, color: soft)),
            ),
          ],
          const SizedBox(height: 12),
          SectionLabel(tr('Матчі сезону')),
          if (maps(d['matches']).isEmpty) QuietEmpty(icon: LucideIcons.flag, text: tr('Матчів ще не було.')),
          for (final m in maps(d['matches']))
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: LeagueMatchCard(
                match: m,
                onChanged: _load,
                points: d['predictions'] is Map ? intOf(mapOf(d['predictions'])['points']) : null,
                prediction: d['predictions'] is Map ? mapOf(mapOf(mapOf(d['predictions'])['matches'])['${m['id']}']) : null,
              ),
            ),
          if (d['predictions'] is Map) ...[
            const SizedBox(height: 4),
            NotchedCard(
              title: _title(LucideIcons.target, tr('Найкращі прогнози сезону')),
              child: maps(mapOf(d['predictions'])['leaders']).isEmpty
                  ? Text(tr('Ще ніхто не вгадав жодного матчу. Зробіть прогноз на найближчий!'), style: body(13.5, color: soft))
                  : Column(children: [
                      for (final (i, r) in maps(mapOf(d['predictions'])['leaders']).indexed)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: Row(children: [
                            SizedBox(width: 22, child: Text('${i + 1}', style: body(13, color: muted))),
                            Expanded(child: Text(text(mapOf(r['user'])['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14))),
                            Text('${r['hits']}/${r['made']}', style: body(12, color: muted)),
                            const SizedBox(width: 10),
                            Text('${r['points']} XP', style: body(13.5, weight: FontWeight.w700, color: accent)),
                          ]),
                        ),
                    ]),
            ),
          ],
        ],
      ],
    );
  }
}

/// Таблиця сезону: місце, клан, рейтинг, В-Н-П. Без фіксованих висот — рядки за вмістом.
class LeagueTable extends StatelessWidget {
  const LeagueTable({required this.rows, this.highlight, super.key});
  final List<Map<String, dynamic>> rows;
  final int? highlight;

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) return Text(tr('У сезоні ще немає кланів — подайте заявку першими.'), style: body(13, color: muted));
    const medals = [gold, Color(0xFFCBD5E1), Color(0xFFFB923C)];
    return Column(children: [
      for (final r in rows)
        Builder(builder: (context) {
          final clan = mapOf(r['clan']);
          final place = intOf(r['place']);
          final mine = intOf(clan['id']) == highlight;
          return InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: () => context.push('/clans/${clan['slug']}'),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
              decoration: BoxDecoration(color: mine ? activeGlass : null, borderRadius: BorderRadius.circular(10)),
              child: Row(children: [
                SizedBox(
                  width: 28,
                  child: place >= 1 && place <= 3 ? Icon(LucideIcons.medal, size: 17, color: medals[place - 1]) : Text('$place', textAlign: TextAlign.center, style: body(13, color: muted, weight: FontWeight.w700)),
                ),
                const SizedBox(width: 8),
                Text('[${clan['tag']}]', style: body(12, color: primary, weight: FontWeight.w700)),
                const SizedBox(width: 6),
                Expanded(child: Text(text(clan['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600))),
                Text('${r['wins']}-${r['draws']}-${r['losses']}', style: body(12, color: muted)),
                const SizedBox(width: 12),
                Text('${r['rating']}', style: display(15)),
              ]),
            ),
          );
        }),
    ]);
  }
}

/// Картка матчу з міткою стану у капсулі в куті. З [clanId] і [canManage] — дії сторони матчу.
class LeagueMatchCard extends StatelessWidget {
  const LeagueMatchCard({required this.match, this.clanSlug, this.clanId, this.canManage = false, this.onChanged, this.prediction, this.points, this.members = const [], this.faceit = false, super.key});
  final Map<String, dynamic> match;

  /// Можна прив’язати матч Faceit — результат зарахується сам.
  final bool faceit;

  /// Учасники клану для вибору складу (лише лідерам).
  final List<Map<String, dynamic>> members;

  /// Прогноз (home, away, mine) — лише на сторінці ліги, коли прогнози ввімкнено.
  final Map<String, dynamic>? prediction;
  final int? points;
  final String? clanSlug;
  final int? clanId;
  final bool canManage;
  final Future<void> Function()? onChanged;

  @override
  Widget build(BuildContext context) {
    final home = mapOf(match['home']);
    final away = mapOf(match['away']);
    final status = '${match['status']}';
    final played = match['home_score'] != null && match['away_score'] != null;
    final isHome = clanId == intOf(home['id']);
    final mine = canManage && clanId != null && clanSlug != null;
    final base = '/clans/$clanSlug/league/matches/${match['id']}';
    final reportedByMe = intOf(match['reported_by_clan_id'], -1) == clanId;

    Future<void> act(String path, [Map<String, dynamic>? payload]) async {
      final api = AppScope.read(context).session.api;
      if (await attempt(context, () => api.post(Api.site('$base$path'), payload))) await onChanged?.call();
    }

    Widget side(Map<String, dynamic> c, dynamic delta, {bool right = false}) {
      final d = match[delta] == null ? null : intOf(match[delta]);
      return Expanded(
        child: GestureDetector(
          onTap: () => context.push('/clans/${c['slug']}'),
          child: Column(crossAxisAlignment: right ? CrossAxisAlignment.end : CrossAxisAlignment.start, children: [
            Text(text(c['display_name']) ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: right ? TextAlign.right : TextAlign.left, style: body(14, weight: FontWeight.w600)),
            if (d != null) Text(d > 0 ? '+$d' : '$d', style: body(11.5, weight: FontWeight.w700, color: d > 0 ? green : (d < 0 ? danger : muted))),
          ]),
        ),
      );
    }

    final actions = <Widget>[
      if (mine && !isHome && status == 'challenged') ...[
        PrimaryButton(label: tr('Прийняти'), icon: LucideIcons.check, expand: false, compact: true, onPressed: () => act('/accept')),
        GhostButton(label: tr('Відхилити'), icon: LucideIcons.x, expand: false, compact: true, onPressed: () => act('/decline')),
      ],
      if (mine && isHome && (status == 'challenged' || status == 'accepted'))
        GhostButton(
          label: tr('Скасувати'),
          icon: LucideIcons.x,
          expand: false,
          compact: true,
          onPressed: () async {
            if (await confirm(context, tr('Скасувати матч?'), danger: true, action: tr('Скасувати'))) act('/cancel');
          },
        ),
      if (mine && status == 'accepted')
        PrimaryButton(
          label: tr('Внести рахунок'),
          icon: LucideIcons.flag,
          expand: false,
          compact: true,
          onPressed: () async {
            final score = await askScore(context, text(home['display_name']) ?? '', text(away['display_name']) ?? '');
            if (score != null) act('/report', {'home_score': score.$1, 'away_score': score.$2});
          },
        ),
      if (mine && faceit && (status == 'accepted' || status == 'reported'))
        GhostButton(
          label: match['faceit'] == true ? tr('Faceit: чекаємо результат') : tr('Результат з Faceit'),
          icon: LucideIcons.link2,
          expand: false,
          compact: true,
          onPressed: () async {
            final url = await askText(context, tr('Матч на Faceit'), hint: tr('Посилання на кімнату Faceit'), action: tr('Підключити'));
            if (url != null && url.trim().isNotEmpty) act('/faceit', {'url': url.trim()});
          },
        ),
      if (mine && status == 'reported' && !reportedByMe) ...[
        PrimaryButton(label: tr('Підтвердити'), icon: LucideIcons.check, expand: false, compact: true, onPressed: () => act('/confirm')),
        GhostButton(label: tr('Оскаржити'), expand: false, compact: true, onPressed: () => act('/dispute')),
      ],
    ];
    final hint = mine && status == 'reported' && reportedByMe
        ? tr('Чекаємо підтвердження суперника')
        : mine && status == 'disputed'
            ? tr('Результат оскаржено — вирішить модератор')
            : null;

    final meta = [if (match['scheduled_at'] != null) shortStamp(match['scheduled_at']), ?text(match['note'])].join(' · ');

    return NotchedCard(
      title: Text(
        meta.isEmpty ? tr('Матч ліги') : meta,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: body(12.5, color: muted, weight: FontWeight.w600),
      ),
      badge: NotchBadge(leagueStatusLabel(status), dot: _statusDot(status)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          side(home, 'home_delta'),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Text(played ? '${match['home_score']} : ${match['away_score']}' : 'vs', style: display(18)),
          ),
          side(away, 'away_delta', right: true),
        ]),
        if (actions.isNotEmpty) ...[const SizedBox(height: 10), Wrap(spacing: 8, runSpacing: 8, children: actions)],
        if (hint != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(hint, style: body(12, color: muted))),
        if (match['lineup'] is Map && clanSlug != null)
          ...[_LineupBlock(base: base, lineup: mapOf(match['lineup']), members: members, canManage: canManage, onChanged: onChanged), const SizedBox(height: 10)],
        if (points != null) _PredictionBar(match: match, prediction: prediction ?? const {}, points: points!, onChanged: onChanged),
      ]),
    );
  }
}

/// Склад на матч: лідер обирає основу й заміни, гравці відповідають «Буду» / «Не зможу» з приміткою.
class _LineupBlock extends StatelessWidget {
  const _LineupBlock({required this.base, required this.lineup, required this.members, required this.canManage, this.onChanged});
  final String base;
  final Map<String, dynamic> lineup;
  final List<Map<String, dynamic>> members;
  final bool canManage;
  final Future<void> Function()? onChanged;

  @override
  Widget build(BuildContext context) {
    final players = maps(lineup['players']);
    final mine = lineup['mine'] is Map ? mapOf(lineup['mine']) : null;
    if (!canManage && players.isEmpty) return const SizedBox.shrink();
    final main = intOf(lineup['main']);

    Future<void> send(String path, Map<String, dynamic> payload) async {
      final api = AppScope.read(context).session.api;
      if (await attempt(context, () => api.post(Api.site('$base$path'), payload))) await onChanged?.call();
    }

    Future<void> edit() async {
      final roles = <int, String>{for (final p in players) intOf(mapOf(p['user'])['id']): '${p['role']}'};
      final ok = await showRootSheet<bool>(
        context: context,
        isScrollControlled: true,
        builder: (context) => ArcticGlassSheetSurface(child: StatefulBuilder(
          builder: (context, setState) => SafeArea(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.75),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 0, 20, 4),
                  child: Text(tr('Склад на матч'), style: display(16)),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
                  child: Text(tr('Натискайте на гравця: основа → заміна → прибрати.'), style: body(12, color: muted)),
                ),
                Flexible(
                  child: ListView(shrinkWrap: true, children: [
                    for (final m in members)
                      ListTile(
                        title: Text(text(m['name']) ?? '', style: body(14)),
                        trailing: Text(
                          switch (roles[intOf(m['id'])]) { 'main' => tr('основа'), 'sub' => tr('заміна'), _ => '—' },
                          style: body(12.5, weight: FontWeight.w700, color: roles[intOf(m['id'])] == null ? faint : primary),
                        ),
                        onTap: () => setState(() {
                          final id = intOf(m['id']);
                          roles[id] = switch (roles[id]) { null => 'main', 'main' => 'sub', _ => '' };
                          if (roles[id] == '') roles.remove(id);
                        }),
                      ),
                  ]),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                  child: PrimaryButton(
                    label: tr('Зберегти склад'),
                    icon: LucideIcons.check,
                    onPressed: () => Navigator.pop(context, true),
                  ),
                ),
              ]),
            ),
          ),
        )),
      );
      if (ok != true) return;
      List<int> ids(String role) => [for (final e in roles.entries) if (e.value == role) e.key];
      await send('/lineup', {'main': ids('main'), 'subs': ids('sub')});
    }

    Color tone(String s) => switch (s) { 'confirmed' => green, 'declined' => danger, _ => gold };
    String label(String s) => switch (s) { 'confirmed' => tr('буде'), 'declined' => tr('не зможе'), _ => tr('чекаємо') };

    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(LucideIcons.users, size: 14, color: muted),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              main > 0 ? tr('Склад: підтвердили {confirmed} з {main} основних', {'confirmed': intOf(lineup['confirmed']), 'main': main}) : tr('Склад на матч ще не обрано'),
              style: body(11.5, color: muted),
            ),
          ),
          if (canManage)
            TextButton(onPressed: edit, child: Text(players.isEmpty ? tr('Обрати склад') : tr('Змінити склад'))),
        ]),
        if (players.isNotEmpty)
          Wrap(spacing: 10, runSpacing: 4, children: [
            for (final p in players)
              Text.rich(TextSpan(style: body(12), children: [
                TextSpan(text: text(mapOf(p['user'])['name']) ?? ''),
                if (p['role'] == 'sub') TextSpan(text: ' · ${tr('заміна')}', style: body(12, color: muted)),
                TextSpan(text: ' ${label('${p['status']}')}', style: body(12, color: tone('${p['status']}'))),
                if (text(p['note']) != null) TextSpan(text: ' — ${p['note']}', style: body(12, color: muted)),
              ])),
          ]),
        if (mine != null) ...[
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            PrimaryButton(
              label: mine['status'] == 'confirmed' ? '✓ ${tr('Буду')}' : tr('Буду'),
              icon: LucideIcons.check,
              expand: false,
              compact: true,
              onPressed: () => send('/lineup/respond', {'going': true}),
            ),
            GhostButton(
              label: tr('Не зможу'),
              icon: LucideIcons.x,
              expand: false,
              compact: true,
              onPressed: () async {
                final note = await askText(context, tr('Примітка для лідерів'), hint: tr('Коли вільні? Напр. «після 20:00»'), action: tr('Надіслати'));
                if (note != null) await send('/lineup/respond', {'going': false, if (note.trim().isNotEmpty) 'note': note.trim()});
              },
            ),
          ]),
        ],
      ]),
    );
  }
}

/// «Хто переможе?» — частки голосів і свій вибір до результату матчу. Без грошей, лише XP.
class _PredictionBar extends StatelessWidget {
  const _PredictionBar({required this.match, required this.prediction, required this.points, this.onChanged});
  final Map<String, dynamic> match;
  final Map<String, dynamic> prediction;
  final int points;
  final Future<void> Function()? onChanged;

  @override
  Widget build(BuildContext context) {
    final homeVotes = intOf(prediction['home']);
    final awayVotes = intOf(prediction['away']);
    final total = homeVotes + awayVotes;
    final open = ['challenged', 'accepted'].contains('${match['status']}');
    if (!open && total == 0) return const SizedBox.shrink();
    final mine = prediction['mine'] == null ? null : intOf(prediction['mine']);
    int share(int n) => total == 0 ? 50 : (n * 100 / total).round();
    Widget side(Map<String, dynamic> clan, int votes) {
      final picked = mine == intOf(clan['id']);
      return Expanded(
        child: Material(
          color: picked ? accent : Colors.white.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(10),
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: !open
                ? null
                : () async {
                    final api = AppScope.read(context).session.api;
                    if (await attempt(context, () => api.post(Api.site('/clans/league/matches/${match['id']}/predict'), {'clan_id': clan['id']}))) await onChanged?.call();
                  },
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              child: Row(children: [
                Expanded(child: Text('${picked ? '✓ ' : ''}${text(clan['tag']) ?? text(clan['name']) ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12.5, weight: FontWeight.w700, color: picked ? onPrimary : null))),
                Text('${share(votes)}%', style: body(12, color: picked ? onPrimary : muted)),
              ]),
            ),
          ),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(open ? tr('Хто переможе? Влучний прогноз — {points} XP', {'points': points}) : tr('Прогнози: {count}', {'count': total}), textAlign: TextAlign.center, style: body(11.5, color: muted)),
        const SizedBox(height: 6),
        Row(children: [side(mapOf(match['home']), homeVotes), const SizedBox(width: 8), side(mapOf(match['away']), awayVotes)]),
      ]),
    );
  }
}

/// Діалог рахунку: два числа (свій клан і суперник).
Future<(int, int)?> askScore(BuildContext context, String home, String away) async {
  final h = TextEditingController();
  final a = TextEditingController();
  final ok = await showDialog<bool>(
    context: context,
    builder: (context) => GlassAlert(
      title: Text(tr('Рахунок матчу')),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        for (final (label, c) in [(home, h), (away, a)])
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: GlassTextField(child: TextField(
              controller: c,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(3)],
              decoration: InputDecoration(labelText: label),
            )),
          ),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Скасувати'))),
        FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Зберегти'))),
      ],
    ),
  );
  final hs = int.tryParse(h.text);
  final as = int.tryParse(a.text);
  h.dispose();
  a.dispose();
  return ok == true && hs != null && as != null ? (hs, as) : null;
}

/// Ліга в клані: місце й рейтинг, заявка, виклик суперника, матчі клану.
class ClanLeaguePanel extends StatelessWidget {
  const ClanLeaguePanel({required this.clan, required this.league, required this.onChanged, this.showTableLink = true, super.key});
  final Map<String, dynamic> clan;
  final Map<String, dynamic> league;
  final Future<void> Function() onChanged;
  final bool showTableLink;

  @override
  Widget build(BuildContext context) {
    final season = mapOf(league['season']);
    final entry = league['entry'] is Map ? mapOf(league['entry']) : null;
    final manage = league['can_manage'] == true;
    final slug = '${clan['slug']}';
    final opponents = maps(league['opponents']);
    final matches = maps(league['matches']);

    Future<void> post(String path, [Map<String, dynamic>? payload]) async {
      final api = AppScope.read(context).session.api;
      if (await attempt(context, () => api.post(Api.site('/clans/$slug/league$path'), payload))) await onChanged();
    }

    Future<void> challenge() async {
      final picked = await showRootSheet<int>(
        context: context,
        builder: (context) => ArcticGlassSheetSurface(child: SafeArea(
          child: ListView(shrinkWrap: true, children: [
            Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 8), child: Text(tr('Оберіть суперника'), style: display(16))),
            for (final o in opponents)
              ListTile(
                leading: Text('[${o['tag']}]', style: body(12.5, color: primary, weight: FontWeight.w700)),
                title: Text(text(o['name']) ?? '', style: body(14)),
                trailing: Text('${o['rating']}', style: display(14)),
                onTap: () => Navigator.pop(context, intOf(o['id'])),
              ),
          ]),
        )),
      );
      if (picked == null || !context.mounted) return;
      final note = await askText(context, tr('Примітка до виклику'), hint: tr('Примітка: формат, карта…'), action: tr('Викликати'));
      if (note != null) await post('/challenge', {'opponent_id': picked, if (note.trim().isNotEmpty) 'note': note.trim()});
    }

    final stats = entry == null
        ? null
        : Row(spacing: 6, children: [
            for (final (label, value) in [
              (tr('Місце'), entry['place'] ?? '—'),
              (tr('Рейтинг'), entry['rating']),
              (tr('Перемоги'), entry['wins']),
              (tr('Нічиї'), entry['draws']),
              (tr('Поразки'), entry['losses']),
            ])
              Expanded(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                  decoration: BoxDecoration(color: Theme.of(context).colorScheme.surfaceContainerHigh, borderRadius: BorderRadius.circular(12)),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    FitText('$value', style: display(17)),
                    FitText(label, style: body(11, color: muted)),
                  ]),
                ),
              ),
          ]);

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      NotchedCard(
        title: _title(LucideIcons.trophy, text(season['title']) ?? tr('Ліга кланів')),
        badge: NotchBadge(_phase(season), dot: season['is_live'] == true ? green : null),
        actions: [if (showTableLink) NotchAction(tr('Таблиця'), onTap: () => context.push('/clans/league'))],
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(_dates(season), style: body(12.5, color: muted)),
          const SizedBox(height: 10),
          if (stats != null)
            stats
          else if (league['can_join'] == true) ...[
            Text(tr('Подайте заявку — клан стартує з рейтингом 1000 і зможе викликати суперників.'), style: body(13.5, color: soft)),
            const SizedBox(height: 10),
            PrimaryButton(label: tr('Подати заявку в лігу'), icon: LucideIcons.trophy, onPressed: () => post('/join')),
          ] else
            Text(season['status'] == 'finished' ? tr('Клан не брав участі в цьому сезоні.') : tr('Клан ще не в лізі. Заявку подає лідер або офіцер.'), style: body(13.5, color: soft)),
          if (entry != null && manage && season['is_live'] == true) ...[
            const SizedBox(height: 12),
            opponents.isEmpty
                ? Text(tr('Поки що нема кого викликати — інші клани ще не в лізі.'), style: body(12.5, color: muted))
                : PrimaryButton(label: tr('Викликати на матч'), icon: LucideIcons.swords, onPressed: challenge),
          ],
        ]),
      ),
      if (entry != null) ...[
        const SizedBox(height: 12),
        SectionLabel(tr('Матчі клану')),
        if (matches.isEmpty) QuietEmpty(icon: LucideIcons.flag, text: tr('Матчів ще не було.')),
        for (final m in matches)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: LeagueMatchCard(match: m, clanSlug: slug, clanId: intOf(clan['id']), canManage: manage, members: maps(league['members']), faceit: league['faceit'] == true, onChanged: onChanged),
          ),
      ],
    ]);
  }
}


/// Статистика кіберкоманди: склад із ролями, мапи (герої) й ролі, PDF і CSV для тренера.
class ClanTeamStatsPanel extends StatefulWidget {
  const ClanTeamStatsPanel({required this.slug, super.key});
  final String slug;

  @override
  State<ClanTeamStatsPanel> createState() => _ClanTeamStatsPanelState();
}

class _ClanTeamStatsPanelState extends SafeState<ClanTeamStatsPanel> {
  Map<String, dynamic>? data;
  Object? error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).session.api.get(Api.site('/clans/${widget.slug}/team-stats'));
      if (mounted) setState(() => data = mapOf(r));
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<void> _role(Map<String, dynamic> player, Map<String, dynamic> roles) async {
    final picked = await showGcSheet<String>(
      context,
      title: tr('Роль у команді'),
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final e in roles.entries)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: player['role'] == e.key
                ? PrimaryButton(label: '${e.value}', icon: LucideIcons.check, onPressed: () => Navigator.pop(sheet, e.key))
                : GhostButton(label: '${e.value}', onPressed: () => Navigator.pop(sheet, e.key)),
          ),
        GhostButton(label: tr('Без ролі'), onPressed: () => Navigator.pop(sheet, '')),
      ]),
    );
    if (picked == null || !mounted) return;
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => api.post(Api.site('/clans/${widget.slug}/team-stats/members/${player['member_id']}/role'), {'role': picked.isEmpty ? null : picked}))) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error != null ? QuietEmpty(icon: LucideIcons.chartColumn, text: tr('Не вдалося зібрати статистику. Спробуйте пізніше.')) : const LoadingSkeleton(id: 'clan_team_stats', like: SkeletonLike.numbers);
    }
    final cs = d['game'] == 'cs2';
    final kd = cs ? 'K/D' : 'KDA';
    final team = mapOf(d['team']);
    final roles = mapOf(d['roles']);
    final manage = d['can_manage'] == true;
    Color rate(num v) => v >= 50 ? green : danger;

    Widget kpi(String value, String label) => Expanded(
          child: Column(children: [
            Text(value, style: display(18)),
            Text(label, textAlign: TextAlign.center, style: body(11, color: muted)),
          ]),
        );

    Widget table(String title, List<(String, num, num, num)> rows, String empty) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SectionLabel(title),
          if (rows.isEmpty)
            QuietEmpty(icon: LucideIcons.chartColumn, text: empty)
          else
            Glass(
              child: Column(children: [
                for (final (name, games, win, k) in rows)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 5),
                    child: Row(children: [
                      Expanded(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13.5, weight: FontWeight.w600))),
                      SizedBox(width: 44, child: Text('$games', textAlign: TextAlign.right, style: body(12.5, color: muted))),
                      SizedBox(width: 52, child: Text('$win%', textAlign: TextAlign.right, style: body(12.5, weight: FontWeight.w700, color: rate(win)))),
                      SizedBox(width: 52, child: Text(k.toStringAsFixed(2), textAlign: TextAlign.right, style: body(12.5))),
                    ]),
                  ),
              ]),
            ),
        ]);

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Glass(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(cs ? tr('Статистика команди · CS2 (Faceit)') : tr('Статистика команди · Dota 2'), style: body(14, weight: FontWeight.w700)),
          const SizedBox(height: 12),
          Row(children: [
            kpi('${team['linked']}/${team['players']}', tr('гравців з даними')),
            kpi('${team['games']}', tr('матчів у вибірці')),
            kpi('${team['win_rate']}%', tr('перемог')),
            kpi(((team['kd'] as num?) ?? 0).toStringAsFixed(2), kd),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(
              child: PrimaryButton(
                label: tr('PDF для тренера'),
                icon: LucideIcons.fileText,
                compact: true,
                onPressed: () => launchUrl(Uri.parse('${d['report_url']}'), mode: LaunchMode.externalApplication),
              ),
            ),
            const SizedBox(width: 8),
            GhostButton(label: 'CSV', icon: LucideIcons.download, compact: true, expand: false, onPressed: () => launchUrl(Uri.parse('${d['csv_url']}'), mode: LaunchMode.externalApplication)),
          ]),
        ]),
      ),
      SectionLabel(tr('Склад')),
      for (final p in maps(d['players']))
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Glass(
            child: Row(children: [
              Avatar(url: text(mapOf(p['user'])['avatar_url']), name: text(mapOf(p['user'])['name']) ?? '?', size: 34),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text(mapOf(p['user'])['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
                  Text(
                    p['steam'] != true
                        ? tr('Steam не підключено')
                        : p['nickname'] == null
                            ? tr('немає даних')
                            : cs
                                ? tr('{nick} · рівень {level} · {elo} ELO', {'nick': '${p['nickname']}', 'level': '${p['level'] ?? 0}', 'elo': '${p['elo'] ?? 0}'})
                                : [text(p['nickname']), text(p['rank'])].whereType<String>().join(' · '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: body(11.5, color: muted),
                  ),
                ]),
              ),
              GestureDetector(
                onTap: manage || d['me'] == p['member_id'] ? () => _role(p, roles) : null,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(8)),
                  child: Text(text(p['role_label']) ?? (manage || d['me'] == p['member_id'] ? tr('Роль') : '—'), style: body(12, weight: FontWeight.w600)),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                width: 58,
                child: Text(
                  intOf(p['games']) > 0 ? '${p['win_rate']}%\n$kd ${((p['kd'] as num?) ?? 0).toStringAsFixed(2)}' : '—',
                  textAlign: TextAlign.right,
                  style: body(11.5, color: intOf(p['games']) > 0 ? rate(intOf(p['win_rate'])) : muted),
                ),
              ),
            ]),
          ),
        ),
      table(cs ? tr('Мапи') : tr('Герої'), [for (final m in maps(d['maps'])) ('${m['name']}', intOf(m['games']), intOf(m['win_rate']), (m['kd'] as num?) ?? 0)], tr('Ще немає матчів зі статистикою.')),
      table(tr('Ролі'), [for (final r in maps(d['by_role'])) ('${r['label']} · ${r['players']}', intOf(r['games']), intOf(r['win_rate']), (r['kd'] as num?) ?? 0)], tr('Призначте гравцям ролі — і тут з’явиться порівняння.')),
    ]);
  }
}


/// Команди, за якими стежу: розклад матчів ліги, результати за 30 днів і обговорення.
class ClansFollowingScreen extends StatelessWidget {
  const ClansFollowingScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'clans_following', like: SkeletonLike.listing,
      load: () => api.get(Api.site('/clans/following')),
      builder: (d, reload) {
        final clans = maps(d['clans']);
        Widget list(String title, List<Map<String, dynamic>> items, String empty) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SectionLabel(title),
              if (items.isEmpty)
                QuietEmpty(icon: LucideIcons.calendarClock, text: empty)
              else
                for (final m in items)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      LeagueMatchCard(match: m),
                      Align(
                        alignment: Alignment.centerLeft,
                        child: TextButton.icon(
                          onPressed: () => showMatchDiscussion(context, m),
                          icon: const Icon(LucideIcons.messageSquare, size: 16),
                          label: Text(intOf(m['comments']) > 0 ? tr('Обговорення · {n}', {'n': '${m['comments']}'}) : tr('Обговорити матч')),
                        ),
                      ),
                    ]),
                  ),
            ]);
        return ScreenScroll(onRefresh: reload, children: [
          Row(children: [
            RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/clans')),
            const SizedBox(width: 10),
            Expanded(child: Text(tr('Команди, за якими стежу'), style: display(20))),
          ]),
          const SizedBox(height: 12),
          if (clans.isEmpty)
            QuietEmpty(icon: LucideIcons.bell, text: tr('Відкрийте клан і натисніть «Стежити» — тут з’являться його матчі, результати й нагадування перед грою.'))
          else ...[
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final c in clans)
                ActionChip(avatar: ClanLogo(c, size: 22), label: Text(text(c['display_name']) ?? ''), onPressed: () => context.push('/clans/${c['slug']}')),
            ]),
            list(tr('Розклад'), maps(d['upcoming']), tr('Найближчих матчів немає.')),
            list(tr('Результати за 30 днів'), maps(d['results']), tr('Зіграних матчів ще немає.')),
          ],
        ]);
      },
    );
  }
}

/// Обговорення матчу ліги: репліки й поле «Ваша думка про матч».
Future<void> showMatchDiscussion(BuildContext context, Map<String, dynamic> match) {
  return showGcSheet<void>(
    context,
    title: '${text(mapOf(match['home'])['display_name']) ?? ''} — ${text(mapOf(match['away'])['display_name']) ?? ''}',
    builder: (_) => _MatchDiscussion(matchId: intOf(match['id'])),
  );
}

class _MatchDiscussion extends StatefulWidget {
  const _MatchDiscussion({required this.matchId});
  final int matchId;

  @override
  State<_MatchDiscussion> createState() => _MatchDiscussionState();
}

class _MatchDiscussionState extends SafeState<_MatchDiscussion> {
  List<Map<String, dynamic>>? comments;
  final input = TextEditingController();
  bool busy = false;

  String get url => '/clans/league/matches/${widget.matchId}/comments';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final r = await AppScope.read(context).session.api.get(Api.site(url));
        if (mounted) setState(() => comments = maps(r['comments']));
      } catch (e) {
        if (mounted) toast(context, e, kind: ToastKind.error);
      }
    });
  }

  @override
  void dispose() {
    input.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final body = input.text.trim();
    if (body.isEmpty || busy) return;
    setState(() => busy = true);
    try {
      final r = await AppScope.read(context).session.api.post(Api.site(url), {'body': body});
      if (mounted) setState(() => comments = maps(r['comments']));
      input.clear();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = comments;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (list == null)
        const LoadingSkeleton(id: 'match_comments', like: SkeletonLike.lines, rows: 4)
      else if (list.isEmpty)
        Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(tr('Ще ніхто не писав — почніть розмову.'), style: body(13, color: muted)))
      else
        ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 320),
          child: ListView(shrinkWrap: true, children: [
            for (final c in list)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Text.rich(TextSpan(children: [
                  TextSpan(text: '${text(mapOf(c['user'])['name']) ?? ''}  ', style: body(13.5, weight: FontWeight.w700)),
                  TextSpan(text: text(c['body']) ?? '', style: body(13.5, color: soft)),
                ])),
              ),
          ]),
        ),
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: GcField(controller: input, label: tr('Ваша думка про матч'))),
        const SizedBox(width: 8),
        RoundIcon(icon: LucideIcons.send, onTap: _send),
      ]),
    ]);
  }
}

/// Рейди гільдії: розклад зі слотами танк/хіл/ДД, запис і запас, DKP за участь і здобич.
class GuildRaidsPanel extends StatefulWidget {
  const GuildRaidsPanel({required this.slug, super.key});
  final String slug;

  @override
  State<GuildRaidsPanel> createState() => _GuildRaidsPanelState();
}

class _GuildRaidsPanelState extends SafeState<GuildRaidsPanel> {
  Map<String, dynamic>? data;
  Object? error;

  String get _base => '/clans/${widget.slug}/raids';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).session.api.get(Api.site(_base));
      if (mounted) setState(() => data = mapOf(r));
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<bool> _post(String path, Map<String, dynamic> body) async {
    final api = AppScope.read(context).session.api;
    final ok = await attempt(context, () => api.post(Api.site('$_base$path'), body));
    if (ok) await _load();
    return ok;
  }

  static String _when(String? iso) {
    final t = DateTime.tryParse(iso ?? '')?.toLocal();
    if (t == null) return '';
    String two(int v) => v.toString().padLeft(2, '0');
    return '${two(t.day)}.${two(t.month)} ${two(t.hour)}:${two(t.minute)}';
  }

  Future<void> _create() async {
    final title = TextEditingController();
    final note = TextEditingController();
    final counts = {'tanks': TextEditingController(text: '2'), 'healers': TextEditingController(text: '4'), 'dps': TextEditingController(text: '14'), 'dkp': TextEditingController(text: '10')};
    final now = DateTime.now();
    final date = await pickGlassDate(context: context, initialDate: now, firstDate: now, lastDate: now.add(const Duration(days: 60)));
    if (date == null || !mounted) return;
    final time = await pickGlassTime(context: context, initialTime: const TimeOfDay(hour: 20, minute: 0));
    if (time == null || !mounted) return;
    final starts = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    Future<bool> send() async {
      if (!filled(context, {tr('Назва'): title})) return false;
      return _post('', {
        'title': title.text.trim(),
        'note': note.text.trim(),
        'starts_at': starts.toUtc().toIso8601String(),
        for (final e in counts.entries) e.key: int.tryParse(e.value.text) ?? 0,
      });
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Рейд на {when}', {'when': _when(starts.toIso8601String())}),
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GcField(controller: title, label: tr('Назва рейду')),
        const SizedBox(height: 8),
        Row(children: [
          for (final (key, label) in [('tanks', tr('Танки')), ('healers', tr('Хіли')), ('dps', tr('ДД')), ('dkp', 'DKP')]) ...[
            Expanded(child: GcField(controller: counts[key]!, label: label, keyboard: TextInputType.number, dense: true)),
            if (key != 'dkp') const SizedBox(width: 6),
          ],
        ]),
        const SizedBox(height: 8),
        GcField(controller: note, label: tr('Збір, вимоги, тактика'), maxLines: 3, minLines: 2),
        const SizedBox(height: 12),
        SendButton(label: tr('Призначити'), icon: LucideIcons.calendarPlus, send: send),
      ]),
    );
  }

  Future<void> _complete(Map<String, dynamic> raid) async {
    final signups = maps(raid['signups']);
    final picked = {for (final s in signups) if (s['slot'] == 'main') mapOf(s['user'])['id'] as int};
    final ok = await showGcSheet<bool>(
      context,
      title: tr('Хто був у рейді'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr('Присутнім нарахується {n} DKP.', {'n': '${raid['dkp']}'}), style: body(13, color: muted)),
          for (final s in signups)
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              value: picked.contains(mapOf(s['user'])['id']),
              title: Text(text(mapOf(s['user'])['name']) ?? '', style: body(14)),
              onChanged: (v) => set(() => v == true ? picked.add(mapOf(s['user'])['id'] as int) : picked.remove(mapOf(s['user'])['id'])),
            ),
          const SizedBox(height: 8),
          PrimaryButton(label: tr('Завершити й нарахувати DKP'), icon: LucideIcons.check, onPressed: () => Navigator.pop(sheet, true)),
        ]),
      ),
    );
    if (ok == true && mounted) await _post('/${raid['id']}/complete', {'attended': picked.toList()});
  }

  Future<void> _loot(Map<String, dynamic> raid, List<Map<String, dynamic>> dkp) async {
    final item = TextEditingController();
    final cost = TextEditingController(text: '0');
    int? who;
    Future<bool> send() async {
      if (who == null) {
        toast(context, tr('Оберіть, кому видати'), kind: ToastKind.error);
        return false;
      }
      if (!filled(context, {tr('Здобич'): item})) return false;
      return _post('/${raid['id']}/loot', {'user_id': who, 'item': item.text.trim(), 'cost': int.tryParse(cost.text) ?? 0});
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Видати здобич'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final s in maps(raid['signups']))
              ChoiceChip(
                selected: who == mapOf(s['user'])['id'],
                label: Text('${text(mapOf(s['user'])['name'])} · ${dkp.firstWhere((d) => mapOf(d['user'])['id'] == mapOf(s['user'])['id'], orElse: () => {'dkp': 0})['dkp']}'),
                onSelected: (_) => set(() => who = mapOf(s['user'])['id'] as int),
              ),
          ]),
          const SizedBox(height: 8),
          GcField(controller: item, label: tr('Предмет')),
          const SizedBox(height: 8),
          GcField(controller: cost, label: tr('Ціна в DKP'), keyboard: TextInputType.number),
          const SizedBox(height: 12),
          SendButton(label: tr('Видати'), icon: LucideIcons.gem, send: send),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error != null ? QuietEmpty(icon: LucideIcons.swords, text: tr('Не вдалося завантажити рейди.')) : const LoadingSkeleton(id: 'clan_raids', like: SkeletonLike.notes);
    }
    final roles = mapOf(d['roles']);
    final manage = d['can_manage'] == true;
    final me = d['me'];
    final raids = maps(d['raids']);
    final open = raids.where((r) => r['status'] == 'open').toList();
    final dkp = maps(d['dkp']);
    const tone = {'tank': Color(0xFF7DD3FC), 'heal': Color(0xFF6EE7B7), 'dps': Color(0xFFFDA4AF)};

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Glass(
        padding: const EdgeInsets.all(14),
        child: Row(children: [
          Expanded(child: Text(tr('Мої DKP: {n}', {'n': '${d['my_dkp']}'}), style: body(15, weight: FontWeight.w700, color: gold))),
          if (manage) PrimaryButton(label: tr('Призначити рейд'), icon: LucideIcons.calendarPlus, compact: true, expand: false, onPressed: _create),
        ]),
      ),
      if (open.isEmpty) QuietEmpty(icon: LucideIcons.swords, text: manage ? tr('Рейдів поки немає — призначте перший.') : tr('Офіцери ще не призначили рейд.')),
      for (final raid in open) ...[
        const SizedBox(height: 10),
        Glass(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(text(raid['title']) ?? '', style: body(15, weight: FontWeight.w700)),
            Text('${_when(text(raid['starts_at']))} · ${tr('{n} DKP за участь', {'n': '${raid['dkp']}'})}', style: body(12, color: muted)),
            if (text(raid['note']) != null && text(raid['note'])!.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(text(raid['note'])!, style: body(13, color: soft))),
            for (final e in roles.entries)
              if ((mapOf(mapOf(raid['roles'])[e.key])['slots'] as num? ?? 0) > 0) ...[
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: Text('${e.value}', style: body(13.5, weight: FontWeight.w700, color: tone[e.key]))),
                  Text('${mapOf(mapOf(raid['roles'])[e.key])['taken']}/${mapOf(mapOf(raid['roles'])[e.key])['slots']}', style: body(12, color: muted)),
                ]),
                Wrap(spacing: 6, runSpacing: 4, children: [
                  for (final s in maps(raid['signups']).where((s) => s['role'] == e.key))
                    Text(s['slot'] == 'bench' ? '${text(mapOf(s['user'])['name'])} (${tr('запас')})' : '${text(mapOf(s['user'])['name'])}', style: body(12.5, color: s['slot'] == 'bench' ? muted : fg)),
                ]),
                if (mapOf(raid['mine'])['role'] != e.key)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: GhostButton(
                      label: (mapOf(mapOf(raid['roles'])[e.key])['taken'] as num) < (mapOf(mapOf(raid['roles'])[e.key])['slots'] as num) ? tr('Записатися') : tr('У запас'),
                      compact: true,
                      onPressed: () => _post('/${raid['id']}/signup', {'role': e.key}),
                    ),
                  ),
              ],
            if (raid['mine'] != null) ...[
              const SizedBox(height: 10),
              GhostButton(label: tr('Вийти з рейду'), icon: LucideIcons.logOut, compact: true, onPressed: () => _post('/${raid['id']}/leave', {})),
            ],
            if (manage) ...[
              const SizedBox(height: 10),
              Row(children: [
                Expanded(child: PrimaryButton(label: tr('Завершити'), icon: LucideIcons.check, compact: true, onPressed: () => _complete(raid))),
                const SizedBox(width: 6),
                GhostButton(label: tr('Здобич'), icon: LucideIcons.gem, compact: true, expand: false, onPressed: () => _loot(raid, dkp)),
                const SizedBox(width: 6),
                GhostButton(label: tr('Скасувати'), compact: true, expand: false, onPressed: () => _post('/${raid['id']}/cancel', {})),
              ]),
            ],
          ]),
        ),
      ],
      SectionLabel(tr('Таблиця DKP')),
      if (dkp.isEmpty)
        QuietEmpty(icon: LucideIcons.coins, text: tr('Поки порожньо.'))
      else
        Glass(
          child: Column(children: [
            for (final row in dkp)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(children: [
                  Avatar(url: text(mapOf(row['user'])['avatar_url']), name: text(mapOf(row['user'])['name']) ?? '?', size: 26),
                  const SizedBox(width: 8),
                  Expanded(child: Text(text(mapOf(row['user'])['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13.5, weight: mapOf(row['user'])['id'] == me ? FontWeight.w700 : FontWeight.w500))),
                  Text('${row['dkp']}', style: body(13.5, weight: FontWeight.w700, color: gold)),
                ]),
              ),
          ]),
        ),
      if (maps(d['log']).isNotEmpty) ...[
        SectionLabel(tr('Журнал DKP і здобичі')),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (final row in maps(d['log']))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Text.rich(TextSpan(children: [
                  TextSpan(text: '${(row['amount'] as num) > 0 ? '+' : ''}${row['amount']}  ', style: body(12.5, weight: FontWeight.w700, color: (row['amount'] as num) >= 0 ? green : danger)),
                  TextSpan(text: '${row['user']} · ${row['reason']}', style: body(12.5, color: soft)),
                ])),
              ),
          ]),
        ),
      ],
    ]);
  }
}
