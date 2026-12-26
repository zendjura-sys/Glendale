import '../core/safe_state.dart';
import 'dart:async';
import 'dart:ui' as ui;
import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../i18n.dart';
import '../posts.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../media_pick.dart';

// ───────────────────────── Мем-мейкер ─────────────────────────

/// Мем: картинка з телефона, підпис зверху й знизу (білі літери з чорним контуром) — одразу у стрічку.
class MemeScreen extends StatefulWidget {
  const MemeScreen({super.key});

  @override
  State<MemeScreen> createState() => _MemeScreenState();
}

class _MemeScreenState extends SafeState<MemeScreen> {
  final top = TextEditingController();
  final bottom = TextEditingController();
  final canvas = GlobalKey();
  XFile? image;
  bool busy = false;

  @override
  void dispose() {
    top.dispose();
    bottom.dispose();
    super.dispose();
  }

  Widget _caption(String value, Alignment at) => Align(
    alignment: at,
    child: Padding(
      padding: const EdgeInsets.all(10),
      child: Stack(children: [
        Text(value.toUpperCase(), textAlign: TextAlign.center, style: display(26).copyWith(foreground: Paint()..style = PaintingStyle.stroke..strokeWidth = 5..color = Colors.black)),
        Text(value.toUpperCase(), textAlign: TextAlign.center, style: display(26, color: Colors.white)),
      ]),
    ),
  );

  Future<void> _post() async {
    final boundary = canvas.currentContext?.findRenderObject() as RenderRepaintBoundary?;
    if (boundary == null) return;
    setState(() => busy = true);
    try {
      final picture = await boundary.toImage(pixelRatio: 2.5);
      final bytes = await picture.toByteData(format: ui.ImageByteFormat.png);
      if (!mounted || bytes == null) return;
      await AppScope.read(context).session.api.upload('/api/v1/posts', {'body': '', 'visibility': 'public'}, [
        http.MultipartFile.fromBytes('images[]', bytes.buffer.asUint8List(), filename: 'meme.png'),
      ]);
      if (!mounted) return;
      toast(context, tr('Мем опубліковано.'));
      context.pop(true);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ScreenScroll(children: [
      PageTitle(tr('Мем'), subtitle: tr('Картинка й підпис — і мем одразу у вашій стрічці.')),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          RepaintBoundary(
            key: canvas,
            child: AspectRatio(
              aspectRatio: 1,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: ListenableBuilder(
                  listenable: Listenable.merge([top, bottom]),
                  builder: (_, _) => Stack(fit: StackFit.expand, children: [
                    image == null
                        ? Container(color: fg.withValues(alpha: 0.06), alignment: Alignment.center, child: Icon(LucideIcons.imagePlus, size: 42, color: faint))
                        : Image(image: XFileImage(image!), fit: BoxFit.cover),
                    _caption(top.text, Alignment.topCenter),
                    _caption(bottom.text, Alignment.bottomCenter),
                  ]),
                ),
              ),
            ),
          ),
          const SizedBox(height: 10),
          GhostButton(
            label: image == null ? tr('Обрати картинку') : tr('Інша картинка'),
            icon: LucideIcons.image,
            compact: true,
            onPressed: () async {
              final picked = await MediaPick.image(imageQuality: 90);
              if (picked != null) setState(() => image = picked);
            },
          ),
          const SizedBox(height: 10),
          GcField(controller: top, label: tr('Текст зверху')),
          const SizedBox(height: 8),
          GcField(controller: bottom, label: tr('Текст знизу')),
          const SizedBox(height: 12),
          PrimaryButton(label: tr('Опублікувати'), icon: LucideIcons.send, busy: busy, onPressed: image == null ? null : _post),
        ]),
      ),
    ]);
  }
}

// ───────────────────────── Піксельна аватарка ─────────────────────────

/// Піксельна аватарка 16×16: малюйте пальцем, зберігайте як аватар (той самий /me/avatar).
class PixelAvatarScreen extends StatefulWidget {
  const PixelAvatarScreen({super.key});

  @override
  State<PixelAvatarScreen> createState() => _PixelAvatarScreenState();
}

