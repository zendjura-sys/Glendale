import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:material_ui/material_ui.dart';

import '../core/theme/motion_tokens.dart';
import '../i18n.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'flat_glass.dart';

/// Меню над самою карткою (довге натискання): картка лишається на місці чіткою, решта екрана розмивається,
/// поруч — коротке скляне меню. [card] — контекст самого RepaintBoundary картки або будь-чого в ньому.
///
/// [framed] — картка вже має власне скло, другого під неї не треба.
///
/// Повертає те саме, що й [showGcSheet]: вибір через `Navigator.pop(menu, value)`. З TalkBack, а також коли картки
/// вже немає на екрані, відкривається звична шторка — там зрозумілий порядок читання.
Future<T?> showCardMenu<T>(BuildContext context, {BuildContext? card, bool framed = false, String? title, required WidgetBuilder builder, Widget? peek}) {
  if (!context.mounted) return Future.value();
  final own = card != null && card.mounted ? card.findRenderObject() : null;
  final boundary = own is RenderRepaintBoundary ? own : card?.findAncestorRenderObjectOfType<RenderRepaintBoundary>();
  final overlay = Navigator.of(context, rootNavigator: true).overlay?.context.findRenderObject();
  if (boundary is! RenderRepaintBoundary || overlay is! RenderBox || !boundary.hasSize || boundary.size.isEmpty || MediaQuery.accessibleNavigationOf(context)) {
    return showGcSheet<T>(context, title: title, builder: builder);
  }
  final rect = boundary.localToGlobal(Offset.zero, ancestor: overlay) & boundary.size;
  if (!rect.overlaps(Offset.zero & overlay.size)) return showGcSheet<T>(context, title: title, builder: builder);
  final scope = context.getInheritedWidgetOfExactType<AppScope>();
  final image = boundary.toImageSync(pixelRatio: MediaQuery.devicePixelRatioOf(context));
  Haptics.heavy();
  return Navigator.of(context, rootNavigator: true).push<T>(_LiftRoute<T>(
    image: image,
    rect: rect,
    title: title,
    framed: framed,
    // Зі збільшеним текстом прев’ю витіснило б самі дії.
    peek: MediaQuery.textScalerOf(context).scale(10) > 14 ? null : peek,
    still: context.reduceMotion,
    builder: (menu) => scope == null ? Builder(builder: builder) : AppScope(session: scope.session, player: scope.player, child: Builder(builder: builder)),
    scope: scope,
  ));
}

/// Відступи дій: у шторці — від країв екрана, під карткою — жодних (меню стоїть урівень із прев’ю).
EdgeInsets cardMenuPadding(BuildContext menu) => ModalRoute.of(menu) is ModalBottomSheetRoute ? const EdgeInsets.fromLTRB(12, 0, 12, 20) : const EdgeInsets.only(bottom: 10);

class _LiftRoute<T> extends PopupRoute<T> {
  _LiftRoute({required this.image, required this.rect, required this.builder, required this.still, this.framed = false, this.title, this.peek, this.scope});
  final ui.Image image;
  final Rect rect;
  final WidgetBuilder builder;
  final String? title;
  final Widget? peek;
  final AppScope? scope;
  final bool still, framed;

  @override
  Color? get barrierColor => null;
  @override
  bool get barrierDismissible => true;
  @override
  String? get barrierLabel => tr('Закрити');
  @override
  Duration get transitionDuration => still ? Duration.zero : MotionDurations.hero;
  @override
  Duration get reverseTransitionDuration => still ? Duration.zero : MotionDurations.exit;

  @override
  void dispose() {
    image.dispose();
    super.dispose();
  }

