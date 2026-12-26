import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:just_audio/just_audio.dart';
import 'package:livekit_client/livekit_client.dart' show Hardware, MediaDevice;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import 'core/safe_state.dart';
import 'i18n.dart';
import 'theme.dart';
import 'voice_room.dart';
import 'widgets.dart';

/// Мікрофон увімкнено, а звуку нема: каже один раз через [limit]. Щойно хоч раз щось почули —
/// мовчання більше не турбує, людина просто слухає. Те саме правило — на сайті (`sound-check.ts`).
class SilenceWatch {
  static const limit = Duration(seconds: 10);
  static const _floor = 0.0005;

  DateTime? _since;
  bool _done = false;

  bool push(double peak, DateTime now) {
    if (_done) return false;
    if (peak > _floor) {
      _done = true;
      return false;
    }
    if (now.difference(_since ??= now) < limit) return false;
    return _done = true;
  }
}

/// «Вас не чути»: мікрофон вимкнено, а людина говорить понад секунду. Не частіше разу на хвилину.
/// Рівень порівнюємо з тишею саме цієї кімнати: вентилятор чи дорога голосом не вважаються.
class TalkWatch {
  static const every = Duration(minutes: 1);
  static const _frames = 15, _voiced = 8;

  double? _floor;
  List<bool> _recent = [];
  DateTime? _hinted;

  /// Замір раз на 100 мс.
  bool push(double level, DateTime now) {
    final floor = _floor ??= level;
    // Тихіше — одразу нова тиша, гучніше — піднімаємось поволі, щоб довга фраза не стала «тишею».
    _floor = level < floor ? level : floor + (level - floor) * .002;
    _recent = [..._recent.skip(_recent.length >= _frames ? 1 : 0), level > floor * 2 + .03];
    final last = _hinted;
    if ((last != null && now.difference(last) < every) || _recent.length < _frames || _recent.where((v) => v).length < _voiced) return false;
    _hinted = now;
    _recent = [];
    return true;
  }
}

/// Пік 0…1 у смужку 0…1: тихий голос теж видно.
double barOf(double peak) => peak <= 0 ? 0 : ((20 * math.log(peak) / math.ln10 + 55) / 50).clamp(0.0, 1.0);

/// Найгучніше в шматку PCM 16 біт, 0…1.
double peakOfPcm(Uint8List bytes) {
  final data = ByteData.sublistView(bytes);
  var peak = 0;
  for (var i = 0; i + 1 < bytes.length; i += 2) {
    peak = math.max(peak, data.getInt16(i, Endian.little).abs());
  }
  return peak / 32768;
}

/// PCM 16 біт, один канал → WAV, який програє телефон.
Uint8List wavOf(List<int> pcm, int rate) {
  final head = ByteData(44);
  void tag(int at, String text) {
    for (var i = 0; i < 4; i++) {
      head.setUint8(at + i, text.codeUnitAt(i));
    }
  }

  tag(0, 'RIFF');
  head.setUint32(4, 36 + pcm.length, Endian.little);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  head
    ..setUint32(16, 16, Endian.little)
    ..setUint16(20, 1, Endian.little)
    ..setUint16(22, 1, Endian.little)
    ..setUint32(24, rate, Endian.little)
    ..setUint32(28, rate * 2, Endian.little)
    ..setUint16(32, 2, Endian.little)
    ..setUint16(34, 16, Endian.little);
  tag(36, 'data');
  head.setUint32(40, pcm.length, Endian.little);
  return Uint8List.fromList([...head.buffer.asUint8List(), ...pcm]);
}

Future<void> showSoundCheck(BuildContext context) => showGcSheet<void>(context, title: tr('Перевірити звук'), builder: (_) => const SoundCheckSheet());

/// «Перевірити звук»: смужка гучності, пробний запис і чим слухати. Запис на сервер не йде, файл стираємо одразу.
class SoundCheckSheet extends StatefulWidget {
  const SoundCheckSheet({super.key});

