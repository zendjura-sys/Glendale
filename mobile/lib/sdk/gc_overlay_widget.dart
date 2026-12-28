import 'package:material_ui/material_ui.dart';

import '../ui/flat_glass.dart';

/// Спільна матова поверхня ігрового оверлею.
class GcGlassOverlaySurface extends StatelessWidget {
  const GcGlassOverlaySurface({required this.child, this.radius = 22, this.padding = const EdgeInsets.all(14), this.blur = true, super.key});

  final Widget child;
  final double radius;
  final EdgeInsetsGeometry padding;

  /// Вимкнути розмиття (слабкі пристрої, CEF без доступу до кадру гри) — тоді щільніша димка.
  final bool blur;

  @override
  Widget build(BuildContext context) => FlatFrostedGlass(
    radius: radius, padding: padding, floating: true, blur: blur, child: child,
  );

}

/// Капсула HUD: компактний рядок поверх гри, поки панель закрита (паті, онлайн, повідомлення).
class GcOverlayHud extends StatelessWidget {
  const GcOverlayHud({required this.items, super.key});

  /// Іконка й підпис для кожного пункту капсули.
  final List<(IconData, String)> items;

  @override
  Widget build(BuildContext context) {
    return GcGlassOverlaySurface(
      radius: 999,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) Container(width: 1, height: 14, margin: const EdgeInsets.symmetric(horizontal: 10), color: Colors.white.withValues(alpha: .14)),
          Icon(items[i].$1, size: 15, color: Colors.white.withValues(alpha: .85)),
          const SizedBox(width: 6),
          Text(items[i].$2, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Colors.white.withValues(alpha: .92))),
        ],
      ]),
    );
  }
}
