import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:flutter_background/flutter_background.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' show Helper;
import 'package:go_router/go_router.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:record/record.dart';

import 'api.dart';
import 'reports.dart';
import 'screen_draw.dart';
import 'sound_check.dart';
import 'state.dart';
import 'theme.dart';
import 'voice_live.dart';
import 'ui/menu.dart';
import 'widgets.dart';
import 'group_stickers.dart';
import 'i18n.dart';
import 'invite_share.dart';

/// Висота панелі розмови над міні-плеєром.
const voiceBarExtent = 64.0;

/// Одна відеодоріжка в дзвінку (камера або екран).
class CallVideoTile {
  CallVideoTile({required this.id, required this.identity, required this.name, required this.track, required this.screen, required this.local});
  final String id;
  final String identity;
  final String name;
  final VideoTrack track;
  final bool screen;
  final bool local;
}

/// Розмова в голосовій кімнаті. Одна на весь застосунок і живе поза екранами,
/// тому не обривається під час переходів між розділами й коли застосунок згорнуто.
class VoiceCall extends ChangeNotifier {
  VoiceCall._();
  static final instance = VoiceCall._();

  Room? _room;
  EventsListener<RoomEvent>? _events;
  Api? _api;
  Api? get api => _api;

  /// idle | connecting | connected
  String status = 'idle';

  /// room — голосова кімната сім’ї чи спільноти; call — дзвінок у бесіді.
  String? kind;
  int? roomId;
  int? callId;
  int? conversationId;
  String roomName = '';
  String label = '';
  String route = '';
  bool micOn = false;
  bool micBlocked = false;
  bool deafened = false;
  bool cameraOn = false;
  bool screenShareOn = false;
  bool frontCamera = true;

  /// Слухач на «сцені»: говорить лише після запрошення, руку піднімає сам.
  bool stageListener = false;
  bool handRaised = false;
  int stageEpoch = 0;
  Set<String> speaking = {};
  DateTime? connectedAt;

  /// ok | weak (слабкий інтернет: чужі камери на паузі заради голосу) | lost (повертаємось у розмову).
  String net = 'ok';
  Timer? _weak;
  int _weakTimes = 0;
  int _rejoinTicket = 0;

  /// Відеокадри дзвінка (локальні й віддалені).
  final List<CallVideoTile> videos = [];

  /// Олівець і стрілка поверх показу екрана: дозволяє той, хто показує. В ефірі глядачів забагато.
  late final ScreenDraw draw = ScreenDraw((bytes) {
    final local = _room?.localParticipant;
    if (local != null) unawaited(local.publishData(bytes, reliable: true, topic: drawTopic).catchError((_) {}));
  });
  bool get canDraw => kind == 'call' || kind == 'room';

  bool get active => status != 'idle';

  /// У дзвінку або LiveCast є відео / екран — показуємо сцену.
  bool get hasVideo => (kind == 'call' || kind == 'broadcast') && videos.isNotEmpty;

  /// Голосова кімната сім’ї чи спільноти.
  Future<void> join(Api api, Map<String, dynamic> room, {required String label, required String route, void Function(Object error)? onError}) async {
    final id = intOf(room['id']);
    if (kind == 'room' && roomId == id && active) return;
    await _connect(
      api,
      () => api.post('/api/v1/voice/rooms/$id/join'),
      onError: onError,
      failure: tr('Не вдалося підключитися до голосової кімнати.'),
      meta: () {
        kind = 'room';
        roomId = id;
        quiet = room['quiet'] == true;
        roomName = text(room['name']) ?? tr('Кімната');
        this.label = label;
        this.route = route;
      },
    );
  }

  /// GameCast: підключення до шоу наживо (ведучі говорять, слухачі — слухають).
  Future<void> show(Api api, int id, String title, {void Function(Object error)? onError}) async {
    if (kind == 'show' && roomId == id && active) return;
    await _connect(
      api,
      () => api.post(Api.site('/shows/$id/join')),
      onError: onError,
      failure: tr('Не вдалося підключитися до шоу.'),
      meta: () {
        kind = 'show';
        roomId = id;
        roomName = title;
        label = 'GameCast';
        route = '/shows/$id';
      },
    );
  }

  /// LiveCast: нативний відеострім (ведучий публікує, глядачі дивляться).
  Future<void> broadcast(Api api, int id, String title, {void Function(Object error)? onError}) async {
    if (kind == 'broadcast' && roomId == id && active) return;
    await _connect(
      api,
      () => api.post(Api.site('/livecast/$id/join')),
      onError: onError,
      failure: tr('Не вдалося підключитися до LiveCast.'),
      meta: () {
        kind = 'broadcast';
        roomId = id;
        roomName = title;
        label = 'LiveCast';
        route = '/livecast/$id';
      },
    );
  }

  /// Голос під час спільного перегляду фільму.
  Future<void> watch(Api api, String code, String title, {void Function(Object error)? onError}) async {
    await _connect(
      api,
      () => api.post('/api/v1/watch/$code/voice'),
      onError: onError,
      failure: tr('Не вдалося підключити голос.'),
      meta: () {
        kind = 'room';
        roomId = null;
        roomName = title;
        label = tr('Спільний перегляд');
        route = '/watch/$code';
      },
    );
  }

  /// Подзвонити в бесіду або приєднатися до дзвінка, що вже триває.
  /// [plan] — вхід із картки запланованого дзвінка (id повідомлення): нікому не дзвонимо.
  Future<void> call(Api api, int conversation, String title, {int? plan, void Function(Object error)? onError}) async {
    if (kind == 'call' && conversationId == conversation && active) return;
    await _connect(
      api,
      () => api.post('/api/v1/messages/$conversation/call', plan == null ? null : {'plan': plan}),
      onError: onError,
      failure: tr('Не вдалося зателефонувати.'),
      meta: () => _callMeta(conversation, title),
    );
  }

  /// Відповісти на вхідний дзвінок.
  /// [move] — забрати свою розмову з іншого пристрою: там вона закриється сама, щойно тут з’явиться зв’язок.
  Future<void> answer(Api api, int call, int conversation, String title, {bool move = false, void Function(Object error)? onError}) async {
    if (kind == 'call' && callId == call && active) return;
    await _connect(
      api,
      () => api.post('/api/v1/calls/$call/join', move ? {'move': true} : null),
      onError: onError,
      failure: move ? tr('Не вдалося перенести дзвінок — він триває на іншому пристрої') : tr('Не вдалося відповісти на дзвінок.'),
      meta: () {
        _callMeta(conversation, title);
        callId = call;
      },
    );
  }

  void _callMeta(int conversation, String title) {
    kind = 'call';
    conversationId = conversation;
    roomName = title;
    label = tr('Дзвінок');
    route = '/messages/$conversation';
  }

  /// З підказкою «Вас не чути» вимкнений мікрофон лишається за нами, інакше телефон його відпускає.
  AudioCaptureOptions get _capture => AudioCaptureOptions(noiseSuppression: noise, echoCancellation: true, autoGainControl: true, highPassFilter: true, stopAudioCaptureOnMute: !mutedHint);

  /// Якість звуку: Opus 96 кбіт/с, RED (надлишкові пакети від втрат), DTX (тиша не передається),
  /// шумо- й ехоподавлення, автопідсилення й фільтр низьких частот.
  RoomOptions get _options => RoomOptions(
    adaptiveStream: true,
    dynacast: true,
    defaultAudioCaptureOptions: _capture,
    defaultAudioPublishOptions: const AudioPublishOptions(encoding: AudioEncoding.presetMusicHighQuality, dtx: true, red: true),
  );

