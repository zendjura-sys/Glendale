import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

import 'core/safe_state.dart';
import 'core/theme/motion_tokens.dart';

/// Вкладки доку, що зберігають стан (Фаза 2 спеки руху: «миттєве перемикання»).
///
/// Вкладки доку людина обирає сама (`session.navTabs`), тому замість перебудови всіх маршрутів
/// на `StatefulShellRoute` оболонка тримає вже відкриті кореневі екрани закріплених вкладок живими:
/// повернення на вкладку — без завантаження, з тією ж прокруткою й введеним текстом. Неактивні
/// вкладки не малюються й зупиняють тикери (`TickerMode(enabled: false)`).
///
/// Маршрут кореня вкладки віддає [TabSlot]: якщо оболонка тримає цей екран — порожнє місце
/// (екран уже під навігатором), інакше — звичайний екран. Адреси з параметрами (`?q=`, `?tab=`)
/// завжди будуються наново — їх відкриває посилання з конкретним станом.
class KeptTabs extends StatefulWidget {
  const KeptTabs({required this.location, required this.tabs, required this.screens, required this.child, super.key});

  /// Поточна адреса (шлях + параметри).
  final Uri location;

  /// Закріплені в доку шляхи (`session.navTabs`).
  final List<String> tabs;

  /// Корені, які можна тримати живими: шлях → екран.
  final Map<String, Widget Function()> screens;

  /// Навігатор оболонки.
  final Widget child;

  @override
  State<KeptTabs> createState() => _KeptTabsState();
}

class _KeptTabsState extends SafeState<KeptTabs> {
  final _built = <String, Widget>{};
  String? _last;

  Set<String> get _held => {for (final t in widget.tabs) if (widget.screens.containsKey(t)) t};

  String? get _current {
    final l = widget.location;
    return l.query.isEmpty && _held.contains(l.path) ? l.path : null;
  }

  @override
  Widget build(BuildContext context) {
    final held = _held;
    _built.removeWhere((path, _) => !held.contains(path));
    final current = _current;
    if (current != null) {
      _built.putIfAbsent(current, () => widget.screens[current]!());
      _last = current;
    }
    if (_last != null && !_built.containsKey(_last)) _last = null;
    final entries = _built.entries.toList();
    final index = _last == null ? 0 : entries.indexWhere((e) => e.key == _last);
    final onTab = current != null;
    return _TabsScope(
      held: held,
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (entries.isNotEmpty)
            // Поза вкладкою (відкрито пост, профіль…) живі екрани ховаються: сторінки прозорі,
            // і вкладка не повинна просвічувати крізь інший екран. Лише прозорість, без руху blur.
            IgnorePointer(
              ignoring: !onTab,
              child: AnimatedOpacity(
                opacity: onTab ? 1 : 0,
                duration: context.motion(onTab ? MotionDurations.crossfade : MotionDurations.micro),
                curve: MotionCurves.easeOutCubic,
                child: IndexedStack(
                  index: index < 0 ? 0 : index,
                  sizing: StackFit.expand,
                  children: [
                    for (final e in entries)
                      TickerMode(
                        enabled: onTab && e.key == current,
                        child: KeyedSubtree(key: ValueKey('tab:${e.key}'), child: e.value),
                      ),
                  ],
                ),
              ),
            ),
          // На корені вкладки сторінка навігатора порожня (TabSlot), але сам навігатор перехоплював би
          // дотики й фокус дикторів — віддаємо їх живому екрану під ним.
          IgnorePointer(ignoring: onTab, child: ExcludeSemantics(excluding: onTab, child: widget.child)),
        ],
      ),
    );
  }
}

class _TabsScope extends InheritedWidget {
  const _TabsScope({required this.held, required super.child});
  final Set<String> held;

  @override
  bool updateShouldNotify(_TabsScope old) => old.held.length != held.length || !old.held.containsAll(held);
}

/// Корінь вкладки в маршрутах: порожнє місце, коли екран тримає [KeptTabs], інакше — сам екран.
class TabSlot extends StatelessWidget {
  const TabSlot({required this.path, required this.screen, super.key});
  final String path;
  final Widget Function() screen;

  /// Для маршруту: з параметрами в адресі — завжди звичайний екран.
  static Widget route(GoRouterState state, String path, Widget Function() screen) => state.uri.query.isEmpty ? TabSlot(path: path, screen: screen) : screen();

  @override
  Widget build(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<_TabsScope>();
    if (scope != null && scope.held.contains(path)) return const SizedBox.expand();
    return screen();
  }
}
