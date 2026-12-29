import '../core/safe_state.dart';
import 'flat_glass.dart';
import 'package:material_ui/material_ui.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../core/theme/motion_tokens.dart';
import '../theme.dart';
import '../i18n.dart';

// ───────────────────────── Перемикачі ─────────────────────────

class SegmentOption {
  SegmentOption(this.id, this.label, {this.icon, this.leading, this.count});
  final String id;
  final String label;
  final IconData? icon;

  /// Замість значка: аватар групи тощо.
  final Widget? leading;
  final Object? count;
}

/// Сегментований перемикач у скляній рамці («Друзі | Рекомендації», «Профіль | Безпека»).
class Segmented extends StatelessWidget {
  const Segmented({required this.options, required this.selected, required this.onSelect, this.scroll = false, this.compact = false, super.key});
  final List<SegmentOption> options;
  final String selected;
  final ValueChanged<String> onSelect;
  final bool scroll;
  final bool compact;

  static const _motion = Duration(milliseconds: 260);
  static BoxDecoration get _pill => BoxDecoration(color: activeGlass, borderRadius: BorderRadius.circular(999));

  @override
  Widget build(BuildContext context) {
    Widget content(SegmentOption option, bool on) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (option.leading != null) ...[option.leading!, const SizedBox(width: 8)],
          if (option.icon != null) ...[
            AnimatedLucideIcon(
              active: on,
              child: TweenAnimationBuilder<Color?>(
                tween: ColorTween(end: on ? accent : ink),
                duration: _motion,
                builder: (_, color, _) => Icon(option.icon, size: 16, color: color),
              ),
            ),
            SizedBox(width: 7),
          ],
          AnimatedDefaultTextStyle(
            duration: _motion,
            style: body(12, color: ink, weight: on ? FontWeight.w700 : FontWeight.w600).copyWith(
              height: 1.2,
              // Вибрана пігулка світла: м’яка тінь тримає білі літери, коли під склом ще й сонце з фото.
              shadows: on && !palette.isLight ? const [Shadow(color: Color(0x8C000000), blurRadius: 5)] : null,
            ),
            child: Text(option.label, maxLines: 1, softWrap: false),
          ),
          if (option.count != null) ...[
            SizedBox(width: 5),
            Container(
              padding: EdgeInsets.symmetric(horizontal: 6, vertical: 1),
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(5)),
              child: Text('${option.count}', maxLines: 1, softWrap: false, style: body(11, color: ink, weight: FontWeight.w600)),
            ),
          ],
        ],
      );
    }

    if (scroll) {
      return GlassSurface(
        radius: 999,
        padding: const EdgeInsets.all(4),
        child: EdgeFade(
          child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: _FlowRow(
            index: options.indexWhere((o) => o.id == selected),
            pill: _pill,
            duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : _motion,
            children: [
              for (final option in options)
                TapLabel(null, selected: option.id == selected, child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () {
                    if (option.id != selected) Haptics.select();
                    onSelect(option.id);
                  },
                  child: Padding(
                    // Компактні пігулки: фільтри вміщуються без обрізань на півслові.
                    padding: EdgeInsets.symmetric(horizontal: compact ? 7 : 12, vertical: 8),
                    child: content(option, option.id == selected),
                  ),
                )),
            ],
          ),
          ),
        ),
      );
    }

    final index = options.indexWhere((o) => o.id == selected);
    return GlassSurface(
      radius: 999,
      padding: const EdgeInsets.all(4),
      child: LayoutBuilder(builder: (context, constraints) {
        final width = constraints.maxWidth / options.length;
        return Stack(children: [
          if (index >= 0)
            AnimatedPositioned(
              duration: _motion,
              curve: Curves.easeOutCubic,
              left: width * index,
              top: 0,
              bottom: 0,
              width: width,
              child: DecoratedBox(decoration: _pill),
            ),
          Row(children: [
            for (final option in options)
              Expanded(
                child: TapLabel(null, selected: option.id == selected, child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () {
                    if (option.id != selected) Haptics.select();
                    onSelect(option.id);
                  },
                  child: Padding(
                    padding: EdgeInsets.symmetric(horizontal: 8, vertical: 11),
                    child: Center(child: FittedBox(fit: BoxFit.scaleDown, child: content(option, option.id == selected))),
                  ),
                )),
              ),
          ]),
        ]);
      }),
    );
  }
}

/// Вкладки різної ширини з однією капсулою: вона перетікає до вибраної, а сама вкладка доїжджає в поле зору.
class _FlowRow extends StatefulWidget {
  const _FlowRow({required this.index, required this.pill, required this.duration, required this.children});
  final int index;
  final BoxDecoration pill;
  final Duration duration;
  final List<Widget> children;

  @override
  State<_FlowRow> createState() => _FlowRowState();
}