  /// Налаштування голосу людини (сервер: /api/v1/voice/settings).
  bool noise = true;
  bool ptt = false;
  bool soundsOff = false;

  /// «Вас не чути», коли говорять із вимкненим мікрофоном (типово вимкнено).
  bool mutedHint = false;
  bool quiet = false;
  Map<String, int> volumes = {};

  /// Ключ живої кімнати для субтитрів, звуків і подій: room-1, call-2, show-3, livecast-4.
  String? get liveKey => switch (kind) {
    'room' when roomId != null => 'room-$roomId',
    'show' when roomId != null => 'show-$roomId',
    'broadcast' when roomId != null => 'livecast-$roomId',
    'call' when callId != null => 'call-$callId',
    _ => null,
  };

  /// Рація: мікрофон лише поки затиснуто кнопку (власне налаштування або «Тиха кімната»).
  bool get pttActive => ptt || quiet;

  Future<void> loadSettings(Api api) async {
    try {
      final data = await api.get('/api/v1/voice/settings');
      noise = data['noise'] != false;
      ptt = data['ptt'] == true;
      soundsOff = data['sounds_off'] == true;
      mutedHint = data['muted_hint_phone'] == true;
      volumes = {for (final e in mapOf(data['volumes']).entries) e.key: intOf(e.value)};
    } catch (_) {}
  }

  /// [via] — поза розмовою, коли власного з’єднання ще немає.
  Future<void> saveSettings(Map<String, dynamic> patch, {Api? via}) async {
    final api = _api ?? via;
    if (patch.containsKey('noise')) noise = patch['noise'] == true;
    if (patch.containsKey('ptt')) ptt = patch['ptt'] == true;
    if (patch.containsKey('sounds_off')) soundsOff = patch['sounds_off'] == true;
    if (patch.containsKey('muted_hint_phone')) {
      mutedHint = patch['muted_hint_phone'] == true;
      if (!mutedHint) _stopTalkWatch();
    }
    notifyListeners();
    if (api != null) await api.put('/api/v1/voice/settings', patch);
  }

  void setQuiet(bool on) {
    if (quiet == on) return;
    quiet = on;
    if (on && micOn) unawaited(_setMic(false));
    notifyListeners();
  }

  /// Гучність зберігається за id людини (LiveKit identity — «u5»).
  static String _uid(String identity) => identity.startsWith('u') ? identity.substring(1) : identity;

  int volumeOf(String identity) => volumes[_uid(identity)] ?? 100;

  /// Гучність окремого учасника 0–200 %, запам’ятовується на сервері.
  Timer? _volumeSave;
  void setVolume(String identity, int value) {
    volumes[_uid(identity)] = value.clamp(0, 200);
    _applyVolume(identity);
    notifyListeners();
    _volumeSave?.cancel();
    _volumeSave = Timer(const Duration(milliseconds: 600), () {
      final api = _api;
      if (api != null) unawaited(api.put('/api/v1/voice/settings', {'volumes': volumes}).catchError((_) => <String, dynamic>{}));
    });
  }

  void _applyVolume(String identity) {
    final participant = _room?.remoteParticipants.values.where((p) => p.identity == identity).firstOrNull;
    if (participant == null) return;
    for (final pub in participant.audioTrackPublications) {
      final track = pub.track;
      if (track != null) unawaited(Helper.setVolume(volumeOf(identity) / 100, track.mediaStreamTrack).catchError((_) {}));
    }
  }

  /// Учасники кімнати (для повзунків гучності).
  List<({String identity, String name})> get remotePeople => [
    for (final p in _room?.remoteParticipants.values ?? const <RemoteParticipant>[]) (identity: p.identity, name: p.name.isEmpty ? p.identity : p.name),
  ];

  void _stopWeak() {
    _weak?.cancel();
    _weak = null;
    _weakTimes = 0;
  }

  /// Демонстрацію екрана не чіпаємо — заради неї й дивляться.
  /// Глядач ефіру обрав економну якість (менше трафіку).
  bool saver = false;

  void setSaver(bool value) {
    saver = value;
    _capQuality(value || net == 'weak');
    notifyListeners();
  }

  /// Найвища якість, яку просимо в сервера; далі він сам зменшує під канал.
  void _capQuality(bool low) {
    for (final p in _room?.remoteParticipants.values ?? const <RemoteParticipant>[]) {
      for (final pub in p.videoTrackPublications) {
        if (pub.subscribed) unawaited(pub.setVideoQuality(low ? VideoQuality.LOW : VideoQuality.HIGH).catchError((_) {}));
      }
    }
  }

  void _pauseCameras(bool paused) {
    // В ефірі відео — це і є те, на що прийшли: не вимикаємо, а просимо менший шар.
    if (kind == 'broadcast') return _capQuality(paused || saver);
    for (final p in _room?.remoteParticipants.values ?? const <RemoteParticipant>[]) {
      for (final pub in p.videoTrackPublications) {
        if (pub.source == TrackSource.screenShareVideo) continue;
        unawaited((paused ? pub.disable() : pub.enable()).catchError((_) {}));
      }
    }
  }

  /// Погано 4 с — рятуємо голос; добре 15 с — повертаємо відео (після кожного разу чекаємо вдвічі довше).
  void _onQuality(bool poor) {
    _weak?.cancel();
    _weak = null;
    if (poor == (net == 'weak')) return;
    _weak = Timer(Duration(seconds: poor ? 4 : 15 << (_weakTimes - 1).clamp(0, 3)), () {
      if (_room == null) return;
      if (poor) _weakTimes++;
      _pauseCameras(poor);
      net = poor ? 'weak' : 'ok';
      notifyListeners();
    });
  }

  /// Мітка саме цього підключення до дзвінка: сервер не дасть старому пристрою забрати розмову назад.
  String? _callLink;

  /// Коли людина вийшла: змінив пристрій чи повернувся після обриву — звук входу не потрібен.
  final Map<String, DateTime> _left = {};

  /// Мережа зникла надовше, ніж LiveKit чекає сам: заходимо знову. Мікрофон лишається таким, як був.
  Future<void> _rejoin(Api api, Future<Map<String, dynamic>> Function() access, void Function() meta, String failure, void Function(Object error)? onError, {required bool mic, required bool camera, required int? call, bool wasBroadcast = false}) async {
    final ticket = ++_rejoinTicket;
    final link = _callLink;
    void again() {
      meta();
      if (call != null) callId = call;
      net = 'lost';
    }

    // Ефір триває довго: повертаємось кілька хвилин (сервер закриває покинутий за п’ять).
    final delays = [1, 3, 7, 15, if (wasBroadcast) ...[30, 30, 60, 60]];
    for (final (i, delay) in delays.indexed) {
      again();
      status = 'connecting';
      notifyListeners();
      await Future<void>.delayed(Duration(seconds: delay));
      if (ticket != _rejoinTicket) return;
      final done = await _connect(
        api,
        call == null ? access : () => api.post('/api/v1/calls/$call/join', {'link': link}),
        meta: again,
        failure: failure,
        onError: onError,
        resume: (mic: mic, last: i == delays.length - 1),
      );
      if (done && ticket == _rejoinTicket && camera && !cameraOn) await toggleCamera();
      if (done || ticket != _rejoinTicket) return;
    }
  }

