import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';

/// Група 8B, як на сайті: ШІ-таймкоди ефіру з нарізкою, ШІ-обкладинки, медіакит,
/// «Кліп тижня» в іграх і вертикальні «Моменти» 9:16.

String _stamp(int s) {
  final h = s ~/ 3600, m = (s % 3600) ~/ 60, sec = s % 60;
  final mm = m.toString().padLeft(2, '0'), ss = sec.toString().padLeft(2, '0');
  return h > 0 ? '$h:$mm:$ss' : '$mm:$ss';
}

/// ШІ-таймкоди ефіру: сплески чату з назвами, «Нарізати» в «Моменти».
class LiveHighlightsBox extends StatefulWidget {
  const LiveHighlightsBox({required this.api, required this.id, required this.initial, super.key});
  final Api api;
  final int id;
  final List<Map<String, dynamic>> initial;

  @override
  State<LiveHighlightsBox> createState() => _LiveHighlightsBoxState();
}

class _LiveHighlightsBoxState extends SafeState<LiveHighlightsBox> {
  late List<Map<String, dynamic>> items = widget.initial;
  final cut = <int>{};
  bool busy = false;

  Future<void> _again() async {
    setState(() => busy = true);
    try {
      final r = await widget.api.post(Api.site('/livecast/${widget.id}/highlights'));
      if (mounted) setState(() => items = maps(r['highlights']));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _cut(Map<String, dynamic> h) async {
    final index = intOf(h['index']);
    final ok = await attempt(context, () => widget.api.post(Api.site('/livecast/${widget.id}/highlights/$index/cut')),
        success: tr('Нарізаємо — за хвилину «Момент» з’явиться в розділі.'));
    if (ok && mounted) setState(() => cut.add(index));
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Icon(LucideIcons.sparkles, size: 16, color: primary),
        const SizedBox(width: 6),
        Expanded(child: Text(tr('ШІ-таймкоди'), style: body(14, weight: FontWeight.w700))),
        TextButton(onPressed: busy ? null : _again, child: Text(busy ? tr('Шукаємо…') : tr('Знайти ще раз'), style: body(12.5, color: muted))),
      ]),
      if (items.isEmpty)
        Text(tr('Яскравих сплесків не знайшли: чат і подарунки йшли рівно. Мітки глядачів у записі допоможуть.'), style: body(12.5, color: muted))
      else
        for (final h in items)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(color: soft, borderRadius: BorderRadius.circular(12)),
              child: Row(children: [
                GestureDetector(
                  onTap: text(h['url']) == null ? null : () => context.push(text(h['url'])!),
                  child: Text(_stamp(intOf(h['at'])), style: body(12.5, color: primary, weight: FontWeight.w700)),
                ),
                const SizedBox(width: 10),
                Expanded(child: Text(text(h['label']) ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: body(13.5))),
                if (h['can_cut'] == true)
                  TextButton.icon(
                    onPressed: cut.contains(intOf(h['index'])) ? null : () => _cut(h),
                    icon: Icon(cut.contains(intOf(h['index'])) ? LucideIcons.check : LucideIcons.scissors, size: 16),
                    label: Text(cut.contains(intOf(h['index'])) ? tr('У «Моментах»') : tr('Нарізати'), style: body(12.5, weight: FontWeight.w600)),
                  ),
              ]),
            ),
          ),
    ]);
  }
}

/// ШІ-обкладинка (ефір, допис, «Момент») у стилі гри з підписом.
class CoverButton extends StatefulWidget {
  const CoverButton({required this.api, required this.target, required this.onDone, this.id, this.title, this.game, super.key});
  final Api api;
  final String target;
  final int? id;
  final String? title;
  final String? game;
  final ValueChanged<String> onDone;

  @override
  State<CoverButton> createState() => _CoverButtonState();
}

class _CoverButtonState extends SafeState<CoverButton> {
  bool busy = false;

  @override
  Widget build(BuildContext context) {
    if (!AppScope.read(context).session.pluginOn('stream_covers')) return const SizedBox.shrink();
    return GhostButton(
      label: busy ? tr('Малюємо…') : tr('ШІ-обкладинка'),
      icon: LucideIcons.imagePlus,
      compact: true,
      expand: false,
      onPressed: busy
          ? null
          : () async {
              setState(() => busy = true);
              try {
                final r = await widget.api.post(Api.site('/covers'), {
                  'target': widget.target,
                  if (widget.id != null) 'id': widget.id,
                  if (widget.title != null) 'title': widget.title,
                  if (widget.game != null) 'game': widget.game,
                });
                final url = text(r['url']);
                if (url != null) widget.onDone(url);
              } catch (e) {
                if (context.mounted) toast(context, e);
              } finally {
                if (mounted) setState(() => busy = false);
              }
            },
    );
  }
}

