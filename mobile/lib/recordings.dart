import 'core/safe_state.dart';
import 'ui/flat_glass.dart';
import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:video_player/video_player.dart';

import 'api.dart';
import 'core/widgets/notched_card.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// 3725 → «1:02:05», 75 → «1:15».
String recordingClock(num seconds) {
  final s = seconds.floor().clamp(0, 1 << 31);
  final h = s ~/ 3600;
  final m = (s % 3600) ~/ 60;
  final sec = (s % 60).toString().padLeft(2, '0');
  return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$sec' : '$m:$sec';
}

/// Записи ефірів увімкнено (плагін «Записи ефірів» і режим людини).
bool recordingsOn(BuildContext context) => AppScope.read(context).session.pluginOn('broadcast_recordings');

/// Записи ефірів: розділу ([kind] — livecast / show) або ведучого ([user]).
/// [hideEmpty] — у профілі блок з’являється лише тоді, коли записи є.
class RecordingsList extends StatefulWidget {
  const RecordingsList({this.kind, this.user, this.hideEmpty = false, super.key});
  final String? kind;
  final int? user;
  final bool hideEmpty;

  @override
  State<RecordingsList> createState() => _RecordingsListState();
}

class _RecordingsListState extends SafeState<RecordingsList> {
  List<Map<String, dynamic>>? items;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final query = [if (widget.kind != null) 'kind=${widget.kind}', if (widget.user != null) 'user=${widget.user}'].join('&');
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/recordings${query.isEmpty ? '' : '?$query'}'));
      if (mounted) setState(() => items = maps(data['recordings']));
    } catch (_) {
      if (mounted) setState(() => items = const []);
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = items;
    if (list == null) {
      return widget.hideEmpty ? const SizedBox.shrink() : const LoadingSkeleton(id: 'recordings', like: SkeletonLike.activity);
    }
    if (list.isEmpty) {
      return widget.hideEmpty
          ? const SizedBox.shrink()
          : EmptyState(
              icon: LucideIcons.clapperboard,
              title: tr('Записів поки немає'),
              text: tr('Ведучі вмикають «Записувати ефір» на старті — записи з’являться тут після завершення.'),
            );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final r in list)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: RecordingTile(recording: r),
          ),
      ],
    );
  }
}

const _statusLabels = {'pending': 'Чекає ефіру', 'recording': 'Пишеться', 'failed': 'Не вдалося'};

/// Картка запису: вид (LiveCast / GameCast) у капсулі в куті, назва, ведучий, тривалість.
class RecordingTile extends StatelessWidget {
  const RecordingTile({required this.recording, super.key});
  final Map<String, dynamic> recording;

  @override
  Widget build(BuildContext context) {
    final r = recording;
    final audio = r['audio_only'] == true;
    final status = text(r['status']) ?? 'ready';
    final duration = r['duration'];
    final meta = [
      text(mapOf(r['host'])['name']),
      if (duration is num) recordingClock(duration),
      if (status == 'ready') tr('{n} переглядів', {'n': '${intOf(r['views'])}'}),
      if (_statusLabels[status] != null) tr(_statusLabels[status]!),
    ].whereType<String>().where((s) => s.isNotEmpty).join(' · ');

    return NotchedCard(
      onTap: () => context.push('/recordings/${intOf(r['id'])}'),
      badge: NotchBadge(text(r['kind']) == 'show' ? 'GameCast' : 'LiveCast', icon: audio ? LucideIcons.headphones : LucideIcons.play),
      title: NotchTitle(text(r['title']) ?? '', icon: audio ? LucideIcons.headphones : LucideIcons.clapperboard),
      child: Text(meta, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(12.5, color: status == 'failed' ? danger : muted)),
    );
  }
}

/// Перемикач «Ефіри · Записи» над LiveCast / GameCast.
class LiveRecordingsTabs extends StatelessWidget {
  const LiveRecordingsTabs({required this.value, required this.onChange, this.recordings = true, this.plus, super.key});
  final String value;
  final ValueChanged<String> onChange;
  final bool recordings;

  /// Вкладка платного пакета розділу, напр. «Студія+».
  final String? plus;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Segmented(
      options: [
        SegmentOption('live', tr('Ефіри'), icon: LucideIcons.radio),
        if (recordings) SegmentOption('recordings', tr('Записи'), icon: LucideIcons.clapperboard),
        if (plus != null) SegmentOption('plus', plus!, icon: LucideIcons.sparkles),
      ],
      selected: value,
      onSelect: onChange,
    ),
  );
}