  Future<bool> _connect(Api api, Future<Map<String, dynamic>> Function() access, {required void Function() meta, required String failure, void Function(Object error)? onError, ({bool mic, bool last})? resume}) async {
    if (resume == null) {
      _rejoinTicket++;
      if (_room != null) await leave();
    }
    _api = api;
    meta();
    status = 'connecting';
    notifyListeners();

    try {
      await loadSettings(api);
      final recorder = AudioRecorder();
      final allowed = await recorder.hasPermission();
      await recorder.dispose();
      if (!allowed) throw ApiException(tr('Дозвольте мікрофон, щоб говорити.'));

      final data = await access();
      final call = mapOf(data['call']);
      if (call.isNotEmpty) callId = intOf(call['id']);
      final next = Room(roomOptions: _options);
      _room = next;
      final events = next.createListener();
      _events = events;
      events
        ..on<ActiveSpeakersChangedEvent>((e) {
          speaking = {for (final p in e.speakers) p.identity};
          notifyListeners();
        })
        ..on<ParticipantDisconnectedEvent>((e) => _left[e.participant.identity] = DateTime.now())
        ..on<ParticipantConnectedEvent>((e) {
          final left = _left[e.participant.identity];
          if (left == null || DateTime.now().difference(left).inSeconds > 10) VoiceLive.instance.announceJoin(e.participant.identity, e.participant.metadata);
        })
        ..on<TrackSubscribedEvent>((e) {
          if (deafened && e.track is RemoteAudioTrack) e.track.disable();
          if (e.track is RemoteAudioTrack && volumes.containsKey(_uid(e.participant.identity))) _applyVolume(e.participant.identity);
          if (e.track is VideoTrack) {
            if (e.publication.source == TrackSource.screenShareVideo && canDraw) draw.ask();
            _upsertVideo(
              id: e.publication.sid,
              identity: e.participant.identity,
              name: e.participant.name.isEmpty ? e.participant.identity : e.participant.name,
              track: e.track as VideoTrack,
              screen: e.publication.source == TrackSource.screenShareVideo,
              local: false,
            );
            if (kind == 'broadcast' && (saver || net == 'weak')) unawaited(e.publication.setVideoQuality(VideoQuality.LOW).catchError((_) {}));
          }
        })
        ..on<TrackUnsubscribedEvent>((e) {
          if (e.track is VideoTrack) _removeVideo(e.publication.sid);
          if (e.publication.source == TrackSource.screenShareVideo) draw.closed(e.participant.identity);
        })
        ..on<DataReceivedEvent>((e) {
          if (e.topic == drawTopic && canDraw) draw.receive(e.participantIdentity, e.data);
        })
        ..on<LocalTrackPublishedEvent>((e) {
          final raw = e.publication.track;
          if (raw == null || raw is! VideoTrack) return;
          final local = next.localParticipant;
          _upsertVideo(
            id: e.publication.sid,
            identity: local?.identity ?? 'local',
            name: local?.name.isNotEmpty == true ? local!.name : tr('Ви'),
            track: raw as VideoTrack,
            screen: e.publication.source == TrackSource.screenShareVideo,
            local: true,
          );
        })
        ..on<LocalTrackUnpublishedEvent>((e) {
          _removeVideo(e.publication.sid);
          // Показ зупинили зі шторки Android — кнопка тут теж гасне.
          if (e.publication.source == TrackSource.screenShareVideo) {
            draw.allow(false);
            if (screenShareOn) {
              screenShareOn = false;
              notifyListeners();
            }
          }
        })
        ..on<ParticipantPermissionsUpdatedEvent>((e) {
          if (e.participant != next.localParticipant) return;
          // Запросили на сцену або повернули в слухачі: LiveKit міняє canPublish.
          final blocked = !e.permissions.canPublish;
          final changed = micBlocked != blocked;
          micBlocked = blocked;
          if (changed) stageEpoch++;
          if (blocked && (changed || micOn)) {
            unawaited(_setMic(false));
          } else {
            notifyListeners();
          }
        })
        ..on<ParticipantConnectionQualityUpdatedEvent>((e) {
          if (_room == next && e.participant == next.localParticipant && net != 'lost') {
            _onQuality(e.connectionQuality == ConnectionQuality.poor || e.connectionQuality == ConnectionQuality.lost);
          }
        })
        ..on<RoomReconnectingEvent>((_) {
          if (_room != next) return;
          net = 'lost';
          notifyListeners();
        })
        ..on<RoomReconnectedEvent>((_) {
          if (_room != next) return;
          _stopWeak();
          _pauseCameras(false);
          net = 'ok';
          notifyListeners();
        })
        ..on<RoomDisconnectedEvent>((e) {
          if (_room != next) return;
          final (mic, camera, screen, call, was, live) = (micOn, cameraOn, screenShareOn, kind == 'call' ? callId : null, status, kind == 'broadcast');
          final reset = _reset();
          if (e.reason == DisconnectReason.participantRemoved) onError?.call(tr('Вас виключили з голосової кімнати.'));
          if (e.reason == DisconnectReason.duplicateIdentity) onError?.call(tr('Розмова перейшла на інший пристрій'));
          // Розмову завершено, відкрито на іншому пристрої чи нас вилучили — не повертаємось.
          const final_ = {DisconnectReason.participantRemoved, DisconnectReason.clientInitiated, DisconnectReason.duplicateIdentity, DisconnectReason.roomDeleted};
          if (was != 'connected' || final_.contains(e.reason)) return;
          unawaited(reset.then((_) => _rejoin(api, access, meta, failure, onError, mic: mic, camera: camera, call: call, wasBroadcast: live)));
          // Дозвіл на показ екрана Android дає щоразу наново — самі його повернути не можемо.
          if (screen) onError?.call(tr('Зв’язок обірвався. Повертаємось — показ екрана увімкніть знову.'));
        });

      await next.connect(text(data['url']) ?? '', text(data['token']) ?? '');
      if (_room != next) {
        await next.disconnect();
        return false;
      }
      draw.start(next.localParticipant?.identity ?? '');
      // Чужий екран міг з’явитися ще до цього рядка — питаємо про дозвіл малювати.
      if (canDraw && videos.any((v) => v.screen && !v.local)) draw.ask();
      _callLink = text(data['link']);
      micBlocked = next.localParticipant?.permissions.canPublish == false;
      status = 'connected';
      connectedAt = DateTime.now();
      net = 'ok';
      notifyListeners();
      // Після обриву з вимкненим мікрофоном він і лишається вимкненим.
      if (!micBlocked && !pttActive && (resume?.mic ?? data['mic'] != false)) await _setMic(true);
      // Фоновий сервіс із мікрофоном — лише після дозволу на мікрофон (інакше Android 14+ завершує застосунок).
      if (micOn || pttActive || resume != null) await _keepAlive(true);
      return true;
    } catch (e) {
      final room = _room;
      _room = null;
      await room?.disconnect();
      await _reset();
      if (resume != null && e is ApiException && e.status != null && e.status! < 500) {
        _rejoinTicket++;
        onError?.call(e.status == 409 ? e : tr('Розмову вже завершено.'));
      } else if (resume == null || resume.last) {
        onError?.call(e is ApiException ? e : failure);
      }
      return false;
    }
  }