  @override
  Widget buildPage(BuildContext context, Animation<double> animation, Animation<double> secondary) {
    final t = CurvedAnimation(parent: animation, curve: MotionCurves.emphasizedDecelerate, reverseCurve: Curves.easeInCubic);
    final light = palette.isLight;
    Widget body = Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (peek case final peek?) ...[
          Flexible(child: scope == null ? peek : AppScope(session: scope!.session, player: scope!.player, child: peek)),
          const SizedBox(height: 10),
        ],
        Flexible(flex: 3, child: builder(context)),
      ]),
    );
    body = Material(type: MaterialType.transparency, child: body);
    return Semantics(
      scopesRoute: true,
      namesRoute: true,
      explicitChildNodes: true,
      label: title ?? tr('Дії'),
      child: Stack(fit: StackFit.expand, children: [
        // Розмиваємо лише тло. Шар прозорості поверх скла ставити не можна: він відрізає його від фону.
        IgnorePointer(
          child: AnimatedBuilder(
            animation: t,
            builder: (_, _) => FlatFrostedGlass.canBlur(context)
                ? BackdropFilter(
                    filter: ui.ImageFilter.blur(sigmaX: 14 * t.value + .01, sigmaY: 14 * t.value + .01, tileMode: ui.TileMode.clamp),
                    child: ColoredBox(color: (light ? Colors.white : Colors.black).withValues(alpha: (light ? .22 : .34) * t.value)),
                  )
                : ColoredBox(color: (light ? Colors.white : Colors.black).withValues(alpha: .86 * t.value)),
          ),
        ),
        CustomMultiChildLayout(
          delegate: _LiftLayout(rect: rect, safe: MediaQuery.viewPaddingOf(context), move: t),
          children: [
            LayoutId(
              id: _Part.card,
              child: ExcludeSemantics(
                child: IgnorePointer(
                  child: framed
                      ? RawImage(image: image, fit: BoxFit.contain, filterQuality: FilterQuality.medium)
                      : FlatFrostedGlass(
                          radius: math.min(20, rect.height / 2),
                          child: RawImage(image: image, fit: BoxFit.contain, filterQuality: FilterQuality.medium),
                        ),
                ),
              ),
            ),
            LayoutId(id: _Part.body, child: ScaleTransition(scale: t, alignment: Alignment.topCenter, child: body)),
          ],
        ),
      ]),
    );
  }
}

enum _Part { card, body }

/// Картка — там, де була; якщо меню під нею не вміщується, піднімається рівно на потрібне.
class _LiftLayout extends MultiChildLayoutDelegate {
  _LiftLayout({required this.rect, required this.safe, required this.move}) : super(relayout: move);
  final Rect rect;
  final EdgeInsets safe;
  final Animation<double> move;

  static const _edge = 10.0;

  @override
  void performLayout(Size size) {
    final top = safe.top + _edge, bottom = size.height - safe.bottom - _edge;
    final room = bottom - top;
    // Висока картка зменшується, щоб меню лишилося придатним до дотику.
    final scale = math.min(1.0, room * .42 / rect.height);
    final card = layoutChild(_Part.card, BoxConstraints.tight(rect.size * scale));
    final width = math.min(size.width - _edge * 2, 340.0);
    final body = layoutChild(_Part.body, BoxConstraints(minWidth: width, maxWidth: width, maxHeight: math.max(0, room - card.height)));
    final at = math.max(top, math.min(math.max(rect.top, top), bottom - card.height - body.height));
    final x = (rect.center.dx - card.width / 2).clamp(math.min(_edge, rect.left), math.max(_edge, size.width - card.width)).toDouble();
    positionChild(_Part.card, Offset.lerp(rect.topLeft, Offset(x, at), move.value)!);
    // Меню тримається того краю, ближче до якого картка.
    final centered = rect.width > size.width * .6 ? rect.left : rect.center.dx - width / 2;
    positionChild(_Part.body, Offset(centered.clamp(_edge, math.max(_edge, size.width - width - _edge)).toDouble(), at + card.height));
  }

  @override
  bool shouldRelayout(_LiftLayout old) => old.rect != rect || old.safe != safe;
}
