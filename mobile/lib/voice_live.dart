import 'dart:async';
import 'dart:convert';

import 'core/safe_state.dart';
import 'ui/menu.dart';
import 'skeletons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:just_audio/just_audio.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'sound_check.dart';
import 'state.dart';
import 'theme.dart';
import 'voice_room.dart';
import 'widgets.dart';

/// Живий шар голосової кімнати (група 9): субтитри й переклад, саундборд, музика, караоке,
/// запис подкасту, «Тиха кімната». Опитує `/api/v1/voice/live/{key}` поки триває розмова.
class VoiceLive extends ChangeNotifier {
  VoiceLive._();
  static final instance = VoiceLive._();

  Timer? _poll;
  String? _key;
  int _lastCaption = 0;
  int _lastEvent = 0;
  bool _attached = false;
  final _player = AudioPlayer();

  bool captionsOn = false;
  bool translate = false;
  final List<Map<String, dynamic>> captions = [];
  Map<String, dynamic>? music;
  Map<String, dynamic>? recording;

  /// Хтось у розмові відкрив тактичну дошку: {id, by}.
  Map<String, dynamic>? board;

  /// Підключається до VoiceCall один раз: стартує/зупиняє опитування разом із розмовою.
  void attach() {
    if (_attached) return;
    _attached = true;
    VoiceCall.instance.addListener(_sync);
    _sync();
  }

  void _sync() {
    final call = VoiceCall.instance;
    final key = call.status == 'connected' ? call.liveKey : null;
    if (key == _key) return;
    _poll?.cancel();
    _key = key;
    _lastCaption = 0;
    _lastEvent = 0;
    captions.clear();
    captionsOn = false;
    music = null;
    recording = null;
    board = null;
    if (key != null) {
      unawaited(refresh());
      _poll = Timer.periodic(const Duration(seconds: 3), (_) => unawaited(refresh()));
    }
    notifyListeners();
  }

  Api? get _api => VoiceCall.instance.api;

  Future<void> refresh() async {
    final key = _key;
    final api = _api;
    if (key == null || api == null) return;
    try {
      final lang = translate ? I18n.locale.split('-').first : '';
      final data = await api.get('/api/v1/voice/live/$key?after_caption=$_lastCaption&after_event=$_lastEvent${lang.isEmpty ? '' : '&lang=$lang'}');
      if (key != _key) return;
      final first = _lastEvent == 0;
      captionsOn = data['captions_on'] == true;
      _lastCaption = intOf(data['last_caption']);
      _lastEvent = intOf(data['last_event']);
      captions.addAll(maps(data['captions']));
      if (captions.length > 4) captions.removeRange(0, captions.length - 4);
      music = data['music'] is Map ? mapOf(data['music']) : null;
      recording = data['recording'] is Map ? mapOf(data['recording']) : null;
      VoiceCall.instance.setQuiet(data['quiet'] == true);
      for (final event in maps(data['events'])) {
        if (event['kind'] == 'board') board = {'id': mapOf(event['payload'])['id'], 'by': mapOf(event['user'])['name'], 'user': mapOf(event['user'])['id']};
      }
      if (!first) {
        for (final event in maps(data['events'])) {
          if (event['kind'] == 'sound') _playSound(mapOf(event['payload']));
        }
      }
      notifyListeners();
    } catch (_) {}
  }

  void _playSound(Map<String, dynamic> sound, {double volume = 0.7}) {
    final url = text(sound['url']);
    if (url == null || VoiceCall.instance.soundsOff || VoiceCall.instance.deafened) return;
    unawaited(() async {
      try {
        await _player.setUrl(url);
        await _player.setVolume(volume);
        await _player.play();
      } catch (_) {}
    }());
  }

