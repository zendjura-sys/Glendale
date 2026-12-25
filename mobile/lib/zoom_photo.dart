import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'widgets.dart';

/// Фото, яке збільшується двома пальцями або подвійним дотиком. Незбільшене гортається вбік (onSwipe);
/// збільшене рухається під пальцем і сторінку не гортає.
class ZoomPhoto extends StatefulWidget {
  const ZoomPhoto(this.url, {this.onSwipe, this.onTap, this.onZoom, super.key});
  final String? url;

  /// 1 — наступне, -1 — попереднє.
  final ValueChanged<int>? onSwipe;
  final VoidCallback? onTap;

  /// true — фото збільшене: батько вимикає власне гортання.
  final ValueChanged<bool>? onZoom;

  @override
  State<ZoomPhoto> createState() => _ZoomPhotoState();
}

class _ZoomPhotoState extends SafeState<ZoomPhoto> with SingleTickerProviderStateMixin {
  final view = TransformationController();
  late final motion = AnimationController(vsync: this, duration: const Duration(milliseconds: 200));
  Animation<Matrix4>? path;
  Offset at = Offset.zero;
  bool zoomed = false;

  @override
  void initState() {
    super.initState();
    motion.addListener(() => view.value = path?.value ?? view.value);
    view.addListener(_check);
  }

  @override
  void dispose() {
    motion.dispose();
    view.dispose();
    super.dispose();
  }

  void _check() {
    final now = view.value.getMaxScaleOnAxis() > 1.01;
    if (now == zoomed) return;
    setState(() => zoomed = now);
    widget.onZoom?.call(now);
  }

  void _toggle() {
    const scale = 2.5;
    final target = zoomed ? Matrix4.identity() : (Matrix4.identity()..translateByDouble(-at.dx * (scale - 1), -at.dy * (scale - 1), 0, 1)..scaleByDouble(scale, scale, 1, 1));
    path = Matrix4Tween(begin: view.value, end: target).animate(CurvedAnimation(parent: motion, curve: Curves.easeOutCubic));
    if (MediaQuery.disableAnimationsOf(context)) {
      view.value = target;
    } else {
      motion.forward(from: 0);
    }
  }

  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: widget.onTap,
        onDoubleTapDown: (d) => at = d.localPosition,
        onDoubleTap: _toggle,
        onHorizontalDragEnd: zoomed || widget.onSwipe == null
            ? null
            : (d) {
                final v = d.primaryVelocity ?? 0;
                if (v.abs() > 200) widget.onSwipe!(v < 0 ? 1 : -1);
              },
        child: InteractiveViewer(
          transformationController: view,
          maxScale: 5,
          panEnabled: zoomed,
          child: SizedBox.expand(child: NetImage(widget.url, fit: BoxFit.contain)),
        ),
      );
}
