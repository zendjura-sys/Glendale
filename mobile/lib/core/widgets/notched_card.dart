import 'package:material_ui/material_ui.dart';

import '../../ui/flat_glass.dart';

/// Спільна картка. Мітка займає місце в заголовку без зміщення під час малювання.
class NotchedCard extends StatelessWidget {
  const NotchedCard({
    this.child,
    this.title,
    this.badge,
    this.actions = const [],
    this.padding = const EdgeInsets.all(14),
    this.radius = 24,
    this.gap = 6,
    this.headerGap = 10,
    this.onTap,
    this.color,
    this.minHeight = 50,
    super.key,
  });

  /// Вміст під заголовком (необов’язково: увесь вміст може бути першим рядком — [title]).
  final Widget? child;

  /// Ліва частина першого рядка: аватар + автор чи значок + назва. Без неї мітка стоїть сама.
  final Widget? title;

  /// Мітка в заголовку (див. [NotchBadge]). Без мітки — звичайна картка без вирізу.
  final Widget? badge;

  /// Дії в рядку заголовка між назвою й міткою (кнопка «Усі», меню «…»).
  final List<Widget> actions;
  final EdgeInsets padding;
  final double radius;

  /// Однаковий зазор між міткою і краями вирізу (і до краю картки).
  final double gap;

  /// Відступ між першим рядком і вмістом (0 — вміст сам задає свої відступи).
  final double headerGap;
  final VoidCallback? onTap;

  /// Свій фон (тон «живого» блоку); за замовчуванням — `surfaceContainer`.
  final Color? color;

  /// Мінімальна висота картки з міткою: капсула з відступами зверху й знизу. Без мітки не діє.
  final double minHeight;

  @override
  Widget build(BuildContext context) {
    final hasHeader = title != null || badge != null || actions.isNotEmpty;
    final content = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (hasHeader)
          LayoutBuilder(
            builder: (context, constraints) {
              final stack =
                  constraints.maxWidth < 270 ||
                  MediaQuery.textScalerOf(context).scale(15) >= 21;
              final controls = <Widget>[...actions, ?badge];
              if (stack && controls.isNotEmpty) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    ?title,
                    if (title != null) SizedBox(height: gap),
                    Wrap(
                      alignment: WrapAlignment.end,
                      spacing: gap,
                      runSpacing: gap,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: controls,
                    ),
                  ],
                );
              }
              return Row(
                children: [
                  Expanded(child: title ?? const SizedBox.shrink()),
                  ...actions,
                  if (badge != null) ...[
                    SizedBox(width: gap),
                    ConstrainedBox(
                      constraints: BoxConstraints(
                        maxWidth: constraints.maxWidth * .42,
                      ),
                      child: badge,
                    ),
                  ],
                ],
              );
            },
          ),
        if (hasHeader && child != null) SizedBox(height: headerGap),
        ?child,
      ],
    );
    final card = Container(
      constraints: badge == null ? null : BoxConstraints(minHeight: minHeight),
      padding: padding,
      alignment: child == null ? AlignmentDirectional.centerStart : null,
      child: content,
    );
    return FlatGlass(
      grouped: true,
      radius: radius,
      child: onTap == null ? card : InkWell(onTap: onTap, child: card),
    );
  }
}

/// Заголовок картки: значок акцентного кольору + назва, що обрізається трикрапкою, а не наїжджає на виріз.
class NotchTitle extends StatelessWidget {
  const NotchTitle(this.text, {this.icon, super.key});
  final String text;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 2),
      child: Row(
        children: [
          if (icon != null) ...[
            Icon(icon, size: 16, color: scheme.primary),
            const SizedBox(width: 8),
          ],
          Flexible(
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 15.5,
                fontWeight: FontWeight.w700,
                color: scheme.onSurface,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Дія в рядку заголовка («Усі», «Змінити») — у потоці, а не поверх тексту.
class NotchAction extends StatelessWidget {
  const NotchAction(this.label, {required this.onTap, super.key});
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(8),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 12.5,
          fontWeight: FontWeight.w600,
          color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
        ),
      ),
    ),
  );
}

/// Мітка в заголовку: таблетка з крапкою стану (необов’язково) і коротким текстом.
class NotchBadge extends StatelessWidget {
  const NotchBadge(this.label, {this.dot, this.icon, super.key});
  final String label;
  final Color? dot;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: Colors.white.withValues(
          alpha: scheme.brightness == Brightness.dark ? .12 : .50,
        ),
        borderRadius: BorderRadius.circular(99),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (dot != null) ...[
              DecoratedBox(
                decoration: BoxDecoration(color: dot, shape: BoxShape.circle),
                child: const SizedBox(width: 6, height: 6),
              ),
              const SizedBox(width: 5),
            ],
            if (icon != null) ...[
              Icon(
                icon,
                size: 11,
                color: scheme.onSurface.withValues(alpha: 0.75),
              ),
              const SizedBox(width: 4),
            ],
            Flexible(
              child: Text(
                label,
                overflow: TextOverflow.ellipsis,
                maxLines: 2,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  color: scheme.onSurface.withValues(alpha: 0.75),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Контур картки з вирізом: зовнішні кути [radius], опуклі заокруглення там, де виріз зустрічає край,
/// і увігнуте — у внутрішньому куті вирізу. Один [Path] — і для фону, і для грані, і для хвилі натискання.
Path notchedCardPath(
  Rect r, {
  required Size notch,
  required double radius,
  double notchRadius = 10,
}) {
  final R = radius.clamp(0, r.shortestSide / 2).toDouble();
  final p = Path();
  if (notch.isEmpty) {
    return p..addRRect(RRect.fromRectAndRadius(r, Radius.circular(R)));
  }
  final nw = notch.width.clamp(0, r.width - R * 2).toDouble();
  // Глибина вирізу не стискається під висоту картки (її гарантує minHeight); лише лишаємо місце під нижній кут.
  final nh = notch.height
      .clamp(0, (r.height - R).clamp(0, double.infinity))
      .toDouble();
  final k = notchRadius.clamp(0, (nh / 2).clamp(0, nw / 2)).toDouble();
  final nx = r.right - nw; // ліва стінка вирізу
  final ny = r.top + nh; // дно вирізу
  p
    ..moveTo(r.left + R, r.top)
    ..lineTo(nx - k, r.top)
    ..arcToPoint(
      Offset(nx, r.top + k),
      radius: Radius.circular(k),
    ) // опуклий: верхній край → вниз у виріз
    ..lineTo(nx, ny - k)
    ..arcToPoint(
      Offset(nx + k, ny),
      radius: Radius.circular(k),
      clockwise: false,
    ) // увігнутий: дно вирізу
    ..lineTo(r.right - k, ny)
    ..arcToPoint(
      Offset(r.right, ny + k),
      radius: Radius.circular(k),
    ) // опуклий: дно → правий край
    ..lineTo(r.right, r.bottom - R)
    ..arcToPoint(Offset(r.right - R, r.bottom), radius: Radius.circular(R))
    ..lineTo(r.left + R, r.bottom)
    ..arcToPoint(Offset(r.left, r.bottom - R), radius: Radius.circular(R))
    ..lineTo(r.left, r.top + R)
    ..arcToPoint(Offset(r.left + R, r.top), radius: Radius.circular(R))
    ..close();
  return p;
}