/// Сторінка запису: плеєр, таймкоди (тап — перемотка), «Вирізати момент», видалення власником.
class RecordingScreen extends StatefulWidget {
  const RecordingScreen({required this.id, this.at, super.key});
  final int id;
  final int? at;

  @override
  State<RecordingScreen> createState() => _RecordingScreenState();
}

class _RecordingScreenState extends SafeState<RecordingScreen> {
  Map<String, dynamic>? page;
  VideoPlayerController? player;
  final label = TextEditingController();

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    player?.dispose();
    label.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final data = await api.get(Api.site('/recordings/${widget.id}'));
      if (!mounted) return;
      setState(() => page = data);
      final media = text(data['media']);
      if (media != null && player == null) {
        final controller = VideoPlayerController.networkUrl(Uri.parse(media));
        player = controller;
        await controller.initialize();
        if (widget.at != null && widget.at! > 0) await controller.seekTo(Duration(seconds: widget.at!));
        controller.addListener(_tick);
        if (mounted) setState(() {});
      }
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  void _tick() {
    if (mounted) setState(() {});
  }

  int get _now => player?.value.position.inSeconds ?? 0;

  Future<void> _seek(int at) async {
    await player?.seekTo(Duration(seconds: at));
    await player?.play();
  }

  Future<void> _mark() async {
    final value = label.text.trim();
    if (value.isEmpty) return;
    try {
      final data = await api.post(Api.site('/recordings/${widget.id}/marks'), {'at': _now, 'label': value});
      label.clear();
      if (mounted) setState(() => page = {...?page, 'marks': data['marks']});
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _unmark(int id) async {
    try {
      final data = await api.delete(Api.site('/recordings/${widget.id}/marks/$id'));
      if (mounted) setState(() => page = {...?page, 'marks': data['marks']});
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _cut() async {
    final data = page;
    if (data == null) return;
    final video = data['can_cut'] == true;
    final maxClip = intOf(data['max_clip']) == 0 ? 90 : intOf(data['max_clip']);
    final title = TextEditingController();
    final length = ValueNotifier<double>(30);
    final start = (_now - 15).clamp(0, 1 << 31);
    await showGcSheet<void>(
      context,
      form: true,
      title: tr('Вирізати момент'),
      subtitle: video
          ? tr('Кліп до {n} секунд з’явиться в Моментах після обробки.', {'n': '$maxClip'})
          : tr('Для звукового запису — посилання, що відкриває запис на цій секунді.'),
      builder: (sheet) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('${tr('Початок')}: ${recordingClock(start)}', style: body(13, color: muted)),
          if (video)
            ValueListenableBuilder(
              valueListenable: length,
              builder: (_, value, _) => Row(
                children: [
                  Text(tr('Тривалість, с'), style: body(13, color: muted)),
                  Expanded(
                    child: ControlLabel(tr('Тривалість, с'), child: Slider.adaptive(value: value, min: 5, max: maxClip.toDouble(), divisions: (maxClip - 5) ~/ 5, onChanged: (v) => length.value = v)),
                  ),
                  Text('${value.round()}', style: body(13, weight: FontWeight.w700)),
                ],
              ),
            ),
          const SizedBox(height: 8),
          GlassTextField(child: TextField(controller: title, maxLength: 140, decoration: InputDecoration(hintText: tr('Назва моменту'), counterText: ''))),
          const SizedBox(height: 12),
          PrimaryButton(
            label: video ? tr('Вирізати') : tr('Скопіювати посилання'),
            icon: LucideIcons.scissors,
            onPressed: () async {
              if (title.text.trim().length < 2) {
                toast(sheet, tr('Назва має бути щонайменше 2 символи.'));
                return;
              }
              try {
                final res = await api.post(Api.site('/recordings/${widget.id}/cut'), {
                  'start': start,
                  'end': start + length.value.round(),
                  'title': title.text.trim(),
                });
                if (res['moment'] == null) {
                  await Clipboard.setData(ClipboardData(text: '${Api.root}${text(res['link']) ?? ''}'));
                }
                if (sheet.mounted) {
                  Navigator.pop(sheet);
                  toast(sheet, text(res['message']) ?? tr('Готово'));
                }
              } catch (e) {
                if (sheet.mounted) toast(sheet, e);
              }
            },
          ),
        ],
      ),
    );
    title.dispose();
    length.dispose();
  }

  Future<void> _delete() async {
    final kind = text(mapOf(page?['recording'])['kind']);
    if (!await confirm(context, tr('Видалити запис назавжди?'), text: tr('Файл і всі мітки зникнуть.'), action: tr('Видалити'), danger: true)) return;
    try {
      await api.delete(Api.site('/recordings/${widget.id}'));
      if (mounted) context.go(kind == 'show' ? '/shows' : '/livecast');
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) return const ScreenSkeleton(id: 'recording', like: SkeletonLike.stage);
    final r = mapOf(data['recording']);
    final marks = maps(data['marks']);
    final controller = player;
    final ready = controller != null && controller.value.isInitialized;
    final audio = r['audio_only'] == true;
    final duration = r['duration'];

    return ScreenScroll(
      onRefresh: _load,
      children: [
        PageTitle(
          text(r['title']) ?? '',
          subtitle: [text(mapOf(r['host'])['name']), if (duration is num) recordingClock(duration)].whereType<String>().join(' · '),
          trailing: r['mine'] == true ? RoundIcon(icon: LucideIcons.trash2, onTap: _delete) : null,
        ),
        if (text(data['media']) == null)
          NotchedCard(
            title: NotchTitle(text(r['status']) == 'failed' ? (text(r['error']) ?? tr('Запис не вдався.')) : tr('Запис ще обробляється — зайдіть за кілька хвилин.'), icon: LucideIcons.clapperboard),
          )
        else
          NotchedCard(
            padding: const EdgeInsets.all(10),
            badge: NotchBadge(audio ? 'GameCast' : 'LiveCast'),
            title: NotchTitle(ready ? '${recordingClock(_now)} / ${recordingClock(controller.value.duration.inSeconds)}' : tr('Завантаження'), icon: audio ? LucideIcons.headphones : LucideIcons.play),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (ready && !audio)
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: AspectRatio(aspectRatio: controller.value.aspectRatio, child: VideoPlayer(controller)),
                  ),
                if (ready) ...[
                  VideoProgressIndicator(controller, allowScrubbing: true, padding: const EdgeInsets.symmetric(vertical: 10)),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      IconButton(tooltip: tr('Назад 10 с'), onPressed: () => controller.seekTo(controller.value.position - const Duration(seconds: 10)), icon: const Icon(LucideIcons.rotateCcw)),
                      IconButton.filled(
                        tooltip: controller.value.isPlaying ? tr('Пауза') : tr('Грати'),
                        onPressed: () => controller.value.isPlaying ? controller.pause() : controller.play(),
                        icon: Icon(controller.value.isPlaying ? LucideIcons.pause : LucideIcons.play),
                      ),
                      IconButton(tooltip: tr('Вперед 10 с'), onPressed: () => controller.seekTo(controller.value.position + const Duration(seconds: 10)), icon: const Icon(LucideIcons.rotateCw)),
                    ],
                  ),
                ],
              ],
            ),
          ),
        if (text(data['media']) != null) ...[
          const SizedBox(height: 10),
          PrimaryButton(label: tr('Вирізати момент'), icon: LucideIcons.scissors, onPressed: _cut),
        ],
        SectionLabel(tr('Таймкоди')),
        if (marks.isEmpty)
          Text(tr('Міток ще немає. Поставте першу — на поточній секунді плеєра.'), style: body(13, color: muted))
        else
          for (final m in marks)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: NotchedCard(
                onTap: () => _seek(intOf(m['at'])),
                badge: NotchBadge(recordingClock(intOf(m['at'])), icon: LucideIcons.bookmark),
                title: NotchTitle(text(m['label']) ?? ''),
                actions: [
                  if (m['can_delete'] == true)
                    IconButton(tooltip: tr('Прибрати мітку'), visualDensity: VisualDensity.compact, onPressed: () => _unmark(intOf(m['id'])), icon: NeonIcon(LucideIcons.x, size: 16)),
                ],
                child: Text(m['host'] == true ? tr('Ведучий') : (text(mapOf(m['user'])['name']) ?? ''), style: body(12, color: muted)),
              ),
            ),
        if (data['can_mark'] == true && ready) ...[
          const SizedBox(height: 8),
          Row(
            children: [
              Text(recordingClock(_now), style: body(13, color: muted, weight: FontWeight.w700)),
              const SizedBox(width: 10),
              Expanded(
                child: GlassTextField(child: TextField(
                  controller: label,
                  maxLength: 80,
                  onSubmitted: (_) => _mark(),
                  decoration: InputDecoration(hintText: tr('Що тут відбувається?'), counterText: ''),
                )),
              ),
              const SizedBox(width: 8),
              RoundIcon(icon: LucideIcons.bookmarkPlus, onTap: _mark),
            ],
          ),
        ],
        const SizedBox(height: 24),
      ],
    );
  }
}
