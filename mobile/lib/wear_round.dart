import 'dart:math' as math;

import 'package:flutter/rendering.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Елементи для круглого екрана (Wear OS): чорне тло, рядки вужчають за дугою екрана, головна дія лежить
/// уздовж нижнього краю. Кольори не залежать від теми застосунку: на годиннику тло завжди чорне.
const wearInk = Colors.white;
const wearMuted = Color(0xFFA9B4CC);
const wearCard = Color(0xFF1A1F2C);
const wearDanger = Color(0xFFFF5A72);
const wearGreen = Color(0xFF2FD48C);

/// Відтінок кольору для тла картки.
Color wearTone(Color color, [double amount = 0.26]) => Color.lerp(Colors.black, color, amount)!;

/// Усі годинники з майже рівними сторонами круглі; прямокутні лишаються без дуг.
bool isRoundScreen(BuildContext context) {
  final size = MediaQuery.sizeOf(context);
  return size.shortestSide / size.longestSide > 0.92;
}

/// Стискає рядок, щоб він помістився в коло на своїй висоті, — і під час прокрутки теж.
class WearEdge extends SingleChildRenderObjectWidget {
  const WearEdge({required this.scroll, required super.child, super.key});
  final ScrollController scroll;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderWearEdge(scroll);

  @override
  void updateRenderObject(BuildContext context, covariant RenderObject renderObject) => (renderObject as _RenderWearEdge).scroll = scroll;
}

/// Масштаб рядка заввишки [height] і завширшки [width] із центром на [offset] від середини екрана діаметром [diameter].
double wearScale({required double diameter, required double width, required double height, required double offset}) {
  if (width <= 0) return 1;
  // Кути рядків заокруглені, тож міряємо не до самого кута.
  final radius = diameter / 2 - 3, far = offset.abs() + height * 0.22;
  if (far >= radius) return 0.62;
  return (2 * math.sqrt(radius * radius - far * far) / width).clamp(0.62, 1.0);
}

class _RenderWearEdge extends RenderProxyBox {
  _RenderWearEdge(this._scroll);
  ScrollController _scroll;
  set scroll(ScrollController value) {
    if (value == _scroll) return;
    if (attached) _scroll.removeListener(markNeedsPaint);
    _scroll = value;
    if (attached) _scroll.addListener(markNeedsPaint);
    markNeedsPaint();
  }

  @override
  void attach(PipelineOwner owner) {
    super.attach(owner);
    _scroll.addListener(markNeedsPaint);
  }

  @override
  void detach() {
    _scroll.removeListener(markNeedsPaint);
    super.detach();
  }

  Matrix4 get _shrink {
    final viewport = RenderAbstractViewport.maybeOf(this);
    if (viewport is! RenderBox || !(viewport as RenderBox).hasSize) return Matrix4.identity();
    final box = viewport as RenderBox;
    final top = MatrixUtils.transformPoint(getTransformTo(box), Offset.zero).dy;
    final s = wearScale(diameter: box.size.width, width: size.width, height: size.height, offset: top + size.height / 2 - box.size.height / 2);
    return Matrix4.translationValues(size.width / 2 * (1 - s), size.height / 2 * (1 - s), 0)..scaleByDouble(s, s, 1, 1);
  }

  @override
  void applyPaintTransform(RenderBox child, Matrix4 transform) => transform.multiply(_shrink);

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      result.addWithPaintTransform(transform: _shrink, position: position, hitTest: (result, position) => super.hitTestChildren(result, position: position));

  @override
  void paint(PaintingContext context, Offset offset) {
    layer = context.pushTransform(needsCompositing, offset, _shrink, super.paint, oldLayer: layer as TransformLayer?);
  }
}

/// Екран годинника зі списком: [title] угорі, рядки за дугою, [edge] — головна дія внизу.
class WearList extends StatefulWidget {
  const WearList({required this.title, required this.children, this.subtitle, this.edge, this.onRefresh, super.key});
  final String title;
  final String? subtitle;
  final List<Widget> children;
  final Widget? edge;
  final Future<void> Function()? onRefresh;

  @override
  State<WearList> createState() => _WearListState();
}