  @override
  State<SoundCheckSheet> createState() => _SoundCheckSheetState();
}

class _SoundCheckSheetState extends SafeState<SoundCheckSheet> {
  static const _rate = 16000;
  static const _sample = Duration(seconds: 5);

  final _recorder = AudioRecorder();
  final _player = AudioPlayer();
  final _level = ValueNotifier<double>(0);
  StreamSubscription<Uint8List>? _mic;
  StreamSubscription<dynamic>? _devices;
  Timer? _poll;
  BytesBuilder? _take;
  File? _file;
  bool _playing = false;
  bool _ready = false;
  bool _gone = false;
  String? _problem;
  List<MediaDevice> _outs = const [];
  String? _out;

  /// Під час розмови мікрофон тримає сама розмова: другий запис міг би її заглушити.
  bool get _live => VoiceCall.instance.status == 'connected';

  @override
  void initState() {
    super.initState();
    if (_live) {
      _poll = Timer.periodic(const Duration(milliseconds: 250), (_) async {
        final peak = await VoiceCall.instance.micPeak();
        if (!_gone) _show(peak ?? 0);
      });
      unawaited(_loadOuts());
      _devices = Hardware.instance.onDeviceChange.stream.listen((_) => unawaited(_loadOuts()));
    } else {
      unawaited(_listen());
    }
  }

  Future<void> _loadOuts() async {
    try {
      final outs = await Hardware.instance.audioOutputs();
      if (mounted) setState(() => _outs = outs);
    } catch (_) {
      // Немає списку — телефон вибирає сам, як і завжди.
    }
  }

  Future<void> _select(MediaDevice device) async {
    try {
      await Hardware.instance.selectAudioOutput(device);
    } catch (_) {
      if (mounted) toast(context, tr('Не вдалося перемкнути пристрій'));
    }
  }

  void _show(double peak) => _level.value = math.max(barOf(peak), _level.value * 0.8);

  Future<void> _listen() async {
    setState(() => _problem = null);
    try {
      if (!await _recorder.hasPermission()) {
        if (mounted) setState(() => _problem = tr('Мікрофон заборонено. Дозвольте його для GameCon у налаштуваннях телефону.'));
        return;
      }
      final stream = await _recorder.startStream(const RecordConfig(encoder: AudioEncoder.pcm16bits, sampleRate: _rate, numChannels: 1, echoCancel: true, noiseSuppress: true));
      if (_gone) {
        await _recorder.stop();
        return;
      }
      _mic = stream.listen((bytes) {
        if (_gone) return;
        _show(peakOfPcm(bytes));
        final take = _take?..add(bytes);
        if (take != null && take.length >= _rate * 2 * _sample.inSeconds) unawaited(_play(take.takeBytes()));
      }, onError: (Object _) => _fail());
      setState(() => _ready = true);
    } catch (_) {
      _fail();
    }
  }

  void _fail() {
    if (mounted) setState(() => _problem = tr('Мікрофон не відповідає. Можливо, його зайняв інший застосунок — закрийте його й спробуйте ще раз.'));
  }

  Future<void> _release() async {
    final mic = _mic;
    _mic = null;
    // Спершу мікрофон, потім підписка: навіть якщо вона не закриється, мікрофон уже вільний.
    await _recorder.stop();
    await mic?.cancel();
  }

  Future<void> _play(Uint8List pcm) async {
    setState(() {
      _take = null;
      _ready = false;
      _playing = true;
    });
    _level.value = 0;
    try {
      // Мікрофон відпускаємо: інакше він слухав би власний динамік.
      await _release();
      final file = _file = File('${(await getTemporaryDirectory()).path}/sound-check.wav');
      await file.writeAsBytes(wavOf(pcm, _rate), flush: true);
      if (!_gone) {
        await _player.setFilePath(file.path);
        await _player.play();
      }
    } catch (_) {
      if (mounted) toast(context, tr('Не вдалося відтворити запис.'));
    }
    await _forget();
    if (_gone) return;
    setState(() => _playing = false);
    await _listen();
  }

