import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'alert_widget.dart';
import 'connect.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'voice_note.dart';
import 'voice_room.dart' show VoiceCall;
import 'widgets.dart';
import 'wear_actions.dart';
import 'wear_round.dart';

/// Збірка Wear OS (Google Play для годинників).
const wearBuild = bool.fromEnvironment('GC_WEAR');

/// Чи це круглий/квадратний екран годинника (Wear OS / малий wearable).
bool isWearFormFactor(BuildContext context) {
  // Окрема збірка для годинників (flavor wear, --dart-define=GC_WEAR=true) — завжди режим годинника.
  if (wearBuild) return true;
  final size = MediaQuery.sizeOf(context);
  // Wear: діагональ мала, сторона ≈ квадрат; телефони мають shortestSide ≥ ~360.
  return size.shortestSide <= 280 && size.longestSide <= 360;
}

/// GameCon на годиннику (Wear OS): вхідний дзвінок, тривога в моєму місці («Я в укритті»), пульт музики
/// (Music Connect — грає телефон чи ПК, годинник керує), непрочитані чати з короткими відповідями,
/// сповіщення, «Готовий грати» й друзі онлайн. Пуші годинник показує сам.
class WearHome extends StatefulWidget {
  const WearHome({required this.session, this.demo, super.key});
  final Session session;

  /// Демо-дані без мережі (знімки для Google Play): pulse, ready, alerts, chats, notes, friends, calls,
  /// family, music, name.
  final Map<String, dynamic>? demo;

  @override
  State<WearHome> createState() => _WearHomeState();
}

class _WearHomeState extends SafeState<WearHome> {
  Map<String, dynamic>? pulse;
  Map<String, dynamic>? ready;
  Map<String, dynamic>? alerts;
  List<Map<String, dynamic>> chats = [];
  List<Map<String, dynamic>> notes = [];
  List<Map<String, dynamic>> friends = [];
  List<Map<String, dynamic>> calls = [];

  /// Дзвінки, на які вже відповіли чи які відхилили тут.
  final handled = <int>{};
  Map<String, dynamic>? family;
  bool busy = false;
  Timer? ring;
  Timer? poll;

  final sections = {for (final name in ['party', 'shift', 'event']) name: GlobalKey()};
  String? pendingTile;

  void _tileLink() {
    final uri = widget.session.handoff;
    if (uri == null || uri.host != 'wear' || uri.pathSegments.length != 1) return;
    widget.session.consumeLink();
    pendingTile = uri.pathSegments.single;
    _focusTile();
  }

