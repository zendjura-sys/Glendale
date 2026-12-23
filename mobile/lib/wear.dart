import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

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

class _WearHomeState extends State<WearHome> {
  Map<String, dynamic>? pulse;
  Map<String, dynamic>? ready;
  Map<String, dynamic>? alerts;
  List<Map<String, dynamic>> chats = [];
  List<Map<String, dynamic>> notes = [];
  List<Map<String, dynamic>> friends = [];
  List<Map<String, dynamic>> calls = [];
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
    final round = MediaQuery.sizeOf(context).shortestSide / MediaQuery.sizeOf(context).longestSide > 0.92;
    // Режим людини (як на сайті й у телефоні): немає розділу — немає й його плитки на годиннику.
    final modules = widget.demo != null ? null : widget.session.modules;
    bool on(String key) => modules == null || modules.contains(key);
    final readyAllowed = on('party') && (widget.demo != null || widget.session.pluginOn('ready_to_play'));
    final event = mapOf(data?['next_event']);
    final at = DateTime.tryParse('${event['starts_at']}')?.toLocal();

    return Material(
      color: deep,
      child: SafeArea(
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: round ? 18 : 12, vertical: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                text(me?['first_name']) ?? text(me?['name']) ?? 'GameCon',
                textAlign: TextAlign.center,
                style: body(13, weight: FontWeight.w700),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 8),
              Expanded(
                // Оновлення — потягнути вниз (місце на екрані годинника — для вмісту, не для кнопки).
                child: RefreshIndicator(
                  onRefresh: () => _reload(),
                  child: SingleChildScrollView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.only(bottom: 18),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (alerts != null) ...[
                          _WearAlert(lines: AlertWidget.lines(alerts!, DateTime.now()), onTap: () => context.go('/alerts')),
                          if (AlertWidget.lines(alerts!, DateTime.now())['aw_since'] != '')
                            Padding(
                              padding: const EdgeInsets.only(bottom: 6),
                              child: GhostButton(
                                label: alerts!['shelter'] == true ? tr('Я вже не в укритті') : tr('Я в укритті'),
                                icon: LucideIcons.shield,
                                compact: true,
                                onPressed: busy ? null : () => _toggleShelter(alerts!['shelter'] != true),
                              ),
                            ),
                        ],
                        for (final c in calls) _WearCall(call: c, api: widget.session.api, onDone: _pollCalls),
                        if (on('music')) _WearMusic(demo: widget.demo?['music'] is Map ? mapOf(widget.demo!['music']) : null),
                        if (chats.isNotEmpty) _WearLabel(tr('Непрочитані')),
                        for (final chat in chats)
                          _WearTile(
                            icon: LucideIcons.messageCircle,
                            label: '${text(chat['title']) ?? tr('Бесіда')}: ${text(mapOf(chat['last_message'])['preview']) ?? ''}',
                            value: '${intOf(chat['unread'])}',
                            onTap: () async {
                              await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => WearChat(api: widget.session.api, chat: chat)));
                              unawaited(_reload(quiet: true));
                            },
                          ),
                        if (chats.isEmpty && messages > 0)
                          _WearTile(icon: LucideIcons.messagesSquare, label: tr('Чати'), value: '$messages', onTap: () => context.go('/messages')),
                        if (notes.isNotEmpty) ...[
                          _WearLabel(tr('Сповіщення')),
                          for (final n in notes) _WearNote(note: n),
                          Padding(
                            padding: const EdgeInsets.only(bottom: 6),
                            child: GhostButton(
                              label: tr('Прочитати все'),
                              icon: LucideIcons.checkCheck,
                              compact: true,
                              onPressed: () async {
                                try {
                                  await api!.post('/api/v1/notifications/read');
                                } catch (_) {}
                                unawaited(_reload(quiet: true));
                              },
                            ),
                          ),
                        ] else if (unreadNotes > 0)
                          _WearTile(icon: LucideIcons.bell, label: tr('Сповіщення'), value: '$unreadNotes', onTap: () => context.go('/notifications')),
                        // Хто з друзів зараз у грі (як «Зараз» у лобі).
                        for (final p in (data?['playing'] is List ? data!['playing'] as List : const []).whereType<Map>().take(3))
                          _WearTile(icon: LucideIcons.gamepad2, label: '${p['name']} · ${p['label'] ?? ''}', value: '', onTap: () => context.go('/friends?tab=online')),
                        if (data?['quests'] is Map)
                          _WearTile(
                            icon: LucideIcons.flag,
                            label: tr('Завдання дня'),
                            value: '${mapOf(data!['quests'])['done'] ?? 0}/${mapOf(data['quests'])['total'] ?? 0}',
                            onTap: () => context.go('/quests'),
                          ),
                        if (data?['season'] is Map)
                          _WearTile(
                            icon: LucideIcons.ticket,
                            label: tr('Сезон'),
                            value: tr('рівень {v}', {'v': mapOf(data!['season'])['level'] ?? 0}),
                            onTap: () => context.go('/season'),
                          ),
                        if (on('events') && at != null)
                          KeyedSubtree(
                            key: sections['event'],
                            child: _WearTile(
                              icon: LucideIcons.calendarDays,
                              label: text(event['title']) ?? tr('Найближча подія'),
                              value: '${at.hour.toString().padLeft(2, '0')}:${at.minute.toString().padLeft(2, '0')}',
                              onTap: () => showDialog<void>(
                                context: context,
                                builder: (context) => SimpleDialog(
                                  insetPadding: const EdgeInsets.all(12),
                                  title: Text(text(event['title']) ?? tr('Подія'), style: body(14)),
                                  children: [Center(child: Text('${at.day}.${at.month} · ${at.hour}:${at.minute.toString().padLeft(2, '0')}'))],
                                ),
                              ),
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
                        _WearTile(
                          icon: LucideIcons.usersRound,
                          label: friends.isEmpty ? tr('Друзі онлайн') : friends.map((f) => text(f['first_name']) ?? text(f['name']) ?? '').join(', '),
                          value: '$online',
                          onTap: () => context.go('/friends?tab=online'),
                        ),
                        if (readyAllowed) ...[
                          const SizedBox(height: 6),
                          PrimaryButton(
                            key: sections['party'],
                            label: readyOn ? tr('Зняти готовність') : tr('Готовий грати'),
                            icon: readyOn ? LucideIcons.circlePause : LucideIcons.gamepad2,
                            busy: busy,
                            compact: true,
                            onPressed: busy ? null : _toggleReady,
                          ),
                        ],
                        if (on('feed')) ...[
                          const SizedBox(height: 6),
                          WearCameraButton(session: widget.session),
                          const SizedBox(height: 6),
                          GhostButton(
                            label: tr('Стрічка'),
                            icon: LucideIcons.house,
                            compact: true,
                            onPressed: () => context.go('/feed'),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _WearTile extends StatelessWidget {
  const _WearTile({required this.icon, required this.label, required this.value, required this.onTap});
  final IconData icon;
  final String label;
  final String value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Material(
        color: card,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Row(
              children: [
                Icon(icon, size: 16, color: soft),
                const SizedBox(width: 8),
                Expanded(child: Text(label, style: body(12, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis)),
                Text(value, style: body(13, weight: FontWeight.w800, color: primary)),
              ],
            ),
          ),
        ),
      ),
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
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Material(
        color: color.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Icon(LucideIcons.siren, size: 15, color: color),
                const SizedBox(width: 6),
                Expanded(child: Text(lines['aw_status'] ?? '', style: body(12, weight: FontWeight.w700), maxLines: 2, overflow: TextOverflow.ellipsis)),
              ]),
              const SizedBox(height: 2),
              Text(
                [lines['aw_place'], lines['aw_since']].where((v) => v != null && v.isNotEmpty).join(' · '),
                style: body(11, color: muted),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _WearLabel extends StatelessWidget {
  const _WearLabel(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 6, 4, 4),
        child: Text(text, style: body(10.5, color: muted, weight: FontWeight.w700), textAlign: TextAlign.center),
      );
}

/// Сповіщення: хто й що (перший рядок), уривок — другим.
class _WearNote extends StatelessWidget {
  const _WearNote({required this.note});
  final Map<String, dynamic> note;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          decoration: BoxDecoration(color: card, borderRadius: BorderRadius.circular(14)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(text(note['text']) ?? '', style: body(11.5, weight: FontWeight.w600), maxLines: 2, overflow: TextOverflow.ellipsis),
            if (text(note['excerpt']) != null) Text(text(note['excerpt'])!, style: body(10.5, color: muted), maxLines: 2, overflow: TextOverflow.ellipsis),
          ]),
        ),
      );
}

/// Вхідний дзвінок: відповісти просто з годинника (мікрофон і динамік годинника) чи відхилити.
class _WearCall extends StatelessWidget {
  const _WearCall({required this.call, required this.api, required this.onDone});
  final Map<String, dynamic> call;
  final Api api;
  final Future<void> Function() onDone;

  @override
  Widget build(BuildContext context) {
    final title = text(call['title']) ?? text(mapOf(call['caller'])['name']) ?? tr('Дзвінок');
    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(color: green.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(16)),
      child: Column(children: [
        Text(tr('{v} дзвонить', {'v': title}), textAlign: TextAlign.center, style: body(12.5, weight: FontWeight.w700), maxLines: 2, overflow: TextOverflow.ellipsis),
        const SizedBox(height: 8),
        Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
          IconButton.filled(
            tooltip: tr('Відхилити'),
            style: IconButton.styleFrom(backgroundColor: danger),
            onPressed: () async {
              try {
                await api.post('/api/v1/calls/${intOf(call['id'])}/decline');
              } catch (_) {}
              await onDone();
            },
            icon: const Icon(LucideIcons.phoneOff, size: 18, color: Colors.white),
          ),
          IconButton.filled(
            tooltip: tr('Відповісти'),
            style: IconButton.styleFrom(backgroundColor: green),
            onPressed: () async {
              await VoiceCall.instance.answer(api, intOf(call['id']), intOf(call['conversation_id']), title, onError: (e) => toast(context, e));
              await onDone();
            },
            icon: const Icon(LucideIcons.phone, size: 18, color: Colors.white),
          ),
        ]),
      ]),
    );
  }
}