  Future<void> leave() async {
    _rejoinTicket++;
    final room = _room;
    final call = kind == 'call' ? callId : null;
    final link = _callLink;
    final showId = kind == 'show' ? roomId : null;
    final broadcastId = kind == 'broadcast' ? roomId : null;
    final api = _api;
    _room = null;
    await room?.disconnect();
    await _reset();
    // Співрозмовник побачить кінець дзвінка одразу, не чекаючи вебхука LiveKit.
    if (call != null && api != null) unawaited(api.post('/api/v1/calls/$call/leave', {'link': link}).then((_) => null, onError: (_) => null));
    if (showId != null && api != null) unawaited(api.post(Api.site('/shows/$showId/leave')).then((_) => null, onError: (_) => null));
    if (broadcastId != null && api != null) unawaited(api.post(Api.site('/livecast/$broadcastId/leave')).then((_) => null, onError: (_) => null));
  }

  Future<void> _reset() async {
    _room = null;
    await _events?.dispose();
    _events = null;
    await _keepAlive(false);
    _stopWeak();
    net = 'ok';
    status = 'idle';
    kind = null;
    quiet = false;
    roomId = null;
    callId = null;
    conversationId = null;
    connectedAt = null;
    _stopTalkWatch();
    _keptMic = false;
    _silence?.cancel();
    unheard = false;
    micOn = false;
    micBlocked = false;
    cameraOn = false;
    screenShareOn = false;
    frontCamera = true;
    videos.clear();
    draw.reset();
    stageListener = false;
    handRaised = false;
    stageEpoch = 0;
    speaking = {};
    notifyListeners();
  }

  void _upsertVideo({required String id, required String identity, required String name, required VideoTrack track, required bool screen, required bool local}) {
    final i = videos.indexWhere((v) => v.id == id);
    final tile = CallVideoTile(id: id, identity: identity, name: name, track: track, screen: screen, local: local);
    if (i >= 0) {
      videos[i] = tile;
    } else {
      videos.add(tile);
    }
    notifyListeners();
  }

  void _removeVideo(String id) {
    final before = videos.length;
    videos.removeWhere((v) => v.id == id);
    if (videos.length != before) notifyListeners();
  }

  /// Foreground-сервіс із мікрофоном: Android не вимикає розмову у згорнутому застосунку.
  Future<void> _keepAlive(bool on) async {
    try {
      if (on) {
        final ready = await FlutterBackground.initialize(
          androidConfig: FlutterBackgroundAndroidConfig(
            notificationTitle: 'GameCon',
            notificationText: tr('Ви в голосовій розмові'),
            notificationIcon: AndroidResource(name: 'ic_notification', defType: 'drawable'),
            shouldRequestBatteryOptimizationsOff: false,
          ),
        );
        if (ready && !FlutterBackground.isBackgroundExecutionEnabled) await FlutterBackground.enableBackgroundExecution();
      } else if (FlutterBackground.isBackgroundExecutionEnabled) {
        await FlutterBackground.disableBackgroundExecution();
      }
    } catch (_) {
      // Без фонового режиму розмова все одно працює, поки застосунок відкрито.
    }
  }

  Future<void> _setMic(bool on) async {
    final local = _room?.localParticipant;
    if (local == null) return;
    try {
      // Вмикаємо так само, як вимкнули: відпущений мікрофон треба взяти знову, а залишений — ні.
      final kept = on ? _keptMic : mutedHint;
      _stopTalkWatch();
      await local.setMicrophoneEnabled(on, audioCaptureOptions: _capture.copyWith(stopAudioCaptureOnMute: !kept));
      micOn = on;
      _keptMic = !on && kept;
      _watchMic();
      if (_keptMic && !micBlocked) unawaited(_watchTalk());
    } catch (_) {
      micOn = false;
    }
    notifyListeners();
  }

  bool _keptMic = false;
  AudioVisualizer? _talk;
  Timer? _talkTimer;

  /// Людина говорить, а мікрофон вимкнено: панель розмови кілька секунд каже «Вас не чути».
  bool talkingMuted = false;

  void _stopTalkWatch() {
    _talkTimer?.cancel();
    _talkTimer = null;
    final talk = _talk;
    _talk = null;
    if (talk != null) unawaited(talk.stop().then((_) => talk.dispose()).catchError((_) => false));
    talkingMuted = false;
  }

  /// Лише гучність, лише на телефоні: сам звук нікуди не йде й не зберігається.
  Future<void> _watchTalk() async {
    final track = _room?.localParticipant?.audioTrackPublications.firstOrNull?.track;
    if (track is! LocalAudioTrack) return;
    try {
      final talk = _talk = createVisualizer(track, options: const AudioVisualizerOptions(centeredBands: false, barCount: 1, smoothTransition: false));
      final watch = TalkWatch();
      var level = 0.0;
      talk.events.on<AudioVisualizerEvent>((e) {
        for (final v in e.event) {
          if (v is num && v > level) level = v.toDouble();
        }
      });
      await talk.start();
      if (talk != _talk) return;
      _talkTimer = Timer.periodic(const Duration(milliseconds: 100), (_) {
        final heard = watch.push(level, DateTime.now());
        level = 0;
        if (!heard || micOn || micBlocked) return;
        talkingMuted = true;
        notifyListeners();
        Timer(const Duration(seconds: 8), () {
          if (!talkingMuted) return;
          talkingMuted = false;
          notifyListeners();
        });
      });
    } catch (_) {
      _stopTalkWatch();
    }
  }

  /// Мікрофон увімкнено, а звуку нема 10 секунд — на панелі розмови «Вас не чутно».
  bool unheard = false;
  Timer? _silence;

  void _watchMic() {
    _silence?.cancel();
    unheard = false;
    if (!micOn) return;
    final watch = SilenceWatch();
    _silence = Timer.periodic(const Duration(seconds: 1), (timer) async {
      final peak = await micPeak();
      if (timer != _silence) return;
      if (unheard ? (peak ?? 0) > 0.003 : peak != null && watch.push(peak, DateTime.now())) {
        unheard = !unheard;
        // Почули — далі стежити нема за чим.
        if (!unheard) timer.cancel();
        notifyListeners();
      }
    });
  }

  double _energy = 0;

  /// Гучність свого мікрофона в розмові, 0…1; null — телефон ще не рахує.
  Future<double?> micPeak() async {
    final track = _room?.localParticipant?.audioTrackPublications.firstOrNull?.track;
    if (track == null || track.muted) return null;
    try {
      for (final report in await track.sender?.getStats() ?? const []) {
        final level = report.values['audioLevel'];
        if (report.type != 'media-source' || level is! num) continue;
        // Рівень — лише остання мить; сума енергії помічає звук між замірами.
        final energy = report.values['totalAudioEnergy'];
        final grew = energy is num && energy > _energy;
        if (energy is num) _energy = energy.toDouble();
        return level > 0 || !grew ? level.toDouble() : 0.001;
      }
    } catch (_) {}
    return null;
  }

  /// «Натисни й говори» на ПК: мікрофон лише поки затиснуто клавішу (якщо його не вимкнув модератор).
  Future<void> pushToTalk(bool down) async {
    if (!active || micBlocked || micOn == down) return;
    await _setMic(down);
  }

  /// Повертає текст підказки, якщо мікрофон зараз недоступний.
  String? toggleMic() {
    if (micBlocked) {
      return stageListener ? tr('Ви слухач. Підніміть руку, щоб вас запросили на сцену.') : tr('Модератор вимкнув вам мікрофон.');
    }
    if (pttActive && !micOn) return quiet ? tr('Тиха кімната: говоріть, затиснувши кнопку рації.') : tr('Увімкнено рацію: затисніть кнопку, щоб говорити.');
    unawaited(_setMic(!micOn));
    return null;
  }

