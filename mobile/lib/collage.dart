import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import 'core/safe_state.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'widgets.dart';

const maxCollagePhotos = 6;

/// Готові сітки: скільки фото в кожному ряду.
const collageLayouts = <int, List<List<int>>>{
  2: [[2], [1, 1]],
  3: [[1, 2], [3], [2, 1], [1, 1, 1]],
  4: [[2, 2], [1, 3], [3, 1], [1, 1, 2]],
  5: [[2, 3], [3, 2], [1, 2, 2]],
  6: [[3, 3], [2, 2, 2], [1, 2, 3]],
};

/// Розкладка в ширину 1000: у ряду фото однакової висоти, тож скріншоти видно цілком, без обрізки.
/// Дуже довгі чи вузькі кадри обрізаються до розумних меж.
({List<Rect> cells, double height}) collageRects(List<double> ratios, List<int> rows, {double gap = 10}) {
  final cells = <Rect>[];
  var y = gap, at = 0;
  for (final count in rows) {
    final row = [for (final r in ratios.skip(at).take(count)) r.clamp(0.5, 2.6)];
    at += count;
    final height = (1000 - gap * (count + 1)) / row.fold<double>(0, (a, b) => a + b);
    var x = gap;
    for (final r in row) {
      cells.add(Rect.fromLTWH(x, y, r * height, height));
      x += r * height + gap;
    }
    y += height + gap;
  }
  return (cells: cells, height: y);
}

/// Зібрати колаж із 2–6 фото. Повертає новий файл або null.
Future<XFile?> makeCollage(BuildContext context, List<XFile> photos) => Navigator.of(context).push<XFile>(
      MaterialPageRoute(fullscreenDialog: true, builder: (_) => CollageScreen(photos: photos.take(maxCollagePhotos).toList())),
    );

class CollageScreen extends StatefulWidget {
  const CollageScreen({required this.photos, super.key});
  final List<XFile> photos;

  @override
  State<CollageScreen> createState() => _CollageScreenState();
}

class _CollageScreenState extends SafeState<CollageScreen> {
  /// Фото в пам’яті — лише в розмірі, потрібному для колажу, а не 12 мегапікселів кожне.
  static const _decodeSide = 1280;