class _FlowRowState extends SafeState<_FlowRow> {
  final keys = <GlobalKey>[];
  final row = GlobalKey();
  Rect? at;

  void _measure() {
    if (!mounted) return;
    final base = row.currentContext?.findRenderObject();
    final box = widget.index < 0 || widget.index >= keys.length ? null : keys[widget.index].currentContext?.findRenderObject();
    final next = base is RenderBox && box is RenderBox && box.hasSize ? box.localToGlobal(Offset.zero, ancestor: base) & box.size : null;
    if (next != at) setState(() => at = next);
  }

  void _reveal() {
    if (!mounted || widget.index < 0 || widget.index >= keys.length) return;
    final tab = keys[widget.index].currentContext, box = tab?.findRenderObject();
    if (tab != null && box != null) Scrollable.maybeOf(tab)?.position.ensureVisible(box, alignment: 0.5, duration: widget.duration, curve: Curves.easeOutCubic);
  }

  @override
  void initState() {
    super.initState();
    if (widget.index > 0) WidgetsBinding.instance.addPostFrameCallback((_) => _reveal());
  }

  @override
  void didUpdateWidget(_FlowRow old) {
    super.didUpdateWidget(old);
    if (old.index != widget.index) WidgetsBinding.instance.addPostFrameCallback((_) => _reveal());
  }

  @override
  Widget build(BuildContext context) {
    while (keys.length < widget.children.length) {
      keys.add(GlobalKey());
    }
    // Ширина вкладок міняється з мовою, шрифтом і лічильниками — міряємо після кожної розкладки.
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
    final at = this.at;
    return Stack(children: [
      if (at != null)
        AnimatedPositioned(
          duration: widget.duration,
          curve: Curves.easeOutCubic,
          left: at.left,
          width: at.width,
          top: 0,
          bottom: 0,
          child: DecoratedBox(decoration: widget.pill),
        ),
      Row(key: row, children: [
        for (final (i, child) in widget.children.indexed)
          KeyedSubtree(
            key: keys[i],
            // Перший кадр: місце капсули ще не виміряно, тож тло малює сама вкладка.
            child: at == null && i == widget.index ? DecoratedBox(decoration: widget.pill, child: child) : child,
          ),
      ]),
    ]);
  }
}

/// Плавна зміна вмісту вкладки: старий вміст згасає, новий з’являється з легким зсувом (SNAP).
class Swap extends StatelessWidget {
  const Swap({required this.id, required this.child, super.key});
  final Object? id;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.disableAnimationsOf(context);
    return AnimatedSwitcher(
      // Токени руху: поява — standard, зникнення коротше (exit).
      duration: reduce ? Duration.zero : MotionDurations.standard,
      reverseDuration: reduce ? Duration.zero : MotionDurations.exit,
      switchInCurve: MotionCurves.easeOutCubic,
      switchOutCurve: MotionCurves.emphasizedAccelerate,
      layoutBuilder: (current, previous) => Stack(alignment: Alignment.topCenter, children: [...previous, ?current]),
      transitionBuilder: (child, animation) {
        final curved = CurvedAnimation(parent: animation, curve: MotionCurves.easeOutCubic, reverseCurve: MotionCurves.emphasizedAccelerate);
        return FadeTransition(
          opacity: curved,
          child: SlideTransition(
            position: Tween(begin: const Offset(0, 0.018), end: Offset.zero).animate(curved),
            child: child,
          ),
        );
      },
      child: KeyedSubtree(key: ValueKey(id), child: child),
    );
  }
}

/// Рядок пілюль-фільтрів («Усі тематики», «Ігри», «Кіберспорт»).
class ChipRow extends StatelessWidget {
  const ChipRow({required this.options, required this.selected, required this.onSelect, this.compact = false, this.bleed = 0, super.key});
  final bool compact;

  /// На скільки ряд виходить праворуч за свої межі — до краю екрана, щоб капсули гортались, а не обрізались на полях.
  final double bleed;
  final List<(String, String)> options;
  final String selected;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final row = SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      clipBehavior: bleed > 0 ? Clip.none : Clip.hardEdge,
      child: Row(
        children: [
          for (final option in options)
            Padding(
              padding: EdgeInsets.only(right: compact ? 5 : 8),
              child: SelectPill(compact: compact, label: option.$2, selected: selected == option.$1, onTap: () => onSelect(option.$1)),
            ),
        ],
      ),
    );
    return bleed > 0 ? ClipRect(clipper: _BleedClip(bleed), child: row) : row;
  }
}

class _BleedClip extends CustomClipper<Rect> {
  const _BleedClip(this.right);
  final double right;

  @override
  Rect getClip(Size size) => Rect.fromLTRB(0, -8, size.width + right, size.height + 8);

  @override
  bool shouldReclip(_BleedClip old) => old.right != right;
}