  bool get _videoSurface => kind == 'call' || kind == 'broadcast';

  /// Камера в дзвінку / LiveCast: null — ок, інакше текст помилки.
  Future<String?> toggleCamera() async {
    if (!_videoSurface) return tr('Відео доступне в дзвінках і LiveCast.');
    if (micBlocked) return tr('Немає права публікувати відео.');
    final local = _room?.localParticipant;
    if (local == null) return tr('Спочатку підключіться.');
    final next = !cameraOn;
    try {
      await local.setCameraEnabled(
        next,
        cameraCaptureOptions: CameraCaptureOptions(cameraPosition: frontCamera ? CameraPosition.front : CameraPosition.back),
      );
      cameraOn = next;
      if (next && screenShareOn) {
        // Екран і камера можуть йти разом; стан екрана не чіпаємо.
      }
      notifyListeners();
      return null;
    } catch (_) {
      cameraOn = false;
      notifyListeners();
      return tr('Немає доступу до камери — дозвольте її в налаштуваннях.');
    }
  }

  /// Передня / задня камера під час відеодзвінка.
  Future<String?> flipCamera() async {
    if (!cameraOn) return null;
    final local = _room?.localParticipant;
    final pub = local?.getTrackPublicationBySource(TrackSource.camera);
    final track = pub?.track;
    if (track is! LocalVideoTrack) return null;
    frontCamera = !frontCamera;
    try {
      await local!.setCameraEnabled(
        true,
        cameraCaptureOptions: CameraCaptureOptions(cameraPosition: frontCamera ? CameraPosition.front : CameraPosition.back),
      );
      notifyListeners();
      return null;
    } catch (_) {
      frontCamera = !frontCamera;
      return tr('Не вдалося перемкнути камеру.');
    }
  }

  /// Демонстрація екрана (Android / desktop). На iOS потрібен Broadcast Upload Extension.
  Future<String?> toggleScreenShare() async {
    if (!_videoSurface) return tr('Демонстрація екрана доступна в дзвінках і LiveCast.');
    if (micBlocked) return tr('Немає права публікувати відео.');
    final local = _room?.localParticipant;
    if (local == null) return tr('Спочатку підключіться.');
    if (screenShareOn) {
      try {
        await local.setScreenShareEnabled(false);
        screenShareOn = false;
        notifyListeners();
        return null;
      } catch (_) {
        return tr('Не вдалося зупинити демонстрацію екрана.');
      }
    }
    if (!kIsWeb && Platform.isAndroid) {
      final allowed = await Helper.requestCapturePermission();
      if (!allowed) return tr('Дозвольте захоплення екрана.');
    }
    try {
      await local.setScreenShareEnabled(true, captureScreenAudio: true);
      screenShareOn = true;
      notifyListeners();
      return null;
    } catch (_) {
      screenShareOn = false;
      notifyListeners();
      return tr('Не вдалося поділитися екраном.');
    }
  }

  /// Слухач на «сцені»: null — руку змінено, інакше текст помилки.
  Future<String?> toggleHand() async {
    final api = _api;
    final id = roomId;
    if (api == null || id == null || kind != 'room' || !stageListener) return tr('Руку піднімають слухачі на сцені.');
    try {
      await api.post('/api/v1/voice/rooms/$id/hand', {'raised': !handRaised});
      handRaised = !handRaised;
      stageEpoch++;
      notifyListeners();
      return null;
    } catch (e) {
      return e is ApiException ? e.message : tr('Не вдалося змінити руку.');
    }
  }

  void setStageRole({required bool listener, required bool hand}) {
    if (stageListener == listener && handRaised == hand) return;
    stageListener = listener;
    handRaised = hand;
    notifyListeners();
  }

  Future<void> toggleDeafen() async {
    deafened = !deafened;
    for (final p in _room?.remoteParticipants.values ?? const <RemoteParticipant>[]) {
      for (final pub in p.audioTrackPublications) {
        final track = pub.track;
        if (track == null) continue;
        deafened ? await track.disable() : await track.enable();
      }
    }
    notifyListeners();
  }
}

/// Голосові кімнати сім’ї чи спільноти: хто де сидить, вхід одним дотиком,
/// для керівників — створення, перейменування, вимкнення мікрофона й виключення.
class VoiceRoomsPanel extends StatefulWidget {
  const VoiceRoomsPanel({required this.type, required this.id, required this.label, required this.route, super.key});
  final String type;
  final int id;
  final String label;
  final String route;

  @override
  State<VoiceRoomsPanel> createState() => _VoiceRoomsPanelState();
}

class _VoiceRoomsPanelState extends SafeState<VoiceRoomsPanel> {
  Map<String, dynamic>? data;
  Timer? _poll;
  final call = VoiceCall.instance;
  String _seen = '';