/// Пульт музики: що грає на телефоні чи ПК (Music Connect), назад / пауза / далі й гучність.
class _WearMusic extends StatelessWidget {
  const _WearMusic({this.demo});

  /// Демо для знімків: {device, title, artist, playing, volume}.
  final Map<String, dynamic>? demo;

  @override
  Widget build(BuildContext context) {
    final demo = this.demo;
    if (demo != null) {
      return _card(
        context,
        device: text(demo['device']) ?? 'GameCon',
        icon: LucideIcons.smartphone,
        track: demo,
        playing: demo['playing'] == true,
        volume: (demo['volume'] as num?)?.toDouble() ?? 0.7,
        command: (_, [_]) {},
      );
    }
    final connect = GameConnect.instance;
    if (connect == null) return const SizedBox.shrink();
    return ListenableBuilder(
      listenable: connect,
      builder: (context, _) {
        final d = connect.remote;
        final state = d?.state;
        if (d == null || state == null) return const SizedBox.shrink();
        return _card(
          context,
          device: d.name,
          icon: d.icon,
          track: state.track,
          playing: state.playing,
          volume: state.volume,
          command: (action, [value]) => connect.command(d.id, action, value),
        );
      },
    );
  }
}

Widget _card(
  BuildContext context, {
  required String device,
  required IconData icon,
  required Map<String, dynamic> track,
  required bool playing,
  required double volume,
  required void Function(String action, [num? value]) command,
}) {
    Widget button(IconData icon, String tip, VoidCallback onTap, {bool big = false}) => IconButton(
          tooltip: tip,
          onPressed: onTap,
          iconSize: big ? 26 : 18,
          style: big ? IconButton.styleFrom(backgroundColor: primary, foregroundColor: Colors.white) : null,
          icon: Icon(icon),
        );
    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 4),
      decoration: BoxDecoration(color: card, borderRadius: BorderRadius.circular(16)),
      child: Column(children: [
        Row(children: [
          Icon(icon, size: 12, color: muted),
          const SizedBox(width: 4),
          Expanded(child: Text(device, style: body(10, color: muted), maxLines: 1, overflow: TextOverflow.ellipsis)),
        ]),
        const SizedBox(height: 2),
        Text(text(track['title']) ?? '', textAlign: TextAlign.center, style: body(12.5, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
        if (text(track['artist']) != null) Text(text(track['artist'])!, textAlign: TextAlign.center, style: body(10.5, color: muted), maxLines: 1, overflow: TextOverflow.ellipsis),
        Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
          button(LucideIcons.skipBack, tr('Попередній'), () => command('prev')),
          button(playing ? LucideIcons.pause : LucideIcons.play, playing ? tr('Пауза') : tr('Грати'), () => command('toggle'), big: true),
          button(LucideIcons.skipForward, tr('Наступний'), () => command('next')),
        ]),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          button(LucideIcons.volume1, tr('Тихіше'), () => command('volume', (volume - 0.1).clamp(0.0, 1.0))),
          Text('${(volume * 100).round()}%', style: body(10.5, color: muted)),
          button(LucideIcons.volume2, tr('Гучніше'), () => command('volume', (volume + 0.1).clamp(0.0, 1.0))),
        ]),
      ]),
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

