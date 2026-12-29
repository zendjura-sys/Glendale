import '../core/safe_state.dart';
import 'flat_glass.dart';
import 'dart:math' as math;
import 'dart:ui' show ImageFilter;
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../state.dart';
import '../theme.dart';
import '../i18n.dart';
import 'big_text.dart';
import 'surfaces.dart';
import 'buttons.dart';
import 'feedback.dart';
import 'format.dart';

/// Маленький бейдж («Адміністратор», «ПК», «RAGE:MP», «Набір відкрито»).
class Pill extends StatelessWidget {
  Pill({required this.label, this.icon, Color? color, this.background, this.border, super.key}) : color = color ?? soft;
  final String label;
  final IconData? icon;
  final Color color;
  final Color? background;
  final Color? border;

  @override
  Widget build(BuildContext context) {
    return FlatGlass(
      secondary: true, radius: 999,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 12, color: color), SizedBox(width: 4)],
          // Довгий підпис (назва серії тощо) трохи зменшується або переноситься, а не обрізається.
          Flexible(child: FitText(label, wrap: false, style: body(11, color: background == null ? ink : color, weight: FontWeight.w700))),
        ],
      ),
    );
  }
}

// ───────────────────────── Порожні стани, статистика ─────────────────────────

/// Порожній стан у картці: іконка в квадраті, заголовок Unbounded, опис, дія.
class EmptyState extends StatelessWidget {
  const EmptyState({required this.icon, required this.title, this.text, this.action, this.onAction, this.actionIcon, this.boxed = true, super.key});
  final IconData icon;
  final String title;
  final String? text;
  final String? action;
  final VoidCallback? onAction;
  final IconData? actionIcon;
  final bool boxed;

  @override
  Widget build(BuildContext context) {
    final content = Column(
      children: [
        Container(
          width: 56,
          height: 56,
          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(18)),
          child: Icon(icon, color: accent, size: 26),
        ),
        SizedBox(height: 16),
        Text(title, textAlign: TextAlign.center, style: display(17)),
        if (text != null) Padding(padding: EdgeInsets.only(top: 8), child: Text(text!, textAlign: TextAlign.center, style: body(13.5, color: muted).copyWith(height: 1.45))),
        if (action != null) ...[
          SizedBox(height: 18),
          PrimaryButton(label: action!, icon: actionIcon, onPressed: onAction, expand: false, compact: true),
        ],
      ],
    );
    if (!boxed) return Padding(padding: EdgeInsets.symmetric(vertical: 22, horizontal: 12), child: content);
    return Glass(padding: EdgeInsets.fromLTRB(20, 32, 20, 28), child: content);
  }
}

/// Тихий порожній стан у панелях («Операцій ще не було»).
class QuietEmpty extends StatelessWidget {
  const QuietEmpty({required this.icon, required this.text, super.key});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 22),
      child: Center(
        child: Column(
          children: [
            Icon(icon, color: faint, size: 30),
            SizedBox(height: 10),
            Text(text, textAlign: TextAlign.center, style: body(13.5, color: muted)),
          ],
        ),
      ),
    );
  }
}

/// Колонка статистики профілю: «2 / друзі».
class StatColumn extends StatelessWidget {
  const StatColumn(this.value, this.label, {this.icon, this.onTap, super.key});
  final IconData? icon;
  final String value;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 6),
          child: Column(
            children: [
              if (icon != null) ...[Icon(icon, size: 18, color: accent), const SizedBox(height: 5)],
              FitText(value, style: display(icon == null ? 20 : 17), textAlign: TextAlign.center),
              SizedBox(height: 4),
              FitText(label, style: body(12, color: muted), textAlign: TextAlign.center),
            ],
          ),
        ),
      ),
    );
  }
}

/// Плитка-метрика («1457 / Гравців онлайн», «ЗАРОБИВ ЗА ТИЖДЕНЬ / 0 ₴»).
class MetricTile extends StatelessWidget {
  MetricTile({required this.label, required this.value, Color? color, this.icon, this.caps = false, this.lines = 1, this.gradient, super.key}) : color = color ?? ink;
  final String label;
  final String value;
  final Color color;
  final IconData? icon;
  final bool caps;

  /// Скільки рядків відвести підпису: у парі плиток числа стоять на одній висоті.
  final int lines;
  final Gradient? gradient;

  // Плитка-показник у стилі прикладів: суцільна поверхня, підпис звичайним регістром,
  // іконка й велике число в тоні показника.
  @override
  Widget build(BuildContext context) {
    final tone = color == ink ? null : color;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(20)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (caps)
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: MediaQuery.textScalerOf(context).scale(13) * 1.3 * lines),
                  child: WholeWords(label, style: body(13, color: muted, weight: FontWeight.w500).copyWith(height: 1.3)),
                ),
              ),
              if (icon != null) Icon(icon, size: 16, color: tone ?? faint),
            ]),
          if (caps) const SizedBox(height: 6),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: gradient == null ? Text(value, maxLines: 1, softWrap: false, style: display(26, color: color)) : GradientText(value, style: display(26), gradient: gradient!),
          ),
          if (!caps) ...[const SizedBox(height: 4), WholeWords(label, style: body(12.5, color: muted).copyWith(height: 1.25))],
        ],
      ),
    );
  }
}

