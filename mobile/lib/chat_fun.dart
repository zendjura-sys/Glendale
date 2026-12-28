import 'core/safe_state.dart';
import 'ui/menu.dart';
import 'inline_format.dart';
import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'chat_bingo.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/big_text.dart';

/// Група 9 у чатах застосунку: міні-ігри, вогник серії, швидкі відповіді ШІ, пошук з голосовими.

/// Міні-гра в бульбашці: вікторина, «вгадай гру», хрестики-нулики. Перемога дає XP сезону.
class ChatGameCard extends StatefulWidget {
  const ChatGameCard({required this.message, required this.conversationId, required this.own, super.key});
  final Map<String, dynamic> message;
  final int conversationId;
  final bool own;

  @override
  State<ChatGameCard> createState() => _ChatGameCardState();
}

class _ChatGameCardState extends SafeState<ChatGameCard> {
  Map<String, dynamic>? local;
  bool busy = false;

  Map<String, dynamic> get game => local ?? mapOf(widget.message['game']);

  /// Відкрите поле бінго: хід суперника має з’явитися на ньому одразу.
  late final live = ValueNotifier(game);

  @override
  void didUpdateWidget(ChatGameCard old) {
    super.didUpdateWidget(old);
    // Новіший стан із чату важливіший за відповідь на власний хід.
    if (!identical(old.message['game'], widget.message['game'])) local = null;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) live.value = game;
    });
  }

  @override
  void dispose() {
    live.dispose();
    super.dispose();
  }

  Future<void> _openBingo() async {
    final me = AppScope.read(context).session.myId;
    if (!BingoGame(game, me).joined) await _move(const {});
    if (!mounted || !BingoGame(game, me).joined) return;
    live.value = game;
    await showGcSheet<void>(context, title: tr('Бінго вечора'), builder: (_) => BingoBoard(game: live, onMark: (phrase) => _move({'cell': phrase})));
  }

  Future<void> _move(Map<String, dynamic> body) async {
    setState(() => busy = true);
    try {
      final res = await AppScope.read(context).session.api.post(Api.site('/messages/${widget.conversationId}/messages/${widget.message['id']}/game'), body);
      if (!mounted) return;
      setState(() => local = mapOf(res['game']));
      live.value = game;
      if (res['won'] == true) toast(context, intOf(res['xp']) > 0 ? '${tr('Перемога!')} +${res['xp']} XP' : tr('Перемога!'));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final g = game;
    final me = AppScope.of(context).session.myId;
    final color = widget.own ? Colors.white : ink;
    if (g['kind'] == 'bingo') return BingoBubble(game: BingoGame(g, me), color: color, busy: busy, onOpen: _openBingo);
    if (g['kind'] == 'tictac') {
      final board = '${g['board'] ?? '---------'}'.split('');
      final winner = g['winner'];
      final myMark = g['x'] == me ? 'x' : (g['o'] == me ? 'o' : (g['o'] == null ? 'o' : null));
      final status = winner == 'draw'
          ? tr('Нічия')
          : winner != null
              ? tr('Переміг {v}', {'v': '${winner == 'x' ? g['x_name'] : g['o_name']}'})
              : (g['turn'] == myMark ? tr('Ваш хід') : tr('Хід суперника'));
      return SizedBox(
        width: 180,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Text(tr('Хрестики-нулики'), style: body(14, color: color, weight: FontWeight.w700)),
          const SizedBox(height: 6),
          GridView.count(
            crossAxisCount: 3,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 4,
            crossAxisSpacing: 4,
            children: [
              for (var i = 0; i < 9; i++)
                InkWell(
                  onTap: busy || winner != null || board[i] != '-' || myMark == null || g['turn'] != myMark ? null : () => _move({'cell': i}),
                  child: Container(
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(8)),
                    child: Text(board[i] == '-' ? '' : board[i].toUpperCase(), style: body(22, color: board[i] == 'x' ? const Color(0xFF9AA8FF) : const Color(0xFFFCA5A5), weight: FontWeight.w800)),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 6),
          Text(status, style: body(12.5, color: color.withValues(alpha: 0.8))),
        ]),
      );
    }
    final done = g['done'] == true;
    final answers = maps(g['answers']);
    final mine = answers.where((a) => a['user_id'] == me).firstOrNull;
    final options = (g['options'] as List?)?.map((e) => '$e').toList() ?? const <String>[];
    return SizedBox(
      width: 240,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Text(g['kind'] == 'guess' ? tr('Вгадай гру') : tr('Вікторина'), style: body(12, color: color.withValues(alpha: 0.7), weight: FontWeight.w700)),
        if (text(g['image']) != null)
          Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: ClipRRect(borderRadius: BorderRadius.circular(10), child: Image.network(text(g['image'])!, height: 120, width: 240, fit: BoxFit.cover))),
        Text(text(g['question']) ?? '', style: body(14.5, color: color, weight: FontWeight.w600)),
        const SizedBox(height: 6),
        for (var i = 0; i < options.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: InkWell(
              borderRadius: BorderRadius.circular(10),
              onTap: busy || done || mine != null ? null : () => _move({'option': i}),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  color: done && g['answer'] == i ? green.withValues(alpha: 0.25) : (mine?['option'] == i ? color.withValues(alpha: 0.2) : color.withValues(alpha: 0.08)),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(options[i], style: body(13.5, color: color)),
              ),
            ),
          ),
        if (done) Text(g['winner_name'] != null ? tr('Переміг {v}', {'v': '${g['winner_name']}'}) : tr('Ніхто не вгадав'), style: body(12.5, color: color.withValues(alpha: 0.8))),
      ]),
    );
  }
}

