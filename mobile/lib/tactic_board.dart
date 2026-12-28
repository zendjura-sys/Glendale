import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'reports.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Дошка тактик паті, дзвінка чи голосової кімнати: спільне малювання поверх карти або скріншота,
/// опитування кожні 1,5 с.
class TacticBoardScreen extends StatefulWidget {
  const TacticBoardScreen({required this.id, super.key});
  final String id;

  @override
  State<TacticBoardScreen> createState() => _TacticBoardScreenState();
}

class _TacticBoardScreenState extends SafeState<TacticBoardScreen> {
  static const colors = ['#ff4d6d', '#6b8afd', '#34d399', '#fbbf24', '#ffffff'];
  static const tools = {'arrow': LucideIcons.arrowUpRight, 'line': LucideIcons.pencil, 'dot': LucideIcons.circle, 'grenade': LucideIcons.bomb, 'smoke': LucideIcons.cloud, 'flash': LucideIcons.sun};
  Map<String, String> get toolNames => {'arrow': tr('Стрілка'), 'line': tr('Лінія'), 'dot': tr('Точка'), 'grenade': tr('Граната'), 'smoke': tr('Дим'), 'flash': tr('Флешка')};
  Map<String, dynamic>? board;
  Object? error;
  String tool = 'arrow';
  String color = colors.first;
  List<Offset> current = [];
  Timer? timer;

