import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';
import 'core/safe_state.dart';
import 'api.dart';
import 'core/widgets/notched_card.dart';
import 'i18n.dart';
import 'profile_preview.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Статистика матчів (CS2 — Faceit, Dota 2 — OpenDota) і вітрина інвентарю CS2 — як блоки профілю на сайті.

String _money(num value) {
  final s = value.round().toString();
  final out = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) out.write(' ');
    out.write(s[i]);
  }
  return '$out ₴';
}

String _gameLabel(String game) => game == 'cs2' ? 'CS2' : 'Dota 2';

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11, color: muted)),
            Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w700)),
          ]),
        ),
      );
}

/// Одна гра: рівень/ранг, головні цифри й останні матчі (свої — з кнопкою «Поділитися»).
class GameStatsView extends StatelessWidget {
  const GameStatsView({required this.stats, required this.canShare, this.limit = 5, super.key});
  final Map<String, dynamic> stats;
  final bool canShare;
  final int limit;

  Future<void> _share(BuildContext context, Map<String, dynamic> match) async {
    try {
      await AppScope.read(context).session.api.post(Api.site('/matches/share'), {'game': stats['game'], 'match_id': '${match['id']}'});
      if (context.mounted) toast(context, tr('Матч опубліковано у стрічці'));
    } catch (e) {
      if (context.mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final game = '${stats['game']}';
    final level = intOf(stats['level']);
    final rank = text(stats['rank']);
    final matches = maps(stats['matches']).take(limit).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Text(_gameLabel(game), style: body(14, weight: FontWeight.w700)),
        const SizedBox(width: 8),
        Expanded(
          child: InkWell(
            onTap: text(stats['url']) == null ? null : () => launchUrl(Uri.parse(text(stats['url'])!), mode: LaunchMode.externalApplication),
            child: Text(text(stats['nickname']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
          ),
        ),
        if (level > 0)
          Pill(label: tr('Рівень {level}', {'level': level}), color: const Color(0xFFFF8A3D))
        else if (rank != null)
          Pill(label: rank, color: const Color(0xFF4FB3FF)),
      ]),
      const SizedBox(height: 8),
      Row(children: [
        if (intOf(stats['elo']) > 0) _Stat('ELO', '${stats['elo']}') else _Stat(tr('Матчів'), '${stats['matches_total'] ?? 0}'),
        const SizedBox(width: 6),
        _Stat(tr('Перемоги'), '${stats['win_rate'] ?? 0}%'),
        const SizedBox(width: 6),
        _Stat(stats['kd'] != null ? 'K/D' : 'KDA', '${stats['kd'] ?? (matches.isNotEmpty ? matches.first['kd'] : '—')}'),
      ]),
      for (final m in matches)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Row(children: [
            Icon(m['win'] == true ? LucideIcons.trendingUp : LucideIcons.trendingDown, size: 14, color: m['win'] == true ? const Color(0xFF34D399) : const Color(0xFFFB7185)),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                [text(m['map']) ?? text(m['hero']) ?? tr('Матч'), ?text(m['score'])].join(' · '),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: body(13),
              ),
            ),
            Text('${m['kills']}/${m['deaths']}/${m['assists']}', style: body(12, color: soft)),
            if (canShare)
              IconButton(
                tooltip: tr('Поділитися матчем'),
                visualDensity: VisualDensity.compact,
                icon: Icon(LucideIcons.share2, size: 16, color: soft),
                onPressed: () => _share(context, m),
              ),
          ]),
        ),
    ]);
  }
}

/// Блок профілю «Статистика матчів» + «Порівняти зі мною» на чужій сторінці.
class MatchStatsCard extends StatefulWidget {
  const MatchStatsCard({required this.username, required this.isSelf, super.key});
  final String username;
  final bool isSelf;

  @override
  State<MatchStatsCard> createState() => _MatchStatsCardState();
}

class _MatchStatsCardState extends SafeState<MatchStatsCard> {
  late final Future<Map<String, dynamic>> future = AppScope.read(context).session.api.get(PreviewAs.of(context, Api.site('/u/${widget.username}/matches')));
  Map<String, dynamic>? compare;
  bool comparing = false;

  Future<void> _compare() async {
    setState(() => comparing = true);
    try {
      final r = await AppScope.read(context).session.api.get(Api.site('/u/${widget.username}/matches/compare'));
      if (mounted) setState(() => compare = r);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => comparing = false);
    }
  }

  Widget _row(String label, Object? me, Object? them) {
    if (me == null && them == null) return const SizedBox.shrink();
    final a = me is num ? me : 0;
    final b = them is num ? them : 0;
    const good = Color(0xFF34D399);
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Row(children: [
        Expanded(child: Text('${me ?? '—'}', textAlign: TextAlign.end, style: body(13, weight: a > b ? FontWeight.w700 : FontWeight.w400, color: a > b ? good : null))),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Text(label, style: body(11, color: muted))),
        Expanded(child: Text('${them ?? '—'}', style: body(13, weight: b > a ? FontWeight.w700 : FontWeight.w400, color: b > a ? good : null))),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Map<String, dynamic>>(
      future: future,
      builder: (context, snap) {
        final cs2 = snap.data?['cs2'] is Map ? mapOf(snap.data!['cs2']) : null;
        final dota = snap.data?['dota'] is Map ? mapOf(snap.data!['dota']) : null;
        if (cs2 == null && dota == null) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.only(top: 12),
          child: NotchedCard(
            title: NotchTitle(tr('Статистика матчів'), icon: LucideIcons.crosshair),
            badge: NotchBadge(tr('Матчі')),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (cs2 != null) GameStatsView(stats: cs2, canShare: widget.isSelf),
              if (cs2 != null && dota != null) const SizedBox(height: 14),
              if (dota != null) GameStatsView(stats: dota, canShare: widget.isSelf),
              if (!widget.isSelf) ...[
                const SizedBox(height: 12),
                if (compare == null)
                  OutlinedButton.icon(
                    onPressed: comparing ? null : _compare,
                    icon: const Icon(LucideIcons.swords, size: 16),
                    label: Text(tr('Порівняти зі мною')),
                  )
                else
                  for (final game in const ['cs2', 'dota'])
                    if (compare![game] is Map || mapOf(compare!['me'])[game] is Map || mapOf(compare!['them'])[game] is Map) ...[
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(_gameLabel(game), textAlign: TextAlign.center, style: body(12, weight: FontWeight.w700, color: soft)),
                      ),
                      _row('ELO', mapOf(mapOf(compare!['me'])[game])['elo'], mapOf(mapOf(compare!['them'])[game])['elo']),
                      _row(tr('Перемоги, %'), mapOf(mapOf(compare!['me'])[game])['win_rate'], mapOf(mapOf(compare!['them'])[game])['win_rate']),
                      _row('K/D', mapOf(mapOf(compare!['me'])[game])['kd'], mapOf(mapOf(compare!['them'])[game])['kd']),
                    ],
              ],
            ]),
          ),
        );
      },
    );
  }
}