  void _focusTile() {
    if (pendingTile == null || pulse == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final target = sections[pendingTile]?.currentContext;
      pendingTile = null;
      if (target != null) Scrollable.ensureVisible(target, alignment: 0.5);
    });
  }

  void _syncTiles() {
    if (!mounted || !wearBuild || widget.demo != null) return;
    final session = widget.session;
    unawaited(updateWearTiles(wearTileLines(
      modules: session.modules ?? {},
      now: DateTime.now(),
      ready: session.pluginOn('ready_to_play') ? ready : null,
      shift: family?['shift'] is Map ? mapOf(family!['shift']) : null,
      event: pulse?['next_event'] is Map ? mapOf(pulse!['next_event']) : null,
    )));
  }

  Api? get api => widget.session.token == null ? null : widget.session.api;

  @override
  void initState() {
    super.initState();
    widget.session.addListener(_tileLink);
    _tileLink();
    final demo = widget.demo;
    if (demo != null) {
      pulse = demo['pulse'] is Map ? mapOf(demo['pulse']) : null;
      ready = demo['ready'] is Map ? mapOf(demo['ready']) : null;
      alerts = demo['alerts'] is Map ? mapOf(demo['alerts']) : null;
      chats = maps(demo['chats']);
      notes = maps(demo['notes']);
      friends = maps(demo['friends']);
      calls = maps(demo['calls']);
      family = demo['family'] is Map ? mapOf(demo['family']) : null;
      _focusTile();
      return;
    }
    WidgetsBinding.instance.addPostFrameCallback((_) => _reload());
    poll = Timer.periodic(const Duration(seconds: 45), (_) => _reload(quiet: true));
    // Дзвінки частіше: щоб вхідний не чекав.
    ring = Timer.periodic(const Duration(seconds: 6), (_) => _pollCalls());
  }

  Future<void> _pollCalls() async {
    final client = api;
    if (client == null) return;
    try {
      final next = maps((await client.get('/api/v1/calls/incoming'))['calls']);
      if (mounted && (next.length != calls.length)) setState(() => calls = next);
    } catch (_) {}
  }

  @override
  void dispose() {
    widget.session.removeListener(_tileLink);
    poll?.cancel();
    ring?.cancel();
    super.dispose();
  }

  Future<void> _reload({bool quiet = false}) async {
    final owner = widget.session.myId;
    final client = api;
    if (client == null) {
      if (mounted) setState(() => pulse = null);
      return;
    }
    try {
      Map<String, dynamic>? nextReady;
      try {
        nextReady = await client.get(Api.site('/ready'));
      } catch (_) {
        nextReady = null;
      }
      final nextPulse = await client.get('/api/v1/me/pulse-widget');
      // Тривоги — лише там, де розділ доступний (Україна); інакше просто без картки.
      Map<String, dynamic>? nextAlerts;
      try {
        nextAlerts = mapOf((await client.get(Api.site('/alerts/state')))['prefs']);
      } catch (_) {
        nextAlerts = null;
      }
      List<Map<String, dynamic>> nextChats = [];
      try {
        nextChats = maps((await client.get('/api/v1/messages'))['conversations']).where((c) => intOf(c['unread']) > 0).take(5).toList();
      } catch (_) {}
      List<Map<String, dynamic>> nextNotes = [];
      try {
        nextNotes = maps((await client.get('/api/v1/notifications'))['notifications']).where((n) => n['read_at'] == null).take(5).toList();
      } catch (_) {}
      List<Map<String, dynamic>> nextFriends = [];
      try {
        nextFriends = maps(mapOf((await client.get('/api/v1/friends?tab=online'))['users'])['data']).take(6).toList();
      } catch (_) {}
      Map<String, dynamic>? nextFamily;
      try {
        final list = maps((await client.get('/api/v1/me/family-widget'))['families']);
        nextFamily = list.where((f) => f['shift'] is Map).firstOrNull ?? list.firstOrNull;
      } catch (_) {}
      if (!mounted || widget.session.myId != owner) return;
      setState(() {
        family = nextFamily;
        pulse = nextPulse;
        ready = nextReady;
        alerts = nextAlerts;
        chats = nextChats;
        notes = nextNotes;
        friends = nextFriends;
      });
      _syncTiles();
      _focusTile();
      unawaited(_pollCalls());
    } catch (e) {
      if (!quiet && mounted) toast(context, e);
    }
  }

  Future<void> _toggleShelter(bool on) async {
    final client = api;
    if (client == null || busy) return;
    setState(() => busy = true);
    try {
      final data = await client.put(Api.site('/alerts/preferences'), {'shelter': on});
      if (mounted) setState(() => alerts = mapOf(data['prefs']));
      unawaited(AlertWidget.refresh(client));
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _toggleReady() async {
    final client = api;
    if (client == null || busy) return;
    setState(() => busy = true);
    try {
      final active = ready != null && ready!['mine'] is Map;
      final next = active ? await client.delete(Api.site('/ready')) : await client.put(Api.site('/ready'), {'minutes': 60});
      if (mounted) setState(() => ready = mapOf(next));
      _syncTiles();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = widget.demo?['name'] != null ? {'first_name': widget.demo!['name']} : widget.session.me;
    final data = pulse;
    final messages = intOf(data?['messages']);
    final unreadNotes = intOf(data?['notifications']);
    final online = intOf(data?['friends_online']);
    final readyOn = ready != null && ready!['mine'] is Map;
    // Режим людини (як на сайті й у телефоні): немає розділу — немає й його плитки на годиннику.
    final modules = widget.demo != null ? null : widget.session.modules;
    bool on(String key) => modules == null || modules.contains(key);
    final readyAllowed = on('party') && (widget.demo != null || widget.session.pluginOn('ready_to_play'));
    final event = mapOf(data?['next_event']);
    final at = DateTime.tryParse('${event['starts_at']}')?.toLocal();

    final demo = widget.demo;
    if (demo?['player'] == true) return WearPlayer(demo: mapOf(demo!['music']));
    final incoming = calls.where((c) => !handled.contains(intOf(c['id']))).firstOrNull;
    if (incoming != null) return _incoming(incoming);
    final list = _list(context, me, data, messages, unreadNotes, online, readyOn, readyAllowed, event, at, on);
    if (demo != null) return list;
    return ListenableBuilder(
      listenable: VoiceCall.instance,
      builder: (context, child) => VoiceCall.instance.active && VoiceCall.instance.kind == 'call' ? const _WearTalk() : child!,
      child: list,
    );
  }

  /// Дзвінок займає весь екран: відповісти просто з годинника (його мікрофон і динамік) чи відхилити.
  Widget _incoming(Map<String, dynamic> call) {
    final id = intOf(call['id']);
    final caller = mapOf(call['caller']);
    final title = text(call['title']) ?? text(caller['name']) ?? tr('Дзвінок');
    final u = MediaQuery.sizeOf(context).shortestSide / 227;
    Future<void> act(Future<Object?> Function() run) async {
      // Екран закривається одразу, навіть якщо мережа підвела: інакше дзвінок закрив би годинник.
      setState(() => handled.add(id));
      try {
        await run();
      } catch (_) {}
      await _pollCalls();
    }

    return WearCallFace(
      name: title,
      status: tr('Вхідний дзвінок'),
      avatar: text(caller['avatar_url']) ?? text(caller['avatar']),
      actions: [
        WearRoundButton(
          icon: LucideIcons.phoneOff,
          label: tr('Відхилити'),
          size: 56 * u,
          color: wearDanger,
          ink: Colors.black,
          onPressed: () => act(() => widget.session.api.post('/api/v1/calls/$id/decline')),
        ),
        WearRoundButton(
          icon: LucideIcons.phone,
          label: tr('Відповісти'),
          size: 56 * u,
          color: wearGreen,
          ink: Colors.black,
          onPressed: () => act(() => VoiceCall.instance.answer(widget.session.api, id, intOf(call['conversation_id']), title, onError: (e) => toast(context, e))),
        ),
      ],
    );
  }

  Widget _list(
    BuildContext context,
    Map<String, dynamic>? me,
    Map<String, dynamic>? data,
    int messages,
    int unreadNotes,
    int online,
    bool readyOn,
    bool readyAllowed,
    Map<String, dynamic> event,
    DateTime? at,
    bool Function(String key) on,
  ) {
    final now = DateTime.now();
    final alert = alerts == null ? null : AlertWidget.lines(alerts!, now);
    return WearList(
      subtitle: text(widget.demo?['time']) ?? _clock(now),
      title: text(me?['first_name']) ?? text(me?['name']) ?? 'GameCon',
      onRefresh: () => _reload(),
      edge: readyAllowed
          ? WearEdgeButton(
              key: sections['party'],
              label: readyOn ? tr('Зняти готовність') : tr('Готовий грати'),
              icon: readyOn ? LucideIcons.circlePause : LucideIcons.gamepad2,
              color: readyOn ? wearCard : null,
              busy: busy,
              onPressed: busy ? null : _toggleReady,
            )
          : null,
      children: [
        if (alert != null) ...[
          _WearAlert(lines: alert, onTap: () => context.go('/alerts')),
          if (alert['aw_since'] != '')
            WearPill(
              label: alerts!['shelter'] == true ? tr('Я вже не в укритті') : tr('Я в укритті'),
              icon: LucideIcons.shield,
              filled: alerts!['shelter'] != true,
              onPressed: busy ? null : () => _toggleShelter(alerts!['shelter'] != true),
            ),
        ],
        if (on('music')) _WearMusic(demo: widget.demo?['music'] is Map ? mapOf(widget.demo!['music']) : null),
        for (final chat in chats)
          WearTile(
            icon: LucideIcons.messageCircle,
            label: text(chat['title']) ?? tr('Бесіда'),
            detail: text(mapOf(chat['last_message'])['preview']),
            value: '${intOf(chat['unread'])}',
            onTap: () async {
              await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => WearChat(api: widget.session.api, chat: chat)));
              unawaited(_reload(quiet: true));
            },
          ),
        if (chats.isEmpty && messages > 0) WearTile(icon: LucideIcons.messagesSquare, label: tr('Чати'), value: '$messages', onTap: () => context.go('/messages')),
        if (notes.isNotEmpty) ...[
          for (final n in notes) WearTile(icon: LucideIcons.bell, color: gold, label: text(n['text']) ?? '', detail: text(n['excerpt'])),
          WearPill(
            label: tr('Прочитати все'),
            icon: LucideIcons.checkCheck,
            onPressed: () async {
              try {
                await api!.post('/api/v1/notifications/read');
              } catch (_) {}
              unawaited(_reload(quiet: true));
            },
          ),
        ] else if (unreadNotes > 0)
          WearTile(icon: LucideIcons.bell, color: gold, label: tr('Сповіщення'), value: '$unreadNotes', onTap: () => context.go('/notifications')),
        // Хто з друзів зараз у грі (як «Зараз» у лобі).
        for (final p in (data?['playing'] is List ? data!['playing'] as List : const []).whereType<Map>().take(3))
          WearTile(icon: LucideIcons.gamepad2, color: wearGreen, label: '${p['name']}', detail: text(p['label']), onTap: () => context.go('/friends?tab=online')),
        if (data?['quests'] is Map)
          WearTile(
            icon: LucideIcons.flag,
            label: tr('Завдання дня'),
            value: '${mapOf(data!['quests'])['done'] ?? 0}/${mapOf(data['quests'])['total'] ?? 0}',
            onTap: () => context.go('/quests'),
          ),
        if (data?['season'] is Map)
          WearTile(
            icon: LucideIcons.ticket,
            label: tr('Сезон'),
            detail: tr('рівень {v}', {'v': mapOf(data!['season'])['level'] ?? 0}),
            onTap: () => context.go('/season'),
          ),
        if (on('events') && at != null)
          KeyedSubtree(
            key: sections['event'],
            child: WearTile(
              icon: LucideIcons.calendarDays,
              label: text(event['title']) ?? tr('Найближча подія'),
              detail: '${at.day}.${at.month.toString().padLeft(2, '0')} · ${_clock(at)}',
            ),
          ),
        if (family != null && on('families')) ...[
          if (family!['shift'] is Map)
            _WearShift(
              key: sections['shift'],
              api: widget.session.api,
              slug: text(mapOf(family!['family'])['slug']) ?? '',
              shift: mapOf(family!['shift']),
              onDone: () => unawaited(_reload(quiet: true)),
            ),
          _WearFamily(widget: family!),
        ],
        WearTile(
          icon: LucideIcons.usersRound,
          color: wearGreen,
          label: tr('Друзі онлайн'),
          detail: friends.isEmpty ? null : friends.map((f) => text(f['first_name']) ?? text(f['name']) ?? '').join(', '),
          value: '$online',
          onTap: () => context.go('/friends?tab=online'),
        ),
        if (on('feed')) ...[
          WearCameraButton(session: widget.session),
          WearPill(label: tr('Стрічка'), icon: LucideIcons.house, onPressed: () => context.go('/feed')),
        ],
      ],
    );
  }
}