class SelectPill extends StatelessWidget {
  const SelectPill({required this.label, required this.selected, required this.onTap, this.icon, this.compact = false, super.key});
  final bool compact;
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    // Кольоровий акцент позначає вибраний розділ.
    final onSelected = ink;
    return Semantics(
      button: true,
      selected: selected,
      child: GestureDetector(
        onTap: () {
          if (!selected) Haptics.select();
          onTap();
        },
        child: GlassSurface(
          radius: 999, active: selected, secondary: true,
          padding: EdgeInsets.symmetric(horizontal: compact ? 9 : 16, vertical: 10),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[Icon(icon, size: 16, color: selected ? onSelected : soft), SizedBox(width: 7)],
              Text(label, style: body(13.5, color: selected ? onSelected : soft, weight: FontWeight.w600)),
            ],
          ),
        ),
      ),
    );
  }
}

class GcSwitch extends StatelessWidget {
  const GcSwitch({required this.value, required this.onChanged, super.key});
  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) => Switch(value: value, onChanged: onChanged);
}

/// Назва для TalkBack у натискання без тексту: фото, значок, хрестик, кружок кольору.
/// Для пігулки з власним текстом назва — null: додаються лише роль кнопки й стан «вибрано».
class TapLabel extends StatelessWidget {
  const TapLabel(this.label, {required this.child, this.selected, super.key});
  final String? label;
  final bool? selected;
  final Widget child;

  @override
  Widget build(BuildContext context) =>
      MergeSemantics(child: Semantics(button: true, label: label, selected: selected, child: child));
}

/// Назва для TalkBack у повзунка, перемикача чи прапорця, підпис якого стоїть окремим текстом поруч.
class ControlLabel extends StatelessWidget {
  const ControlLabel(this.label, {required this.child, super.key});
  final String label;
  final Widget child;

  @override
  Widget build(BuildContext context) => MergeSemantics(child: Semantics(label: label, child: child));
}

/// М'яке затухання країв горизонтальної прокрутки: видно, що далі є ще вкладки.
/// Край, до якого вже докрутили, не затухає.
class EdgeFade extends StatefulWidget {
  const EdgeFade({required this.child, this.size = 28, super.key});
  final Widget child;
  final double size;

  @override
  State<EdgeFade> createState() => _EdgeFadeState();
}

class _EdgeFadeState extends SafeState<EdgeFade> {
  bool start = false;
  bool end = false;

  bool _update(ScrollMetrics m) {
    if (m.axis != Axis.horizontal) return false;
    final s = m.pixels > m.minScrollExtent + 1;
    final e = m.pixels < m.maxScrollExtent - 1;
    if (s != start || e != end) {
      setState(() {
        start = s;
        end = e;
      });
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    return NotificationListener<ScrollMetricsNotification>(
      onNotification: (n) => _update(n.metrics),
      child: NotificationListener<ScrollNotification>(
        onNotification: (n) => _update(n.metrics),
        child: ShaderMask(
          blendMode: BlendMode.dstIn,
          shaderCallback: (rect) {
            final f = (widget.size / rect.width).clamp(0.0, 0.5);
            return LinearGradient(
              colors: [start ? const Color(0x00000000) : const Color(0xFF000000), const Color(0xFF000000), const Color(0xFF000000), end ? const Color(0x00000000) : const Color(0xFF000000)],
              stops: [0, f, 1 - f, 1],
            ).createShader(rect);
          },
          child: widget.child,
        ),
      ),
    );
  }
}

/// Оцінки за критеріями (сюжет, графіка, звук…) — необов'язкові, 0 = «не оцінено», як на сайті.
class CriteriaSliders extends StatelessWidget {
  const CriteriaSliders({required this.labels, required this.values, required this.onChanged, super.key});
  final Map<String, String> labels;
  final Map<String, int> values;
  final void Function(String key, int value) onChanged;

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(tr('За критеріями (необов’язково)'), style: body(12.5, color: muted, weight: FontWeight.w600)),
      for (final e in labels.entries)
        Row(children: [
          SizedBox(width: 92, child: Text(e.value, style: body(13))),
          Expanded(
            child: Slider(
              value: (values[e.key] ?? 0).toDouble(),
              min: 0,
              max: 10,
              divisions: 10,
              label: (values[e.key] ?? 0) == 0 ? '—' : '${values[e.key]}',
              onChanged: (v) => onChanged(e.key, v.round()),
            ),
          ),
          SizedBox(width: 34, child: Text((values[e.key] ?? 0) == 0 ? '—' : '${values[e.key]}', textAlign: TextAlign.end, style: body(13, weight: FontWeight.w600))),
        ]),
    ]);
  }
}

/// Пропорція клітинки сітки з урахуванням системного розміру шрифту: що більший шрифт, то вища клітинка,
/// щоб підписи й кнопки не обрізались (жорстка пропорція ламалась на «Великому» шрифті Android).
double cellAspect(BuildContext context, double aspect) => aspect / MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 1.6);