  Api get api => AppScope.read(context).session.api;
  String get path => '/api/v1/voice/${widget.type}/${widget.id}';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    // Хто зайшов і вийшов — оновлюємо раз на кілька секунд, поки панель на екрані.
    _poll = Timer.periodic(const Duration(seconds: 8), (_) => _load());
    call.addListener(_onCall);
  }

  @override
  void dispose() {
    _poll?.cancel();
    call.removeListener(_onCall);
    super.dispose();
  }

  void _onCall() {
    final key = '${call.status}:${call.roomId}:${call.stageEpoch}';
    if (key != _seen && call.status != 'connecting') _load();
    _seen = key;
    if (mounted) setState(() {});
  }

  Future<void> _load() async {
    try {
      final result = await api.get(path);
      if (!mounted) return;
      _syncStage(result);
      setState(() => data = result);
    } catch (_) {
      // Немає доступу або голос вимкнено — панель просто не показуємо.
    }
  }

  Future<void> _run(Future<Map<String, dynamic>> Function() action) async {
    try {
      final result = await action();
      if (!mounted) return;
      _syncStage(result);
      setState(() => data = result);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  /// Роль у кімнаті, до якої зараз підключені: слухач бачить руку й на панелі розмови.
  void _syncStage(Map<String, dynamic> result) {
    if (call.kind != 'room' || call.roomId == null) return;
    final meId = AppScope.read(context).session.myId;
    final manage = result['can_manage'] == true;
    for (final room in maps(result['rooms'])) {
      if (intOf(room['id']) != call.roomId) continue;
      Map<String, dynamic>? me;
      for (final person in maps(room['participants'])) {
        if (intOf(person['id']) == meId) me = person;
      }
      final onStage = room['stage'] == true;
      final listener = onStage && !manage && me != null && me['speaker'] != true;
      final becameSpeaker = onStage && !manage && me != null && me['speaker'] == true;
      final wasListener = call.stageListener;
      call.setStageRole(listener: listener, hand: listener && me['hand'] == true);
      // Лише запрошення на сцену, не вимкнення режиму й не зникнення зі списку.
      if (wasListener && becameSpeaker && call.status == 'connected' && mounted) {
        toast(context, tr('Ви на сцені.'));
      }
      return;
    }
  }

  Future<void> _create() async {
    final name = (await askText(context, tr('Нова кімната'), hint: tr('Назва'), action: tr('Створити')))?.trim();
    if (name != null && name.isNotEmpty) await _run(() => api.post(path, {'name': name}));
  }

  Future<void> _roomMenu(Map<String, dynamic> room) async {
    final stageOn = AppScope.read(context).session.pluginOn('voice_stage');
    final stage = room['stage'] == true;
    final quietOn = AppScope.read(context).session.pluginOn('voice_quiet');
    final action = await showGcSheet<String>(
      context,
      title: text(room['name']),
      builder: (sheet) => SheetActions(children: [
        SheetAction(icon: LucideIcons.link, label: tr('Запросити за посиланням'), onTap: () => Navigator.pop(sheet, 'invite')),
        if (room['can_invite'] == true) SheetAction(icon: LucideIcons.userPlus, label: tr('Покликати гостя'), onTap: () => Navigator.pop(sheet, 'guest')),
        if (room['guest_link'] != null) SheetAction(icon: LucideIcons.link2Off, label: tr('Закрити посилання для гостей'), onTap: () => Navigator.pop(sheet, 'close_guests')),
        SheetAction(icon: LucideIcons.pencil, label: tr('Перейменувати'), onTap: () => Navigator.pop(sheet, 'rename')),
        if (stageOn)
          SheetAction(icon: LucideIcons.presentation, label: stage ? tr('Вимкнути сцену') : tr('Зробити сценою'), onTap: () => Navigator.pop(sheet, 'stage')),
        if (quietOn)
          SheetAction(icon: LucideIcons.radio, label: room['quiet'] == true ? tr('Звичайна кімната') : tr('Тиха кімната (лише рація)'), onTap: () => Navigator.pop(sheet, 'quiet')),
        if (AppScope.read(context).session.pluginOn('voice_join_sound'))
          SheetAction(icon: LucideIcons.bellRing, label: room['join_sounds'] == false ? tr('Увімкнути звуки входу') : tr('Вимкнути звуки входу для всіх'), onTap: () => Navigator.pop(sheet, 'join_sounds')),
        if (room['system'] != true) SheetAction(icon: LucideIcons.trash2, label: tr('Видалити'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
      ]),
    );
    if (!mounted || action == null) return;
    final id = intOf(room['id']);
    if (action == 'invite') {
      await shareInvite(context, '/voice/rooms/$id/invite-link', name: text(room['name']));
    } else if (action == 'guest') {
      await shareInvite(context, '/voice/rooms/$id/guest-link', name: text(room['name']));
      await _load();
    } else if (action == 'close_guests') {
      await _run(() => api.delete(Api.site('/voice/rooms/$id/guest-link')));
    } else if (action == 'rename') {
      final name = (await askText(context, tr('Нова назва'), initial: text(room['name']) ?? ''))?.trim();
      if (name != null && name.isNotEmpty) await _run(() => api.patch('/api/v1/voice/rooms/$id', {'name': name}));
    } else if (action == 'stage') {
      await _run(() => api.patch('/api/v1/voice/rooms/$id', {'stage': !stage}));
    } else if (action == 'quiet') {
      await _run(() => api.patch('/api/v1/voice/rooms/$id', {'quiet': room['quiet'] != true}));
    } else if (action == 'join_sounds') {
      await _run(() => api.patch('/api/v1/voice/rooms/$id', {'join_sounds': room['join_sounds'] == false}));
    } else if (action == 'delete' && await confirm(context, tr('Видалити кімнату «{v}»?', {'v': text(room['name'])}), danger: true, action: tr('Видалити'))) {
      await _run(() => api.delete('/api/v1/voice/rooms/$id'));
    }
  }

  Future<void> _memberMenu(Map<String, dynamic> room, Map<String, dynamic> person, {required bool manage}) async {
    final muted = person['muted'] == true;
    final stage = room['stage'] == true;
    final speaker = person['speaker'] == true;
    final lead = person['manager'] == true;
    final action = await showGcSheet<String>(
      context,
      title: text(person['name']),
      builder: (sheet) => SheetActions(children: [
        if (manage && stage && !lead)
          SheetAction(
            icon: LucideIcons.presentation,
            label: speaker ? tr('Повернути в слухачі') : tr('Запросити на сцену'),
            onTap: () => Navigator.pop(sheet, speaker ? 'listener' : 'speaker'),
          ),
        if (manage) SheetAction(icon: muted ? LucideIcons.mic : LucideIcons.micOff, label: muted ? tr('Дозволити мікрофон') : tr('Вимкнути мікрофон'), onTap: () => Navigator.pop(sheet, muted ? 'unmute' : 'mute')),
        if (person['join_sound_id'] != null) SheetAction(icon: LucideIcons.flag, label: tr('Поскаржитися на звук входу'), onTap: () => Navigator.pop(sheet, 'report')),
        if (manage) SheetAction(icon: LucideIcons.userX, label: tr('Виключити з кімнати'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'kick')),
      ]),
    );
    if (!mounted || action == null) return;
    if (action == 'report') return reportContent(context, 'voice_sound', intOf(person['join_sound_id']));
    await _run(() => api.post('/api/v1/voice/rooms/${intOf(room['id'])}/members/${intOf(person['id'])}', {'action': action}));
  }

  @override
  Widget build(BuildContext context) {
    final page = data;
    if (page == null) return const SizedBox.shrink();
    final enabled = page['enabled'] == true;
    final manage = page['can_manage'] == true;

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Glass(
        padding: const EdgeInsets.fromLTRB(14, 12, 8, 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Icon(LucideIcons.volume2, size: 18, color: primary),
            const SizedBox(width: 8),
            Expanded(child: Text(tr('Голосові кімнати'), style: body(15, weight: FontWeight.w700))),
            if (AppScope.read(context).session.pluginOn('group_stickers') && const ['family', 'clan', 'server'].contains(widget.type))
              IconButton(onPressed: () => showGroupStickers(context, type: widget.type, id: widget.id), icon: Icon(LucideIcons.sticker, size: 20, color: muted), tooltip: tr('Стікери групи')),
            if (AppScope.read(context).session.pluginOn('voice_join_sound'))
              IconButton(onPressed: () => showJoinSound(context), icon: Icon(LucideIcons.bellRing, size: 20, color: muted), tooltip: tr('Мій звук входу')),
            if (manage) IconButton(onPressed: _create, icon: Icon(LucideIcons.plus, size: 20, color: muted), tooltip: tr('Нова кімната')),
          ]),
          if (!enabled)
            Padding(
              padding: const EdgeInsets.only(top: 4, bottom: 6, right: 6),
              child: Text(tr('Голосовий сервер ще не підключено адміністрацією сайту.'), style: body(12.5, color: muted)),
            ),
          for (final room in maps(page['rooms'])) _room(room, enabled, manage),
        ]),
      ),
    );
  }

  Widget _room(Map<String, dynamic> room, bool enabled, bool manage) {
    final id = intOf(room['id']);
    final locked = room['locked'] == true;
    final stage = room['stage'] == true;
    final here = call.kind == 'room' && call.roomId == id && call.active;
    final people = maps(room['participants']);
    final count = intOf(room['count']);
    final meId = AppScope.read(context).session.myId;
    Map<String, dynamic>? me;
    for (final person in people) {
      if (intOf(person['id']) == meId) me = person;
    }
    final mine = me;

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Material(
        color: here ? primary.withValues(alpha: 0.14) : Colors.transparent,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: locked || !enabled || here
              ? (locked ? () => toast(context, tr('Ця кімната закрита для вашого рангу.')) : null)
              : () => call.join(api, room, label: widget.label, route: widget.route, onError: (e) {
                    if (mounted) toast(context, e);
                  }),
          onLongPress: manage ? () => _roomMenu(room) : null,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 11),
            child: Row(children: [
              if (here && call.status == 'connecting')
                const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
              else
                Icon(locked ? LucideIcons.lock : (stage ? LucideIcons.presentation : LucideIcons.volume2), size: 18, color: locked ? faint : (here ? green : muted)),
              const SizedBox(width: 10),
              Expanded(
                child: FitText(text(room['name']) ?? '', style: body(14.5, color: locked ? faint : (here ? ink : soft), weight: here ? FontWeight.w700 : FontWeight.w500)),
              ),
              if (stage)
                Container(
                  margin: const EdgeInsets.only(left: 6),
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(999)),
                  child: Text(tr('Сцена'), style: body(10.5, color: gold, weight: FontWeight.w700)),
                ),
              if (room['quiet'] == true)
                Container(
                  margin: const EdgeInsets.only(left: 6),
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(999)),
                  child: Text(tr('Тиха'), style: body(10.5, color: cyan, weight: FontWeight.w700)),
                ),
              if (count > 0) Padding(padding: const EdgeInsets.only(left: 6), child: Text('$count', style: body(12.5, color: muted))),
              if (manage) ...[
                const SizedBox(width: 4),
                TapLabel(tr('Дії з кімнатою'), child: InkResponse(onTap: () => _roomMenu(room), radius: 18, child: Icon(LucideIcons.ellipsis, size: 18, color: faint))),
              ],
            ]),
          ),
        ),
      ),
      if (stage && here && !manage && mine != null && mine['speaker'] != true)
        Padding(
          padding: const EdgeInsets.only(left: 36, right: 8, bottom: 4),
          child: Row(children: [
            Expanded(child: Text(tr('Ви слухач.'), style: body(12.5, color: muted))),
            TextButton.icon(
              onPressed: () => _run(() => api.post('/api/v1/voice/rooms/$id/hand', {'raised': mine['hand'] != true})),
              icon: Icon(LucideIcons.hand, size: 16, color: mine['hand'] == true ? gold : ink),
              label: Text(mine['hand'] == true ? tr('Опустити руку') : tr('Підняти руку'), style: body(12.5, color: mine['hand'] == true ? gold : ink, weight: FontWeight.w700)),
            ),
          ]),
        )
      else if (stage && here && !manage && mine != null && mine['speaker'] == true)
        Padding(
          padding: const EdgeInsets.only(left: 36, right: 8, bottom: 4),
          child: Text(tr('Ви на сцені.'), style: body(12.5, color: green, weight: FontWeight.w600)),
        ),
      // Гості без акаунта: ні профілю, ні аватара — лише ім’я з позначкою; господар може прибрати.
      for (final guest in maps(room['guests']))
        Padding(
          padding: const EdgeInsets.only(left: 40, right: 4, bottom: 2),
          child: Row(children: [
            Icon(LucideIcons.userRound, size: 18, color: call.speaking.contains('g${intOf(guest['id'])}') ? green : faint),
            const SizedBox(width: 12),
            Flexible(child: FitText(text(guest['name']) ?? '', style: body(13, color: soft))),
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(999)),
              child: Text(tr('Гість'), style: body(11, color: muted, weight: FontWeight.w600)),
            ),
            const Spacer(),
            if (room['can_invite'] == true)
              IconButton(
                onPressed: () => _run(() => api.delete(Api.site('/voice/rooms/$id/guests/${intOf(guest['id'])}'))),
                icon: const Icon(LucideIcons.userX, size: 18, color: dangerSoft),
                tooltip: tr('Прибрати гостя'),
              )
            else
              const SizedBox(height: 32),
          ]),
        ),
      for (final person in people)
        Padding(
          padding: const EdgeInsets.only(left: 34, right: 4, bottom: 2),
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: manage || (person['join_sound_id'] != null && intOf(person['id']) != meId) ? () => _memberMenu(room, person, manage: manage) : null,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
              child: Row(children: [
                AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  padding: const EdgeInsets.all(2),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: call.speaking.contains('u${intOf(person['id'])}') ? Colors.white24 : Colors.transparent,
                  ),
                  child: Avatar(name: text(person['name']) ?? '', url: absolute(person['avatar_url']), size: 26),
                ),
                const SizedBox(width: 8),
                Expanded(child: FitText(text(person['name']) ?? '', style: body(13, color: soft))),
                if (stage && person['hand'] == true) Tooltip(message: tr('Підняв руку'), child: const Icon(LucideIcons.hand, size: 15, color: gold)),
                if (stage && person['speaker'] == true && person['muted'] != true)
                  Tooltip(message: tr('На сцені'), child: Icon(LucideIcons.mic, size: 15, color: green)),
                if (stage && person['speaker'] != true && person['hand'] != true)
                  Tooltip(message: tr('Слухач'), child: Icon(LucideIcons.headphones, size: 15, color: faint)),
                if (person['muted'] == true) const Padding(padding: EdgeInsets.only(left: 4), child: Icon(LucideIcons.micOff, size: 15, color: dangerSoft)),
              ]),
            ),
          ),
        ),
    ]);
  }
}