  /// Хтось зайшов: його звук лежить у підписаних сервером даних учасника.
  void announceJoin(String identity, String? metadata) {
    if (VoiceCall.instance.quiet || (metadata ?? '').isEmpty) return;
    try {
      _playSound({'url': mapOf(jsonDecode(metadata!))['join_sound']}, volume: 0.7 * (VoiceCall.instance.volumeOf(identity) / 100).clamp(0, 1));
    } catch (_) {}
  }

  Future<String?> toggleCaptions() async {
    final key = _key;
    final api = _api;
    if (key == null || api == null) return tr('Спочатку підключіться.');
    try {
      final data = await api.post('/api/v1/voice/live/$key/captions', {'on': !captionsOn});
      captionsOn = data['captions_on'] == true;
      notifyListeners();
      return null;
    } catch (e) {
      return '$e';
    }
  }

  void setTranslate(bool on) {
    translate = on;
    captions.clear();
    notifyListeners();
  }

  Future<String?> play(String sound) async {
    final key = _key;
    final api = _api;
    if (key == null || api == null) return tr('Спочатку підключіться.');
    try {
      final data = await api.post('/api/v1/voice/live/$key/sound', {'sound': sound});
      _playSound(mapOf(data['sound']));
      return null;
    } catch (e) {
      return '$e';
    }
  }
}

/// Кнопка в панелі голосу, що відкриває живу панель.
Future<void> showVoiceLive(BuildContext context) => showGcSheet<void>(context, title: tr('Кімната наживо'), builder: (sheet) => const VoiceLiveSheet());

class VoiceLiveSheet extends StatefulWidget {
  const VoiceLiveSheet({super.key});

  @override
  State<VoiceLiveSheet> createState() => _VoiceLiveSheetState();
}

/// Спільна дошка поточної розмови: відкриває наявну або нову. Повертає підказку, якщо не вийшло.
Future<String?> openRoomBoard(BuildContext context, {bool close = false}) async {
  final nav = Navigator.of(context);
  final router = GoRouter.of(context);
  final key = VoiceCall.instance.liveKey;
  if (key == null) return tr('Спочатку підключіться.');
  try {
    final board = await AppScope.read(context).session.api.post(Api.site('/party/boards'), {'room': key});
    if (close) nav.pop();
    unawaited(router.push('/party/boards/${board['id']}'));
    return null;
  } catch (e) {
    return '$e';
  }
}

class _VoiceLiveSheetState extends SafeState<VoiceLiveSheet> {
  bool busy = false;