  /// Своє тло: адреса й уже розпакована картинка.
  String? _imageUrl;
  ui.Image? image;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    _load();
    timer = Timer.periodic(const Duration(milliseconds: 1500), (_) => _load());
  }

  @override
  void dispose() {
    timer?.cancel();
    image?.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final v = board == null ? '' : '?v=${board!['version']}';
      final res = await AppScope.read(context).session.api.get(Api.site('/party/boards/${widget.id}$v'));
      if (!mounted || res['same'] == true) return;
      _show(res);
    } catch (e) {
      if (mounted && board == null) setState(() => error = e);
    }
  }

  void _show(Map<String, dynamic> next) {
    setState(() => board = next);
    final url = text(next['image']);
    if (url == _imageUrl) return;
    _imageUrl = url;
    if (url == null) {
      setState(() {
        image?.dispose();
        image = null;
      });
    } else {
      unawaited(_loadImage(url));
    }
  }

  Future<void> _loadImage(String url) async {
    try {
      final bytes = Uint8List.fromList(await AppScope.read(context).session.api.bytes(Api.site(url)));
      final codec = await ui.instantiateImageCodec(bytes);
      final next = (await codec.getNextFrame()).image;
      codec.dispose();
      // Поки вантажилось, ведучий міг поставити інше тло.
      if (!mounted || url != _imageUrl) return next.dispose();
      setState(() {
        image?.dispose();
        image = next;
      });
    } catch (_) {
      // Спробуємо ще раз із наступною зміною дошки.
      if (url == _imageUrl) _imageUrl = null;
    }
  }

  Future<void> _background() async {
    final api = AppScope.read(context).session.api;
    final file = await MediaPick.image(maxWidth: 1920, maxHeight: 1920);
    if (file == null) return;
    await _send(() async => api.upload(Api.site('/party/boards/${widget.id}/image'), const {}, [await http.MultipartFile.fromPath('image', file.path)]));
  }

  /// Дошка картинкою — у чат цієї розмови.
  Future<void> _toChat(int chat) async {
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    try {
      const side = 1200.0;
      final recorder = ui.PictureRecorder();
      TacticPainter(strokes: maps(board!['strokes']), current: const [], tool: tool, color: color, image: image, scale: 3).paint(Canvas(recorder), const Size.square(side));
      final picture = await recorder.endRecording().toImage(side.toInt(), side.toInt());
      final png = await picture.toByteData(format: ui.ImageByteFormat.png);
      picture.dispose();
      await api.upload('/api/v1/messages/$chat', const {}, [http.MultipartFile.fromBytes('images[]', png!.buffer.asUint8List(), filename: 'board.png')]);
      if (mounted) toast(context, tr('Надіслано в чат'));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _send(Future<Map<String, dynamic>> Function() call) async {
    try {
      final res = await call();
      if (mounted) _show(res);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    if (board == null) {
      return ScreenScroll(
        children: [
          if (error != null)
            EmptyState(icon: LucideIcons.map, title: tr('Дошка недоступна'), text: '$error')
          else
            const LoadingSkeleton(id: 'tactic_board', like: SkeletonLike.canvas),
        ],
      );
    }
    final b = board!;
    final canEdit = b['can_edit'] == true;
    final strokes = maps(b['strokes']);
    return ScreenScroll(
      children: [
        PageTitle(text(b['title']) ?? tr('Дошка тактик'), subtitle: b['room'] == null ? text(b['map_label']) : null),
        AspectRatio(
          aspectRatio: 1,
          child: LayoutBuilder(
            builder: (context, box) {
              final size = box.biggest;
              Offset norm(Offset p) => Offset((p.dx / size.width).clamp(0, 1), (p.dy / size.height).clamp(0, 1));
              return ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: GestureDetector(
                  onPanStart: canEdit ? (d) => setState(() => current = [norm(d.localPosition)]) : null,
                  onPanUpdate: canEdit ? (d) => setState(() => current = [...current, norm(d.localPosition)]) : null,
                  onPanEnd: canEdit
                      ? (_) {
                          final pts = current.length > 200 ? [for (var i = 0; i < current.length; i += (current.length / 200).ceil()) current[i]] : current;
                          setState(() => current = []);
                          if (pts.isEmpty) return;
                          _send(
                            () => api.post(Api.site('/party/boards/${widget.id}/strokes'), {
                              'tool': tool,
                              'color': color,
                              'points': [
                                for (final p in pts) [p.dx, p.dy],
                              ],
                            }),
                          );
                        }
                      : null,
                  onTapUp: canEdit && (tool == 'dot' || tool == 'grenade' || tool == 'smoke' || tool == 'flash')
                      ? (d) => _send(
                          () => api.post(Api.site('/party/boards/${widget.id}/strokes'), {
                            'tool': tool,
                            'color': color,
                            'points': [
                              [norm(d.localPosition).dx, norm(d.localPosition).dy],
                            ],
                          }),
                        )
                      : null,
                  child: CustomPaint(
                    painter: TacticPainter(strokes: strokes, current: current, tool: tool, color: color, image: image),
                    size: size,
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 10),
        if (canEdit) ...[
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [for (final t in tools.entries) SelectPill(label: toolNames[t.key] ?? t.key, icon: t.value, selected: tool == t.key, onTap: () => setState(() => tool = t.key))],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              for (final c in colors)
                TapLabel(tr('Колір'), selected: color == c, child: GestureDetector(
                  onTap: () => setState(() => color = c),
                  child: Container(
                    width: 28,
                    height: 28,
                    margin: const EdgeInsets.only(right: 8),
                    decoration: BoxDecoration(
                      color: hexColor(c),
                      shape: BoxShape.circle,
                    ),
                    child: color == c ? Icon(Icons.check, size: 16, color: hexColor(c).computeLuminance() > .4 ? Colors.black : Colors.white) : null,
                  ),
                )),
              const Spacer(),
              IconButton(icon: const Icon(LucideIcons.undo2), tooltip: tr('Скасувати'), onPressed: () => _send(() => api.post(Api.site('/party/boards/${widget.id}/undo')))),
              if (b['can_clear'] != false)
                IconButton(icon: const Icon(LucideIcons.trash2), tooltip: tr('Очистити'), onPressed: () => _send(() => api.delete(Api.site('/party/boards/${widget.id}/strokes')))),
            ],
          ),
          if (b['can_image'] == true) ...[
            const SizedBox(height: 8),
            GhostButton(label: b['image'] == null ? tr('Скриншот на тло') : tr('Інший скриншот'), icon: LucideIcons.imagePlus, onPressed: _background),
            if (b['image'] != null) ...[
              const SizedBox(height: 8),
              GhostButton(label: tr('Прибрати тло'), icon: LucideIcons.imageOff, onPressed: () => _send(() => api.post(Api.site('/party/boards/${widget.id}/image')))),
            ],
          ],
          if (b['chat_id'] != null) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('Надіслати в чат'), icon: LucideIcons.send, onPressed: busy ? null : () => _toChat(intOf(b['chat_id']))),
          ],
          const SizedBox(height: 8),
          GhostButton(
            label: tr('Зберегти собі'),
            icon: LucideIcons.save,
            onPressed: () async {
              final title = await askText(context, tr('Назва'), initial: text(b['title']) ?? '');
              if (title == null || title.trim().isEmpty || !context.mounted) return;
              await attempt(context, () => api.post(Api.site('/party/boards/${widget.id}/save'), {'title': title.trim()}), success: tr('Збережено'));
            },
          ),
          if (b['mine'] != true) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('Поскаржитися'), icon: LucideIcons.flag, onPressed: () => unawaited(reportContent(context, 'tactic_board', intOf(b['id'])))),
          ],
          if (b['room'] != null && b['saved'] != true) ...[
            const SizedBox(height: 10),
            Text(tr('Бачать і малюють лише ті, хто зараз у розмові. За добу після неї дошка зникне — збережіть собі, якщо потрібна.'), textAlign: TextAlign.center, style: body(12.5, color: muted)),
          ],
        ],
      ],
    );
  }
}

