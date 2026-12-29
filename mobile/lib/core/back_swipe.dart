import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import 'safe_state.dart';

/// Жест «назад» Android 14+: поки палець веде від краю, поруч уже видно попередній екран.
///
/// Сторінки прозорі (спільне тло під ними), тому екрани не накладаються, а їдуть поруч, як сторінки альбому:
/// поточний — за пальцем, попередній — слідом. Екран із незбереженим текстом (`PopScope`) жест не веде:
/// там, як і раніше, спершу запитуємо. На старих Android подій жесту немає — усе працює як було.
class BackSwipe extends ChangeNotifier {
  BackSwipe._();
  static final instance = BackSwipe._();

  PageRoute<dynamic>? _route;
  double _edge = 1;
  double _held = 0;
  double _shift = 0;
  bool _going = false;

  /// Палець ще на екрані: крайні положення — не кінець жесту.
  bool _dragging = false;

  bool get active => _route != null;

  /// Навігатор, у якому гортають: екрани інших навігаторів не рухаються.
  NavigatorState? get navigator => _route?.navigator ?? _navigator;
  NavigatorState? _navigator;

  /// Зсув екрана в частках ширини; null — екран у жесті участі не бере.
  double? offsetOf(Route<dynamic> route) {
    if (!active) return null;
    if (identical(route, _route)) return _edge * _shift;
    return identical(route.navigator, navigator) ? offsetBelow : null;
  }

  /// Те саме для екрана, що під поточним.
  double get offsetBelow => -_edge * (1 - _shift);

  void _begin(PageRoute<dynamic> route, SwipeEdge edge) {
    _end();
    _route = route;
    _navigator = route.navigator;
    _edge = edge == SwipeEdge.left ? 1 : -1;
    _held = 0;
    _shift = 0;
    _going = false;
    _dragging = true;
    route.animation?.addListener(_tick);
    route.animation?.addStatusListener(_status);
    notifyListeners();
  }

  /// Відпустили — «назад» спрацювало: рушій починає анімацію з початку, а екран має їхати з місця, де був палець.
  void _commit() {
    _held = _shift;
    _going = true;
  }

  void _tick() {
    final value = 1 - (_route?.animation?.value ?? 1);
    _shift = _held + (1 - _held) * value;
    notifyListeners();
  }

  void _status(AnimationStatus status) {
    if (_dragging) return;
    // Спрацював «назад» — «completed» тут лише старт анімації рушія, а не її кінець.
    if (status == (_going ? AnimationStatus.dismissed : AnimationStatus.completed)) _end();
  }

  /// Палець відпустили: якщо доїжджати вже нікуди, жест скінчився одразу.
  void _release() {
    _dragging = false;
    if (_route?.animation?.isAnimating != true) _end();
  }

  void _end() {
    final route = _route;
    if (route == null) return;
    route.animation?.removeListener(_tick);
    route.animation?.removeStatusListener(_status);
    _route = null;
    _navigator = null;
    notifyListeners();
  }
}

/// Слухає системний жест для свого маршруту.
class BackSwipeDetector extends StatefulWidget {
  const BackSwipeDetector({required this.route, required this.child, super.key});
  final PageRoute<dynamic> route;
  final Widget child;

  @override
  State<BackSwipeDetector> createState() => _BackSwipeDetectorState();
}

class _BackSwipeDetectorState extends SafeState<BackSwipeDetector> with WidgetsBindingObserver {
  PageRoute<dynamic> get route => widget.route;

  /// Поверх оболонки може лежати діалог чи повноекранний маршрут кореневого навігатора — тоді жест не наш.
  bool get _enabled {
    final host = route.navigator?.context;
    if (host == null || !route.isCurrent || !route.popGestureEnabled) return false;
    return ModalRoute.of(host)?.isCurrent ?? true;
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (identical(BackSwipe.instance._route, route)) {
      WidgetsBinding.instance.addPostFrameCallback((_) => identical(BackSwipe.instance._route, route) ? BackSwipe.instance._end() : null);
    }
    super.dispose();
  }

  @override
  bool handleStartBackGesture(PredictiveBackEvent backEvent) {
    if (backEvent.isButtonEvent || !_enabled) return false;
    BackSwipe.instance._begin(route, backEvent.swipeEdge);
    route.handleStartBackGesture(progress: 1 - backEvent.progress);
    return true;
  }

  @override
  void handleUpdateBackGestureProgress(PredictiveBackEvent backEvent) =>
      route.handleUpdateBackGestureProgress(progress: 1 - backEvent.progress);

  @override
  void handleCancelBackGesture() {
    route.handleCancelBackGesture();
    BackSwipe.instance._release();
  }

  @override
  void handleCommitBackGesture() {
    BackSwipe.instance._commit();
    route.handleCommitBackGesture();
    BackSwipe.instance._release();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