class UnreadBadge extends StatelessWidget {
  const UnreadBadge(this.count, {this.silent = false, super.key});
  final int count;
  final bool silent;

  @override
  Widget build(BuildContext context) {
    final background = Color.alphaBlend(silent ? faint : primary, popover);
    return Container(
      constraints: const BoxConstraints(minWidth: 22, minHeight: 22),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(16)),
      child: Text(count > 99 ? '99+' : '$count', textAlign: TextAlign.center,
          style: body(12, weight: FontWeight.w700, color: badgeForeground(background))),
    );
  }
}

class Gap extends StatelessWidget {
  const Gap(this.size, {super.key});
  final double size;
  @override
  Widget build(BuildContext context) => SizedBox(height: size, width: size);
}

class SectionLabel extends StatelessWidget {
  const SectionLabel(this.label, {this.trailing, this.onTrailing, super.key});
  final String label;
  final String? trailing;
  final VoidCallback? onTrailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(top: 22, bottom: 12, left: 2, right: 2),
      child: Row(
        children: [
          Expanded(child: Text(label, style: display(19))),
          if (trailing != null) GestureDetector(onTap: onTrailing, child: Text(trailing!, style: body(13, color: primary, weight: FontWeight.w600))),
        ],
      ),
    );
  }
}

// ───────────────────────── Подяка ─────────────────────────

/// «Дякую» під гайдом чи коментарем: подяка йде в профіль автора, як кнопка на сайті.
class ThanksButton extends StatefulWidget {
  const ThanksButton({required this.kind, required this.id, required this.thanked, this.count, this.compact = false, this.onChanged, super.key});

  /// `guide` або `comment` — ті самі види, що приймає POST /thanks.
  final String kind;
  final int id;
  final bool thanked;

  /// Лічильник подяк. На коментарях сайт його не показує — тоді лишається null.
  final int? count;
  final bool compact;
  final void Function(bool thanked, int count)? onChanged;

  @override
  State<ThanksButton> createState() => _ThanksButtonState();
}

class _ThanksButtonState extends SafeState<ThanksButton> {
  late bool thanked = widget.thanked;
  late int? count = widget.count;
  bool busy = false;

  @override
  void didUpdateWidget(ThanksButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (busy) return;
    if (oldWidget.id != widget.id || oldWidget.kind != widget.kind) {
      thanked = widget.thanked;
      count = widget.count;
      return;
    }
    if (oldWidget.thanked != widget.thanked) thanked = widget.thanked;
    if (oldWidget.count != widget.count) count = widget.count;
  }

  Future<void> _toggle() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final res = await AppScope.read(context).session.api.post(Api.site('/thanks'), {'kind': widget.kind, 'id': widget.id});
      if (!mounted) return;
      final next = res['thanked'] == true;
      final nextCount = widget.count == null ? null : intOf(res['count'], count ?? 0);
      setState(() {
        thanked = next;
        count = nextCount;
      });
      widget.onChanged?.call(next, nextCount ?? 0);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final size = widget.compact ? 11.5 : 13.0;
    final color = thanked ? green : (widget.compact ? muted : soft);
    return Opacity(
      opacity: busy ? 0.6 : 1,
      child: GestureDetector(
        onTap: busy ? null : _toggle,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(LucideIcons.heartHandshake, size: widget.compact ? 14 : 16, color: thanked ? green : faint),
          const SizedBox(width: 4),
          Text(thanked ? tr('Подякували') : tr('Дякую'), style: body(size, color: color, weight: FontWeight.w600)),
          if (count != null && count! > 0) Text(' · $count', style: body(size, color: muted)),
        ]),
      ),
    );
  }
}

/// Неоновий значок для кнопок-іконок (×, ›, ‹, ✓, ←, →), як на сайті: лише сам значок без
/// кола, лінія світиться акцентом; з’являючись, × довертається, стрілки під’їжджають,
/// ✓ проявляється зі збільшенням. Без анімації, якщо її вимкнено в системі.
class NeonIcon extends StatelessWidget {
  const NeonIcon(this.icon, {this.size, this.color, super.key});
  final IconData icon;
  final double? size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final child = Icon(icon, size: size, color: color);
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final dx = switch (icon) {
      LucideIcons.chevronRight || LucideIcons.arrowRight => -1.0,
      LucideIcons.chevronLeft || LucideIcons.arrowLeft => 1.0,
      _ => 0.0,
    };
    final spin = icon == LucideIcons.x;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 420),
      curve: Curves.easeOutBack,
      builder: (context, t, c) => Opacity(
        opacity: t.clamp(0.0, 1.0),
        child: Transform.translate(
          offset: Offset(dx * 6 * (1 - t), 0),
          child: Transform.rotate(
            angle: spin ? (1 - t) * -math.pi / 2 : 0,
            child: Transform.scale(scale: dx == 0 ? 0.6 + 0.4 * t : 1, child: c),
          ),
        ),
      ),
      child: child,
    );
  }
}

/// Особисте (пошта, номер, тексти листування): у режимі стримера розмите, як `[data-private]` на сайті.
class Private extends StatelessWidget {
  const Private({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AppScope>();
    if (scope == null || !scope.session.streamerMode) return child;
    return ExcludeSemantics(
      child: ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 6, sigmaY: 6), child: child),
    );
  }
}