String _clock(DateTime at) => '${at.hour.toString().padLeft(2, '0')}:${at.minute.toString().padLeft(2, '0')}';

/// Розмова, на яку відповіли з годинника: мікрофон і «Завершити».
class _WearTalk extends StatelessWidget {
  const _WearTalk();

  @override
  Widget build(BuildContext context) {
    final call = VoiceCall.instance;
    final u = MediaQuery.sizeOf(context).shortestSide / 227;
    return WearCallFace(
      name: call.label,
      status: call.status == 'connecting' ? tr('Підключення…') : tr('Іде розмова'),
      pulse: false,
      actions: [
        WearRoundButton(
          icon: call.micOn ? LucideIcons.mic : LucideIcons.micOff,
          label: call.micOn ? tr('Вимкнути мікрофон') : tr('Увімкнути мікрофон'),
          size: 56 * u,
          color: call.micOn ? wearCard : Colors.white,
          ink: call.micOn ? wearInk : Colors.black,
          onPressed: call.toggleMic,
        ),
        WearRoundButton(icon: LucideIcons.phoneOff, label: tr('Завершити'), size: 56 * u, color: wearDanger, ink: Colors.black, onPressed: call.leave),
      ],
    );
  }
}

/// Тривога в моєму місці: колір типу тривоги, назва й скільки триває (ті самі рядки, що у віджеті).
class _WearAlert extends StatelessWidget {
  const _WearAlert({required this.lines, required this.onTap});
  final Map<String, String> lines;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final hex = (lines['aw_color'] ?? '#10B981').replaceFirst('#', '');
    final color = Color(int.tryParse('FF$hex', radix: 16) ?? 0xFF10B981);
    return WearTile(
      icon: LucideIcons.siren,
      color: Color.lerp(color, Colors.white, 0.25),
      label: lines['aw_status'] ?? '',
      detail: [lines['aw_place'], lines['aw_since']].where((v) => v != null && v.isNotEmpty).join(' · '),
      onTap: onTap,
    );
  }
}

