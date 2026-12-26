import 'core/safe_state.dart';
import 'ui/flat_glass.dart';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path_provider/path_provider.dart';

import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Позначка редактора скріншота в координатах картинки.
sealed class _Mark {}

class _Arrow extends _Mark {
  _Arrow(this.from, this.to, this.color, this.width);
  final Offset from;
  Offset to;
  final Color color;
  final double width;
}

class _Label extends _Mark {
  _Label(this.at, this.text, this.color, this.size);
  final Offset at;
  final String text;
  final Color color;
  final double size;
}

class _Blur extends _Mark {
  _Blur(this.from, this.to);
  final Offset from;
  Offset to;
  Rect get rect => Rect.fromPoints(from, to);
}

enum _Tool { blur, arrow, text, crop }

const _colors = [Color(0xFFFF4D4F), Color(0xFFFFD84D), Color(0xFF4DFF88), Color(0xFF6B8AFD), Colors.white, Color(0xFF111111)];

/// Відкрити редактор скріншота: обрізка, текст, стрілки, розмиття ніків. Повертає новий файл або null.
Future<XFile?> editScreenshot(BuildContext context, XFile file) => Navigator.of(context).push<XFile>(
      MaterialPageRoute(fullscreenDialog: true, builder: (_) => ScreenshotEditorScreen(file: file)),
    );

class ScreenshotEditorScreen extends StatefulWidget {
  const ScreenshotEditorScreen({required this.file, super.key});
  final XFile file;

  @override
  State<ScreenshotEditorScreen> createState() => _ScreenshotEditorScreenState();
}

class _ScreenshotEditorScreenState extends SafeState<ScreenshotEditorScreen> {
  ui.Image? image;
  _Tool tool = _Tool.blur;
  Color color = _colors.first;
  final marks = <_Mark>[];
  Rect? crop;
  _Mark? draft;
  Offset? cropStart;
  Rect? cropDraft;
  bool saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final bytes = await widget.file.readAsBytes();
    final codec = await ui.instantiateImageCodec(bytes);
    final frame = await codec.getNextFrame();
    if (mounted) setState(() => image = frame.image);
  }

  double get _side => image == null ? 1000 : math.max(image!.width, image!.height).toDouble();

  /// Точка на екрані → точка на картинці.
  Offset _toImage(Offset local, Size box) {
    final img = image!;
    final scale = math.min(box.width / img.width, box.height / img.height);
    final dx = (box.width - img.width * scale) / 2;
    final dy = (box.height - img.height * scale) / 2;
    return Offset(((local.dx - dx) / scale).clamp(0, img.width.toDouble()), ((local.dy - dy) / scale).clamp(0, img.height.toDouble()));
  }

  Future<void> _addText(Offset at) async {
    final controller = TextEditingController();
    final value = await showDialog<String>(
      context: context,
      builder: (dialog) => GlassAlert(
        title: Text(tr('Підпис на скриншоті')),
        content: GlassTextField(child: TextField(controller: controller, autofocus: true, maxLength: 80, onSubmitted: (v) => Navigator.pop(dialog, v))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialog), child: Text(tr('Скасувати'))),
          TextButton(onPressed: () => Navigator.pop(dialog, controller.text), child: Text(tr('Додати'))),
        ],
      ),
    );
    controller.dispose();
    if (value != null && value.trim().isNotEmpty) setState(() => marks.add(_Label(at, value.trim(), color, _side / 28)));
  }

  Future<void> _save() async {
    final img = image;
    if (img == null || saving) return;
    setState(() => saving = true);
    try {
      final area = crop ?? Rect.fromLTWH(0, 0, img.width.toDouble(), img.height.toDouble());
      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder);
      canvas.translate(-area.left, -area.top);
      _paintAll(canvas, img, marks);
      final out = await recorder.endRecording().toImage(area.width.round(), area.height.round());
      final data = await out.toByteData(format: ui.ImageByteFormat.png);
      if (data == null) return;
      final dir = await getTemporaryDirectory();
      final path = '${dir.path}/gamecon-shot-${DateTime.now().millisecondsSinceEpoch}.png';
      await File(path).writeAsBytes(data.buffer.asUint8List());
      if (mounted) Navigator.pop(context, XFile(path, mimeType: 'image/png', name: path.split('/').last));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final img = image;
    final tools = [
      (_Tool.blur, LucideIcons.droplets, tr('Розмити')),
      (_Tool.arrow, LucideIcons.arrowUpRight, tr('Стрілка')),
      (_Tool.text, LucideIcons.type, tr('Текст')),
      (_Tool.crop, LucideIcons.crop, tr('Обрізати')),
    ];
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        title: Text(tr('Редактор скриншота')),
        actions: [
          IconButton(
            tooltip: tr('Скасувати'),
            onPressed: crop != null || marks.isNotEmpty ? () => setState(() => crop != null ? crop = null : marks.removeLast()) : null,
            icon: const Icon(LucideIcons.undo2),
          ),
          TextButton(onPressed: img == null || saving ? null : _save, child: Text(tr('Готово'))),
        ],
      ),
      body: SafeArea(
        child: Column(children: [
          Expanded(
            child: img == null
                ? const Center(child: CircularProgressIndicator())
                : LayoutBuilder(builder: (context, box) {
                    final size = Size(box.maxWidth, box.maxHeight);
                    return GestureDetector(
                      onTapUp: tool == _Tool.text ? (d) => _addText(_toImage(d.localPosition, size)) : null,
                      onPanStart: tool == _Tool.text
                          ? null
                          : (d) {
                              final p = _toImage(d.localPosition, size);
                              setState(() {
                                if (tool == _Tool.crop) {
                                  cropStart = p;
                                } else {
                                  draft = tool == _Tool.arrow ? _Arrow(p, p, color, _side / 250) : _Blur(p, p);
                                }
                              });
                            },
                      onPanUpdate: tool == _Tool.text
                          ? null
                          : (d) {
                              final p = _toImage(d.localPosition, size);
                              setState(() {
                                if (tool == _Tool.crop && cropStart != null) cropDraft = Rect.fromPoints(cropStart!, p);
                                final m = draft;
                                if (m is _Arrow) m.to = p;
                                if (m is _Blur) m.to = p;
                              });
                            },
                      onPanEnd: tool == _Tool.text
                          ? null
                          : (_) => setState(() {
                                if (tool == _Tool.crop) {
                                  final r = cropDraft;
                                  crop = r != null && r.width > 20 && r.height > 20 ? r : null;
                                  cropDraft = null;
                                  cropStart = null;
                                } else if (draft != null) {
                                  marks.add(draft!);
                                  draft = null;
                                }
                              }),
                      child: CustomPaint(size: size, painter: _EditorPainter(img, [...marks, ?draft], cropDraft ?? crop)),
                    );
                  }),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
            child: Column(children: [
              Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
                for (final (t, icon, label) in tools)
                  InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => setState(() => tool = t),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      child: Column(children: [
                        Icon(icon, color: tool == t ? primary : soft),
                        const SizedBox(height: 2),
                        Text(label, style: body(11.5, color: tool == t ? primary : soft)),
                      ]),
                    ),
                  ),
              ]),
              const SizedBox(height: 8),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                for (final c in _colors)
                  TapLabel(tr('Колір'), selected: color == c, child: GestureDetector(
                    onTap: () => setState(() => color = c),
                    child: Container(
                      margin: const EdgeInsets.symmetric(horizontal: 5),
                      width: 26,
                      height: 26,
                      decoration: BoxDecoration(color: c, shape: BoxShape.circle),
                      child: color == c ? Icon(Icons.check, size: 16, color: c.computeLuminance() > .4 ? Colors.black : Colors.white) : null,
                    ),
                  )),
              ]),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Картинка й позначки на полотні в координатах картинки (і для показу, і для збереження).