/// Дії автора «Моменту»: вертикальна версія 9:16 і ШІ-обкладинка; завантаження готової 9:16 — усім.
class MomentMediaActions extends StatefulWidget {
  const MomentMediaActions({required this.api, required this.moment, super.key});
  final Api api;
  final Map<String, dynamic> moment;

  @override
  State<MomentMediaActions> createState() => _MomentMediaActionsState();
}

class _MomentMediaActionsState extends SafeState<MomentMediaActions> {
  Map<String, dynamic> get m => widget.moment;

  Future<void> _vertical() async {
    final mode = await showGcSheet<String>(
      context,
      title: tr('Для TikTok і Shorts'),
      subtitle: tr('Вертикально 9:16 з субтитрами й посиланням на ваш профіль у GameCon.'),
      builder: (sheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        PrimaryButton(label: tr('Обрізати по центру'), icon: LucideIcons.crop, onPressed: () => Navigator.pop(sheet, 'crop')),
        const SizedBox(height: 8),
        GhostButton(label: tr('Увесь кадр на розмитому тлі'), icon: LucideIcons.smartphone, onPressed: () => Navigator.pop(sheet, 'fit')),
      ]),
    );
    if (mode == null || !mounted) return;
    final ok = await attempt(context, () => widget.api.post(Api.site('/moments/${m['id']}/vertical'), {'mode': mode, 'subtitles': true}),
        success: tr('Готуємо вертикальну версію з субтитрами — оновіть розділ за хвилину.'));
    if (ok && mounted) setState(() => m['vertical_status'] = 'processing');
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.read(context).session;
    final vertical = text(m['vertical']);
    final mine = m['mine'] == true;
    final buttons = <Widget>[
      if (vertical != null)
        GhostButton(
          label: tr('Вертикально 9:16'),
          icon: LucideIcons.download,
          compact: true,
          expand: false,
          onPressed: () => launchUrl(Uri.parse(vertical), mode: LaunchMode.externalApplication),
        ),
      if (m['can_vertical'] == true)
        m['vertical_status'] == 'processing'
            ? Padding(padding: const EdgeInsets.all(8), child: Text(tr('Готуємо 9:16…'), style: body(12.5, color: muted)))
            : GhostButton(
                label: vertical != null ? tr('Переробити 9:16') : tr('Для TikTok і Shorts'),
                icon: LucideIcons.smartphone,
                compact: true,
                expand: false,
                onPressed: _vertical,
              ),
      if (mine && session.pluginOn('stream_covers'))
        CoverButton(api: widget.api, target: 'moment', id: intOf(m['id']), onDone: (url) => setState(() => m['thumbnail'] = url)),
    ];
    if (buttons.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
      child: Wrap(spacing: 8, runSpacing: 8, children: buttons),
    );
  }
}

/// «Кліп тижня» в грі: голосування (без гри — вибір гри).
class GameVoteSection extends StatefulWidget {
  const GameVoteSection({required this.api, required this.board, required this.onPickGame, required this.card, super.key});
  final Api api;
  final Map<String, dynamic>? board;
  final ValueChanged<String> onPickGame;

  /// Картка «Моменту» з екрана «Моменти» (з кнопкою голосу під нею).
  final Widget Function(Map<String, dynamic> moment) card;

  @override
  State<GameVoteSection> createState() => _GameVoteSectionState();
}

class _GameVoteSectionState extends SafeState<GameVoteSection> {
  late Map<String, dynamic>? board = widget.board;
  List<Map<String, dynamic>>? games;

  @override
  void initState() {
    super.initState();
    if (board == null) {
      widget.api.get(Api.site('/moments/votes')).then((r) {
        if (mounted) setState(() => games = maps(r['games']));
      }).catchError((_) {
        if (mounted) setState(() => games = const []);
      });
    }
  }

  @override
  void didUpdateWidget(covariant GameVoteSection old) {
    super.didUpdateWidget(old);
    if (old.board != widget.board) board = widget.board;
  }

