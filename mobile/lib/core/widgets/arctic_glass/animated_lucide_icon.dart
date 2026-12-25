import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import '../../safe_state.dart';

/// Короткий відгук на дотик, вибір вкладки або зміну лічильника.
/// Listener лишає обробку жесту самій кнопці.
class AnimatedLucideIcon extends StatefulWidget {
  const AnimatedLucideIcon({required this.child, this.active = false, this.trigger, super.key});
  final bool active;
  final Object? trigger;
  final Widget child;

  @override
  State<AnimatedLucideIcon> createState() => _AnimatedLucideIconState();
}

class _AnimatedLucideIconState extends SafeState<AnimatedLucideIcon> with SingleTickerProviderStateMixin {
  late final _motion = AnimationController(vsync: this, duration: const Duration(milliseconds: 220), value: 1);
  bool _still = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _still = MediaQuery.disableAnimationsOf(context);
    if (_still) _motion.value = 1;
  }

  void _pulse() {
    if (!_still && !_motion.isAnimating) _motion.forward(from: 0);
  }

  @override
  void didUpdateWidget(AnimatedLucideIcon oldWidget) {
    super.didUpdateWidget(oldWidget);
    if ((widget.active && !oldWidget.active) || (widget.trigger != null && widget.trigger != oldWidget.trigger)) _pulse();
  }

  @override
  void dispose() {
    _motion.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_still) return widget.child;
    return Listener(
      onPointerDown: (_) => _pulse(),
      child: AnimatedBuilder(
        animation: _motion,
        child: widget.child,
        builder: (_, child) {
          final t = _motion.value;
          if (t == 1) return child!;
          final lift = math.sin(Curves.easeOutCubic.transform(t) * math.pi);
          return Transform.rotate(
            angle: -0.1 * lift,
            child: Transform.scale(scale: 1 + 0.12 * lift, child: child),
          );
        },
      ),
    );
  }
}