  final shots = <({ui.Image image, int id})>[];
  late final captions = <int, String>{};
  late List<int> rows = collageLayouts[widget.photos.length.clamp(2, maxCollagePhotos)]!.first;
  int? picked;
  bool versus = false, stamp = false, saving = false, failed = false;
  final now = DateTime.now();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final shot in shots) {
      shot.image.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    final loaded = <({ui.Image image, int id})>[];
    try {
      for (final (i, file) in widget.photos.indexed) {
        final buffer = await ui.ImmutableBuffer.fromUint8List(await file.readAsBytes());
        final codec = await ui.instantiateImageCodecWithSize(buffer, getTargetSize: (w, h) {
          final scale = _decodeSide / math.max(w, h);
          return scale >= 1 ? const ui.TargetImageSize() : ui.TargetImageSize(width: (w * scale).round(), height: (h * scale).round());
        });
        loaded.add((image: (await codec.getNextFrame()).image, id: i));
        codec.dispose();
      }
    } catch (_) {
      failed = true;
    }
    if (!mounted || failed) {
      for (final shot in loaded) {
        shot.image.dispose();
      }
      if (mounted) setState(() {});
      return;
    }
    setState(() => shots.addAll(loaded));
  }

  _CollagePainter get _painter => _CollagePainter(
        images: [for (final s in shots) s.image],
        rows: rows,
        captions: [for (final (i, s) in shots.indexed) versus ? (i == 0 ? tr('Було') : tr('Стало')) : captions[s.id]],
        footer: stamp ? '${_two(now.day)}.${_two(now.month)}.${now.year} · ${_two(now.hour)}:${_two(now.minute)}' : null,
        picked: picked,
      );

  static String _two(int n) => '$n'.padLeft(2, '0');

  /// Торкнулися двох фото — вони міняються місцями; двічі того самого — підпис.
  Future<void> _tap(Offset at, double width) async {
    final hit = _painter.layout.cells.indexWhere((r) => r.contains(at * (1000 / width)));
    if (hit < 0) return;
    if (picked == null) {
      setState(() => picked = hit);
    } else if (picked == hit) {
      await _caption(hit);
    } else {
      setState(() {
        final a = shots[picked!];
        shots[picked!] = shots[hit];
        shots[hit] = a;
        picked = null;
      });
    }
  }

  Future<void> _caption(int index) async {
    final id = shots[index].id;
    final value = await askText(context, tr('Підпис до фото'), initial: captions[id] ?? '');
    if (!mounted) return;
    setState(() {
      if (value != null) captions[id] = value.trim();
      if (value != null) versus = false;
      picked = null;
    });
  }

  Future<ui.Image> _render() async {
    final painter = _painter..picked = null;
    final height = painter.totalHeight;
    // До 1440 пікселів завширшки й не більше 3,5 мегапікселя: PNG вміщується в ліміт доказу (10 МБ).
    final width = math.min(1440.0, math.sqrt(3.5e6 * 1000 / height));
    final recorder = ui.PictureRecorder();
    painter.paint(Canvas(recorder), Size(width, width * height / 1000));
    final picture = recorder.endRecording();
    try {
      return await picture.toImage(width.round(), (width * height / 1000).round());
    } finally {
      picture.dispose();
    }
  }

  Future<void> _done({bool toPhone = false}) async {
    if (saving || shots.isEmpty) return;
    setState(() => saving = true);
    try {
      final image = await _render();
      final data = await image.toByteData(format: ui.ImageByteFormat.png);
      image.dispose();
      if (data == null) return;
      final bytes = data.buffer.asUint8List();
      final name = 'gamecon-collage-${DateTime.now().millisecondsSinceEpoch}.png';
      if (toPhone) {
        final path = await MediaPick.saveFile(fileName: name, bytes: bytes);
        if (mounted && path != null) toast(context, tr('Колаж збережено.'), kind: ToastKind.success);
      } else {
        final file = File('${(await getTemporaryDirectory()).path}/$name');
        await file.writeAsBytes(bytes);
        if (mounted) Navigator.pop(context, XFile(file.path, mimeType: 'image/png', name: name));
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ready = shots.isNotEmpty;
    final layouts = collageLayouts[widget.photos.length] ?? const <List<int>>[];
    const label = TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600);
    Widget chip(IconData icon, String text, bool on, VoidCallback onTap) => Semantics(
          button: true,
          selected: on,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(22),
            child: Container(
              constraints: const BoxConstraints(minHeight: 44),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              decoration: BoxDecoration(color: on ? Colors.white : Colors.white.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(22)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(icon, size: 17, color: on ? Colors.black : Colors.white),
                const SizedBox(width: 7),
                Flexible(child: Text(text, style: label.copyWith(color: on ? Colors.black : Colors.white))),
              ]),
            ),
          ),
        );
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: Text(tr('Колаж'), style: const TextStyle(color: Colors.white)),
        actions: [
          IconButton(tooltip: tr('Зберегти на телефон'), color: Colors.white, onPressed: ready && !saving ? () => _done(toPhone: true) : null, icon: const Icon(LucideIcons.download)),
          TextButton(onPressed: ready && !saving ? _done : null, child: Text(tr('Додати'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700))),
        ],
      ),
      body: SafeArea(
        child: Column(children: [
          Expanded(
            child: failed
                ? Center(child: Text(tr('Не вдалося відкрити одне з фото.'), style: label))
                : !ready
                    ? const Center(child: CircularProgressIndicator(color: Colors.white))
                    : Padding(
                        padding: const EdgeInsets.all(12),
                        child: Center(
                          child: AspectRatio(
                            aspectRatio: 1000 / _painter.totalHeight,
                            child: LayoutBuilder(
                              builder: (context, box) => GestureDetector(
                                onTapUp: (d) => _tap(d.localPosition, box.maxWidth),
                                child: ClipRRect(borderRadius: BorderRadius.circular(8), child: CustomPaint(size: box.biggest, painter: _painter)),
                              ),
                            ),
                          ),
                        ),
                      ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
            child: Text(
              picked == null ? tr('Торкніться фото, щоб підписати його або поміняти місцями.') : tr('Торкніться іншого фото, щоб поміняти їх місцями.'),
              textAlign: TextAlign.center,
              style: label.copyWith(fontWeight: FontWeight.w400, color: Colors.white70),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
            child: Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
              for (final (i, layout) in layouts.indexed)
                Semantics(
                  button: true,
                  selected: rows == layout,
                  label: tr('Сітка {n}', {'n': i + 1}),
                  child: InkWell(
                    onTap: () => setState(() {
                      rows = layout;
                      picked = null;
                    }),
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      width: 44,
                      height: 44,
                      padding: const EdgeInsets.all(9),
                      decoration: BoxDecoration(color: rows == layout ? Colors.white : Colors.white.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(12)),
                      child: Column(children: [
                        for (final count in layout)
                          Expanded(
                            child: Row(children: [
                              for (var n = 0; n < count; n++)
                                Expanded(child: Container(margin: const EdgeInsets.all(1), decoration: BoxDecoration(color: rows == layout ? Colors.black : Colors.white, borderRadius: BorderRadius.circular(2)))),
                            ]),
                          ),
                      ]),
                    ),
                  ),
                ),
              if (picked != null) chip(LucideIcons.type, tr('Підписати'), false, () => _caption(picked!)),
              if (widget.photos.length == 2) chip(LucideIcons.arrowLeftRight, tr('Було / стало'), versus, () => setState(() => versus = !versus)),
              chip(LucideIcons.clock, tr('Дата й час'), stamp, () => setState(() => stamp = !stamp)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Колаж на полотні: той самий код малює і перегляд, і готовий файл.
class _CollagePainter extends CustomPainter {
  _CollagePainter({required this.images, required this.rows, required this.captions, this.footer, this.picked});
  final List<ui.Image> images;
  final List<int> rows;
  final List<String?> captions;
  final String? footer;
  int? picked;

  static const _footer = 46.0;
  late final layout = collageRects([for (final i in images) i.width / i.height], rows);
  double get totalHeight => layout.height + (footer == null ? 0 : _footer);

  TextPainter _text(String value, double size, double width) => TextPainter(
        text: TextSpan(text: value, style: TextStyle(fontFamily: 'Onest', color: Colors.white, fontSize: size, fontWeight: FontWeight.w600)),
        textDirection: TextDirection.ltr,
        maxLines: 2,
        ellipsis: '…',
      )..layout(maxWidth: math.max(1, width));

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 1000);
    canvas.drawRect(Rect.fromLTWH(0, 0, 1000, totalHeight), Paint()..color = const Color(0xFF111318));
    for (final (i, cell) in layout.cells.indexed) {
      if (i >= images.length) break;
      final image = images[i];
      final full = Size(image.width.toDouble(), image.height.toDouble());
      final source = applyBoxFit(BoxFit.cover, full, cell.size).source;
      canvas.save();
      canvas.clipRRect(RRect.fromRectAndRadius(cell, const Radius.circular(8)));
      canvas.drawImageRect(image, Alignment.center.inscribe(source, Offset.zero & full), cell, Paint()..filterQuality = FilterQuality.medium);
      final caption = captions[i];
      if (caption != null && caption.isNotEmpty) {
        final text = _text(caption, 26, cell.width - 24);
        final band = Rect.fromLTRB(cell.left, cell.bottom - text.height - 16, cell.right, cell.bottom);
        canvas.drawRect(band, Paint()..color = const Color(0xB8000000));
        text.paint(canvas, band.topLeft + const Offset(12, 8));
        text.dispose();
      }
      canvas.restore();
      if (picked == i) {
        canvas.drawRRect(RRect.fromRectAndRadius(cell.deflate(3), const Radius.circular(8)), Paint()..style = PaintingStyle.stroke..strokeWidth = 6..color = Colors.white);
      }
    }
    if (footer != null) {
      final text = _text(footer!, 24, 960);
      text.paint(canvas, Offset(14, layout.height + (_footer - 10 - text.height) / 2));
      text.dispose();
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _CollagePainter old) => true;
}