  Future<void> _forget() async {
    final file = _file;
    _file = null;
    try {
      await _player.stop();
      await file?.delete();
    } catch (_) {}
  }

  @override
  void dispose() {
    _gone = true;
    _poll?.cancel();
    unawaited(_devices?.cancel());
    unawaited(() async {
      try {
        await _release();
        await _forget();
      } catch (_) {}
      await _recorder.dispose();
      await _player.dispose();
    }());
    _level.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final recording = _take != null;
    final problem = _problem;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(
          problem ?? (_live ? tr('Скажіть щось: смужка має рухатись. Її бачите лише ви.') : tr('Скажіть щось: смужка має рухатись. Запис чуєте лише ви, він ніде не зберігається.')),
          style: body(14, color: muted),
        ),
        const SizedBox(height: 16),
        if (problem != null)
          PrimaryButton(label: tr('Спробувати ще раз'), icon: LucideIcons.rotateCw, onPressed: () => unawaited(_listen()))
        else ...[
          Row(children: [
            Icon(LucideIcons.mic, size: 20, color: muted),
            const SizedBox(width: 12),
            Expanded(child: _LevelBar(level: _level)),
          ]),
          const SizedBox(height: 16),
          if (_live) ...[
            if (_outs.isNotEmpty) ...[
              Text(tr('Чим слухати'), style: body(13, color: muted)),
              const SizedBox(height: 6),
              GcSelect<String>(
                expand: true,
                hint: tr('Телефон обирає сам'),
                value: _out,
                items: [for (final d in _outs) (d.deviceId, _outName(d))],
                onChanged: (id) {
                  final device = _outs.where((d) => d.deviceId == id).firstOrNull;
                  if (device == null) return;
                  setState(() => _out = id);
                  unawaited(_select(device));
                },
              ),
            ],
          ] else if (recording)
            Text(tr('Говоріть, записуємо {n} с…', {'n': '${_sample.inSeconds}'}), style: body(15, weight: FontWeight.w600))
          else if (_playing)
            GhostButton(label: tr('Зупинити'), icon: LucideIcons.square, onPressed: () => unawaited(_player.stop()))
          else
            PrimaryButton(label: tr('Записати й послухати себе'), icon: LucideIcons.play, onPressed: _ready ? () => setState(() => _take = BytesBuilder()) : null),
          const SizedBox(height: 12),
          Text(tr('Навушники й Bluetooth телефон підхоплює сам. Перемкнути динамік можна тут під час розмови.'), style: body(12.5, color: muted)),
        ],
      ]),
    );
  }
}

/// Android називає виходи англійською — свої слова для відомих.
String _outName(MediaDevice d) => switch (d.deviceId) {
  'speaker' => tr('Гучний динамік'),
  'earpiece' => tr('Біля вуха'),
  'wired-headset' => tr('Навушники'),
  'bluetooth' => d.label.isEmpty ? 'Bluetooth' : d.label,
  _ => d.label.isEmpty ? d.deviceId : d.label,
};

class _LevelBar extends StatelessWidget {
  const _LevelBar({required this.level});
  final ValueNotifier<double> level;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<double>(
    valueListenable: level,
    builder: (_, value, _) => Semantics(
      label: tr('Гучність мікрофона'),
      value: '${(value * 100).round()}%',
      child: ClipRRect(
        borderRadius: BorderRadius.circular(6),
        child: Container(
          height: 10,
          color: palette.fg.withValues(alpha: 0.1),
          alignment: Alignment.centerLeft,
          child: FractionallySizedBox(widthFactor: value, heightFactor: 1, child: ColoredBox(color: green)),
        ),
      ),
    ),
  );
}
