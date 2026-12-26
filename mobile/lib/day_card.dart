import 'dart:typed_data';

import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Картка дня для сторіс 9:16. Картинку малює сервер (`DayCardImage`), щоб сайт і застосунок показували
/// те саме, а приватність вирішувалась в одному місці.
class DayCardScreen extends StatelessWidget {
  const DayCardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'day-card', like: SkeletonLike.player,
      load: () => api.get(Api.site('/day-card')),
      builder: (d, reload) => ScreenScroll(onRefresh: reload, children: [
        PageTitle(tr('Картка дня')),
        DayCardView(data: d),
      ]),
    );
  }
}

class DayCardView extends StatefulWidget {
  const DayCardView({required this.data, this.fetch, super.key});
  final Map<String, dynamic> data;

  /// Звідки брати картинку (у перевірках — без мережі).
  final Future<List<int>> Function(String path)? fetch;

  @override
  State<DayCardView> createState() => _DayCardViewState();
}

class _DayCardViewState extends SafeState<DayCardView> {
  String style = 'poster';
  final hidden = <String>{};
  final _ready = <String, Future<Uint8List>>{};
  bool busy = false;

  String get _path => Api.site('/day-card/$style.jpg?v=${widget.data['version']}${hidden.isEmpty ? '' : '&hide=${(hidden.toList()..sort()).join(',')}'}');

  Future<Uint8List> _image() {
    final path = _path;
    return _ready[path] ??= (widget.fetch ?? AppScope.read(context).session.api.bytes)(path).then(Uint8List.fromList).catchError((Object e) {
      _ready.remove(path);
      throw e;
    });
  }

  Future<void> _share() async {
    setState(() => busy = true);
    try {
      final bytes = await _image();
      await SharePlus.instance.share(ShareParams(files: [XFile.fromData(bytes, mimeType: 'image/jpeg', name: 'gamecon-${widget.data['date']}.jpg')], text: text(widget.data['url'])));
    } catch (_) {
      if (mounted) toast(context, tr('Не вдалося зберегти картку.'), kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.data['empty'] == true) {
      final closed = widget.data['closed'] == true;
      return EmptyState(
        icon: closed ? LucideIcons.lock : LucideIcons.gamepad2,
        title: closed ? tr('Ваш профіль закритий') : tr('Картка чекає на гру'),
        text: closed
            ? tr('На картку потрапляє лише те, що видно в профілі всім. Відкрийте профіль і вимкніть «Невидимий», щоб зібрати її.')
            : tr('Пограйте або послухайте музику — і вона збереться сама. Блоки, прибрані з профілю, сюди не потрапляють.'),
      );
    }
    final parts = [for (final p in (widget.data['parts'] as List? ?? const [])) '$p'];
    final names = {'games': tr('Ігри й час'), 'mates': tr('Друзі'), 'track': tr('Музика дня')};
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Segmented(
        options: [SegmentOption('poster', tr('Афіша')), SegmentOption('receipt', tr('Чек')), SegmentOption('minimal', tr('Мінімал'))],
        selected: style,
        onSelect: (v) => setState(() => style = v),
      ),
      const SizedBox(height: 14),
      Center(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: 300, maxHeight: MediaQuery.sizeOf(context).height * 0.62),
          child: AspectRatio(
            aspectRatio: 9 / 16,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(22),
              child: FutureBuilder<Uint8List>(
                key: ValueKey(_path),
                future: _image(),
                builder: (_, shot) => shot.hasData
                    ? Image.memory(shot.data!, fit: BoxFit.cover, gaplessPlayback: true, semanticLabel: tr('Картка дня'))
                    : ColoredBox(
                        color: fg.withValues(alpha: 0.08),
                        child: Center(
                          child: shot.hasError
                              ? GhostButton(label: tr('Ще раз'), icon: LucideIcons.refreshCw, expand: false, compact: true, onPressed: () => setState(() {}))
                              : const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2)),
                        ),
                      ),
              ),
            ),
          ),
        ),
      ),
      const SizedBox(height: 14),
      if (parts.length > 1) ...[
        Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.center, children: [
          for (final p in parts)
            SelectPill(
              label: names[p] ?? p,
              selected: !hidden.contains(p),
              // Хоч щось на картці має лишитися.
              onTap: () => setState(() => hidden.remove(p) || parts.length - hidden.length == 1 || hidden.add(p)),
            ),
        ]),
        const SizedBox(height: 14),
      ],
      PrimaryButton(label: tr('Поділитися'), icon: LucideIcons.share2, busy: busy, onPressed: busy ? null : _share),
      const SizedBox(height: 10),
      Text(tr('На картці лише те, що видно у вашому профілі всім.'), textAlign: TextAlign.center, style: body(12.5, color: muted)),
    ]);
  }
}

/// Рядок-вхід на «Сьогодні» та в підсумку дня.
class DayCardLink extends StatelessWidget {
  const DayCardLink({super.key});

  @override
  Widget build(BuildContext context) => AppScope.read(context).session.pluginOn('day_card')
      ? Padding(
          padding: const EdgeInsets.only(top: 12),
          child: GhostButton(label: tr('Картка дня для сторіс'), icon: LucideIcons.image, onPressed: () => context.push('/day-card')),
        )
      : const SizedBox.shrink();
}