class _PixelAvatarScreenState extends SafeState<PixelAvatarScreen> {
  static const size = 16;
  static const colors = [Color(0xFF0B1528), Color(0xFFF8FAFC), Color(0xFF6B8AFD), Color(0xFF8FA5FF), Color(0xFF34D399), Color(0xFFF5C451), Color(0xFFFB923C), Color(0xFFFF4D6D), Color(0xFF94A3B8), Color(0xFF7C4A2D)];
  final pixels = List<Color?>.filled(size * size, null);
  Color brush = colors[2];
  bool erase = false;
  bool busy = false;

  void _paint(Offset local, double side) {
    final cell = side / size;
    final x = (local.dx / cell).floor(), y = (local.dy / cell).floor();
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    final i = y * size + x;
    final next = erase ? null : brush;
    if (pixels[i] != next) setState(() => pixels[i] = next);
  }

  Future<void> _save() async {
    setState(() => busy = true);
    try {
      final recorder = ui.PictureRecorder();
      final c = Canvas(recorder);
      const px = 32.0;
      c.drawRect(const Rect.fromLTWH(0, 0, size * px, size * px), Paint()..color = const Color(0xFF080E1A));
      for (var i = 0; i < pixels.length; i++) {
        final color = pixels[i];
        if (color != null) c.drawRect(Rect.fromLTWH((i % size) * px, (i ~/ size) * px, px, px), Paint()..color = color);
      }
      final image = await recorder.endRecording().toImage((size * px).toInt(), (size * px).toInt());
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      if (!mounted || bytes == null) return;
      await AppScope.read(context).session.api.upload(Api.site('/me/avatar'), {}, [http.MultipartFile.fromBytes('avatar', bytes.buffer.asUint8List(), filename: 'pixel-avatar.png')]);
      if (!mounted) return;
      await AppScope.read(context).session.refreshMe();
      if (mounted) toast(context, tr('Аватарку оновлено.'));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ScreenScroll(children: [
      PageTitle(tr('Піксельна аватарка'), subtitle: tr('Намалюйте себе 16×16 пальцем і поставте на аватар.')),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          LayoutBuilder(builder: (context, box) {
            final side = box.maxWidth;
            return GestureDetector(
              onPanDown: (e) => _paint(e.localPosition, side),
              onPanUpdate: (e) => _paint(e.localPosition, side),
              child: SizedBox(
                width: side,
                height: side,
                child: CustomPaint(painter: _PixelGrid(pixels, size, fg.withValues(alpha: 0.06))),
              ),
            );
          }),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final c in colors)
              TapLabel(tr('Колір'), selected: !erase && brush == c, child: GestureDetector(
                onTap: () => setState(() {
                  brush = c;
                  erase = false;
                }),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 150),
                  width: 30,
                  height: 30,
                  decoration: BoxDecoration(color: c, shape: BoxShape.circle),
                  child: !erase && brush == c ? Icon(Icons.check, size: 16, color: c.computeLuminance() > .4 ? Colors.black : Colors.white) : null,
                ),
              )),
            RoundIcon(icon: LucideIcons.eraser, tooltip: tr('Гумка'), color: erase ? accent : muted, onTap: () => setState(() => erase = !erase), size: 32),
            RoundIcon(icon: LucideIcons.trash2, tooltip: tr('Очистити'), onTap: () => setState(() => pixels.fillRange(0, pixels.length, null)), size: 32),
          ]),
          const SizedBox(height: 12),
          PrimaryButton(label: tr('Поставити на аватар'), icon: LucideIcons.check, busy: busy, onPressed: pixels.any((p) => p != null) ? _save : null),
        ]),
      ),
    ]);
  }
}

class _PixelGrid extends CustomPainter {
  _PixelGrid(this.pixels, this.size, this.empty);
  final List<Color?> pixels;
  final int size;
  final Color empty;

  @override
  void paint(Canvas canvas, Size box) {
    final cell = box.width / size;
    for (var i = 0; i < pixels.length; i++) {
      final r = Rect.fromLTWH((i % size) * cell, (i ~/ size) * cell, cell, cell).deflate(0.5);
      canvas.drawRect(r, Paint()..color = pixels[i] ?? ((i + i ~/ size) % 2 == 0 ? empty : empty.withValues(alpha: empty.a * 0.5)));
    }
  }

  @override
  bool shouldRepaint(_PixelGrid old) => true;
}
