import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';

/// Колірна пляма фото (App\Services\Media\ImageTint), як resources/js/lib/tint.ts:
/// 8 символів — кольори чотирьох чвертей фото, між ними плавний перехід.
List<Color>? tintColors(String? tint) {
  if (tint == null || tint.length != 8) return null;
  try {
    final bytes = base64Url.decode(tint);
    final nibbles = [for (final b in bytes) ...[b >> 4, b & 15]];
    return [for (var i = 0; i < 12; i += 3) Color.fromARGB(255, nibbles[i] * 17, nibbles[i + 1] * 17, nibbles[i + 2] * 17)];
  } on FormatException {
    return null;
  }
}

class TintBox extends StatelessWidget {
  const TintBox(this.tint, {required this.fallback, super.key});
  final String? tint;
  final Color fallback;

  @override
  Widget build(BuildContext context) {
    final colors = tintColors(tint);
    return colors == null ? ColoredBox(color: fallback, child: const SizedBox.expand()) : CustomPaint(painter: _TintPainter(colors), child: const SizedBox.expand());
  }
}

class _TintPainter extends CustomPainter {
  const _TintPainter(this.colors);
  final List<Color> colors;

  @override
  void paint(Canvas canvas, Size size) {
    final [a, b, c, d] = colors;
    final center = Color.lerp(Color.lerp(a, b, .5), Color.lerp(c, d, .5), .5)!;
    final w = size.width, h = size.height;
    // П’ята точка посередині: без неї по діагоналі видно згин.
    canvas.drawVertices(
      ui.Vertices(
        ui.VertexMode.triangles,
        [Offset.zero, Offset(w, 0), Offset(0, h), Offset(w, h), Offset(w / 2, h / 2)],
        colors: [a, b, c, d, center],
        indices: const [0, 1, 4, 1, 3, 4, 3, 2, 4, 2, 0, 4],
      ),
      BlendMode.dst,
      Paint(),
    );
  }

  @override
  bool shouldRepaint(_TintPainter old) => old.colors.join() != colors.join();
}
