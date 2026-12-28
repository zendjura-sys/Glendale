/// Свій вигляд («Зібрати свій»): що ввімкнено, що сховано й що без чого не працює.
/// Та сама логіка, що й на сайті (resources/js/lib/own-view.ts).
class OwnView {
  OwnView({required this.goals, required this.extra, required this.hidden, required List<Map<String, dynamic>> goalList, required this.depends})
    : _brings = {
        for (final g in goalList)
          '${g['id']}': [
            for (final m in (g['modules'] as List? ?? const [])) '$m',
            for (final f in (g['features'] as List? ?? const [])) 'feature:$f',
          ],
      };

  final Set<String> goals;
  final Set<String> extra;

  /// Сховані розділи, «feature:…» і «plugin:…».
  final Set<String> hidden;
  final Map<String, List<String>> depends;
  final Map<String, List<String>> _brings;

  Set<String> get _fromGoals => {for (final id in goals) ...?_brings[id]};

  Set<String> _withDeps(Iterable<String> keys) {
    final out = keys.toList();
    for (var i = 0; i < out.length; i++) {
      for (final dep in depends[out[i]] ?? const <String>[]) {
        if (!out.contains(dep)) out.add(dep);
      }
    }
    return out.toSet();
  }

  /// Усе, що людина побачить (дрібниць тут немає: вони ввімкнені, доки не сховані).
  Set<String> get shown => _withDeps({..._fromGoals, ...extra}.where((k) => !hidden.contains(k)));

  /// Які з показаних розділів не працюють без цього (тоді вимкнути його не можна).
  List<String> neededBy(String key) => [
    for (final other in shown)
      if (other != key && _withDeps([other]).contains(key)) other,
  ];

  void toggle(String key, bool on) {
    final plugin = key.startsWith('plugin:');
    final byGoal = _fromGoals.contains(key);
    hidden.remove(key);
    extra.remove(key);
    if (on && !plugin && !byGoal) extra.add(key);
    if (!on && (plugin || byGoal)) hidden.add(key);
  }

  /// Ціль — швидкий набір: увімкнена показує всі свої розділи, навіть сховані раніше.
  void toggleGoal(String id) {
    if (goals.remove(id)) return;
    goals.add(id);
    hidden.removeAll(_brings[id] ?? const []);
  }
}