/// Що грає на телефоні чи ПК (Music Connect): рядок із паузою, дотик відкриває пульт на весь екран.
class _WearMusic extends StatelessWidget {
  const _WearMusic({this.demo});

  /// Демо для знімків: {device, title, artist, playing, volume}.
  final Map<String, dynamic>? demo;

  @override
  Widget build(BuildContext context) => _WearRemote(
        demo: demo,
        builder: (context, now) => WearTile(
          icon: LucideIcons.music,
          label: text(now.track['title']) ?? '',
          detail: text(now.track['artist']) ?? now.device,
          onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => WearPlayer(demo: demo))),
          trailing: WearRoundButton(
            icon: now.playing ? LucideIcons.pause : LucideIcons.play,
            label: now.playing ? tr('Пауза') : tr('Грати'),
            size: 40,
            onPressed: () => now.command('toggle'),
          ),
        ),
      );
}

typedef _Playing = ({String device, IconData icon, Map<String, dynamic> track, String? cover, bool playing, double volume, void Function(String action, [num? value]) command});

/// Стан чужого плеєра: перемальовується разом із ним; нічого не грає — [empty].
class _WearRemote extends StatelessWidget {
  const _WearRemote({required this.builder, this.demo, this.empty = const SizedBox.shrink()});
  final Widget Function(BuildContext context, _Playing now) builder;
  final Map<String, dynamic>? demo;
  final Widget empty;

