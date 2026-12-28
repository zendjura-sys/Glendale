import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'listen_rooms.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'i18n.dart';
import 'skeletons.dart';

/// Почати спільне прослуховування (з треку або з чату) і відкрити кімнату.
Future<void> startListening(BuildContext context, {int? trackId, int? conversationId}) async {
  final api = AppScope.read(context).session.api;
  try {
    final result = await api.post('/api/v1/music/together', {'track_id': ?trackId, 'conversation_id': ?conversationId});
    final code = text(result['code']);
    if (code != null && context.mounted) context.push('/listen/$code');
  } catch (e) {
    if (context.mounted) toast(context, e);
  }
}

/// Слухаємо разом: один трек синхронно в усіх, спільна черга.
/// Звук іде через спільний плеєр застосунку (працює у фоні), екран лише тримає його в такт із ведучим.
class ListenScreen extends StatefulWidget {
  const ListenScreen({required this.code, super.key});
  final String code;

  @override
  State<ListenScreen> createState() => _ListenScreenState();
}

class _ListenScreenState extends SafeState<ListenScreen> with FirstLoad {
  /// На скільки секунд можна розійтися з ведучим, перш ніж підтягнутися.
  static const _drift = 1.5;

  Map<String, dynamic>? party;
  List<Map<String, dynamic>> friends = [];
  List<Map<String, dynamic>> results = [];
  List<Map<String, dynamic>> stations = [];
  final search = TextEditingController();
  final chat = TextEditingController();
  Timer? _poll;
  Timer? _debounce;
  int _offset = 0;
  bool synced = true;
  DateTime _lastNext = DateTime.fromMillisecondsSinceEpoch(0);

