part of 'chat.dart';

/// Риска «Нові повідомлення», кнопка вниз із лічильником і позначка прочитаного — лише до того,
/// до чого людина догорнула.
mixin _UnreadTrail on SafeState<ChatScreen> {
  /// Межа на мить відкриття: {after, first_id, count, far}. Живе, доки чат відкритий.
  Map<String, dynamic>? mark;
  int seen = 0;
  int below = 0;
  int lastRead = 0;
  bool placed = false;
  bool farSeen = false;
  Timer? _seenTimer;
  final listKey = GlobalKey();
  final cardKey = GlobalKey();

  List<Map<String, dynamic>> get messages;
  Map<int, GlobalKey> get bubbleKeys;
  ScrollController get scroll;
  int? get myId;

  List<Map<String, dynamic>>? get past;

  bool get atEnd => past == null && (!scroll.hasClients || scroll.position.pixels < 80);

  /// Перед цим повідомленням — риска.
  int? get lineAt {
    final m = mark;
    if (m == null || m['far'] == true) return null;
    final from = intOf(m['first_id']);
    for (final message in messages) {
      if (intOf(message['id']) >= from) return intOf(message['id']);
    }
    return null;
  }

  void armMark(dynamic value) {
    mark = value is Map ? mapOf(value) : null;
    seen = intOf(mark?['after']);
    below = lineAt == null ? 0 : intOf(mark?['count']);
    placed = lineAt == null;
    if (placed) return;
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_place()));
  }

  /// Список росте знизу, тож догортаємо до риски, не показуючи цього.
  Future<void> _place() async {
    final id = lineAt;
    for (var i = 0; id != null && i < 60 && mounted && scroll.hasClients; i++) {
      final target = bubbleKeys[id]?.currentContext;
      if (target != null && target.mounted) {
        final height = scroll.position.viewportDimension;
        final card = cardKey.currentContext?.size?.height ?? 0;
        await Scrollable.ensureVisible(target, alignment: (1 - (card + 24) / height).clamp(0.3, 1.0));
        break;
      }
      final position = scroll.position;
      if (position.pixels >= position.maxScrollExtent) break;
      scroll.jumpTo(math.min(position.pixels + position.viewportDimension * 0.8, position.maxScrollExtent));
      await WidgetsBinding.instance.endOfFrame;
    }
    if (!mounted) return;
    setState(() => placed = true);
    markRead();
  }

  Rect? _box(BuildContext? context) {
    final box = context?.findRenderObject();
    return box is RenderBox && box.attached && box.hasSize ? box.localToGlobal(Offset.zero) & box.size : null;
  }

  int _lastVisible() {
    final view = _box(listKey.currentContext);
    if (view == null) return 0;
    for (final message in messages.reversed) {
      final id = intOf(message['id']);
      final box = _box(bubbleKeys[id]?.currentContext);
      if (box == null) continue;
      if (box.bottom <= view.bottom + 8 || (box.height > view.height && box.top < view.bottom - 80)) return id;
    }
    return 0;
  }

  void onTrailScroll() {
    if (!placed || (_seenTimer?.isActive ?? false)) return;
    _seenTimer = Timer(const Duration(milliseconds: 250), markRead);
  }

  /// Нове прийшло, поки читають вище: лишаємо людину на тому самому рядку.
  void keepPlace() {
    if (atEnd || !placed) return;
    final id = _lastVisible();
    final was = _box(bubbleKeys[id]?.currentContext)?.top;
    if (was == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !scroll.hasClients) return;
      final now = _box(bubbleKeys[id]?.currentContext)?.top;
      if (now != null && (was - now).abs() > 0.5) scroll.jumpTo(scroll.position.pixels + was - now);
    });
  }

  void markRead() {
    if (!mounted || messages.isEmpty || !placed) return;
    // Вікно згорнуте (або бульбашка закрита) — людина цього ще не бачила.
    if (WidgetsBinding.instance.lifecycleState case AppLifecycleState.paused || AppLifecycleState.hidden) return;
    final incoming = [
      for (final m in messages)
        if (intOf(m['id']) > 0 && intOf(mapOf(m['user'])['id']) != myId) intOf(m['id']),
    ];
    final newest = intOf(messages.last['id']);
    final end = atEnd;
    final reached = end ? newest : _lastVisible();
    if (seen == 0 && lastRead == 0 && mark == null) seen = newest;
    seen = math.max(seen, reached);
    final left = end ? 0 : incoming.where((id) => id > seen).length;
    if (left != below) setState(() => below = left);
    if (seen <= lastRead || seen <= 0 || (mark != null && seen <= intOf(mark!['after']))) return;
    lastRead = seen;
    final session = AppScope.read(context).session;
    unawaited(session.api.post('/api/v1/messages/${widget.id}/read', {'message_id': seen}).then((_) => session.refreshCounters()).catchError((_) {}));
  }

  void toEnd() {
    setState(() => below = 0);
    // Далеко — стрибаємо майже до кінця, щоб не гортати сотні рядків анімацією.
    final near = scroll.position.viewportDimension * 2;
    if (scroll.position.pixels > near) scroll.jumpTo(near);
    unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 300), curve: Curves.easeOutCubic));
  }
}

class _UnreadLine extends StatelessWidget {
  const _UnreadLine({required this.count});
  final int count;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
        child: Row(children: [
          Expanded(child: Divider(height: 1, color: accent.withValues(alpha: 0.4))),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Text('${tr('Нові повідомлення')} · $count', style: body(12, color: accent, weight: FontWeight.w700)),
          ),
          Expanded(child: Divider(height: 1, color: accent.withValues(alpha: 0.4))),
        ]),
      );
}

/// Капсула над стрічкою: «↓ 12» унизу або «До першого непрочитаного» вгорі.
class _TrailPill extends StatelessWidget {
  const _TrailPill({required this.icon, required this.label, required this.onTap, this.hint});
  final IconData icon;
  final String label;
  final String? hint;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: hint ?? label,
        excludeSemantics: true,
        child: Material(
          color: primary,
          shape: const StadiumBorder(),
          child: InkWell(
            customBorder: const StadiumBorder(),
            onTap: onTap,
            child: Container(
              constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(icon, size: 16, color: onPrimary),
                const SizedBox(width: 6),
                Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13.5, color: onPrimary, weight: FontWeight.w700))),
              ]),
            ),
          ),
        ),
      );
}