  @override
  Widget build(BuildContext context) {
    final demo = this.demo;
    if (demo != null) {
      return builder(context, (
        device: text(demo['device']) ?? 'GameCon',
        icon: LucideIcons.smartphone,
        track: demo,
        cover: null,
        playing: demo['playing'] == true,
        volume: (demo['volume'] as num?)?.toDouble() ?? 0.7,
        command: (_, [_]) {},
      ));
    }
    final connect = GameConnect.instance;
    if (connect == null) return empty;
    return ListenableBuilder(
      listenable: connect,
      builder: (context, _) {
        final d = connect.remote;
        final state = d?.state;
        if (d == null || state == null) return empty;
        return builder(context, (
          device: d.name,
          icon: d.icon,
          track: state.track,
          cover: state.cover,
          playing: state.playing,
          volume: state.volume,
          command: (action, [value]) => connect.command(d.id, action, value),
        ));
      },
    );
  }
}

/// Пульт музики на весь екран.
class WearPlayer extends StatelessWidget {
  const WearPlayer({this.demo, super.key});
  final Map<String, dynamic>? demo;

  @override
  Widget build(BuildContext context) => _WearRemote(
        demo: demo,
        empty: WearList(title: tr('Музика'), children: [
          WearTile(icon: LucideIcons.music, label: tr('Зараз нічого не грає')),
          WearPill(label: tr('Назад'), onPressed: () => Navigator.of(context).maybePop()),
        ]),
        builder: (context, now) => WearPlayerFace(
          device: now.device,
          icon: now.icon,
          title: text(now.track['title']) ?? '',
          artist: text(now.track['artist']),
          cover: now.cover,
          playing: now.playing,
          volume: now.volume,
          command: now.command,
          labels: [tr('Попередній'), now.playing ? tr('Пауза') : tr('Грати'), tr('Наступний'), tr('Тихіше'), tr('Гучніше')],
        ),
      );
}