  Future<void> _vote(Map<String, dynamic> m) async {
    final b = board;
    if (b == null) return;
    final game = mapOf(b['game']);
    try {
      final r = intOf(b['mine']) == intOf(m['id'])
          ? await widget.api.delete(Api.site('/moments/votes/${game['id']}'))
          : await widget.api.post(Api.site('/moments/${m['id']}/vote'));
      if (mounted) setState(() => board = r);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = board;
    if (b == null) {
      final list = games;
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Icon(LucideIcons.vote, size: 18, color: primary),
              const SizedBox(width: 8),
              Expanded(child: Text(tr('Кліп тижня в іграх'), style: body(15, weight: FontWeight.w700))),
            ]),
            const SizedBox(height: 6),
            Text(tr('Оберіть гру й віддайте голос найкращому «Моменту» тижня. Щопонеділка переможець кожної гри отримує бейдж і місце в лобі в усіх.'),
                style: body(12.5, color: muted)),
            const SizedBox(height: 10),
            if (list == null)
              const LoadingSkeleton(id: 'clip_week', like: SkeletonLike.chips, rows: 1)
            else if (list.isEmpty)
              Text(tr('Цього тижня ще немає кліпів з іграми'), style: body(13, color: muted))
            else
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final g in list)
                  ActionChip(
                    label: Text('${g['name']} · ${g['moments']}', style: body(13)),
                    onPressed: () => widget.onPickGame(text(g['slug']) ?? ''),
                  ),
              ]),
          ]),
        ),
      ]);
    }
    final winner = mapOf(b['winner']);
    final candidates = maps(b['candidates']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(LucideIcons.vote, size: 18, color: primary),
            const SizedBox(width: 8),
            Expanded(child: Text(tr('Кліп тижня: {game}', {'game': mapOf(b['game'])['name']}), style: body(15, weight: FontWeight.w700))),
          ]),
          const SizedBox(height: 4),
          Text(tr('Один голос на гру. Підсумок — у понеділок.'), style: body(12.5, color: muted)),
          if (winner.isNotEmpty) ...[
            const SizedBox(height: 8),
            Pill(
              label: tr('Минулого тижня: «{title}» · {n} голосів', {'title': mapOf(winner['moment'])['title'], 'n': winner['votes']}),
              icon: LucideIcons.trophy,
              color: gold,
            ),
          ],
        ]),
      ),
      const SizedBox(height: 12),
      if (candidates.isEmpty)
        EmptyState(icon: LucideIcons.vote, title: tr('За цю гру поки немає кліпів тижня'), text: tr('Додайте свій «Момент» — і голосування почнеться.')),
      for (final m in candidates)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            widget.card(m),
            if (m['can_vote'] == true) ...[
              const SizedBox(height: 6),
              intOf(b['mine']) == intOf(m['id'])
                  ? PrimaryButton(label: tr('Ваш голос · {n}', {'n': m['votes']}), icon: LucideIcons.check, compact: true, onPressed: () => _vote(m))
                  : GhostButton(label: tr('Голосувати · {n}', {'n': m['votes']}), icon: LucideIcons.vote, compact: true, onPressed: () => _vote(m)),
            ],
          ]),
        ),
    ]);
  }
}

/// Медіакит стримера: аудиторія, ефіри й «Моменти» для спонсорів — посиланням чи PDF.
class MediaKitScreen extends StatefulWidget {
  const MediaKitScreen({super.key});

  @override
  State<MediaKitScreen> createState() => _MediaKitScreenState();
}

