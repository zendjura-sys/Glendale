import 'flat_glass.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../theme.dart';
import '../i18n.dart';
import 'big_text.dart';
import 'fields.dart';
import 'bits.dart';

// ───────────────────────── Тло й логотип ─────────────────────────

/// Безперервне тло під усіма маршрутами.
class Stage extends StatelessWidget {
  const Stage({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) => AmbientBackdrop(child: child);
}

/// Знак GameCon — неонова «G» (той самий, що на значку застосунку й на сайті).
class LogoMark extends StatelessWidget {
  const LogoMark({this.size = 40, super.key});
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.3),
      ),
      child: Image.asset('assets/brand/logo-mark.png', width: size, height: size, filterQuality: FilterQuality.medium),
    );
  }
}

class Wordmark extends StatelessWidget {
  const Wordmark({this.size = 22, super.key});
  final double size;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        LogoMark(size: size * 1.6),
        SizedBox(width: size * 0.45),
        Text('Game', style: display(size)),
        GradientText('Con', style: display(size)),
      ],
    );
  }
}

class GradientText extends StatelessWidget {
  GradientText(this.value, {required this.style, Gradient? gradient, super.key}) : gradient = gradient ?? brand;
  final String value;
  final TextStyle style;
  final Gradient gradient;

  @override
  Widget build(BuildContext context) {
    return ShaderMask(
      blendMode: BlendMode.srcIn,
      shaderCallback: (bounds) => gradient.createShader(Offset.zero & bounds.size),
      child: Text(value, style: style.copyWith(color: Colors.white)),
    );
  }
}

// ───────────────────────── Поверхні ─────────────────────────

/// Картка — матове скло iOS: справжнє розмиття фону з насиченням, матова тонировка, грань,
/// спільна плоска матова поверхня.
class Glass extends StatelessWidget {
  const Glass({required this.child, this.padding = const EdgeInsets.all(11), this.radius = AppRadii.card, this.onTap, this.onLongPress, this.gradient, this.border, this.overlay, super.key});
  final Widget child;
  /// Шар поверх картки на весь її розмір (напр. жива рамка GameCon+).
  final Widget? overlay;
  final EdgeInsets padding;
  final double radius;
  final VoidCallback? onTap, onLongPress;
  final Gradient? gradient;
  final Color? border;

  @override
  Widget build(BuildContext context) {
    final glass = ArcticGlassContainer(onLongPress: onLongPress, width: double.infinity, padding: padding, radius: radius, fill: gradient, borderColor: border, onTap: onTap, child: child);
    return overlay == null ? glass : Stack(children: [glass, Positioned.fill(child: overlay!)]);
  }
}

/// Скло нерухомих панелей (вкладки розділу, міні-плеєр): поверхня доку з розмиттям Medium.
class MatteGlass extends StatelessWidget {
  const MatteGlass({required this.child, this.borderRadius = ArcticDock.radius, this.padding, this.width, this.height, super.key});
  final Widget child;
  final double borderRadius;
  final EdgeInsetsGeometry? padding;
  final double? width;
  final double? height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: width,
      child: ArcticDockSurface(
        height: height,
        radius: borderRadius,
        child: padding == null ? child : Padding(padding: padding!, child: child),
      ),
    );
  }
}

/// «Без руху» для [AnimatedSize]: нульова тривалість міняє його розмір просто під час розкладки, і Flutter падає.
const sizeStill = Duration(milliseconds: 1);

/// Заголовок усередині картки (One UI — звичайний регістр): іконка, назва й дія праворуч.
class CardTitle extends StatelessWidget {
  const CardTitle(this.title, {this.icon, this.trailing, this.onTrailing, this.caps = false, super.key});
  final String title;
  final IconData? icon;
  final String? trailing;
  final VoidCallback? onTrailing;
  final bool caps;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 12),
      child: Row(
        children: [
          if (icon != null) ...[Icon(icon, size: 16, color: accent), SizedBox(width: 8)],
          Expanded(
            child: Text(
              caps ? title.toUpperCase() : title,
              style: caps ? body(12.5, weight: FontWeight.w700).copyWith(letterSpacing: 1.1) : display(16),
            ),
          ),
          if (trailing != null)
            GestureDetector(onTap: onTrailing, child: Text(trailing!, style: body(12, color: muted))),
        ],
      ),
    );
  }
}

/// Великий заголовок сторінки («Повідомлення», «Налаштування»).
class PageTitle extends StatelessWidget {
  const PageTitle(this.title, {this.subtitle, this.trailing, this.back = false, this.fallback = '/feed', super.key});
  final String title;
  final String? subtitle;
  final Widget? trailing;

  /// Кругла скляна кнопка «назад» ліворуч (макет застосунку); без історії — на [fallback].
  final bool back;
  final String fallback;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 14),
      child: Row(
        crossAxisAlignment: back ? CrossAxisAlignment.center : CrossAxisAlignment.start,
        children: [
          if (back) ...[
            RoundIcon(icon: LucideIcons.arrowLeft, size: 46, tooltip: tr('Назад'), onTap: () => context.canPop() ? context.pop() : context.go(fallback)),
            SizedBox(width: 14),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Великий шрифт: дія стає поруч, лише коли їй лишилося місце, інакше — під заголовком.
                if (trailing != null && bigText(context))
                  Wrap(spacing: 10, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [WholeWords(title, style: display(back ? 26 : 24)), trailing!])
                else
                  WholeWords(title, style: display(back ? 26 : 24)),
                if (subtitle != null) Padding(padding: EdgeInsets.only(top: back ? 3 : 6), child: Text(subtitle!, style: body(13.5, color: muted).copyWith(height: 1.35))),
              ],
            ),
          ),
          if (!bigText(context)) ?trailing,
        ],
      ),
    );
  }
}

/// Героїчна картка розділу: бейдж, заголовок з градієнтним словом, опис, дія.
class HeroCard extends StatelessWidget {
  HeroCard({required this.title, this.accent, this.after, this.badge, this.badgeIcon, this.text, this.children = const [], this.tint = indigo, Gradient? accentGradient, super.key}) : accentGradient = accentGradient ?? brand;
  final String title;
  final String? accent;
  final String? after;
  final String? badge;
  final IconData? badgeIcon;
  final String? text;
  final List<Widget> children;
  final Color tint;
  final Gradient accentGradient;

  @override
  Widget build(BuildContext context) {
    // Hero — оптичне ахроматичне скло (Tier 2) без кольорового тинту, обводки й тіні.
    return Glass(
      padding: EdgeInsets.fromLTRB(18, 18, 18, 18),
      radius: 28,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (badge != null) ...[
            Pill(label: badge!, icon: badgeIcon, color: tint == gold ? gold : Color(0xFFC7CCF0)),
            SizedBox(height: 12),
          ],
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text('$title${accent == null ? '' : ' '}', style: display(26)),
              if (accent != null) GradientText(accent!, style: display(26), gradient: accentGradient),
              if (after != null) Text(' $after', style: display(26)),
            ],
          ),
          if (text != null) Padding(padding: EdgeInsets.only(top: 10), child: Text(text!, style: body(14, color: soft.withValues(alpha: 0.8)).copyWith(height: 1.45))),
          if (children.isNotEmpty) SizedBox(height: 16),
          ...children,
        ],
      ),
    );
  }
}