/// Бесіда на годиннику: останні повідомлення й короткі відповіді одним дотиком.
class WearChat extends StatefulWidget {
  const WearChat({required this.api, required this.chat, this.demoMessages, this.demoMe, super.key});
  final Api api;
  final Map<String, dynamic> chat;

  /// Демо для знімків (без мережі).
  final List<Map<String, dynamic>>? demoMessages;
  final int? demoMe;

  @override
  State<WearChat> createState() => _WearChatState();
}

class _WearChatState extends SafeState<WearChat> {
  List<Map<String, dynamic>> messages = [];
  bool sending = false;
  int? meId;

  /// Голосове з годинника: дотик — запис, ще дотик — надіслати (утримувати палець на малому екрані незручно).
  final recorder = VoiceRecorder();

  @override
  void dispose() {
    recorder.dispose();
    super.dispose();
  }

  Future<void> _voice() async {
    if (sending) return;
    if (!recorder.active) {
      // На годиннику — менший бітрейт: файл легший для мобільного зв’язку.
      recorder.onLimit = _voice;
      final ok = await recorder.start(bitRate: 32000);
      if (!mounted) return;
      if (!ok) {
        toast(context, tr('Дозвольте доступ до мікрофона в налаштуваннях годинника.'));
        return;
      }
      unawaited(HapticFeedback.mediumImpact());
      setState(() {});
      return;
    }
    if (recorder.elapsed < const Duration(milliseconds: 700)) {
      await recorder.cancel();
      if (mounted) setState(() {});
      return;
    }
    final note = await recorder.finish();
    if (note == null || !mounted) return;
    setState(() => sending = true);
    try {
      await widget.api.upload(
        '/api/v1/messages/$id',
        {'voice_duration': '${note.seconds}', 'voice_waveform': jsonEncode(note.waveform)},
        [await http.MultipartFile.fromPath('voice', note.path, filename: 'voice.m4a')],
      );
      unawaited(HapticFeedback.lightImpact());
      await _load();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  int get id => intOf(widget.chat['id']);

  static List<String> replies() => [tr('Так'), tr('Ок'), tr('Вже йду'), tr('Зараз не можу'), tr('Наберу пізніше')];

  @override
  void initState() {
    super.initState();
    if (widget.demoMessages != null) {
      messages = widget.demoMessages!;
      meId = widget.demoMe;
      return;
    }
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final h = await widget.api.get('/api/v1/messages/$id');
      meId = intOf(mapOf(h['me'])['id']);
      final list = maps(mapOf(h['history'])['messages']);
      if (list.isNotEmpty) unawaited(widget.api.post('/api/v1/messages/$id/read', {'message_id': list.last['id']}).then((_) => null, onError: (_) => null));
      if (mounted) setState(() => messages = list.length > 6 ? list.sublist(list.length - 6) : list);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _send(String body) async {
    if (sending) return;
    setState(() => sending = true);
    try {
      await widget.api.post('/api/v1/messages/$id', {'body': body});
      await _load();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: recorder,
        builder: (context, _) {
          final time = '${recorder.elapsed.inMinutes}:${(recorder.elapsed.inSeconds % 60).toString().padLeft(2, '0')}';
          return WearList(
            title: text(widget.chat['title']) ?? tr('Бесіда'),
            edge: WearEdgeButton(
              label: recorder.active ? time : tr('Голосом'),
              icon: recorder.active ? LucideIcons.send : LucideIcons.mic,
              color: recorder.active ? wearDanger : null,
              ink: recorder.active ? Colors.black : Colors.white,
              busy: sending,
              onPressed: sending ? null : _voice,
            ),
            children: [
              for (final m in messages) _bubble(m),
              if (recorder.active)
                WearPill(
                  label: tr('Скасувати'),
                  icon: LucideIcons.x,
                  onPressed: () async {
                    await recorder.cancel();
                    if (mounted) setState(() {});
                  },
                )
              else ...[
                for (final r in replies()) WearPill(label: r, onPressed: sending ? null : () => _send(r)),
                WearPill(label: tr('Відкрити повністю'), icon: LucideIcons.maximize2, onPressed: () => context.go('/messages/$id')),
              ],
            ],
          );
        },
      );

  Widget _bubble(Map<String, dynamic> m) {
    final mine = intOf(mapOf(m['user'])['id']) == meId;
    const big = Radius.circular(18), small = Radius.circular(5);
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.8),
        child: Container(
          margin: const EdgeInsets.symmetric(horizontal: 6),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: mine ? wearFill : wearCard,
            borderRadius: BorderRadius.only(topLeft: big, topRight: big, bottomLeft: mine ? big : small, bottomRight: mine ? small : big),
          ),
          child: Text(text(m['body']) ?? text(m['preview']) ?? '…', style: body(13, color: wearInk)),
        ),
      ),
    );
  }
}