  Api get api => AppScope.read(context).session.api;
  TrackPlayer get player => AppScope.read(context).player;
  String get base => '/api/v1/listen/${widget.code}';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final data = await api.get(base);
      if (!mounted) return;
      friends = maps(data['friends']);
      _apply(mapOf(data['party']));
      _search();
      if (room.isNotEmpty) _stations();
    } catch (e) {
      loadFailed(e, first: party == null);
    }
    if (!mounted) return;
    // Кімната групи живе швидше (чат, реакції) — опитуємо що 2 с.
    _poll?.cancel();
    _poll = Timer.periodic(Duration(seconds: room.isNotEmpty ? 2 : 3), (_) => _refresh());
  }

  @override
  void dispose() {
    _poll?.cancel();
    _debounce?.cancel();
    search.dispose();
    chat.dispose();
    super.dispose();
  }

  Map<String, dynamic> get state => mapOf(party?['state']);

  /// Кімната групи чи друзів: діджей, пропозиції, чат, реакції (порожньо — звичайне «Слухаємо разом»).
  Map<String, dynamic> get room => mapOf(party?['room']);

  /// Де трек має бути зараз за годинником сервера (секунди).
  double get expected {
    final s = state;
    final position = (s['position'] as num?)?.toDouble() ?? 0;
    if (s['playing'] != true) return position;
    final now = DateTime.now().millisecondsSinceEpoch + _offset;
    return position + (now - intOf(s['state_ms'])) / 1000;
  }

  void _apply(Map<String, dynamic> fresh) {
    if (fresh.isEmpty) return;
    final s = mapOf(fresh['state']);
    if (s.isNotEmpty) _offset = intOf(s['server_ms']) - DateTime.now().millisecondsSinceEpoch;
    setState(() => party = {...?party, ...fresh});
    _sync();
  }

  Future<void> _refresh() async {
    try {
      _apply(await api.get('$base/state'));
    } on ApiException catch (e) {
      // Діджей прибрав із кімнати — більше не опитуємо.
      if (e.status == 403 && mounted) {
        _poll?.cancel();
        toast(context, e.message);
        if (context.canPop()) context.pop();
      }
    } catch (_) {}
  }

  Future<void> _stations() async {
    try {
      final data = await api.get(Api.site('/music/rooms'));
      if (mounted) setState(() => stations = maps(data['stations']));
    } catch (_) {}
  }

  /// Підлаштовуємо плеєр під стан кімнати; трек дограв — беремо наступний із черги.
  Future<void> _sync() async {
    final p = party;
    if (p == null || p['ended'] == true || !synced) return;
    final track = mapOf(state['track']);
    final playing = state['playing'] == true;
    if (track.isEmpty) {
      if (player.playing) await player.toggle();
      return;
    }
    final duration = intOf(track['duration']);
    // Радіо (duration 0) не дограє й не перемотується — лише грає чи ні.
    if (playing && duration > 0 && expected >= duration - 0.5) {
      final wait = p['is_host'] == true ? 0 : 2;
      if (DateTime.now().difference(_lastNext).inSeconds > 3 && expected >= duration + wait) {
        _lastNext = DateTime.now();
        try {
          _apply(await api.post('$base/next'));
        } catch (_) {}
      }
      return;
    }
    if (!player.isCurrentCard(track)) {
      if (playing) {
        await player.playList([track], 0, extend: false);
        if (duration > 0) await player.seek(Duration(milliseconds: (expected * 1000).round()));
      }
      return;
    }
    if (player.playing != playing) await player.toggle(forcePlay: playing);
    if (playing && duration > 0 && (player.position.inMilliseconds / 1000 - expected).abs() > _drift) {
      await player.seek(Duration(milliseconds: (expected * 1000).round()));
    }
  }

  Future<void> _act(Future<Map<String, dynamic>> Function() action) async {
    try {
      _apply(await action());
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _search() async {
    final q = search.text.trim();
    try {
      final data = await api.get(Api.site('/music/search?scope=all&q=${Uri.encodeQueryComponent(q)}'));
      if (mounted && q == search.text.trim()) setState(() => results = maps(data['tracks']).where((t) => t['source'] == 'local').toList());
    } catch (_) {}
  }

  Future<void> _invite() async {
    await showGcSheet<void>(
      context,
      title: tr('Запросити друзів'),
      subtitle: tr('Кожному прийде повідомлення з посиланням.'),
      builder: (sheet) => Column(children: [
        if (friends.isEmpty) QuietEmpty(icon: LucideIcons.usersRound, text: tr('Друзів поки немає.')),
        for (final f in friends)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Avatar(url: text(f['avatar_url']), name: text(f['name']) ?? '?', size: 38),
            title: Text(text(f['name']) ?? '', style: body(14)),
            trailing: Icon(LucideIcons.userPlus, color: muted, size: 18),
            onTap: () => attempt(context, () => api.post('$base/invite', {'user_ids': [f['id']]}), success: tr('Запрошення надіслано: {v}', {'v': f['name']})),
          ),
      ]),
    );
  }

  /// Трек чи станція: діджей додає в чергу, слухач у кімнаті з погодженням — пропонує.
  Future<void> _add(Map<String, dynamic> item, bool suggests) async {
    final radio = item['source'] == 'radio';
    final body = radio ? {'station_id': item['id']} : {'track_id': item['id']};
    try {
      _apply(await api.post(room.isNotEmpty ? '$base/suggest' : '$base/queue', body));
      if (mounted) toast(context, suggests ? tr('Запропоновано діджею: «{v}»', {'v': item['title']}) : tr('«{v}» у черзі', {'v': item['title']}));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _say() async {
    final message = chat.text.trim();
    if (message.isEmpty) return;
    chat.clear();
    try {
      await api.post('$base/chat', {'body': message});
      await _refresh();
    } catch (e) {
      chat.text = message;
      if (mounted) toast(context, e);
    }
  }

  String _clock(num seconds) {
    final t = seconds.floor().clamp(0, 86400);
    return '${t ~/ 60}:${(t % 60).toString().padLeft(2, '0')}';
  }

  /// Вийти з кімнати: зникаємо зі списку присутніх, решта продовжує без нас.
  Future<void> _leave() async {
    unawaited(api.post('$base/leave').then((_) {}).catchError((_) {}));
    if (!mounted) return;
    context.canPop() ? context.pop() : context.go('/music');
  }

  Widget _leaveBar() => Align(
        alignment: Alignment.centerRight,
        child: Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: GhostButton(label: tr('Вийти'), icon: LucideIcons.logOut, compact: true, expand: false, onPressed: _leave),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final p = party;
    if (p == null) return firstLoad(const ScreenSkeleton(id: 'listen_together', like: SkeletonLike.player), _load);
    final track = mapOf(state['track']);
    final playing = state['playing'] == true;
    final canControl = p['can_control'] == true && p['ended'] != true;
    final ended = p['ended'] == true;
    final queue = maps(p['queue']);
    final members = maps(p['members']);
    final me = AppScope.read(context).session.me;

    return ListenableBuilder(
      listenable: player,
      builder: (context, _) => _content(context, p, track, playing, canControl, ended, queue, members, me),
    );
  }

  Widget _content(BuildContext context, Map<String, dynamic> p, Map<String, dynamic> track, bool playing, bool canControl, bool ended, List<Map<String, dynamic>> queue, List<Map<String, dynamic>> members, Map<String, dynamic>? me) {
    final position = track.isEmpty ? 0.0 : (player.isCurrentCard(track) ? player.position.inMilliseconds / 1000 : expected);
    final isRoom = room.isNotEmpty;
    final suggests = isRoom && room['moderated'] == true && !canControl;
    final canManage = room['can_manage'] == true && !ended;
    final group = mapOf(room['group']);
    return ScreenScroll(
      onRefresh: _refresh,
      children: [
        _leaveBar(),
        Glass(
          child: Column(children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(20),
              child: text(track['cover_url']) != null
                  ? NetImage(text(track['cover_url']), width: 190, height: 190)
                  : Container(width: 190, height: 190, color: raised, child: Icon(LucideIcons.headphones, color: faint, size: 56)),
            ),
            const SizedBox(height: 14),
            Text(
              [text(room['title']) ?? (isRoom ? tr('Слухаємо разом') : tr('СЛУХАЄМО РАЗОМ')), ?text(group['name']), if (ended) tr('завершено')].join(' · '),
              textAlign: TextAlign.center,
              style: body(11.5, color: primary, weight: FontWeight.w700),
            ),
            const SizedBox(height: 6),
            Text(text(track['title']) ?? tr('Нічого не грає'), textAlign: TextAlign.center, style: display(20)),
            const SizedBox(height: 4),
            Text(text(track['artist']) ?? tr('Додайте трек у чергу — він заграє одразу'), textAlign: TextAlign.center, style: body(13.5, color: muted)),
            const SizedBox(height: 6),
            Text(
              isRoom
                  ? tr('Діджей: {v}', {'v': mapOf(p['host'])['name'] ?? ''})
                  : tr('Ведучий: {v}{v2}', {'v': mapOf(p['host'])['name'] ?? '', 'v2': state['shared_control'] == true ? ' · керують усі' : ''}),
              style: body(12, color: faint),
            ),
            if (track.isNotEmpty && intOf(track['duration']) <= 0) ...[
              const SizedBox(height: 10),
              Text(tr('Радіо наживо'), style: body(12, color: gold, weight: FontWeight.w700)),
            ],
            if (track.isNotEmpty && intOf(track['duration']) > 0) ...[
              ControlLabel(tr('Позиція відтворення'), child: Slider(
                value: position.clamp(0, intOf(track['duration']).toDouble()).toDouble(),
                max: intOf(track['duration']).toDouble().clamp(1, 86400).toDouble(),
                onChanged: canControl ? (v) => player.seek(Duration(seconds: v.round())) : null,
                onChangeEnd: canControl ? (v) => _act(() => api.post('$base/state', {'playing': playing, 'position': v})) : null,
              )),
              Row(children: [Text(_clock(position), style: body(12, color: faint)), const Spacer(), Text(_clock(intOf(track['duration'])), style: body(12, color: faint))]),
            ],
            if (track.isNotEmpty) ...[
              const SizedBox(height: 8),
              if (canControl)
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  RoundIcon(
                    icon: playing ? LucideIcons.pause : LucideIcons.play,
                    size: 58,
                    filled: true,
                    color: Colors.white,
                    onTap: () => _act(() => api.post('$base/state', {'playing': !playing, 'position': expected})),
                  ),
                  const SizedBox(width: 14),
                  RoundIcon(icon: LucideIcons.skipForward, onTap: () => _act(() => api.post('$base/next'))),
                ])
              else
                GhostButton(
                  label: synced ? tr('Синхронно з ведучим') : tr('Увімкнути синхронізацію'),
                  icon: LucideIcons.headphones,
                  color: synced ? green : ink,
                  onPressed: () {
                    setState(() => synced = !synced);
                    _sync();
                  },
                ),
            ],
          ]),
        ),
        if (isRoom && !ended) ...[
          const SizedBox(height: 10),
          Wrap(alignment: WrapAlignment.center, spacing: 4, children: [
            for (final emoji in List<String>.from(room['emoji'] as List? ?? const []))
              IconButton(
                tooltip: tr('Реакція {emoji}', {'emoji': emoji}),
                onPressed: () => attempt(context, () => api.post('$base/react', {'emoji': emoji})),
                icon: Text(emoji, style: const TextStyle(fontSize: 20)),
              ),
          ]),
          if (maps(room['reactions']).isNotEmpty)
            Wrap(alignment: WrapAlignment.center, spacing: 6, runSpacing: 6, children: [
              for (final r in maps(room['reactions'])) Pill(label: '${r['emoji']} ${mapOf(r['user'])['name'] ?? ''}'),
            ]),
        ],
        if (isRoom && !ended && maps(room['suggestions']).isNotEmpty) ...[
          SectionLabel(tr('Пропозиції'), trailing: '${maps(room['suggestions']).length}'),
          for (final sug in maps(room['suggestions']))
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Glass(
                padding: const EdgeInsets.all(10),
                radius: 16,
                child: Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      FitText(text(mapOf(sug['track'])['title']) ?? '', style: body(14)),
                      FitText(tr('пропонує {v}', {'v': mapOf(sug['by'])['name'] ?? ''}), style: body(12, color: muted)),
                    ]),
                  ),
                  if (room['can_review'] == true)
                    IconButton(
                      tooltip: tr('Додати в чергу'),
                      icon: NeonIcon(LucideIcons.check, size: 18, color: green),
                      onPressed: () => _act(() => api.post('$base/suggestions/${sug['index']}', {'approve': true})),
                    ),
                  if (room['can_review'] == true || mapOf(sug['by'])['id'] == me?['id'])
                    IconButton(
                      tooltip: room['can_review'] == true ? tr('Відхилити') : tr('Відкликати'),
                      icon: NeonIcon(LucideIcons.x, size: 18, color: faint),
                      onPressed: () => _act(() => api.post('$base/suggestions/${sug['index']}', {'approve': false})),
                    ),
                ]),
              ),
            ),
        ],
        if (!ended) ...[
          const SizedBox(height: 12),
          Row(children: [
            Expanded(
              child: GhostButton(
                label: tr('Посилання'),
                icon: LucideIcons.copy,
                compact: true,
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: text(p['url']) ?? ''));
                  if (context.mounted) toast(context, tr('Посилання скопійовано'));
                },
              ),
            ),
            const SizedBox(width: 8),
            Expanded(child: PrimaryButton(label: tr('Запросити'), icon: LucideIcons.userPlus, compact: true, onPressed: _invite)),
          ]),
        ],
        SectionLabel(tr('Черга'), trailing: '${queue.length}'),
        if (queue.isEmpty)
          QuietEmpty(
            icon: LucideIcons.listMusic,
            text: suggests ? tr('Черга порожня. Запропонуйте трек — діджей вирішить.') : tr('Черга порожня. Знайдіть трек нижче — додати може кожен.'),
          ),
        for (var i = 0; i < queue.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Glass(
              padding: const EdgeInsets.all(10),
              radius: 16,
              child: Row(children: [
                SizedBox(width: 24, child: Text('${i + 1}', style: body(12, color: faint))),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    FitText(text(mapOf(queue[i]['track'])['title']) ?? '', style: body(14)),
                    FitText('${mapOf(queue[i]['track'])['artist'] ?? ''}${queue[i]['by'] != null ? ' · ${mapOf(queue[i]['by'])['name']}' : ''}', style: body(12, color: muted)),
                  ]),
                ),
                if (!ended && (canControl || mapOf(queue[i]['by'])['id'] == me?['id']))
                  IconButton(tooltip: tr('Прибрати з черги'), 
                    icon: Icon(LucideIcons.trash2, size: 17, color: faint),
                    onPressed: () => _act(() => api.delete('$base/queue/${queue[i]['index']}')),
                  ),
              ]),
            ),
          ),
        if (!ended) ...[
          const SizedBox(height: 6),
          GcField(
            controller: search,
            label: tr('Знайти трек на GameCon'),
            icon: LucideIcons.search,
            dense: true,
            onChanged: (_) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 300), _search);
            },
          ),
          const SizedBox(height: 8),
          for (final t in results)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: text(t['cover_url']) != null
                  ? NetImage(text(t['cover_url']), width: 42, height: 42, radius: 10)
                  : Container(width: 42, height: 42, decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(10)), child: Icon(LucideIcons.music2, color: faint, size: 18)),
              title: FitText(text(t['title']) ?? '', style: body(14)),
              subtitle: FitText('${t['artist'] ?? ''} · ${_clock(intOf(t['duration']))}', style: body(12, color: muted)),
              trailing: Icon(LucideIcons.plus, color: primary),
              onTap: () => _add(t, suggests),
            ),
          if (stations.isNotEmpty) SectionLabel(tr('Радіо GameCon')),
          for (final st in stations.where((st) => (text(st['title']) ?? '').toLowerCase().contains(search.text.trim().toLowerCase())))
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: text(st['cover_url']) != null
                  ? NetImage(text(st['cover_url']), width: 42, height: 42, radius: 10)
                  : Container(width: 42, height: 42, decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(10)), child: Icon(LucideIcons.radio, color: faint, size: 18)),
              title: FitText(text(st['title']) ?? '', style: body(14)),
              trailing: Icon(LucideIcons.plus, color: primary),
              onTap: () => _add(st, suggests),
            ),
          if (isRoom)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(LucideIcons.info, size: 15, color: faint),
                const SizedBox(width: 8),
                Expanded(child: Text(spotifyRoomNote(), style: body(12, color: faint))),
              ]),
            ),
        ],
        SectionLabel(tr('Слухають'), trailing: '${members.length}'),
        Glass(
          child: Column(children: [
            for (final m in members)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(children: [
                  Avatar(url: text(m['avatar_url']), name: text(m['name']) ?? '?', size: 36),
                  const SizedBox(width: 10),
                  Expanded(child: Text(text(m['name']) ?? '', style: body(14))),
                  if (m['is_host'] == true) const Icon(LucideIcons.crown, size: 16, color: gold),
                  if (canManage && m['is_host'] != true) ...[
                    IconButton(
                      tooltip: tr('Передати роль діджея'),
                      icon: Icon(LucideIcons.crown, size: 17, color: faint),
                      onPressed: () async {
                        if (await confirm(context, tr('Передати роль діджея: {v}?', {'v': m['name']}), action: tr('Передати'))) {
                          await _act(() => api.post('$base/host', {'user_id': m['id']}));
                        }
                      },
                    ),
                    IconButton(
                      tooltip: tr('Прибрати з кімнати'),
                      icon: Icon(LucideIcons.userMinus, size: 17, color: faint),
                      onPressed: () async {
                        if (await confirm(context, tr('Прибрати з кімнати: {v}?', {'v': m['name']}), danger: true, action: tr('Прибрати'))) {
                          await _act(() => api.post('$base/kick', {'user_id': m['id']}));
                        }
                      },
                    ),
                  ],
                ]),
              ),
          ]),
        ),
        if (isRoom) ...[
          SectionLabel(tr('Чат кімнати')),
          Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (maps(room['messages']).isEmpty) Text(tr('Поки тихо. Напишіть, як вам трек.'), style: body(13, color: muted)),
              for (final msg in maps(room['messages']).reversed.take(20).toList().reversed)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Avatar(url: text(mapOf(msg['user'])['avatar_url']), name: text(mapOf(msg['user'])['name']) ?? '?', size: 26),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text.rich(TextSpan(children: [
                        TextSpan(text: '${mapOf(msg['user'])['name'] ?? ''} ', style: body(13, weight: FontWeight.w700)),
                        TextSpan(text: text(msg['body']) ?? '', style: body(13)),
                      ])),
                    ),
                  ]),
                ),
              if (!ended) ...[
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(child: GcField(controller: chat, label: tr('Повідомлення'), dense: true)),
                  const SizedBox(width: 8),
                  RoundIcon(icon: LucideIcons.send, tooltip: tr('Надіслати'), onTap: _say),
                ]),
              ],
            ]),
          ),
        ],
        if ((p['is_host'] == true || canManage) && !ended) ...[
          const SizedBox(height: 12),
          Glass(
            child: Column(children: [
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: state['shared_control'] == true,
                activeThumbColor: primary,
                title: Text(tr('Керувати можуть усі'), style: body(14)),
                onChanged: (v) => _act(() => api.post('$base/shared', {'shared': v})),
              ),
              DangerButton(
                label: tr('Завершити для всіх'),
                icon: LucideIcons.x,
                onPressed: () async {
                  if (await confirm(context, tr('Завершити для всіх?'), danger: true, action: tr('Завершити'))) {
                    await _act(() async {
                      await api.delete(base);
                      return {'ended': true};
                    });
                  }
                },
              ),
            ]),
          ),
        ],
      ],
    );
  }
}
