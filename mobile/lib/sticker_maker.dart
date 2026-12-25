import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'theme.dart';
import 'ui/flat_glass.dart';
import 'widgets.dart';

const _native = MethodChannel('gamecon/app');

/// Стікер малюємо в цьому квадраті, далі зменшуємо, якщо файл завеликий.
const stickerSide = 512;

/// Обмеження сервера для одного стікера.
const stickerBytes = 512 * 1024;

/// Новий стікер із фото: вирізання на телефоні, біла обводка, підпис. null — передумали.
Future<Uint8List?> makeSticker(BuildContext context) async {
  final photo = await MediaPick.image(maxWidth: 1600, maxHeight: 1600);
  if (photo == null || !context.mounted) return null;
  return Navigator.of(context).push<Uint8List>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => StickerMakerScreen(photo: photo.path)));
}

/// Малює стікер: картинка, біла обводка навколо вирізаного й підпис унизу.
void paintSticker(Canvas canvas, double side, ui.Image image, {required bool outline, String caption = ''}) {
  final border = outline ? side * 0.018 : 0.0;
  final box = Rect.fromLTWH(0, 0, side, side).deflate(side * 0.03 + border);
  final scale = math.min(box.width / image.width, box.height / image.height);
  final size = Size(image.width * scale, image.height * scale);
  final at = Rect.fromCenter(center: box.center, width: size.width, height: size.height);
  final from = Rect.fromLTWH(0, 0, image.width.toDouble(), image.height.toDouble());
  if (outline) {
    // Білий силует, зсунутий по колу, — рівна обводка без додаткових бібліотек.
    final white = Paint()
      ..filterQuality = FilterQuality.medium
      ..colorFilter = const ColorFilter.mode(Colors.white, BlendMode.srcIn);
    for (var i = 0; i < 24; i++) {
      final a = i * math.pi / 12;
      canvas.drawImageRect(image, from, at.shift(Offset(math.cos(a), math.sin(a)) * border), white);
    }
  }
  canvas.drawImageRect(image, from, at, Paint()..filterQuality = FilterQuality.high);
  final words = caption.trim().characters.take(28).string;
  if (words.isEmpty) return;
  TextPainter line(Paint? stroke) => TextPainter(
    text: TextSpan(
      text: words,
      style: TextStyle(fontFamily: 'Onest', fontWeight: FontWeight.w700, fontSize: side * 0.105, height: 1.1, color: stroke == null ? const Color(0xFF111111) : null, foreground: stroke),
    ),
    textAlign: TextAlign.center,
    textDirection: TextDirection.ltr,
    maxLines: 2,
    ellipsis: '…',
  )..layout(minWidth: side * 0.94, maxWidth: side * 0.94);
  final under = line(Paint()
    ..style = PaintingStyle.stroke
    ..strokeWidth = side * 0.035
    ..strokeJoin = StrokeJoin.round
    ..color = Colors.white);
  final over = line(null);
  final spot = Offset(side * 0.03, side * 0.98 - over.height);
  under.paint(canvas, spot);
  over.paint(canvas, spot);
}