/// Текст повідомлення з власними емодзі групи (`:код:` → картинка).
Widget emojiText(String body0, Map<String, dynamic> emoji, TextStyle style) {
  return Text.rich(TextSpan(style: style, children: formattedSpans(body0, plain: emoji.isEmpty ? null : (part) => _emojiSpans(part, emoji))));
}

List<InlineSpan> _emojiSpans(String body0, Map<String, dynamic> emoji) {
  final spans = <InlineSpan>[];
  final re = RegExp(r':([a-z0-9_]{2,32}):');
  var at = 0;
  for (final m in re.allMatches(body0)) {
    final url = text(emoji[m.group(1)]);
    if (url == null) continue;
    if (m.start > at) spans.add(TextSpan(text: body0.substring(at, m.start)));
    spans.add(WidgetSpan(alignment: PlaceholderAlignment.middle, child: Image.network(url, width: 22, height: 22)));
    at = m.end;
  }
  if (at < body0.length) spans.add(TextSpan(text: body0.substring(at)));
  return spans;
}

/// Вогник серії з другом: скільки днів поспіль ви листуєтеся.
class StreakFlame extends StatefulWidget {
  const StreakFlame({required this.conversationId, super.key});
  final int conversationId;

  @override
  State<StreakFlame> createState() => _StreakFlameState();
}

class _StreakFlameState extends SafeState<StreakFlame> {
  Map<String, dynamic>? streak;

  @override
  void initState() {
    super.initState();
    unawaited(AppScope.read(context).session.api.get(Api.site('/messages/${widget.conversationId}/streak')).then((d) {
      if (mounted && d['streak'] is Map) setState(() => streak = mapOf(d['streak']));
    }).catchError((_) {}));
  }

  @override
  Widget build(BuildContext context) {
    final s = streak;
    if (s == null || intOf(s['count']) < 1) return const SizedBox.shrink();
    final risk = s['at_risk'] == true;
    return Tooltip(
      message: risk ? tr('Напишіть сьогодні, щоб не втратити серію') : tr('Серія: {n} дн. поспіль (рекорд {b})', {'n': '${s['count']}', 'b': '${s['best']}'}),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(LucideIcons.flame, size: 18, color: risk ? muted : const Color(0xFFFB923C)),
          Text('${s['count']}', style: body(13, color: risk ? muted : const Color(0xFFFB923C), weight: FontWeight.w800)),
        ]),
      ),
    );
  }
}

/// Швидкі відповіді ШІ над полем вводу (вимикаються в налаштуваннях голосу й чатів).
class SmartReplyChips extends StatefulWidget {
  const SmartReplyChips({required this.conversationId, required this.lastId, required this.onPick, super.key});
  final int conversationId;
  final int lastId;
  final ValueChanged<String> onPick;

  @override
  State<SmartReplyChips> createState() => _SmartReplyChipsState();
}

class _SmartReplyChipsState extends SafeState<SmartReplyChips> {
  List<String> replies = const [];
  int loadedFor = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant SmartReplyChips old) {
    super.didUpdateWidget(old);
    if (old.lastId != widget.lastId) _load();
  }

  void _load() {
    if (widget.lastId == 0 || widget.lastId == loadedFor) return;
    loadedFor = widget.lastId;
    unawaited(AppScope.read(context).session.api.get(Api.site('/messages/${widget.conversationId}/replies')).then((d) {
      if (mounted) setState(() => replies = (d['replies'] as List? ?? const []).map((e) => '$e').toList());
    }).catchError((_) {}));
  }

  @override
  Widget build(BuildContext context) {
    if (replies.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: grow(context, 40),
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        children: [
          for (final r in replies)
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: ActionChip(
                avatar: const Icon(LucideIcons.messageSquareText, size: 14),
                label: Text(r),
                onPressed: () {
                  setState(() => replies = const []);
                  widget.onPick(r);
                },
              ),
            ),
        ],
      ),
    );
  }
}

/// Пошук у бесіді: текст, голосові та вкладення.
Future<void> showChatSearch(BuildContext context, {required int conversationId, required void Function(int id) onJump}) =>
    showGcSheet<void>(context, title: tr('Пошук у чаті'), builder: (sheet) => _ChatSearch(conversationId: conversationId, onJump: (id) {
      Navigator.pop(sheet);
      onJump(id);
    }));

