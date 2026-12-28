import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../core/safe_state.dart';
import '../core/theme/motion_tokens.dart';
import '../i18n.dart';
import '../state.dart';
import 'flat_glass.dart';

/// Чи показувати вікно, що виростає з кнопки: перемикач «Живе скло» (Session.glassMotion), звичайний рух і не TalkBack.
bool canMorph(BuildContext context, BuildContext? from) =>
    from != null &&
    from.mounted &&
    from.findRenderObject() is RenderBox &&
    (context.getInheritedWidgetOfExactType<AppScope>()?.session.glassMotion ?? false) &&
    !context.reduceMotion &&
    !MediaQuery.accessibleNavigationOf(context);

/// Скло кнопки [from] плавно стає меню чи вікном і згортається назад у неї. Викликати лише після [canMorph].
Future<T?> showMorph<T>(BuildContext context, {required BuildContext from, required WidgetBuilder builder, double? width, double? height, double radius = 26, String? label}) {
  final navigator = Navigator.of(context, rootNavigator: true);
  final box = from.findRenderObject()! as RenderBox;
  final rect = box.localToGlobal(Offset.zero, ancestor: navigator.overlay?.context.findRenderObject()) & box.size;
  final scope = context.getInheritedWidgetOfExactType<AppScope>();
  Haptics.select();
  return navigator.push<T>(_MorphRoute<T>(
    from: rect,
    width: width,
    height: height,
    radius: radius,
    label: label,
    builder: (menu) => scope == null ? Builder(builder: builder) : AppScope(session: scope.session, player: scope.player, child: Builder(builder: builder)),
  ));
}

class _MorphRoute<T> extends PopupRoute<T> {
  _MorphRoute({required this.from, required this.builder, required this.radius, this.width, this.height, this.label});
  final Rect from;
  final WidgetBuilder builder;
  final double radius;
  final double? width, height;
  final String? label;

  @override
  Color? get barrierColor => Colors.black.withValues(alpha: .18);
  @override
  bool get barrierDismissible => true;
  @override
  String? get barrierLabel => tr('Закрити');
  @override
  Duration get transitionDuration => MotionDurations.hero;
  @override
  Duration get reverseTransitionDuration => MotionDurations.screen;

  @override
  Widget buildPage(BuildContext context, Animation<double> animation, Animation<double> secondary) => _Morph(route: this, animation: animation);
}

class _Morph extends StatefulWidget {
  const _Morph({required this.route, required this.animation});
  final _MorphRoute<dynamic> route;
  final Animation<double> animation;

  @override
  State<_Morph> createState() => _MorphState();
}

class _MorphState extends SafeState<_Morph> {
  late final _move = CurvedAnimation(parent: widget.animation, curve: MotionCurves.emphasizedDecelerate, reverseCurve: Curves.easeInOutCubic);
  late final _content = CurvedAnimation(parent: widget.animation, curve: const Interval(.25, .8, curve: Curves.easeOut));
  final _shape = _Shape();
  Size? _screen;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final size = MediaQuery.sizeOf(context);
    // Повернули телефон чи розклали екран: кнопка вже в іншому місці, тож згортатися нема куди.
    if (_screen != null && _screen != size) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && widget.route.isActive) widget.route.navigator?.removeRoute(widget.route);
      });
    }
    _screen = size;
  }

  @override
  void dispose() {
    _move.dispose();
    _content.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final route = widget.route;
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    return Semantics(
      scopesRoute: true,
      namesRoute: true,
      explicitChildNodes: true,
      label: route.label ?? tr('Меню'),
      child: CustomMultiChildLayout(
        delegate: _MorphLayout(
          shape: _shape,
          from: route.from,
          safe: MediaQuery.viewPaddingOf(context) + EdgeInsets.only(bottom: keyboard),
          width: route.width,
          height: route.height,
          radius: route.radius,
          move: _move,
        ),
        children: [
          LayoutId(
            id: _Part.glass,
            child: AnimatedBuilder(animation: _move, builder: (_, _) => FlatFrostedGlass(radius: _shape.radius, floating: true, child: const SizedBox.expand())),
          ),
          LayoutId(
            id: _Part.body,
            child: ClipRRect(
              clipper: _ShapeClip(_shape, _move),
              child: FadeTransition(opacity: _content, child: Material(type: MaterialType.transparency, child: route.builder(context))),
            ),
          ),
        ],
      ),
    );
  }
}

enum _Part { glass, body }

/// Поточна форма: рахує розкладка, читають скло й обрізка вмісту.
class _Shape {
  Rect rect = Rect.zero, body = Rect.zero;
  double radius = 0;
}

class _MorphLayout extends MultiChildLayoutDelegate {
  _MorphLayout({required this.shape, required this.from, required this.safe, required this.radius, required this.move, this.width, this.height}) : super(relayout: move);
  final _Shape shape;
  final Rect from;
  final EdgeInsets safe;
  final double radius;
  final double? width, height;
  final Animation<double> move;

  static const _edge = 10.0;

  @override
  void performLayout(Size size) {
    final top = safe.top + _edge, bottom = size.height - safe.bottom - _edge;
    final room = math.max(0.0, bottom - top), wide = math.min(width ?? 320, size.width - _edge * 2);
    final body = layoutChild(_Part.body, BoxConstraints(minWidth: wide, maxWidth: wide, minHeight: math.min(height ?? 0, room), maxHeight: math.min(height ?? double.infinity, room)));
    // Вікно накриває саму кнопку: угорі екрана росте вниз, унизу — вгору, і до того краю, де кнопка.
    final x = from.center.dx > size.width / 2 ? from.right - body.width : from.left;
    final y = from.center.dy > size.height / 2 ? from.bottom - body.height : from.top;
    final to = Offset(x.clamp(_edge, math.max(_edge, size.width - _edge - body.width)).toDouble(), y.clamp(top, math.max(top, bottom - body.height)).toDouble()) & body;
    final now = Rect.lerp(from, to, move.value)!;
    shape
      ..rect = now
      ..body = to
      ..radius = _mix(from.shortestSide / 2, radius, move.value);
    positionChild(_Part.body, to.topLeft);
    layoutChild(_Part.glass, BoxConstraints.tight(now.size));
    positionChild(_Part.glass, now.topLeft);
  }

  static double _mix(double a, double b, double t) => a + (b - a) * t;

  @override
  bool shouldRelayout(_MorphLayout old) => old.from != from || old.safe != safe || old.width != width || old.height != height;
}

class _ShapeClip extends CustomClipper<RRect> {
  _ShapeClip(this.shape, Listenable move) : super(reclip: move);
  final _Shape shape;

  @override
  RRect getClip(Size size) => RRect.fromRectAndRadius(shape.rect.shift(-shape.body.topLeft), Radius.circular(shape.radius));

  @override
  bool shouldReclip(_ShapeClip old) => old.shape != shape;
}