/// PNG, який прийме сервер: якщо важкий — менший квадрат.
Future<Uint8List> renderSticker(ui.Image image, {required bool outline, String caption = '', int limit = stickerBytes}) async {
  var side = stickerSide;
  while (true) {
    final recorder = ui.PictureRecorder();
    paintSticker(Canvas(recorder), side.toDouble(), image, outline: outline, caption: caption);
    final picture = recorder.endRecording();
    final shot = await picture.toImage(side, side);
    final bytes = (await shot.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
    picture.dispose();
    shot.dispose();
    if (bytes.length <= limit || side <= 192) return bytes;
    side = (side * 0.84).floor();
  }
}

class StickerMakerScreen extends StatefulWidget {
  const StickerMakerScreen({required this.photo, super.key});
  final String photo;

  @override
  State<StickerMakerScreen> createState() => _StickerMakerScreenState();
}

class _StickerMakerScreenState extends SafeState<StickerMakerScreen> {
  ui.Image? whole;
  ui.Image? cut;
  bool working = true;
  bool saving = false;
  bool useCut = true;
  final caption = TextEditingController();

  ui.Image? get image => useCut && cut != null ? cut : whole;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    caption.dispose();
    whole?.dispose();
    cut?.dispose();
    super.dispose();
  }

  Future<ui.Image> _decode(String path) async => (await (await ui.instantiateImageCodec(await File(path).readAsBytes())).getNextFrame()).image;

  Future<void> _load() async {
    try {
      final photo = await _decode(widget.photo);
      if (!mounted) return photo.dispose();
      setState(() => whole = photo);
    } catch (_) {
      if (mounted) {
        toast(context, tr('Не вдалося відкрити фото.'));
        Navigator.of(context).pop();
      }
      return;
    }
    await _cut();
  }

  Future<void> _cut() async {
    setState(() => working = true);
    String? path;
    try {
      path = await _native.invokeMethod<String>('photoCutout', widget.photo);
      if (path != null) {
        final found = await _decode(path);
        if (!mounted) return found.dispose();
        setState(() => cut = found);
      }
    } catch (_) {
      // Немає сервісів Google Play або модель ще завантажується — лишається ціле фото.
    } finally {
      if (path != null) unawaited(File(path).delete().then((_) {}, onError: (_) {}));
      if (mounted) setState(() => working = false);
    }
  }

  Future<void> _done() async {
    final picture = image;
    if (picture == null || saving) return;
    setState(() => saving = true);
    final bytes = await renderSticker(picture, outline: useCut && cut != null, caption: caption.text);
    if (mounted) Navigator.of(context).pop(bytes);
  }

  @override
  Widget build(BuildContext context) {
    final picture = image;
    return AmbientBackdrop(child: Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(backgroundColor: Colors.transparent, title: Text(tr('Стікер із фото'), style: display(18))),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 380),
              child: AspectRatio(
                aspectRatio: 1,
                child: FlatGlass(
                  radius: 28,
                  child: picture == null
                      ? const Center(child: CircularProgressIndicator())
                      : Semantics(
                          image: true,
                          label: tr('Ваш стікер'),
                          child: CustomPaint(painter: _StickerPainter(picture, outline: useCut && cut != null, caption: caption.text)),
                        ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Semantics(
            liveRegion: true,
            child: Text(
              working
                  ? tr('Вирізаємо на вашому телефоні…')
                  : cut != null
                      ? tr('Фото лишається на телефоні: на сайт потрапить лише готовий стікер.')
                      : tr('Не вийшло відділити предмет від тла. Спробуйте фото з чітким силуетом або лишіть його цілим.'),
              textAlign: TextAlign.center,
              style: body(13, color: muted),
            ),
          ),
          const SizedBox(height: 16),
          if (cut != null)
            Segmented(
              selected: useCut ? 'cut' : 'whole',
              onSelect: (value) => setState(() => useCut = value == 'cut'),
              options: [SegmentOption('cut', tr('Вирізане')), SegmentOption('whole', tr('Усе фото'))],
            )
          else if (!working)
            GhostButton(label: tr('Вирізати ще раз'), icon: LucideIcons.refreshCw, onPressed: _cut),
          const SizedBox(height: 12),
          GcField(controller: caption, label: tr('Підпис (необов’язково)'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 16),
          PrimaryButton(label: tr('Додати стікер'), icon: LucideIcons.check, busy: saving, onPressed: picture == null || working ? null : _done),
        ]),
      ),
    ));
  }
}

class _StickerPainter extends CustomPainter {
  const _StickerPainter(this.image, {required this.outline, required this.caption});
  final ui.Image image;
  final bool outline;
  final String caption;

  @override
  void paint(Canvas canvas, Size size) => paintSticker(canvas, size.shortestSide, image, outline: outline, caption: caption);

  @override
  bool shouldRepaint(_StickerPainter old) => old.image != image || old.outline != outline || old.caption != caption;
}