class _WearChatState extends State<WearChat> {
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
  Widget build(BuildContext context) {
    final round = MediaQuery.sizeOf(context).shortestSide / MediaQuery.sizeOf(context).longestSide > 0.92;
    return Material(
      color: deep,
      child: SafeArea(
        child: ListView(
          padding: EdgeInsets.symmetric(horizontal: round ? 18 : 10, vertical: 12),
          children: [
            Text(text(widget.chat['title']) ?? tr('Бесіда'), textAlign: TextAlign.center, style: body(12.5, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 6),
            for (final m in messages)
              Builder(builder: (_) {
                final mine = intOf(mapOf(m['user'])['id']) == meId;
                return Align(
                  alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 4),
                    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 6),
                    decoration: BoxDecoration(color: mine ? primary.withValues(alpha: 0.8) : card, borderRadius: BorderRadius.circular(12)),
                    child: Text(text(m['body']) ?? text(m['preview']) ?? '…', style: body(11.5)),
                  ),
                );
              }),
            const SizedBox(height: 6),
            ListenableBuilder(
              listenable: recorder,
              builder: (context, _) => Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                if (recorder.active)
                  IconButton(
                    tooltip: tr('Скасувати'),
                    icon: const Icon(LucideIcons.x, size: 18),
                    onPressed: () async {
                      await recorder.cancel();
                      if (mounted) setState(() {});
                    },
                  ),
                FilledButton.icon(
                  onPressed: sending ? null : _voice,
                  style: FilledButton.styleFrom(backgroundColor: recorder.active ? const Color(0xFFEF4444) : primary, visualDensity: VisualDensity.compact),
                  icon: Icon(recorder.active ? LucideIcons.send : LucideIcons.mic, size: 16),
                  label: Text(
                    recorder.active ? '${recorder.elapsed.inMinutes}:${(recorder.elapsed.inSeconds % 60).toString().padLeft(2, '0')}' : tr('Голосом'),
                    style: body(11.5, weight: FontWeight.w700),
                  ),
                ),
              ]),
            ),
            const SizedBox(height: 4),
            Wrap(alignment: WrapAlignment.center, spacing: 4, runSpacing: 4, children: [
              for (final r in replies())
                ActionChip(
                  label: Text(r, style: body(11)),
                  visualDensity: VisualDensity.compact,
                  onPressed: sending ? null : () => _send(r),
                ),
            ]),
            TextButton(onPressed: () => context.go('/messages/$id'), child: Text(tr('Відкрити повністю'), style: body(11, color: muted))),
          ],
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
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Material(
        color: card,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          onTap: () => context.go('/families/${text(f['slug']) ?? f['id']}'),
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Icon(LucideIcons.house, size: 15, color: soft),
                const SizedBox(width: 6),
                Expanded(child: Text(text(f['name']) ?? tr('Сім’я'), style: body(12, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis)),
                if (rating['place'] != null) Text('#${rating['place']}', style: body(12, weight: FontWeight.w800, color: primary)),
              ]),
              Text(tr('Баланс: {v}', {'v': widget['balance'] ?? 0}), style: body(10.5, color: muted)),
              if (next != null) Text('${next['title']} · $when', style: body(10.5, color: soft), maxLines: 1, overflow: TextOverflow.ellipsis),
            ]),
          ),
        ),
      ),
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

class _WearShiftState extends State<_WearShift> {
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
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(color: soon ? const Color(0xFF3B2A10) : card, borderRadius: BorderRadius.circular(14)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Icon(LucideIcons.timer, size: 15, color: soon ? gold : primary),
            const SizedBox(width: 6),
            Expanded(child: Text(text(widget.shift['title']) ?? tr('Зміна'), style: body(12, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis)),
          ]),
          if (status.isNotEmpty) Text(status, style: body(11, color: soon ? gold : muted)),
          const SizedBox(height: 6),
          if (widget.shift['checked_out_at'] != null)
            Text(tr('Зміну завершено ✅'), style: body(11, color: muted))
          else if (_checkedIn)
            GhostButton(label: tr('Закінчив'), icon: LucideIcons.square, compact: true, onPressed: _busy ? null : () => _act('check-out'))
          else
            PrimaryButton(label: tr('Почав'), icon: LucideIcons.play, compact: true, busy: _busy, onPressed: _busy ? null : () => _act('check-in')),
        ]),
      ),
    );
  }
}

