import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';

import '../core/safe_state.dart';
import '../core/theme/motion_tokens.dart';

/// Обкладинка чи аватар, що «переїжджає» з картки на сторінку й назад тим самим шляхом.
///
/// У картці — [SharedArt] з назвою того, що вона відкриває (`u:nick`, `game:slug`, `family:slug`, `album:…`).
/// На сторінці — [ArtLanding]: знаходить картку, якої щойно торкнулися, і бере її картинку як місце посадки ще до
/// відповіді сервера. Відкрили не з картки або рух зменшено — звичайна поява, без жодних умов у коді сторінок.
class SharedArt extends StatefulWidget {
  const SharedArt({required this.tag, required this.child, super.key});
  final String? tag;
  final Widget child;

  static String album(String artist, String title) => 'album:$artist|$title'.toLowerCase();

  @override
  State<SharedArt> createState() => _SharedArtState();
}

class _SharedArtState extends SafeState<SharedArt> {
  /// Спільна мітка з місцем посадки. Поки нікуди не летить — сама картка, тож однакові аватари у стрічці
  /// не вважаються одним елементом.
  late Object token = this;

  static final _all = <_SharedArtState>{};
  static List<_SharedArtState> _touched = const [];

  static void _onPointer(PointerEvent event) {
    if (event is! PointerDownEvent) return;
    final near = <(double, _SharedArtState)>[];
    for (final art in _all) {
      final box = art.context.findRenderObject();
      if (box is! RenderBox || !box.attached || !box.hasSize || ModalRoute.of(art.context)?.isCurrent == false) continue;
      final at = box.localToGlobal(box.size.center(Offset.zero));
      near.add(((at - event.position).distanceSquared, art));
    }
    near.sort((a, b) => a.$1.compareTo(b.$1));
    _touched = [for (final (_, art) in near) art];
  }

  @override
  void initState() {
    super.initState();
    if (_all.isEmpty) GestureBinding.instance.pointerRouter.addGlobalRoute(_onPointer);
    _all.add(this);
  }

  @override
  void dispose() {
    _all.remove(this);
    if (_all.isEmpty) GestureBinding.instance.pointerRouter.removeGlobalRoute(_onPointer);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.tag == null ? widget.child : _ArtHero(owner: () => token, child: widget.child);
}

/// Мітку читає сам політ уже після відкриття сторінки, тож вона змінна й перебудови картки не потребує.
// ignore: must_be_immutable
class _ArtHero extends Hero {
  _ArtHero({required this.owner, required super.child, super.key}) : super(tag: owner(), createRectTween: _straight, flightShuttleBuilder: _shuttle);
  final Object Function() owner;

  @override
  Object get tag => owner();

  static Tween<Rect?> _straight(Rect? a, Rect? b) => RectTween(begin: a, end: b);

  /// Картинка картки плавно змінюється картинкою сторінки: вони можуть бути різного розміру й форми.
  static Widget _shuttle(BuildContext flight, Animation<double> animation, HeroFlightDirection direction, BuildContext from, BuildContext to) {
    final push = direction == HeroFlightDirection.push;
    final card = (push ? from : to).widget as Hero, page = (push ? to : from).widget as Hero;
    return IgnorePointer(
      child: Stack(fit: StackFit.expand, children: [
        _Fill(child: card.child),
        FadeTransition(opacity: CurvedAnimation(parent: animation, curve: const Interval(.45, 1)), child: _Fill(child: page.child)),
      ]),
    );
  }
}

/// Дитина у власному розмірі, розтягнута на місце польоту.
class _Fill extends StatelessWidget {
  const _Fill({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (_, box) => FittedBox(
          fit: BoxFit.cover,
          clipBehavior: Clip.hardEdge,
          child: ConstrainedBox(constraints: BoxConstraints(maxWidth: box.maxWidth, maxHeight: box.maxHeight), child: child),
        ),
      );
}

/// Місце посадки на сторінці. [builder] отримує `art`: загорнути в нього картинку сторінки, а поки даних немає —
/// `art(null)` (картинка картки). `null` замість `art` — летіти нізвідки: показуємо звичайний скелет.
class ArtLanding extends StatefulWidget {
  const ArtLanding({required this.tag, required this.builder, super.key});
  final String tag;
  final Widget Function(BuildContext context, Widget Function(Widget? child)? art) builder;

  /// Місце посадки в глибині сторінки: загортає [child], якщо сторінку відкрито з картки.
  static Widget place(BuildContext context, Widget child) {
    final state = context.findAncestorStateOfType<_ArtLandingState>();
    return state?._card == null ? child : state!._art(child);
  }

  @override
  State<ArtLanding> createState() => _ArtLandingState();
}

class _ArtLandingState extends SafeState<ArtLanding> {
  final _key = GlobalKey();
  final _token = Object();
  Widget? _card;
  bool _looked = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_looked) return;
    _looked = true;
    if (context.reduceMotion) return;
    final navigator = Navigator.maybeOf(context);
    final source = _SharedArtState._touched.where((art) => art.mounted && art.widget.tag == widget.tag && Navigator.maybeOf(art.context) == navigator).firstOrNull;
    _SharedArtState._touched = const [];
    if (source == null) return;
    source.token = _token;
    _card = source.widget.child;
  }

  Widget _art(Widget? child) => _ArtHero(key: _key, owner: () => _token, child: child ?? _Fill(child: _card!));

  @override
  Widget build(BuildContext context) => widget.builder(context, _card == null ? null : _art);
}