Color hexColor(String hex) => Color(int.tryParse('FF${hex.replaceFirst('#', '')}', radix: 16) ?? 0xFFFFFFFF);

class TacticPainter extends CustomPainter {
  TacticPainter({required this.strokes, required this.current, required this.tool, required this.color, this.image, this.scale = 1});
  final List<Map<String, dynamic>> strokes;
  final List<Offset> current;
  final String tool;
  final String color;
  final ui.Image? image;

  /// Для великої картинки в чат: товщина ліній як на екрані.
  final double scale;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFF1B1E24));
    final back = image;
    if (back != null) {
      // Увесь скріншот у квадраті дошки — щоб штрихи в усіх лягали в ті самі місця (як на сайті).
      final source = Size(back.width.toDouble(), back.height.toDouble());
      final fit = applyBoxFit(BoxFit.contain, source, size);
      canvas.drawImageRect(back, Offset.zero & source, Alignment.center.inscribe(fit.destination, Offset.zero & size), Paint()..filterQuality = FilterQuality.medium);
    }
    final grid = Paint()
      ..color = const Color(0x22FFFFFF)
      ..strokeWidth = 1;
    for (var i = 1; back == null && i < 10; i++) {
      canvas.drawLine(Offset(size.width * i / 10, 0), Offset(size.width * i / 10, size.height), grid);
      canvas.drawLine(Offset(0, size.height * i / 10), Offset(size.width, size.height * i / 10), grid);
    }
    for (final s in strokes) {
      final pts = [
        for (final p in (s['points'] as List? ?? const []))
          if (p is List && p.length == 2) Offset((p[0] as num).toDouble() * size.width, (p[1] as num).toDouble() * size.height),
      ];
      _draw(canvas, text(s['tool']) ?? 'line', hexColor(text(s['color']) ?? '#ffffff'), pts);
    }
    if (current.isNotEmpty) _draw(canvas, tool, hexColor(color), [for (final p in current) Offset(p.dx * size.width, p.dy * size.height)]);
  }

  void _draw(Canvas canvas, String tool, Color color, List<Offset> pts) {
    if (pts.isEmpty) return;
    final paint = Paint()
      ..color = color
      ..strokeWidth = 3 * scale
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;
    switch (tool) {
      case 'dot':
        canvas.drawCircle(pts.first, 7 * scale, paint..style = PaintingStyle.fill);
      case 'smoke':
        canvas.drawCircle(pts.first, 22 * scale, Paint()..color = color.withValues(alpha: 0.35));
      case 'flash':
        canvas.drawCircle(pts.first, 14 * scale, paint);
      case 'grenade':
        canvas.drawCircle(pts.first, 9 * scale, paint);
        canvas.drawCircle(pts.first, 3 * scale, Paint()..color = color);
      default:
        final path = Path()..moveTo(pts.first.dx, pts.first.dy);
        for (final p in pts.skip(1)) {
          path.lineTo(p.dx, p.dy);
        }
        canvas.drawPath(path, paint);
        if (tool == 'arrow' && pts.length > 1) {
          final end = pts.last;
          final from = pts[pts.length > 4 ? pts.length - 4 : 0];
          final d = end - from;
          if (d.distance > 0) {
            final u = d / d.distance;
            final n = Offset(-u.dy, u.dx);
            canvas.drawLine(end, end - (u * 14 - n * 8) * scale, paint);
            canvas.drawLine(end, end - (u * 14 + n * 8) * scale, paint);
          }
        }
    }
  }

  @override
  bool shouldRepaint(TacticPainter old) => true;
}