class _WearListState extends SafeState<WearList> {
  final scroll = ScrollController();

  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final round = isRoundScreen(context);
    final edge = widget.edge;
    Widget list = SingleChildScrollView(
      controller: scroll,
      physics: const AlwaysScrollableScrollPhysics(),
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: size.height),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Padding(
              padding: EdgeInsets.fromLTRB(7, size.height * (round ? 0.07 : 0.04), 7, edge == null ? size.height * (round ? 0.26 : 0.06) : 6),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                if (widget.subtitle != null) Text(widget.subtitle!, textAlign: TextAlign.center, style: body(11.5, color: wearMuted, weight: FontWeight.w600)),
                Padding(
                  padding: EdgeInsets.symmetric(horizontal: size.width * (round ? 0.2 : 0.04)),
                  child: Text(widget.title, textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, color: wearInk, weight: FontWeight.w700)),
                ),
                const SizedBox(height: 7),
                for (final child in widget.children)
                  Padding(padding: const EdgeInsets.only(bottom: 5), child: round ? WearEdge(scroll: scroll, child: child) : child),
              ]),
            ),
            ?edge,
          ],
        ),
      ),
    );
    if (widget.onRefresh != null) list = RefreshIndicator(onRefresh: widget.onRefresh!, child: list);
    return Material(
      color: Colors.black,
      child: Stack(fit: StackFit.expand, children: [
        list,
        IgnorePointer(child: CustomPaint(painter: _ScrollArc(scroll, round))),
      ]),
    );
  }
}

/// Де ми в списку: коротка дуга праворуч (на прямокутному екрані — риска).
class _ScrollArc extends CustomPainter {
  _ScrollArc(this.scroll, this.round) : super(repaint: scroll);
  final ScrollController scroll;
  final bool round;

  @override
  void paint(Canvas canvas, Size size) {
    if (!scroll.hasClients || !scroll.position.hasContentDimensions || scroll.position.maxScrollExtent < 8) return;
    final p = scroll.position;
    final share = (p.viewportDimension / (p.maxScrollExtent + p.viewportDimension)).clamp(0.15, 0.9);
    final at = (p.pixels / p.maxScrollExtent).clamp(0.0, 1.0);
    final paint = Paint()
      ..strokeWidth = 3.5
      ..strokeCap = StrokeCap.round
      ..style = PaintingStyle.stroke;
    const span = 0.62;
    void draw(double from, double length, Color color) {
      paint.color = color;
      if (round) {
        canvas.drawArc(Rect.fromCircle(center: size.center(Offset.zero), radius: size.shortestSide / 2 - 4), -span / 2 + from * span, length * span, false, paint);
      } else {
        final top = size.height * 0.35, h = size.height * 0.3;
        canvas.drawLine(Offset(size.width - 4, top + from * h), Offset(size.width - 4, top + (from + length) * h), paint);
      }
    }

    draw(0, 1, const Color(0x40FFFFFF));
    draw(at * (1 - share), share, Colors.white);
  }

  @override
  bool shouldRepaint(_ScrollArc old) => old.scroll != scroll || old.round != round;
}