  Future<void> _run(Future<String?> Function() action) async {
    setState(() => busy = true);
    final hint = await action();
    if (!mounted) return;
    setState(() => busy = false);
    if (hint != null) toast(context, hint);
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final live = VoiceLive.instance;
    final call = VoiceCall.instance;
    final room = call.kind == 'room' && call.roomId != null ? call.roomId : null;
    return ListenableBuilder(
      listenable: Listenable.merge([live, call]),
      builder: (context, _) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          if (call.quiet) Padding(padding: const EdgeInsets.only(bottom: 8), child: Pill(label: tr('Тиха кімната: лише рація'), icon: LucideIcons.radio)),
          if (session.pluginOn('live_captions')) ...[
            SheetAction(icon: LucideIcons.captions, label: live.captionsOn ? tr('Вимкнути субтитри') : tr('Увімкнути субтитри'), onTap: busy ? () {} : () => _run(live.toggleCaptions)),
            if (session.pluginOn('voice_translate'))
              SwitchListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                value: live.translate,
                onChanged: live.setTranslate,
                title: Text(tr('Перекладати субтитри (бета)'), style: body(14)),
              ),
          ],
          if (session.pluginOn('voice_soundboard')) SheetAction(icon: LucideIcons.audioLines, label: tr('Звуки'), onTap: () => showSoundBoard(context)),
          if (session.pluginOn('tactic_board') && (call.kind == 'room' || call.kind == 'call'))
            SheetAction(icon: LucideIcons.penTool, label: tr('Тактична дошка'), onTap: () => _run(() => openRoomBoard(context, close: true))),
          if (room != null && session.pluginOn('voice_music'))
            SheetAction(
              icon: LucideIcons.music,
              label: live.music != null ? tr('Музика в кімнаті') : tr('Увімкнути музику в кімнаті'),
              onTap: () => _run(() async {
                final nav = Navigator.of(context);
                final router = GoRouter.of(context);
                try {
                  final data = live.music ?? mapOf((await call.api!.post('/api/v1/voice/rooms/$room/music'))['music']);
                  if (mounted && text(data['code']) != null) {
                    nav.pop();
                    unawaited(router.push('/listen/${data['code']}'));
                  }
                  return null;
                } catch (e) {
                  return '$e';
                }
              }),
            ),
          if (room != null && session.pluginOn('voice_karaoke') && live.music != null)
            SheetAction(icon: LucideIcons.micVocal, label: tr('Караоке'), onTap: () => showGcSheet<void>(context, title: tr('Караоке'), builder: (_) => KaraokeView(roomId: room))),
          if (room != null && session.pluginOn('voice_podcast'))
            SheetAction(
              icon: LucideIcons.disc,
              color: live.recording != null ? danger : null,
              label: live.recording != null ? tr('Зупинити запис подкасту') : tr('Записати подкаст'),
              onTap: () => _run(() async {
                try {
                  await call.api!.post('/api/v1/voice/rooms/$room/record', {'on': live.recording == null});
                  await live.refresh();
                  return live.recording != null ? tr('Запис іде: кожен учасник — окрема доріжка.') : tr('Запис зупинено. Епізод з’явиться в подкастах.');
                } catch (e) {
                  return '$e';
                }
              }),
            ),
          SheetAction(icon: LucideIcons.slidersHorizontal, label: tr('Гучність учасників'), onTap: () => showGcSheet<void>(context, title: tr('Гучність учасників'), builder: (_) => const ParticipantVolumes())),
          SheetAction(icon: LucideIcons.audioLines, label: tr('Перевірити звук'), onTap: () => showSoundCheck(context)),
          SheetAction(icon: LucideIcons.settings2, label: tr('Налаштування голосу'), onTap: () => showGcSheet<void>(context, title: tr('Налаштування голосу'), builder: (_) => const VoiceSettingsSheet())),
        ]),
      ),
    );
  }
}

/// Субтитри поверх екрана, поки вони ввімкнені.
class VoiceCaptionsOverlay extends StatelessWidget {
  const VoiceCaptionsOverlay({super.key});

  @override
  Widget build(BuildContext context) {
    final live = VoiceLive.instance;
    return ListenableBuilder(
      listenable: live,
      builder: (context, _) {
        if (!live.captionsOn || live.captions.isEmpty) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.fromLTRB(14, 0, 14, 6),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.72), borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              for (final c in live.captions.skip(live.captions.length > 2 ? live.captions.length - 2 : 0))
                Text.rich(
                  TextSpan(children: [
                    TextSpan(text: '${mapOf(c['user'])['name'] ?? ''}: ', style: body(12.5, color: const Color(0xFF9AA8FF), weight: FontWeight.w700)),
                    TextSpan(text: text(c['text']) ?? '', style: body(13, color: Colors.white)),
                  ]),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
            ]),
          ),
        );
      },
    );
  }
}

Future<void> showSoundBoard(BuildContext context) => showGcSheet<void>(context, title: tr('Звуки'), builder: (_) => const SoundBoard());

class SoundBoard extends StatefulWidget {
  const SoundBoard({super.key});

  @override
  State<SoundBoard> createState() => _SoundBoardState();
}