class _ChatSearch extends StatefulWidget {
  const _ChatSearch({required this.conversationId, required this.onJump});
  final int conversationId;
  final void Function(int id) onJump;

  @override
  State<_ChatSearch> createState() => _ChatSearchState();
}

class _ChatSearchState extends SafeState<_ChatSearch> {
  final controller = TextEditingController();
  List<Map<String, dynamic>>? results;
  String type = 'all';
  bool busy = false;
  int _revision = 0;
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    controller.dispose();
    super.dispose();
  }

  void _changed(String value, {String? filter}) {
    _debounce?.cancel();
    final revision = ++_revision;
    final q = value.trim();
    setState(() {
      type = filter ?? type;
      results = null;
      busy = type != 'all' || q.runes.length >= 2;
    });
    if (!busy) return;
    final params = Uri(queryParameters: {'type': type, 'q': q}).query;
    _debounce = Timer(q.isEmpty ? Duration.zero : const Duration(milliseconds: 350), () => unawaited(_search(params, revision)));
  }

  Future<void> _search(String params, int revision) async {
    try {
      final d = await AppScope.read(context).session.api.get(Api.site('/messages/${widget.conversationId}/search?$params'));
      if (mounted && revision == _revision) setState(() => results = maps(d['messages']));
    } catch (e) {
      if (mounted && revision == _revision) toast(context, e);
    } finally {
      if (mounted && revision == _revision) setState(() => busy = false);
    }
  }

  Widget _result(Map<String, dynamic> m) {
    final items = maps(m['attachments']).where((a) => type == 'all' ? a['type'] != 'video_note' : a['type'] == type);
    final term = controller.text.trim().toLowerCase();
    String? label(Map<String, dynamic> a) => text(a[a['type'] == 'voice' ? 'transcript' : 'name']);
    final item = items.where((a) => label(a)?.toLowerCase().contains(term) ?? false).firstOrNull ?? items.firstOrNull;
    final (icon, fallback) = switch (item?['type']) {
      'voice' => (LucideIcons.mic, tr('Голосове')),
      'image' => (LucideIcons.image, tr('Фото')),
      'file' => (LucideIcons.fileText, tr('Файл')),
      _ => (LucideIcons.messageSquare, ''),
    };
    final title = [if (item != null) label(item) ?? fallback, text(m['body'])].nonNulls.join(' · ');
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: item != null && item['type'] == 'image' && item['view_once'] != true && text(item['url']) != null
          ? NetImage(text(item['url']), width: 44, height: 44, radius: 8)
          : Icon(icon, size: 18, color: muted),
      title: Text(title, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(14)),
      subtitle: Text('${mapOf(m['user'])['name'] ?? ''} · ${ago(m['created_at'])}', style: body(12, color: muted)),
      onTap: () => widget.onJump(intOf(m['id'])),
    );
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(14, 0, 14, 20),
    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      GcField(controller: controller, label: tr('Текст, голосове або назва файла'), icon: LucideIcons.search, autofocus: true, dense: true, onChanged: _changed),
      const SizedBox(height: 8),
      Segmented(
        options: [SegmentOption('all', tr('Усі')), SegmentOption('image', tr('Фото')), SegmentOption('file', tr('Файли'))],
        selected: type,
        onSelect: (key) => _changed(controller.text, filter: key),
      ),
      const SizedBox(height: 8),
      if (busy) const LinearProgressIndicator(minHeight: 2),
      for (final m in results ?? const <Map<String, dynamic>>[]) _result(m),
      if (results?.isEmpty ?? false) Padding(padding: const EdgeInsets.all(12), child: Text(tr('Нічого не знайдено'), style: body(13, color: muted))),
    ]),
  );
}

/// Вибір міні-гри для чату.
Future<void> startChatGame(BuildContext context, int conversationId, void Function(Map<String, dynamic> message) onSent) async {
  final kind = await showGcSheet<String>(
    context,
    title: tr('Міні-гра'),
    builder: (sheet) => Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
      child: SheetActions(children: [
        SheetAction(icon: LucideIcons.circleHelp, label: tr('Вікторина'), onTap: () => Navigator.pop(sheet, 'trivia')),
        SheetAction(icon: LucideIcons.gamepad2, label: tr('Вгадай гру'), onTap: () => Navigator.pop(sheet, 'guess')),
        SheetAction(icon: LucideIcons.grid3x3, label: tr('Хрестики-нулики'), onTap: () => Navigator.pop(sheet, 'tictac')),
        SheetAction(icon: LucideIcons.partyPopper, label: tr('Бінго вечора'), onTap: () => Navigator.pop(sheet, 'bingo')),
      ]),
    ),
  );
  if (kind == null || !context.mounted) return;
  final extra = kind == 'bingo' ? await pickBingo(context) : const <String, dynamic>{};
  if (extra == null || !context.mounted) return;
  try {
    final res = await AppScope.read(context).session.api.post(Api.site('/messages/$conversationId/games'), {'kind': kind, ...extra});
    onSent(mapOf(res['message']));
  } catch (e) {
    if (context.mounted) toast(context, e);
  }
}