/// Кнопка вздовж нижнього краю круглого екрана.
class WearEdgeButton extends StatelessWidget {
  const WearEdgeButton({required this.label, required this.icon, required this.onPressed, this.color, this.ink = Colors.white, this.busy = false, super.key});
  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final Color? color;
  final Color ink;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final round = isRoundScreen(context);
    final height = round ? width * 0.27 : 46.0;
    final content = Row(mainAxisSize: MainAxisSize.min, children: [
      if (busy) SizedBox.square(dimension: 15, child: CircularProgressIndicator(strokeWidth: 2, color: ink)) else Icon(icon, size: 16, color: ink),
      const SizedBox(width: 6),
      Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, color: ink, weight: FontWeight.w700))),
    ]);
    return Semantics(
      button: true,
      enabled: onPressed != null,
      child: Padding(
        padding: round ? EdgeInsets.zero : const EdgeInsets.fromLTRB(8, 0, 8, 8),
        child: Material(
          color: color ?? wearFill,
          shape: round ? const _EdgeShape() : const StadiumBorder(),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onPressed,
            child: SizedBox(
              width: double.infinity,
              height: height,
              child: Padding(
                padding: round ? EdgeInsets.fromLTRB(width * 0.2, 0, width * 0.2, height * 0.24) : const EdgeInsets.symmetric(horizontal: 12),
                child: Center(child: content),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Колір людини; у чорно-білій палітрі — синій GameCon, інакше головна дія стала б сірою.
Color get _tint => HSLColor.fromColor(primary).saturation < 0.15 || primary.computeLuminance() > 0.85 ? const Color(0xFF4F7DFF) : primary;

/// Той самий колір для знаків і чисел на темному.
Color get wearAccent => Color.lerp(_tint, Colors.white, 0.35)!;

/// Заливка головної дії: колір людини, але достатньо темний для білого тексту.
Color get wearFill {
  var hsl = HSLColor.fromColor(_tint);
  while (hsl.toColor().computeLuminance() > 0.18) {
    hsl = hsl.withLightness(hsl.lightness - 0.03);
  }
  return hsl.toColor();
}

/// Верх — заокруглена планка, низ — дуга самого екрана з тонким проміжком.
class _EdgeShape extends OutlinedBorder {
  const _EdgeShape();

  @override
  Path getOuterPath(Rect rect, {TextDirection? textDirection}) {
    final r = rect.width / 2;
    final circle = Path()..addOval(Rect.fromCircle(center: Offset(rect.center.dx, rect.bottom - r), radius: r - 4));
    final rise = r - rect.height;
    final half = math.sqrt(math.max(0, (r - 4) * (r - 4) - rise * rise));
    // Планка трохи вужча за хорду, щоб кут був круглим, а не гострим.
    final bar = Path()
      ..addRRect(RRect.fromRectAndCorners(
        Rect.fromLTRB(rect.center.dx - half + 7, rect.top, rect.center.dx + half - 7, rect.bottom),
        topLeft: Radius.circular(rect.height * 0.42),
        topRight: Radius.circular(rect.height * 0.42),
      ));
    return Path.combine(PathOperation.intersect, circle, bar);
  }

  @override
  Path getInnerPath(Rect rect, {TextDirection? textDirection}) => getOuterPath(rect);
  @override
  void paint(Canvas canvas, Rect rect, {TextDirection? textDirection}) {}
  @override
  OutlinedBorder copyWith({BorderSide? side}) => this;
  @override
  ShapeBorder scale(double t) => this;
}

/// Картка годинника: увесь рядок — одна велика ціль для пальця.
class WearCard extends StatelessWidget {
  const WearCard({required this.child, this.onTap, this.color = wearCard, this.padding = const EdgeInsets.symmetric(horizontal: 14, vertical: 9), super.key});
  final Widget child;
  final VoidCallback? onTap;
  final Color color;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => Material(
        color: color,
        borderRadius: BorderRadius.circular(24),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 48), child: Padding(padding: padding, child: Center(widthFactor: 1, heightFactor: 1, child: child))),
        ),
      );
}

/// Рядок списку: знак у колі, підпис (і другий рядок), число праворуч.
class WearTile extends StatelessWidget {
  const WearTile({required this.icon, required this.label, this.detail, this.value = '', this.color, this.onTap, this.trailing, super.key});
  final IconData icon;
  final String label;
  final String? detail;
  final String value;
  final Color? color;
  final VoidCallback? onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final tint = color ?? wearAccent;
    return WearCard(
      onTap: onTap,
      padding: const EdgeInsets.fromLTRB(9, 8, 14, 8),
      child: Row(children: [
        Container(width: 32, height: 32, decoration: BoxDecoration(shape: BoxShape.circle, color: wearTone(tint, 0.3)), child: Icon(icon, size: 16, color: tint)),
        const SizedBox(width: 9),
        Expanded(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: body(13, color: wearInk, weight: FontWeight.w600), maxLines: detail == null ? 2 : 1, overflow: TextOverflow.ellipsis),
            if (detail != null && detail!.isNotEmpty) Text(detail!, style: body(11.5, color: wearMuted), maxLines: 1, overflow: TextOverflow.ellipsis),
          ]),
        ),
        if (value.isNotEmpty) Padding(padding: const EdgeInsets.only(left: 6), child: Text(value, style: body(14, color: tint, weight: FontWeight.w800))),
        ?trailing,
      ]),
    );
  }
}