/// Панель поточної розмови над нижнім меню: видно на всіх екранах, поки ви в кімнаті.
/// «Ви в дзвінку на комп’ютері — перейти сюди»: розмова йде на іншому пристрої цього ж акаунта.
/// Перевіряємо, коли застосунок відкрили чи розгорнули.
class CallElsewhereBar extends StatefulWidget {
  const CallElsewhereBar({super.key});

  @override
  State<CallElsewhereBar> createState() => _CallElsewhereBarState();
}

class _CallElsewhereBarState extends SafeState<CallElsewhereBar> with WidgetsBindingObserver {
  Map<String, dynamic>? call;
  Timer? _timer;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _check();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _check();
  }

  /// Не одразу: якщо слухавку поклали щойно тут, сервер має встигнути про це дізнатися.
  void _check() {
    _timer?.cancel();
    _timer = Timer(const Duration(milliseconds: 1500), () async {
      if (!mounted) return;
      final session = AppScope.read(context).session;
      if (session.me == null || session.modules?.contains('messages') == false) return;
      try {
        final current = mapOf((await session.api.get('/api/v1/calls/current'))['current']);
        if (mounted) setState(() => call = current.isEmpty ? null : current);
      } catch (_) {
        // Немає зв’язку — просто без смужки.
      }
    });
  }

  Future<void> _move(Map<String, dynamic> c) async {
    setState(() => busy = true);
    // Поки йде з’єднання, замість смужки видно панель розмови — про невдачу кажемо з кореня.
    final root = Navigator.of(context, rootNavigator: true).context;
    await VoiceCall.instance.answer(AppScope.read(context).session.api, intOf(c['id']), intOf(c['conversation_id']), text(c['title']) ?? tr('Дзвінок'), move: true, onError: (e) {
      if (root.mounted) toast(root, e);
    });
    if (!mounted) return;
    setState(() => busy = false);
    _check();
  }

  @override
  Widget build(BuildContext context) {
    final c = call;
    if (c == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(10, 0, 10, 6),
      child: Glass(
        radius: 18,
        padding: const EdgeInsets.fromLTRB(12, 8, 6, 8),
        child: Row(children: [
          const Icon(LucideIcons.monitorSmartphone, size: 18),
          const SizedBox(width: 10),
          Expanded(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('Ви в дзвінку {device}', {'device': tr(text(c['device_label']) ?? '')}), style: body(14, weight: FontWeight.w700)),
              Text(text(c['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
            ]),
          ),
          const SizedBox(width: 8),
          PrimaryButton(label: tr('Перейти сюди'), compact: true, expand: false, busy: busy, onPressed: () => unawaited(_move(c))),
          IconButton(icon: const Icon(LucideIcons.x, size: 18), tooltip: tr('Сховати'), onPressed: () => setState(() => call = null)),
        ]),
      ),
    );
  }
}