class _MediaKitScreenState extends SafeState<MediaKitScreen> {
  Map<String, dynamic>? kit;
  Object? error;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await api.get(Api.site('/media-kit'));
      if (mounted) setState(() => kit = mapOf(r['kit']));
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<void> _share(bool value) async {
    try {
      final r = await api.patch(Api.site('/media-kit'), {'public': value});
      if (mounted) setState(() => kit = mapOf(r['kit']));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Widget _stat(IconData icon, String label, Object? value) => Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: soft, borderRadius: BorderRadius.circular(14)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
          Row(children: [
            Icon(icon, size: 13, color: muted),
            const SizedBox(width: 4),
            Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11, color: muted))),
          ]),
          const SizedBox(height: 2),
          Text(compact(value), style: display(20)),
        ]),
      );

  Widget _grid(List<Widget> children) => GridView.count(
        crossAxisCount: 2,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        mainAxisSpacing: 8,
        crossAxisSpacing: 8,
        childAspectRatio: 2.2,
        children: children,
      );

  @override
  Widget build(BuildContext context) {
    final k = kit;
    if (k == null) {
      return Scaffold(
        appBar: AppBar(title: Text(tr('Медіакит'))),
        body: error != null ? EmptyState(icon: LucideIcons.briefcaseBusiness, title: tr('Медіакит недоступний'), text: '$error') : const ScreenSkeleton(id: 'media_kit', like: SkeletonLike.stats),
      );
    }
    final audience = mapOf(k['audience']);
    final streams = mapOf(k['streams']);
    final moments = k['moments'] is Map ? mapOf(k['moments']) : null;
    final url = text(k['url']) ?? '';
    final public = k['public'] == true;
    return Scaffold(
      appBar: AppBar(title: Text(tr('Медіакит'))),
      body: ScreenScroll(onRefresh: _load, children: [
        PageTitle(tr('Медіакит стримера'), subtitle: tr('Аудиторія, ефіри й «Моменти» на одній сторінці для спонсорів.')),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: public,
              onChanged: _share,
              title: Text(tr('Відкрити за посиланням'), style: body(14, weight: FontWeight.w600)),
              subtitle: Text(public ? url : tr('Поки бачите лише ви.'), style: body(12, color: muted)),
            ),
            Wrap(spacing: 8, runSpacing: 8, children: [
              if (public)
                GhostButton(
                  label: tr('Копіювати посилання'),
                  icon: LucideIcons.copy,
                  compact: true,
                  expand: false,
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: url));
                    toast(context, tr('Скопійовано'));
                  },
                ),
              GhostButton(
                label: 'PDF',
                icon: LucideIcons.printer,
                compact: true,
                expand: false,
                onPressed: () => launchUrl(Uri.parse('$url?print=1'), mode: LaunchMode.externalApplication),
              ),
            ]),
          ]),
        ),
        const SizedBox(height: 14),
        Text(tr('Аудиторія'), style: body(13, color: muted, weight: FontWeight.w700)),
        const SizedBox(height: 8),
        _grid([
          _stat(LucideIcons.eye, tr('Пік глядачів'), audience['peak_viewers']),
          _stat(LucideIcons.eye, tr('У середньому за 30 днів'), audience['avg_viewers_30d']),
          _stat(LucideIcons.messageSquare, tr('Глядачів у чаті'), audience['chatters']),
          _stat(LucideIcons.users, tr('Друзі й підписники'), intOf(audience['friends']) + intOf(audience['subscribers'])),
        ]),
        const SizedBox(height: 14),
        Text(tr('Ефіри'), style: body(13, color: muted, weight: FontWeight.w700)),
        const SizedBox(height: 8),
        _grid([
          _stat(LucideIcons.radio, tr('Ефірів усього'), streams['total']),
          _stat(LucideIcons.calendarClock, tr('Годин в ефірі'), streams['hours']),
          _stat(LucideIcons.heart, tr('Вподобань'), streams['likes']),
          _stat(LucideIcons.messageSquare, tr('Повідомлень у чаті'), streams['messages']),
        ]),
        if (maps(streams['categories']).isNotEmpty) ...[
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final c in maps(streams['categories'])) Pill(label: '${c['name']} · ${c['streams']}'),
          ]),
        ],
        if (moments != null) ...[
          const SizedBox(height: 14),
          Text(tr('«Моменти»'), style: body(13, color: muted, weight: FontWeight.w700)),
          const SizedBox(height: 8),
          _grid([
            _stat(LucideIcons.clapperboard, tr('Кліпів'), moments['total']),
            _stat(LucideIcons.trophy, tr('«Кліп тижня»'), moments['clip_wins']),
          ]),
        ],
      ]),
    );
  }
}

/// Блок лобі: переможці «Кліпу тижня» в іграх.
class LobbyClipGames extends StatelessWidget {
  const LobbyClipGames({required this.items, super.key});
  final List<Map<String, dynamic>> items;

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Icon(LucideIcons.trophy, size: 16, color: gold),
        const SizedBox(width: 6),
        Text(tr('Кліп тижня в іграх'), style: body(14, weight: FontWeight.w700)),
      ]),
      const SizedBox(height: 8),
      for (final c in items.take(3))
        InkWell(
          onTap: () => context.push(text(c['href']) ?? '/moments'),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: SizedBox(
                  width: 64,
                  height: 36,
                  child: text(c['thumbnail']) != null ? NetImage(text(c['thumbnail'])) : Container(color: soft, child: Icon(LucideIcons.clapperboard, size: 16, color: muted)),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text(c['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13.5, weight: FontWeight.w600)),
                  Text('${mapOf(c['game'])['name']} · ${mapOf(c['user'])['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
                ]),
              ),
              Text(tr('{n} голосів', {'n': c['votes']}), style: body(12, color: primary, weight: FontWeight.w700)),
            ]),
          ),
        ),
    ]);
  }
}