/// Сім'я на годиннику: назва, моє місце й баланс, найближча подія.
class _WearFamily extends StatelessWidget {
  const _WearFamily({required this.widget});
  final Map<String, dynamic> widget;

  @override
  Widget build(BuildContext context) {
    final f = mapOf(widget['family']);
    final rating = mapOf(widget['rating']);
    final next = widget['next_event'] is Map ? mapOf(widget['next_event']) : null;
    final at = DateTime.tryParse('${next?['starts_at']}')?.toLocal();
    final when = at == null ? '' : '${at.day.toString().padLeft(2, '0')}.${at.month.toString().padLeft(2, '0')} ${at.hour.toString().padLeft(2, '0')}:${at.minute.toString().padLeft(2, '0')}';
    return WearCard(
      onTap: () => context.go('/families/${text(f['slug']) ?? f['id']}'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Icon(LucideIcons.crown, size: 15, color: gold),
          const SizedBox(width: 7),
          Expanded(child: Text(text(f['name']) ?? tr('Сім’я'), style: body(13, color: wearInk, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis)),
          if (rating['place'] != null) Text('#${rating['place']}', style: body(13, weight: FontWeight.w800, color: gold)),
        ]),
        const SizedBox(height: 2),
        Text(tr('Баланс: {v}', {'v': widget['balance'] ?? 0}), style: body(11.5, color: wearMuted)),
        if (next != null) Text('${next['title']} · $when', style: body(11.5, color: wearMuted), maxLines: 1, overflow: TextOverflow.ellipsis),
      ]),
    );
  }
}