class _SoundBoardState extends SafeState<SoundBoard> with FirstLoad {
  Map<String, dynamic>? data;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    final key = VoiceCall.instance.liveKey;
    try {
      final next = await AppScope.read(context).session.api.get('/api/v1/voice/sounds${key == null ? '' : '?key=$key'}');
      if (mounted) setState(() => data = next);
    } catch (e) {
      if (mounted) loadFailed(e, first: data == null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final board = data;
    if (board == null) return firstLoad(const LoadingSkeleton(id: 'sound_board', like: SkeletonLike.chips), _load);
    final sounds = [...maps(board['builtin']), ...maps(board['group']), ...maps(board['mine'])];
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final s in sounds)
            ActionChip(
              avatar: Text(text(s['emoji']) ?? '🔊'),
              label: Text(text(s['name']) ?? ''),
              onPressed: () async {
                final hint = await VoiceLive.instance.play('${s['id']}');
                if (hint != null && context.mounted) toast(context, hint);
              },
            ),
        ]),
        const SizedBox(height: 10),
        ListenableBuilder(
          listenable: VoiceCall.instance,
          builder: (context, _) => SwitchListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 4),
            value: VoiceCall.instance.soundsOff,
            onChanged: (v) => unawaited(VoiceCall.instance.saveSettings({'sounds_off': v})),
            title: Text(tr('Не чути звуки інших'), style: body(14)),
          ),
        ),
        Text(tr('Свої звуки (до 5 с) додаються на сайті чи в ПК-програмі.'), style: body(12, color: muted)),
      ]),
    );
  }
}

class KaraokeView extends StatefulWidget {
  const KaraokeView({required this.roomId, super.key});
  final int roomId;

  @override
  State<KaraokeView> createState() => _KaraokeViewState();
}

class _KaraokeViewState extends SafeState<KaraokeView> {
  Map<String, dynamic>? data;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
    _timer = Timer.periodic(const Duration(seconds: 2), (_) => unawaited(_load()));
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final next = await AppScope.read(context).session.api.get('/api/v1/voice/rooms/${widget.roomId}/karaoke');
      if (mounted) setState(() => data = next);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final lines = (data?['lines'] as List?)?.map((e) => '$e').toList() ?? const <String>[];
    final current = intOf(data?['line']);
    if (data == null) return const LoadingSkeleton(id: 'karaoke', like: SkeletonLike.lines);
    if (lines.isEmpty) return Padding(padding: const EdgeInsets.all(20), child: Text(tr('Для цього треку немає тексту.'), style: body(14, color: muted)));
    final from = (current - 2).clamp(0, lines.length);
    final to = (current + 4).clamp(0, lines.length);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        for (var i = from; i < to; i++)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Text(lines[i], textAlign: TextAlign.center, style: body(i == current ? 20 : 15, color: i == current ? ink : muted, weight: i == current ? FontWeight.w800 : FontWeight.w500)),
          ),
      ]),
    );
  }
}

class ParticipantVolumes extends StatelessWidget {
  const ParticipantVolumes({super.key});

  @override
  Widget build(BuildContext context) {
    final call = VoiceCall.instance;
    return ListenableBuilder(
      listenable: call,
      builder: (context, _) {
        final people = call.remotePeople;
        if (people.isEmpty) return Padding(padding: const EdgeInsets.all(20), child: Text(tr('Поки нікого немає.'), style: body(14, color: muted)));
        return Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            for (final p in people)
              Row(children: [
                SizedBox(width: 110, child: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14))),
                Expanded(
                  child: ControlLabel(tr('Гучність: {name}', {'name': p.name}), child: Slider(value: call.volumeOf(p.identity).toDouble(), min: 0, max: 200, divisions: 20, onChanged: (v) => call.setVolume(p.identity, v.round()))),
                ),
                SizedBox(width: 44, child: Text('${call.volumeOf(p.identity)}%', style: body(12, color: muted))),
              ]),
          ]),
        );
      },
    );
  }
}

class VoiceSettingsSheet extends StatelessWidget {
  const VoiceSettingsSheet({super.key});