void _paintAll(Canvas canvas, ui.Image img, List<_Mark> marks) {
  final full = Rect.fromLTWH(0, 0, img.width.toDouble(), img.height.toDouble());
  canvas.drawImage(img, Offset.zero, Paint());
  for (final m in marks) {
    switch (m) {
      case _Blur():
        final r = m.rect.intersect(full);
        if (r.width < 2 || r.height < 2) continue;
        // Сильне розмиття в межах рамки: ніки не прочитати.
        final sigma = math.max(8.0, math.min(r.width, r.height) / 3);
        canvas.save();
        canvas.clipRect(r);
        canvas.saveLayer(r, Paint()..imageFilter = ui.ImageFilter.blur(sigmaX: sigma, sigmaY: sigma, tileMode: TileMode.clamp));
        canvas.drawImage(img, Offset.zero, Paint());
        canvas.restore();
        canvas.restore();
      case _Arrow():
        final angle = math.atan2(m.to.dy - m.from.dy, m.to.dx - m.from.dx);
        final head = m.width * 4.5;
        final paint = Paint()
          ..color = m.color
          ..strokeWidth = m.width
          ..strokeCap = StrokeCap.round;
        canvas.drawLine(m.from, m.to - Offset(math.cos(angle), math.sin(angle)) * head * 0.6, paint);
        canvas.drawPath(
          Path()
            ..moveTo(m.to.dx, m.to.dy)
            ..lineTo(m.to.dx - head * math.cos(angle - 0.45), m.to.dy - head * math.sin(angle - 0.45))
            ..lineTo(m.to.dx - head * math.cos(angle + 0.45), m.to.dy - head * math.sin(angle + 0.45))
            ..close(),
          Paint()..color = m.color,
        );
      case _Label():
        final outline = TextPainter(
          text: TextSpan(
            text: m.text,
            style: TextStyle(
              fontSize: m.size,
              fontWeight: FontWeight.w700,
              foreground: Paint()
                ..style = PaintingStyle.stroke
                ..strokeWidth = m.size / 6
                ..color = m.color == const Color(0xFF111111) ? Colors.white : Colors.black,
            ),
          ),
          textDirection: TextDirection.ltr,
        )..layout();
        final fill = TextPainter(
          text: TextSpan(text: m.text, style: TextStyle(fontSize: m.size, fontWeight: FontWeight.w700, color: m.color)),
          textDirection: TextDirection.ltr,
        )..layout();
        final at = m.at - Offset(0, fill.height / 2);
        outline.paint(canvas, at);
        fill.paint(canvas, at);
    }
  }
}

class _EditorPainter extends CustomPainter {
  _EditorPainter(this.image, this.marks, this.crop);
  final ui.Image image;
  final List<_Mark> marks;
  final Rect? crop;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = math.min(size.width / image.width, size.height / image.height);
    canvas.save();
    canvas.translate((size.width - image.width * scale) / 2, (size.height - image.height * scale) / 2);
    canvas.scale(scale);
    _paintAll(canvas, image, marks);
    final c = crop;
    if (c != null) {
      final full = Rect.fromLTWH(0, 0, image.width.toDouble(), image.height.toDouble());
      canvas.drawPath(Path.combine(PathOperation.difference, Path()..addRect(full), Path()..addRect(c)), Paint()..color = Colors.black54);
      canvas.drawRect(c, Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2 / scale
        ..color = Colors.white);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _EditorPainter old) => true;
}