/// Зміна на годиннику: «Почав / Закінчив» одним дотиком, таймер до кінця і вібрація за 10 хвилин.
/// Сервер теж надсилає пуш за 10 хв (якщо годинник у кишені екраном вниз), а «Закінчив» одразу пише час у підсумок.
class _WearShift extends StatefulWidget {
  const _WearShift({super.key, required this.api, required this.slug, required this.shift, required this.onDone});
  final Api api;
  final String slug;
  final Map<String, dynamic> shift;
  final VoidCallback onDone;

  @override
  State<_WearShift> createState() => _WearShiftState();
}

class _WearShiftState extends SafeState<_WearShift> {
  Timer? _tick;
  bool _busy = false;
  bool _buzzed = false;

  DateTime? get _ends => DateTime.tryParse(text(widget.shift['ends_at']) ?? '')?.toLocal();
  DateTime? get _starts => DateTime.tryParse(text(widget.shift['starts_at']) ?? '')?.toLocal();
  bool get _checkedIn => widget.shift['checked_in_at'] != null && widget.shift['checked_out_at'] == null;

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(const Duration(seconds: 20), (_) => _check());
    _check();
  }

  void _check() {
    final ends = _ends;
    if (ends != null && _checkedIn && !_buzzed) {
      final left = ends.difference(DateTime.now());
      if (left <= const Duration(minutes: 10) && left > Duration.zero) {
        _buzzed = true;
        unawaited(HapticFeedback.heavyImpact());
        Future<void>.delayed(const Duration(milliseconds: 400), HapticFeedback.heavyImpact);
      }
    }
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  Future<void> _act(String what) async {
    if (_busy || widget.slug.isEmpty) return;
    setState(() => _busy = true);
    try {
      final res = await widget.api.post(Api.site('/f/${widget.slug}/shifts/${widget.shift['id']}/$what'));
      unawaited(HapticFeedback.mediumImpact());
      if (mounted && text(res['message']) != null) toast(context, text(res['message'])!);
      widget.onDone();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ends = _ends;
    final starts = _starts;
    final now = DateTime.now();
    String hm(Duration d) => d.inHours > 0 ? '${d.inHours}:${(d.inMinutes % 60).toString().padLeft(2, '0')}' : tr('{m} хв', {'m': d.inMinutes.clamp(0, 59)});
    final status = ends == null
        ? ''
        : _checkedIn
            ? tr('до кінця {t}', {'t': hm(ends.difference(now))})
            : (starts != null && starts.isAfter(now) ? tr('за {t}', {'t': hm(starts.difference(now))}) : tr('йде зараз'));
    final soon = _checkedIn && ends != null && ends.difference(now) <= const Duration(minutes: 10);
    final tint = soon ? gold : wearMuted;
    return WearCard(
      color: soon ? const Color(0xFF3B2A10) : wearCard,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(LucideIcons.timer, size: 15, color: tint),
          const SizedBox(width: 7),
          Expanded(child: Text(text(widget.shift['title']) ?? tr('Зміна'), style: body(13, color: wearInk, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis)),
        ]),
        if (status.isNotEmpty) Text(status, style: body(11.5, color: tint)),
        const SizedBox(height: 6),
        if (widget.shift['checked_out_at'] != null)
          Text(tr('Зміну завершено ✅'), style: body(11.5, color: wearMuted))
        else if (_checkedIn)
          WearPill(label: tr('Закінчив'), icon: LucideIcons.square, color: const Color(0xFF2A3142), onPressed: _busy ? null : () => _act('check-out'))
        else
          WearPill(label: tr('Почав'), icon: LucideIcons.play, filled: true, onPressed: _busy ? null : () => _act('check-in')),
      ]),
    );
  }
}