  @override
  Widget build(BuildContext context) {
    final call = VoiceCall.instance;
    final session = AppScope.of(context).session;
    return ListenableBuilder(
      listenable: call,
      builder: (context, _) => Padding(
        padding: const EdgeInsets.fromLTRB(8, 0, 8, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          SwitchListTile(
            value: call.ptt,
            onChanged: (v) => unawaited(call.saveSettings({'ptt': v})),
            title: Text(tr('Рація (натисніть і говоріть)'), style: body(14)),
            subtitle: Text(tr('Мікрофон працює, лише поки затиснуто кнопку.'), style: body(12, color: muted)),
          ),
          SwitchListTile(
            value: call.noise,
            onChanged: (v) => unawaited(call.saveSettings({'noise': v})),
            title: Text(tr('Шумоподавлення'), style: body(14)),
            subtitle: Text(tr('Діє з наступного підключення.'), style: body(12, color: muted)),
          ),
          SwitchListTile(value: call.soundsOff, onChanged: (v) => unawaited(call.saveSettings({'sounds_off': v})), title: Text(tr('Не чути звуки інших'), style: body(14))),
          SwitchListTile(
            value: call.mutedHint,
            onChanged: (v) => unawaited(call.saveSettings({'muted_hint_phone': v})),
            title: Text(tr('Підказувати «Вас не чути»'), style: body(14)),
            subtitle: Text(tr('Коли ви говорите з вимкненим мікрофоном. Телефон показуватиме, що мікрофон зайнятий, але звук нікуди не йде.'), style: body(12, color: muted)),
          ),
          if (session.pluginOn('voice_join_sound'))
            ListTile(leading: Icon(LucideIcons.bellRing, color: muted), title: Text(tr('Мій звук входу'), style: body(14)), trailing: Icon(LucideIcons.chevronRight, size: 18, color: faint), onTap: () => showJoinSound(context)),
          if (session.pluginOn('smart_replies')) const _SmartRepliesSwitch(),
        ]),
      ),
    );
  }
}

class _SmartRepliesSwitch extends StatefulWidget {
  const _SmartRepliesSwitch();

  @override
  State<_SmartRepliesSwitch> createState() => _SmartRepliesSwitchState();
}

class _SmartRepliesSwitchState extends SafeState<_SmartRepliesSwitch> {
  bool? on;

  @override
  void initState() {
    super.initState();
    unawaited(AppScope.read(context).session.api.get('/api/v1/voice/settings').then((d) {
      if (mounted) setState(() => on = d['smart_replies'] != false);
    }).catchError((_) {}));
  }

  @override
  Widget build(BuildContext context) => SwitchListTile(
    value: on ?? true,
    onChanged: on == null
        ? null
        : (v) {
            setState(() => on = v);
            unawaited(AppScope.read(context).session.api.put('/api/v1/voice/settings', {'smart_replies': v}).catchError((_) => <String, dynamic>{}));
          },
    title: Text(tr('Швидкі відповіді від ШІ в чатах'), style: body(14)),
  );
}

/// Кнопка рації: говорити, поки палець на кнопці.
class PushToTalkButton extends StatelessWidget {
  const PushToTalkButton({super.key});

  @override
  Widget build(BuildContext context) {
    final call = VoiceCall.instance;
    return Padding(
      padding: const EdgeInsets.only(left: 6),
      child: Listener(
        onPointerDown: (_) => unawaited(call.pushToTalk(true)),
        onPointerUp: (_) => unawaited(call.pushToTalk(false)),
        onPointerCancel: (_) => unawaited(call.pushToTalk(false)),
        child: Tooltip(
          message: tr('Затисніть, щоб говорити'),
          child: Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: call.micOn ? green.withValues(alpha: 0.25) : palette.fg.withValues(alpha: 0.06), borderRadius: BorderRadius.circular(12)),
            child: Icon(LucideIcons.radio, size: 18, color: call.micOn ? green : ink),
          ),
        ),
      ),
    );
  }
}

Future<void> showJoinSound(BuildContext context) => showGcSheet<void>(context, title: tr('Звук входу'), builder: (_) => const JoinSoundSheet());