/// Звичайна дія в списку: пігулка на всю ширину.
class WearPill extends StatelessWidget {
  const WearPill({required this.label, required this.onPressed, this.icon, this.filled = false, this.color, super.key});
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final bool filled;
  final Color? color;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        enabled: onPressed != null,
        child: Opacity(
          opacity: onPressed == null ? 0.5 : 1,
          child: WearCard(
            onTap: onPressed,
            color: color ?? (filled ? wearFill : wearCard),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, mainAxisSize: MainAxisSize.min, children: [
              if (icon != null) ...[Icon(icon, size: 16, color: wearInk), const SizedBox(width: 7)],
              Flexible(child: Text(label, textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, color: wearInk, weight: FontWeight.w700))),
            ]),
          ),
        ),
      );
}

class WearRoundButton extends StatelessWidget {
  const WearRoundButton({required this.icon, required this.label, required this.onPressed, this.size = 48, this.color = Colors.transparent, this.ink = wearInk, super.key});
  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final double size;
  final Color color;
  final Color ink;

  @override
  Widget build(BuildContext context) => Tooltip(
        message: label,
        child: Material(
          color: color,
          shape: const CircleBorder(),
          clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: onPressed, child: SizedBox.square(dimension: size, child: Icon(icon, size: size * 0.42, color: ink, semanticLabel: label))),
        ),
      );
}

/// Плеєр на весь екран: обкладинка тлом, гучність — кільцем по краю.
class WearPlayerFace extends StatelessWidget {
  const WearPlayerFace({
    required this.device,
    required this.icon,
    required this.title,
    required this.artist,
    required this.playing,
    required this.volume,
    required this.command,
    required this.labels,
    this.cover,
    super.key,
  });
  final String device;
  final IconData icon;
  final String title;
  final String? artist;
  final String? cover;
  final bool playing;
  final double volume;
  final void Function(String action, [num? value]) command;

  /// Назви кнопок: назад, грати/пауза, далі, тихіше, гучніше.
  final List<String> labels;

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final round = isRoundScreen(context);
    // Усі відстані — частка екрана: 192 і 240 dp виглядають однаково.
    final u = size.shortestSide / 227;
    return Material(
      color: Colors.black,
      child: Stack(fit: StackFit.expand, children: [
        if (cover != null) NetImage(cover) else CoverPlaceholder(seed: title, radius: 0, iconSize: 0),
        const DecoratedBox(decoration: BoxDecoration(gradient: RadialGradient(radius: 0.62, colors: [Color(0xB3000000), Color(0xE6000000)]))),
        if (round) CustomPaint(painter: _VolumeRing(volume, wearAccent)),
        Padding(
          padding: EdgeInsets.fromLTRB(0, 26 * u, 0, 17 * u),
          child: Column(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            SizedBox(
              width: 122 * u,
              child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                Icon(icon, size: 12 * u, color: wearMuted),
                SizedBox(width: 4 * u),
                Flexible(child: Text(device, style: body(10.5 * u, color: wearMuted, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis)),
              ]),
            ),
            SizedBox(
              width: 172 * u,
              child: Column(children: [
                Text(title, textAlign: TextAlign.center, style: body(17 * u, color: wearInk, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
                if (artist != null) Text(artist!, textAlign: TextAlign.center, style: body(12.5 * u, color: wearMuted), maxLines: 1, overflow: TextOverflow.ellipsis),
              ]),
            ),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              WearRoundButton(icon: LucideIcons.skipBack, label: labels[0], size: 48 * u, onPressed: () => command('prev')),
              SizedBox(width: 6 * u),
              WearRoundButton(icon: playing ? LucideIcons.pause : LucideIcons.play, label: labels[1], size: 62 * u, color: Colors.white, ink: Colors.black, onPressed: () => command('toggle')),
              SizedBox(width: 6 * u),
              WearRoundButton(icon: LucideIcons.skipForward, label: labels[2], size: 48 * u, onPressed: () => command('next')),
            ]),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              WearRoundButton(icon: LucideIcons.volume1, label: labels[3], size: 40 * u, onPressed: () => command('volume', (volume - 0.1).clamp(0.0, 1.0))),
              SizedBox(width: 40 * u, child: Text('${(volume * 100).round()}%', textAlign: TextAlign.center, style: body(12 * u, color: wearInk, weight: FontWeight.w600))),
              WearRoundButton(icon: LucideIcons.volume2, label: labels[4], size: 40 * u, onPressed: () => command('volume', (volume + 0.1).clamp(0.0, 1.0))),
            ]),
          ]),
        ),
      ]),
    );
  }
}