class VoiceBar extends StatefulWidget {
  const VoiceBar({super.key});

  @override
  State<VoiceBar> createState() => _VoiceBarState();
}

class _VoiceBarState extends SafeState<VoiceBar> {
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    // Тривалість дзвінка на панелі оновлюється щосекунди.
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && VoiceCall.instance.kind == 'call') setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  String _elapsed(DateTime? since) {
    if (since == null) return '';
    final seconds = DateTime.now().difference(since).inSeconds;
    return '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final call = VoiceCall.instance;
    VoiceLive.instance.attach();
    return ListenableBuilder(
      listenable: Listenable.merge([call, VoiceLive.instance]),
      builder: (context, _) {
        if (!call.active) return const SizedBox.shrink();
        final session = AppScope.of(context).session;
        final board = VoiceLive.instance.board;
        final invited = board != null && session.pluginOn('tactic_board') && board['user'] != session.myId;
        return Padding(
          padding: const EdgeInsets.fromLTRB(10, 0, 10, 6),
          child: SizedBox(
            height: voiceBarExtent - 6,
            child: Glass(
              radius: 18,
              padding: const EdgeInsets.fromLTRB(12, 6, 6, 6),
              onTap: call.talkingMuted && !call.pttActive ? () => call.toggleMic() : call.unheard ? () => unawaited(showSoundCheck(context)) : call.route.isEmpty ? null : () => context.go(call.route),
              child: Row(children: [
                if (call.status == 'connecting')
                  const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                else
                  Icon(LucideIcons.volume2, size: 18, color: green),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                    FitText(call.roomName, style: body(14, weight: FontWeight.w700)),
                    FitText(call.talkingMuted ? (call.pttActive ? tr('Вас не чути. Затисніть кнопку рації') : tr('Вас не чути. Натисніть, щоб увімкнути')) : call.unheard ? tr('Вас не чутно. Натисніть, щоб перевірити') : call.net == 'lost' ? tr('Зв’язок зник, повертаємось…') : call.status == 'connecting' ? tr('Підключення…') : call.net == 'weak' ? (call.kind == 'broadcast' ? tr('Слабкий інтернет: якість знижено') : tr('Слабкий інтернет: лише голос')) : (call.kind == 'call' ? '${call.label} · ${_elapsed(call.connectedAt)}' : call.label), style: body(12, color: call.unheard || call.talkingMuted ? dangerSoft : muted)),
                  ]),
                ),
                if (call.stageListener)
                  _BarButton(
                    icon: LucideIcons.hand,
                    selected: call.handRaised,
                    tooltip: call.handRaised ? tr('Опустити руку') : tr('Підняти руку'),
                    onTap: call.status == 'connected'
                        ? () {
                            unawaited(call.toggleHand().then((hint) {
                              if (hint != null && context.mounted) toast(context, hint);
                            }));
                          }
                        : null,
                  ),
                if (call.pttActive && !call.micBlocked && call.status == 'connected')
                  const PushToTalkButton()
                else
                _BarButton(
                  icon: call.micOn ? LucideIcons.mic : LucideIcons.micOff,
                  active: call.micOn,
                  tooltip: call.micOn ? tr('Вимкнути мікрофон') : tr('Увімкнути мікрофон'),
                  onTap: call.status == 'connected'
                      ? () {
                          final hint = call.toggleMic();
                          if (hint != null) toast(context, hint);
                        }
                      : null,
                ),
                if (call.kind == 'call' || call.kind == 'broadcast') ...[
                  _BarButton(
                    icon: call.cameraOn ? LucideIcons.video : LucideIcons.videoOff,
                    active: call.cameraOn,
                    tooltip: call.cameraOn ? tr('Вимкнути камеру') : tr('Увімкнути камеру'),
                    onTap: call.status == 'connected'
                        ? () {
                            unawaited(call.toggleCamera().then((hint) {
                              if (hint != null && context.mounted) toast(context, hint);
                            }));
                          }
                        : null,
                  ),
                  if (call.cameraOn)
                    _BarButton(
                      icon: LucideIcons.switchCamera,
                      active: true,
                      tooltip: tr('Перемкнути камеру'),
                      onTap: () {
                        unawaited(call.flipCamera().then((hint) {
                          if (hint != null && context.mounted) toast(context, hint);
                        }));
                      },
                    ),
                  _BarButton(
                    icon: LucideIcons.monitorUp,
                    active: call.screenShareOn,
                    selected: call.screenShareOn,
                    tooltip: call.screenShareOn ? tr('Зупинити екран') : tr('Поділитися екраном'),
                    onTap: call.status == 'connected'
                        ? () {
                            unawaited(call.toggleScreenShare().then((hint) {
                              if (hint != null && context.mounted) toast(context, hint);
                            }));
                          }
                        : null,
                  ),
                ],
                _BarButton(
                  icon: call.deafened ? LucideIcons.headphoneOff : LucideIcons.headphones,
                  active: !call.deafened,
                  tooltip: call.deafened ? tr('Увімкнути звук') : tr('Вимкнути звук'),
                  onTap: call.toggleDeafen,
                ),
                if (invited)
                  _BarButton(
                    icon: LucideIcons.penTool,
                    selected: true,
                    tooltip: tr('Тактична дошка: запрошує {name}', {'name': '${board['by']}'}),
                    onTap: () => unawaited(openRoomBoard(context).then((hint) {
                      if (hint != null && context.mounted) toast(context, hint);
                    })),
                  ),
                if (call.status == 'connected' && call.liveKey != null)
                  _BarButton(icon: LucideIcons.partyPopper, tooltip: tr('Кімната наживо'), onTap: () => unawaited(showVoiceLive(context))),
                _BarButton(icon: LucideIcons.phoneOff, tooltip: call.kind == 'call' ? tr('Покласти слухавку') : tr('Вийти з кімнати'), leave: true, onTap: call.leave),
              ]),
            ),
          ),
        );
      },
    );
  }
}

class _BarButton extends StatelessWidget {
  const _BarButton({required this.icon, required this.tooltip, required this.onTap, this.active = true, this.leave = false, this.selected = false});
  final IconData icon;
  final String tooltip;
  final VoidCallback? onTap;
  final bool active;
  final bool leave;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final bg = leave ? danger : (selected ? gold.withValues(alpha: 0.22) : (active ? palette.fg.withValues(alpha: 0.06) : danger.withValues(alpha: 0.16)));
    final fg = leave ? Colors.white : (selected ? gold : (active ? ink : dangerSoft));
    return Padding(
      padding: const EdgeInsets.only(left: 6),
      child: Tooltip(
        message: tooltip,
        child: Material(
          color: bg,
          borderRadius: BorderRadius.circular(12),
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: onTap,
            child: SizedBox(width: 40, height: 40, child: Icon(icon, size: 18, color: fg)),
          ),
        ),
      ),
    );
  }
}