/// Мій звук входу в голосові кімнати: набір, свій файл або тиша.
class JoinSoundSheet extends StatefulWidget {
  const JoinSoundSheet({super.key});

  @override
  State<JoinSoundSheet> createState() => _JoinSoundSheetState();
}

class _JoinSoundSheetState extends SafeState<JoinSoundSheet> with FirstLoad {
  static const _path = '/api/v1/voice/join-sound';
  final _player = AudioPlayer();
  Map<String, dynamic>? data;
  bool busy = false;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() => _run(() async {
        if (!VoiceCall.instance.active) await VoiceCall.instance.loadSettings(api);
        return api.get(_path);
      });

  @override
  void dispose() {
    unawaited(_player.dispose());
    super.dispose();
  }

  Future<void> _run(Future<Map<String, dynamic>> Function() request, {bool play = false}) async {
    busy = true;
    try {
      final next = await request();
      if (!mounted) return;
      setState(() => data = next);
      final own = next['choice'] == 'own' ? mapOf(next['own']) : maps(next['sounds']).where((s) => s['id'] == next['choice']).firstOrNull;
      if (play && own != null) unawaited(_play(text(own['url'])));
    } catch (e) {
      loadFailed(e, first: data == null);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _play(String? url) async {
    if (url == null) return;
    try {
      await _player.setUrl(url);
      await _player.setVolume(0.7);
      await _player.play();
    } catch (_) {}
  }

  Future<void> _upload() async {
    final picked = (await MediaPick.files(type: FileType.audio)).firstOrNull;
    if (picked == null || !mounted) return;
    await _run(() async => api.upload(_path, const {}, [await http.MultipartFile.fromPath('file', picked.path, filename: picked.name)]), play: true);
  }

  @override
  Widget build(BuildContext context) {
    final page = data;
    if (page == null) return firstLoad(const LoadingSkeleton(id: 'join_sound', like: SkeletonLike.chips), _load);
    final hasOwn = page['own'] is Map;
    final options = <(String?, String)>[
      (null, '🔇 ${tr('Без звуку')}'),
      for (final s in maps(page['sounds'])) (text(s['id']), '${s['emoji']} ${tr(text(s['name']) ?? '')}'),
      if (hasOwn) ('own', '🎙️ ${tr('Свій звук')}'),
    ];
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Його чують у голосовій кімнаті, коли ви заходите. Не частіше ніж раз на хвилину, у тихих кімнатах — ніколи.'), style: body(13, color: muted)),
        const SizedBox(height: 14),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final (id, label) in options)
            ChoiceChip(label: Text(label), selected: page['choice'] == id, onSelected: busy ? null : (_) => unawaited(_run(() => api.put(_path, {'choice': id}), play: true))),
        ]),
        if (page['can_upload'] == true) ...[
          const SizedBox(height: 14),
          Row(children: [
            Expanded(child: GhostButton(label: hasOwn ? tr('Замінити свій звук') : tr('Додати свій звук'), icon: LucideIcons.upload, onPressed: busy ? null : _upload)),
            if (hasOwn) const SizedBox(width: 8),
            if (hasOwn) TextButton(onPressed: busy ? null : () => unawaited(_run(() => api.delete(_path))), child: Text(tr('Видалити'))),
          ]),
          const SizedBox(height: 6),
          Text(tr('Візьмемо перші 2 секунди й вирівняємо гучність.'), style: body(12, color: muted)),
        ],
        const SizedBox(height: 6),
        ListenableBuilder(
          listenable: VoiceCall.instance,
          builder: (context, _) => SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: !VoiceCall.instance.soundsOff,
            onChanged: (v) => unawaited(VoiceCall.instance.saveSettings({'sounds_off': !v}, via: api)),
            title: Text(tr('Чути звуки інших людей'), style: body(14)),
          ),
        ),
      ]),
    );
  }
}