class _VolumeRing extends CustomPainter {
  const _VolumeRing(this.value, this.color);
  final double value;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    // Розрив унизу: там кнопки гучності.
    const gap = 1.5, start = math.pi / 2 + gap / 2, sweep = 2 * math.pi - gap;
    final rect = Rect.fromCircle(center: size.center(Offset.zero), radius: size.shortestSide / 2 - 6);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 5
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(rect, start, sweep, false, paint..color = const Color(0x33FFFFFF));
    if (value > 0) canvas.drawArc(rect, start, sweep * value.clamp(0.0, 1.0), false, paint..color = color);
  }

  @override
  bool shouldRepaint(_VolumeRing old) => old.value != value || old.color != color;
}

/// Вхідний дзвінок на весь екран: хто дзвонить, «Відхилити» ліворуч, «Відповісти» праворуч.
class WearCallFace extends StatefulWidget {
  const WearCallFace({required this.name, required this.status, required this.actions, this.avatar, this.pulse = true, super.key});
  final String name;
  final String status;
  final String? avatar;
  final List<Widget> actions;
  final bool pulse;

  @override
  State<WearCallFace> createState() => _WearCallFaceState();
}

class _WearCallFaceState extends SafeState<WearCallFace> with SingleTickerProviderStateMixin {
  late final wave = AnimationController(vsync: this, duration: const Duration(milliseconds: 1800), value: 0.35);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (widget.pulse && !MediaQuery.disableAnimationsOf(context)) {
      if (!wave.isAnimating) wave.repeat();
    } else {
      wave.stop();
    }
  }

  @override
  void dispose() {
    wave.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final u = MediaQuery.sizeOf(context).shortestSide / 227;
    return Material(
      color: Colors.black,
      child: Stack(fit: StackFit.expand, children: [
        const DecoratedBox(decoration: BoxDecoration(gradient: RadialGradient(center: Alignment(0, -0.35), radius: 0.75, colors: [Color(0xFF0F4A34), Colors.black]))),
        Align(
          alignment: const Alignment(0, -0.8),
          child: SizedBox.square(
            dimension: 100 * u,
            child: Stack(alignment: Alignment.center, children: [
              RepaintBoundary(child: CustomPaint(size: Size.infinite, painter: _CallWaves(wave, 32 * u))),
              Avatar(name: widget.name, url: widget.avatar, size: 62 * u),
            ]),
          ),
        ),
        Align(
          alignment: const Alignment(0, 0.1),
          child: SizedBox(
            width: 180 * u,
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Text(widget.name, textAlign: TextAlign.center, style: body(18 * u, color: wearInk, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
              Text(widget.status, textAlign: TextAlign.center, style: body(12.5 * u, color: wearMuted), maxLines: 1, overflow: TextOverflow.ellipsis),
            ]),
          ),
        ),
        Align(
          alignment: const Alignment(0, 0.8),
          child: Row(mainAxisSize: MainAxisSize.min, spacing: 22 * u, children: widget.actions),
        ),
      ]),
    );
  }
}

class _CallWaves extends CustomPainter {
  _CallWaves(this.wave, this.from) : super(repaint: wave);
  final Animation<double> wave;
  final double from;

  @override
  void paint(Canvas canvas, Size size) {
    for (final shift in const [0.0, 0.5]) {
      final t = (wave.value + shift) % 1;
      canvas.drawCircle(size.center(Offset.zero), from + (size.width / 2 - from) * t, Paint()..color = wearGreen.withValues(alpha: 0.32 * (1 - t)));
    }
  }

  @override
  bool shouldRepaint(_CallWaves old) => old.from != from;
}