/// Блок профілю «Інвентар CS2»: найдорожчі скіни й загальна вартість; власник може сховати вітрину.
class Cs2InventoryCard extends StatefulWidget {
  const Cs2InventoryCard({required this.username, super.key});
  final String username;

  @override
  State<Cs2InventoryCard> createState() => _Cs2InventoryCardState();
}

class _Cs2InventoryCardState extends SafeState<Cs2InventoryCard> {
  Map<String, dynamic>? data;

  @override
  void initState() {
    super.initState();
    AppScope.read(context).session.api.get(PreviewAs.of(context, Api.site('/u/${widget.username}/inventory'))).then((r) {
      if (mounted) setState(() => data = r);
    }).catchError((Object _) {});
  }

  Future<void> _toggle() async {
    final hidden = data?['hidden'] == true;
    try {
      final r = await AppScope.read(context).session.api.put(Api.site('/settings/inventory'), {'hidden': !hidden});
      if (!mounted) return;
      setState(() => data = {...?data, 'hidden': r['hidden'] == true});
      toast(context, r['hidden'] == true ? tr('Вітрину сховано від інших') : tr('Вітрину видно всім'));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return const SizedBox.shrink();
    final inv = d['inventory'] is Map ? mapOf(d['inventory']) : null;
    final own = d['own'] == true;
    if (inv == null && !own) return const SizedBox.shrink();
    final hidden = d['hidden'] == true;
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: NotchedCard(
        title: NotchTitle(tr('Інвентар CS2'), icon: LucideIcons.package),
        actions: [if (own) NotchAction(hidden ? tr('Показувати вітрину') : tr('Сховати вітрину'), onTap: _toggle)],
        badge: const NotchBadge('CS2'),
        child: inv == null
            ? Text(tr('Інвентар порожній або закритий у Steam. Відкрийте його в налаштуваннях приватності Steam.'), style: body(13, color: muted))
            : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(inv['total'] is num ? _money(inv['total'] as num) : '—', style: body(18, weight: FontWeight.w800)),
                  const SizedBox(width: 8),
                  Expanded(child: Text(tr('{count} предметів', {'count': inv['count'] ?? 0}), style: body(12, color: muted))),
                  if (hidden) Text(tr('Сховано від інших'), style: body(12, color: const Color(0xFFFBBF24))),
                ]),
                const SizedBox(height: 10),
                CsItemsGrid(items: maps(inv['items'])),
                const SizedBox(height: 8),
                Text(tr('Ціни Steam Market; рідкісні предмети оцінюються поступово.'), style: body(11, color: faint)),
              ]),
      ),
    );
  }
}

/// Сітка предметів: картинка, назва, ціна; рамка знизу — колір рідкості.
class CsItemsGrid extends StatelessWidget {
  const CsItemsGrid({required this.items, this.limit, super.key});
  final List<Map<String, dynamic>> items;
  final int? limit;

  Color? _color(Object? hex) {
    final s = text(hex)?.replaceFirst('#', '');
    if (s == null || s.length != 6) return null;
    final v = int.tryParse(s, radix: 16);
    return v == null ? null : Color(0xFF000000 | v);
  }

  @override
  Widget build(BuildContext context) {
    final shown = limit == null ? items : items.take(limit!).toList();
    return LayoutBuilder(builder: (context, c) {
      final columns = c.maxWidth > 420 ? 4 : 3;
      final w = (c.maxWidth - 6 * (columns - 1)) / columns;
      return Wrap(spacing: 6, runSpacing: 6, children: [
        for (final item in shown)
          SizedBox(
            width: w,
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: text(item['url']) == null ? null : () => launchUrl(Uri.parse(text(item['url'])!), mode: LaunchMode.externalApplication),
              child: Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: raised,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(children: [
                  AspectRatio(
                    aspectRatio: 4 / 3,
                    child: text(item['image']) == null
                        ? Icon(LucideIcons.package, color: _color(item['color']) ?? muted)
                        : Image.network(text(item['image'])!, fit: BoxFit.contain, errorBuilder: (_, _, _) => Icon(LucideIcons.package, color: _color(item['color']) ?? muted)),
                  ),
                  const SizedBox(height: 4),
                  Text(text(item['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11)),
                  Text(
                    [item['price'] is num ? _money(item['price'] as num) : '—', if (intOf(item['count']) > 1) '×${item['count']}'].join(' '),
                    style: body(11, weight: FontWeight.w700),
                  ),
                ]),
              ),
            ),
          ),
      ]);
    });
  }
}
