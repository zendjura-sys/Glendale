part of 'chat.dart';

/// Чат, відкритий на даті: окреме вікно навколо вибраного дня. Жива стрічка далі оновлюється під ним;
/// догорнули до кінця, написали чи натиснули «До останніх» — повертаємось до неї.
mixin _Past on SafeState<ChatScreen> {
  /// Повідомлення вікна, від давніших до новіших; null — показуємо живу стрічку.
  List<Map<String, dynamic>>? past;
  int _pastFrom = 0;
  bool _pastMore = false;
  bool _pastNewer = false;
  bool _pastLoading = false;
  ScrollController? _pastScroll;
  final _pastCenter = GlobalKey();

  List<Map<String, dynamic>> get messages;
  Map<int, GlobalKey> get bubbleKeys;
  Future<void> _jumpTo(int id);

  /// Те, що зараз на екрані.
  List<Map<String, dynamic>> get shown => past ?? messages;

  Future<void> pickDay(DateTime from) async {
    final now = DateTime.now();
    final day = await pickGlassDate(context: context, firstDate: DateTime(2025), lastDate: now, initialDate: from.isAfter(now) ? now : from, helpText: tr('Перейти до дати'));
    if (day != null && mounted) await openDay(day);
  }

  Future<void> openDay(DateTime day) async {
    final date = '${day.year}-${'${day.month}'.padLeft(2, '0')}-${'${day.day}'.padLeft(2, '0')}';
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/messages/${widget.id}/day?date=$date'));
      if (!mounted) return;
      final id = intOf(data['message_id']);
      if (id == 0) return toast(context, tr('Після цієї дати повідомлень немає.'));
      if (data['has_newer'] != true) {
        // До кінця менше сторінки: цей день уже є в живій стрічці.
        setState(leavePast);
        await WidgetsBinding.instance.endOfFrame;
        return await _jumpTo(id);
      }
      final scroll = ScrollController();
      scroll.addListener(_onPastScroll);
      final old = _pastScroll;
      setState(() {
        past = maps(data['messages']);
        _pastFrom = id;
        _pastMore = data['has_more'] == true;
        _pastNewer = true;
        _pastScroll = scroll;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) => old?.dispose());
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  /// Викликати всередині setState.
  void leavePast() {
    if (past == null) return;
    past = null;
    final old = _pastScroll;
    _pastScroll = null;
    WidgetsBinding.instance.addPostFrameCallback((_) => old?.dispose());
  }

  void replaceMessage(Map<String, dynamic> message) {
    for (final list in [messages, ?past]) {
      final index = list.indexWhere((m) => intOf(m['id']) == intOf(message['id']));
      if (index >= 0) list[index] = message;
    }
  }

  void dropMessages(Iterable<int> ids) {
    final gone = ids.toSet();
    for (final list in [messages, ?past]) {
      list.removeWhere((m) => gone.contains(intOf(m['id'])));
    }
  }

  void _onPastScroll() {
    final position = _pastScroll?.position;
    if (position == null || past == null) return;
    if (position.pixels < position.minScrollExtent + 400 && _pastMore) unawaited(_pastPage(older: true));
    if (position.pixels > position.maxScrollExtent - 400 && _pastNewer) unawaited(_pastPage(older: false));
    if (!_pastNewer && position.pixels >= position.maxScrollExtent - 1) setState(leavePast);
  }

  Future<void> _pastPage({required bool older}) async {
    final list = past;
    if (_pastLoading || list == null || list.isEmpty) return;
    _pastLoading = true;
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/messages/${widget.id}/history?${older ? 'before=${list.first['id']}' : 'after=${list.last['id']}'}'));
      // Поки вантажили, відкрили іншу дату або повернулись до останніх.
      if (!mounted || !identical(past, list)) return;
      setState(() {
        if (older) {
          list.insertAll(0, maps(data['messages']));
          _pastMore = data['has_more'] == true;
        } else {
          list.addAll(maps(data['messages']));
          _pastNewer = data['has_newer'] == true;
        }
      });
    } catch (_) {
      // Немає зв’язку — наступне гортання спробує знову.
    } finally {
      _pastLoading = false;
    }
  }

  /// Вибраний день — нульова точка: давніше росте вгору, новіше вниз, і нічого не стрибає.
  Widget pastView(Widget Function(Map<String, dynamic> message, Map<String, dynamic>? previous) row) {
    final list = past!;
    final at = math.max(0, list.indexWhere((m) => intOf(m['id']) >= _pastFrom));
    Widget item(int i) => Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: row(list[i], i > 0 ? list[i - 1] : null));
    return CustomScrollView(
      key: ObjectKey(_pastScroll),
      controller: _pastScroll,
      center: _pastCenter,
      slivers: [
        SliverList.builder(itemCount: at, itemBuilder: (_, i) => item(at - 1 - i)),
        SliverList.builder(key: _pastCenter, itemCount: list.length - at, itemBuilder: (_, i) => item(at + i)),
        const SliverPadding(padding: EdgeInsets.only(bottom: 12)),
      ],
    );
  }

  @override
  void dispose() {
    _pastScroll?.dispose();
    super.dispose();
  }
}
