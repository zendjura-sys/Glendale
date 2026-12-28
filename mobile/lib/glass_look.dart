import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'core/theme/glass_theme.dart';
import 'i18n.dart';
import 'theme.dart';
import 'theme_controller.dart';
import 'ui/flat_glass.dart';
import 'ui/glass_button.dart';
import 'widgets.dart';

/// Налаштування → Центр вигляду: вигляд і щільність скла. Мініатюри — справжнє скло, а не малюнки.
class GlassLookPicker extends StatefulWidget {
  const GlassLookPicker({super.key});

  @override
  State<GlassLookPicker> createState() => _GlassLookPickerState();
}

class _GlassLookPickerState extends SafeState<GlassLookPicker> {
  /// Поки палець на повзунку, міняються лише мініатюри: увесь застосунок — коли відпустять.
  int? dragging;

  void _apply({GlassLook? look, int? density}) {
    final now = GlassStyle.current;
    setState(() => dragging = null);
    ThemeController.instance.setGlass(GlassStyle(look: look ?? now.look, density: density ?? now.density));
  }

  String _level(int density) => switch (density) {
    < 35 => tr('Прозоре'),
    < 66 => tr('Збалансоване'),
    < 96 => tr('Щільне'),
    _ => tr('Суцільне, без розмиття'),
  };

  @override
  Widget build(BuildContext context) {
    final style = GlassStyle.current;
    final density = dragging ?? style.density;
    final looks = [
      (GlassLook.volume, tr('Об’ємне'), tr('Світлова грань, відблиск і м’яка тінь')),
      (GlassLook.flat, tr('Пласке'), tr('Лише матове розмиття, без грані й тіні')),
      (GlassLook.panels, tr('Лише панелі'), tr('Картки суцільні, скло мають шапка, меню й нижня панель')),
    ];
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Скло'), style: body(16, weight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(tr('Оберіть, як виглядають блоки й панелі. Діє на цьому пристрої.'), style: body(13, color: muted)),
        const SizedBox(height: 14),
        for (final (i, item) in looks.indexed) ...[
          if (i > 0) const SizedBox(height: 10),
          Semantics(
            inMutuallyExclusiveGroup: true,
            checked: style.look == item.$1,
            button: true,
            label: '${item.$2}. ${item.$3}',
            excludeSemantics: true,
            onTap: () => _apply(look: item.$1),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => _apply(look: item.$1),
              child: Row(children: [
                SizedBox(width: 112, height: 84, child: _Sample(GlassStyle(look: item.$1, density: density))),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(item.$2, style: body(15, weight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    Text(item.$3, style: body(12.5, color: muted).copyWith(height: 1.35)),
                  ]),
                ),
                const SizedBox(width: 8),
                SizedBox(
                  width: 22,
                  height: 22,
                  child: style.look == item.$1
                      ? DecoratedBox(
                          decoration: BoxDecoration(shape: BoxShape.circle, color: primary),
                          child: Icon(LucideIcons.check, size: 13, color: onPrimary),
                        )
                      : null,
                ),
              ]),
            ),
          ),
        ],
        const SizedBox(height: 18),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          spacing: 12,
          children: [
            Text(tr('Щільність скла'), style: body(15, weight: FontWeight.w600)),
            Text(_level(density), style: body(13.5, color: muted, weight: FontWeight.w600)),
          ],
        ),
        ControlLabel(
          tr('Щільність скла'),
          child: Slider(
            max: 100,
            divisions: 20,
            value: density.toDouble(),
            semanticFormatterCallback: (v) => _level(v.round()),
            onChanged: (v) => setState(() => dragging = v.round()),
            onChangeEnd: (v) => _apply(density: v.round()),
          ),
        ),
        Text(tr('Суцільне скло легше для телефона й економить заряд.'), style: body(12.5, color: muted)),
        if (style != const GlassStyle()) ...[
          const SizedBox(height: 12),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: GlassButton(
              label: tr('Повернути звичайне'),
              icon: LucideIcons.rotateCcw,
              onPressed: () => _apply(look: GlassLook.volume, density: 50),
            ),
          ),
        ],
      ]),
    );
  }
}

/// Шматочок застосунку: фон, картка й нижня панель у вибраному вигляді.
class _Sample extends StatelessWidget {
  const _Sample(this.style);
  final GlassStyle style;

  @override
  Widget build(BuildContext context) {
    Widget text(double width) => Container(width: width, height: 5, decoration: BoxDecoration(color: ink.withValues(alpha: .8), borderRadius: BorderRadius.circular(9)));
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: GlassStage(
        child: GlassStyleScope(
          style: style,
          child: Stack(fit: StackFit.expand, children: [
            CustomPaint(painter: _SampleWallpaper(palette.isLight)),
            Positioned(
              left: 10, right: 10, top: 9, height: 40,
              child: FlatFrostedGlass(
                radius: 11,
                padding: const EdgeInsets.symmetric(horizontal: 9),
                child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [text(50), const SizedBox(height: 6), text(32)]),
              ),
            ),
            Positioned(
              left: 18, right: 18, bottom: 8, height: 18,
              child: FlatFrostedGlass(
                radius: 99,
                panel: true,
                child: Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
                  for (var i = 0; i < 4; i++) Container(width: 6, height: 6, decoration: BoxDecoration(shape: BoxShape.circle, color: ink.withValues(alpha: i == 0 ? 1 : .45))),
                ]),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

class _SampleWallpaper extends CustomPainter {
  const _SampleWallpaper(this.light);
  final bool light;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    canvas.drawRect(rect, Paint()..shader = LinearGradient(
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
      colors: light ? const [Color(0xFFB9D3F2), Color(0xFFF2D9C4)] : const [Color(0xFF12305E), Color(0xFF3B1F4D)],
    ).createShader(rect));
    void spot(double x, double y, double r, Color color) => canvas.drawCircle(Offset(size.width * x, size.height * y), size.width * r, Paint()..color = color);
    spot(.86, .22, .17, light ? const Color(0xFFFF9E7A) : const Color(0xFFD9653B));
    spot(.12, .62, .15, light ? const Color(0xFF6FC3A5) : const Color(0xFF1F8A6B));
    spot(.62, .88, .14, light ? const Color(0xFF7FA8F5) : const Color(0xFF3F74E0));
  }

  @override
  bool shouldRepaint(_SampleWallpaper old) => old.light != light;
}
