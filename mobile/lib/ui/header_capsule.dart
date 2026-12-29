import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../core/safe_state.dart';
import '../core/theme/motion_tokens.dart';
import '../core/widgets/arctic_glass/arctic_pressable.dart';
import '../i18n.dart';
import '../theme.dart';
import '../widgets.dart';
import 'flat_glass.dart';

/// Під час гортання велика шапка стискається в скляну капсулу з аватаром та іменем; дотик повертає вгору.
/// Рух прив’язаний до пальця, а не до часу: відпустив на пів дорозі — капсула й лишилась на пів дорозі.
class HeaderCapsule extends StatefulWidget {
  const HeaderCapsule({required this.extent, required this.title, required this.leading, required this.child, this.enabled = true, super.key});

  /// Висота шапки, яку замінює капсула.
  final double extent;
  final String title;
  final Widget leading;
  final Widget child;
  final bool enabled;

  @override
  State<HeaderCapsule> createState() => _HeaderCapsuleState();
}

class _HeaderCapsuleState extends SafeState<HeaderCapsule> {
  final _shown = ValueNotifier<double>(0);
  ScrollPosition? _position;

  @override
  void dispose() {
    _shown.dispose();
    super.dispose();
  }

  bool _onScroll(ScrollNotification n) {
    if (n.depth != 0 || n.metrics.axis != Axis.vertical || n.context == null) return false;
    _position = Scrollable.maybeOf(n.context!)?.position;
    final t = ((n.metrics.pixels - widget.extent * .55) / (widget.extent * .4)).clamp(0.0, 1.0);
    // Зменшений рух: без проміжних станів — капсула є або її немає.
    _shown.value = context.reduceMotion ? t.roundToDouble() : t;
    return false;
  }

  void _top() {
    final position = _position;
    if (position == null || !position.hasPixels) return;
    Haptics.select();
    context.reduceMotion ? position.jumpTo(0) : position.animateTo(0, duration: const Duration(milliseconds: 420), curve: MotionCurves.emphasizedDecelerate);
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.enabled) return widget.child;
    return Stack(fit: StackFit.expand, children: [
      NotificationListener<ScrollNotification>(onNotification: _onScroll, child: widget.child),
      Positioned(
        top: siteHeaderInset(context) + 8,
        left: 14,
        right: 14,
        child: ValueListenableBuilder(
          valueListenable: _shown,
          builder: (context, t, child) => t == 0
              ? const SizedBox.shrink()
              : IgnorePointer(
                  ignoring: t < .6,
                  child: Transform.translate(offset: Offset(0, -28 * (1 - t)), child: Transform.scale(scale: .55 + .45 * t, alignment: Alignment.topCenter, child: child)),
                ),
          child: Center(
            child: Semantics(
              button: true,
              label: tr('{name}: нагору сторінки', {'name': widget.title}),
              excludeSemantics: true,
              onTap: _top,
              child: ArcticPressable(
                onTap: _top,
                child: FlatFrostedGlass(
                  radius: 26,
                  floating: true,
                  padding: const EdgeInsets.fromLTRB(6, 6, 16, 6),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    widget.leading,
                    const SizedBox(width: 10),
                    Flexible(child: Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w700))),
                    const SizedBox(width: 8),
                    Icon(LucideIcons.chevronUp, size: 20, color: soft),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ),
    ]);
  }
}
