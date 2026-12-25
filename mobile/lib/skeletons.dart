import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/safe_state.dart';
import 'core/theme/glass_theme.dart';
import 'i18n.dart';
import 'skeleton_plans.dart';
import 'theme.dart';
import 'widgets.dart' show Avatar, EmptyState, HiddenSection, NetImage, siteHeaderInset;

export 'skeleton_plans.dart' show SkeletonLike;

/// Скелетон = будова справжнього екрана. Коли дані прийшли, запам’ятовуємо, де стоять картки, рядки,
/// кнопки й картинки (лише прямокутники, без тексту), і наступного разу малюємо саме їх. Тому скелетон
/// сам змінюється разом із дизайном і з тим, що людина зібрала під себе. Для першого відкриття є
/// запасний вигляд за типом екрана ([SkeletonLike]).
class SkeletonMemory {
  SkeletonMemory._();

  static const _key = 'skeletons.v1';
  static const maxScreens = 40;
  static const maxShapes = 140;

  /// У тестах вимкнено: відкладене зняття лишало б незавершений таймер. Тест скелетонів вмикає сам.
  static bool enabled = !Platform.environment.containsKey('FLUTTER_TEST');

  static SharedPreferences? _prefs;
  static String _version = '';
  static Map<String, String>? _saved;

  /// На старті лише беремо посилання: розбираємо збережене, коли потрібен перший скелетон.
  static void attach(SharedPreferences prefs, String version) {
    _prefs = prefs;
    _version = version;
    _saved = null;
  }

  static Map<String, String> get _all {
    if (_saved case final saved?) return saved;
    final out = <String, String>{};
    try {
      final raw = jsonDecode(_prefs?.getString(_key) ?? 'null');
      // Нова версія могла змінити екрани: старі зліпки не показуємо.
      if (raw is Map && raw['v'] == _version && raw['s'] is Map) {
        (raw['s'] as Map).forEach((k, v) => out['$k'] = '$v');
      }
    } catch (_) {
      // Зіпсований запис: починаємо з порожнього.
    }
    return _saved = out;
  }

  static List<SkeletonShape>? of(String key) {
    final saved = _all[key];
    return saved == null ? null : SkeletonShape.decode(saved);
  }

  /// Запам’ятати екран. Нове ставимо в кінець, щоб першим випадало найстаріше.
  static void put(String key, List<SkeletonShape> shapes) {
    final value = SkeletonShape.encode(shapes);
    final all = _all;
    final same = all.remove(key) == value;
    all[key] = value;
    while (all.length > maxScreens) {
      all.remove(all.keys.first);
    }
    if (!same) unawaited(_prefs?.setString(_key, jsonEncode({'v': _version, 's': all})).catchError((_) => false));
  }

  /// Окремо для телефона й планшета та для кожного збільшення тексту.
  static String keyOf(String id, double width, double scale) => '$id|${width < 600 ? 'm' : 't'}|${(scale * 10).round()}';
}

/// Назва будови для екранів, що відрізняються лише адресою: «/music/artist?name=…» → «/music/artist».
String skeletonPath(String path) => path.split('?').first.replaceAll(RegExp(r'/\d+'), '/*');

/// Основа всіх скелетонів. [id] — під якою назвою пам’ятати будову; без нього лише запасний вигляд.
class Skeleton extends StatefulWidget {
  const Skeleton({this.id, this.like = SkeletonLike.people, this.count, this.screen = false, super.key});
  final String? id;
  final SkeletonLike like;
  final int? count;

  /// Скелетон цілого екрана: запасному вигляду потрібні поля й місце під шапку.
  final bool screen;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends SafeState<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100));
  _Place? _place;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _pulse.stop();
      _pulse.value = 0;
    } else if (!_pulse.isAnimating) {
      _pulse.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    final place = _place;
    // Каскад появи карток триває до 0,8 с: знімаємо, коли екран уже стоїть.
    if (place != null && SkeletonMemory.enabled) Timer(const Duration(milliseconds: 900), place.remember);
    _pulse.dispose();
    super.dispose();
  }

  void _placed(_RenderSkeleton box) {
    final id = widget.id;
    if (id == null || !SkeletonMemory.enabled || !mounted) return;
    try {
      _place = _Place.of(context, box, id);
    } catch (_) {
      _place = null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final glass = GlassThemeExtension.of(context);
    return Semantics(
      container: true,
      label: tr('Завантаження'),
      child: RepaintBoundary(
        child: _SkeletonBox(
          id: widget.id,
          like: widget.like,
          count: widget.count,
          scale: MediaQuery.textScalerOf(context).scale(10) / 10,
          view: MediaQuery.sizeOf(context).height,
          padding: widget.screen ? EdgeInsets.fromLTRB(14, siteHeaderInset(context) + 6, 14, 0) : const EdgeInsets.all(12),
          card: glass.surface,
          slot: glass.nestedFill,
          bit: ink.withValues(alpha: palette.isLight ? .11 : .13),
          pulse: _pulse,
          onPlaced: _placed,
        ),
      ),
    );
  }
}

/// Скелетон на весь екран.
class ScreenSkeleton extends Skeleton {
  const ScreenSkeleton({super.id, super.like = SkeletonLike.listing, super.count, super.key}) : super(screen: true);
}

/// Скелетон на місці блока: у списку без меж висоти або в шторці.
class LoadingSkeleton extends Skeleton {
  const LoadingSkeleton({super.id, super.like, int? rows, super.key}) : super(count: rows);
}

/// Список рядків: люди або (квадратні) пісні.
class ListSkeleton extends Skeleton {
  const ListSkeleton({super.id, int rows = 6, bool square = false, SkeletonLike? like, super.key}) : super(like: like ?? (square ? SkeletonLike.tracks : SkeletonLike.people), count: rows);
}

/// Сітка картинок: постери (2:3) або квадратні кадри.
class GridSkeleton extends Skeleton {
  const GridSkeleton({super.id, super.count, double aspect = 2 / 3, super.key}) : super(like: aspect < 1 ? SkeletonLike.posters : SkeletonLike.shots);
}

/// Стрічка: кілька записів підряд.
class FeedSkeleton extends Skeleton {
  const FeedSkeleton({super.id, super.count = 3, super.key}) : super(like: SkeletonLike.feed);
}

class PostSkeleton extends Skeleton {
  const PostSkeleton({super.id, super.key}) : super(like: SkeletonLike.post);
}

class _SkeletonBox extends LeafRenderObjectWidget {
  const _SkeletonBox({required this.id, required this.like, required this.count, required this.scale, required this.view, required this.padding, required this.card, required this.slot, required this.bit, required this.pulse, required this.onPlaced});
  final String? id;
  final SkeletonLike like;
  final int? count;
  final double scale, view;
  final EdgeInsets padding;
  final Color card, slot, bit;
  final Animation<double> pulse;
  final ValueChanged<_RenderSkeleton> onPlaced;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderSkeleton(this);

  @override
  void updateRenderObject(BuildContext context, _RenderSkeleton renderObject) => renderObject.look = this;
}

/// Міряє й малює форми одним проходом: без дерева віджетів і без переповнень на вузькому екрані.
class _RenderSkeleton extends RenderBox {
  _RenderSkeleton(this._look);

  _SkeletonBox _look;
  _SkeletonBox get look => _look;
  set look(_SkeletonBox next) {
    final old = _look;
    _look = next;
    if (attached && old.pulse != next.pulse) {
      old.pulse.removeListener(markNeedsPaint);
      next.pulse.addListener(markNeedsPaint);
    }
    if (old.id != next.id || old.like != next.like || old.count != next.count || old.scale != next.scale || old.padding != next.padding || old.view != next.view) {
      _planFor = null;
      markNeedsLayout();
    }
    markNeedsPaint();
  }

  List<SkeletonShape> _shapes = const [];
  (double, double)? _planFor;
  Offset _shift = Offset.zero;
  double _content = 0, _span = 0;
  int _paints = 0;

  List<SkeletonShape> get shapes => _shapes;

  @override
  void attach(PipelineOwner owner) {
    super.attach(owner);
    look.pulse.addListener(markNeedsPaint);
  }

  @override
  void detach() {
    look.pulse.removeListener(markNeedsPaint);
    super.detach();
  }

  void _plan(BoxConstraints box) {
    final width = box.hasBoundedWidth ? box.maxWidth : 320.0;
    final height = box.hasBoundedHeight ? box.maxHeight : double.infinity;
    if (_planFor == (width, height)) return;
    _planFor = (width, height);
    final id = look.id;
    List<SkeletonShape>? saved;
    if (id != null) {
      try {
        saved = SkeletonMemory.of(SkeletonMemory.keyOf(id, width, look.scale));
      } catch (_) {}
    }
    if (saved != null) {
      _shift = Offset.zero;
      _span = width;
      _shapes = saved;
    } else {
      // Усередині списку поля вже задав сам список.
      final pad = box.hasBoundedHeight ? look.padding : EdgeInsets.zero;
      _shift = Offset(pad.left, pad.top);
      _span = math.max(0, width - pad.horizontal);
      _shapes = skeletonPlan(look.like, width: _span, scale: look.scale, count: look.count, height: math.min(height, look.view) - pad.vertical);
    }
    _content = _shapes.fold(0.0, (m, s) => math.max(m, s.bottom.toDouble())) + _shift.dy;
  }

  Size _measure(BoxConstraints box) {
    _plan(box);
    return box.constrain(Size(_span + _shift.dx * 2, _content));
  }

  @override
  Size computeDryLayout(BoxConstraints constraints) => _measure(constraints);

  @override
  double computeMinIntrinsicHeight(double width) => _measure(BoxConstraints(maxWidth: width)).height;

  @override
  double computeMaxIntrinsicHeight(double width) => computeMinIntrinsicHeight(width);

  @override
  double computeMinIntrinsicWidth(double height) => 0;

  @override
  double computeMaxIntrinsicWidth(double height) => 320;

  @override
  void performLayout() => size = _measure(constraints);

  @override
  bool hitTestSelf(Offset position) => false;

  @override
  void paint(PaintingContext context, Offset offset) {
    // Раз на чверть секунди звіряємо, де саме стоїмо: блок над скелетоном міг з’явитися й зсунути його.
    if (_paints++ % 15 == 0) look.onPlaced(this);
    void draw(PaintingContext context, Offset offset) {
      final canvas = context.canvas;
      final paint = Paint();
      final soft = look.bit.withValues(alpha: look.bit.a * (1 - .45 * Curves.easeInOut.transform(look.pulse.value)));
      for (final s in _shapes) {
        paint.color = switch (s.kind) { SkeletonShape.card => look.card, SkeletonShape.slot => look.slot, _ => soft };
        final x = s.x * _span / 1000, h = s.h.toDouble();
        var w = s.w * _span / 1000;
        // Аватар лишається круглим і на трохи ширшому екрані.
        if (s.kind == SkeletonShape.content && s.r * 2 >= s.h - 1 && (w - h).abs() < h * .2) w = h;
        canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(x, s.y.toDouble(), w, h).shift(offset + _shift), Radius.circular(s.r.toDouble())), paint);
      }
    }

    if (_content > size.height + .5) {
      context.pushClipRect(needsCompositing, offset, Offset.zero & size, draw);
    } else {
      draw(context, offset);
    }
  }
}

/// Місце скелетона на екрані: хто навколо і де всередині кожного з них стоїть його кут. Коли скелетон
/// зникає, найближчий уцілілий сусід уже тримає справжній вміст на тому самому місці.
class _Place {
  _Place(this.key, this.around, this.corners, this.width, this.view, this.scroll, this.pixels, this.route);

  final String key;
  final List<Element> around;
  final Map<RenderObject, Offset> corners;
  final double width, view;
  final ScrollPosition? scroll;
  final double pixels;
  final ModalRoute<dynamic>? route;

  static _Place of(BuildContext context, _RenderSkeleton box, String id) {
    final around = <Element>[];
    ScrollPosition? scroll;
    context.visitAncestorElements((e) {
      if (e.widget is Navigator || e.widget is Overlay) return false;
      around.add(e);
      if (scroll == null && e is StatefulElement && e.state is ScrollableState) {
        final position = (e.state as ScrollableState).position;
        if (position.axis == Axis.vertical) scroll = position;
      }
      return true;
    });
    final corners = <RenderObject, Offset>{};
    var corner = Offset.zero;
    RenderObject child = box;
    for (var parent = child.parent; parent != null; parent = child.parent) {
      final step = Matrix4.identity();
      parent.applyPaintTransform(child, step);
      corner = MatrixUtils.transformPoint(step, corner);
      corners[parent] = corner;
      child = parent;
    }
    return _Place(SkeletonMemory.keyOf(id, box.size.width, box.look.scale), around, corners, box.size.width, box.look.view, scroll, scroll?.pixels ?? 0, ModalRoute.of(context));
  }

  void remember() {
    try {
      final shapes = capture();
      if (shapes != null && shapes.length >= 4) SkeletonMemory.put(key, shapes);
    } catch (_) {
      // Екран уже закрили чи він саме перебудовується: лишаємо попередній зліпок.
    }
  }

  List<SkeletonShape>? capture() {
    if (route != null && !route!.isCurrent) return null;
    if (scroll != null && scroll!.hasPixels && (scroll!.pixels - pixels).abs() > 2) return null;
    final at = around.indexWhere((e) => e.mounted);
    if (at < 0) return null;
    for (final e in around.skip(at)) {
      if (!e.mounted || e is! RenderObjectElement) continue;
      final corner = corners[e.renderObject];
      if (corner == null) return null;
      return SkeletonCamera(e.renderObject, corner, width, view * 1.1).shoot(around[at]);
    }
    return null;
  }
}

/// Обходить готовий екран і складає з нього форми. Нічого не змінює й не читає вміст тексту далі за його рядки.
class SkeletonCamera {
  SkeletonCamera(this.base, this.corner, this.width, this.height);
  final RenderObject base;
  final Offset corner;
  final double width, height;

  static const _maxNodes = 15000;

  final _out = <SkeletonShape>[];
  int _nodes = 0;
  bool _stop = false;

  /// Видима частина: обрізання предків (згорнутий блок, горизонтальна стрічка) звужує її на час обходу.
  late Rect _view = Rect.fromLTRB(0, 0, width, height);

  /// null — екран не годиться для зліпка: порожній стан, помилка або його прокручено.
  List<SkeletonShape>? shoot(Element root) {
    root.visitChildren((e) => _walk(e, false, null));
    return _stop ? null : _out;
  }

  Rect? _rect(Element e) {
    final box = e.renderObject;
    if (box is! RenderBox || !box.attached || !box.hasSize) return null;
    return MatrixUtils.transformRect(box.getTransformTo(base), Offset.zero & box.size).shift(-corner);
  }

  void _add(int kind, Rect? r, double radius) {
    if (r == null || _out.length >= SkeletonMemory.maxShapes || !r.isFinite) return;
    final seen = r.intersect(_view);
    if (seen.width < 4 || seen.height < 3) return;
    _out.add(SkeletonShape(kind, (seen.left / width * 1000).round(), seen.top.round(), (seen.width / width * 1000).round(), seen.height.round(), math.min(radius, math.min(r.width, r.height) / 2).round()));
  }

  static double _corner(BorderRadiusGeometry? r) => r?.resolve(TextDirection.ltr).topLeft.x ?? 0;

  static double _shape(ShapeBorder? s) => switch (s) {
        RoundedRectangleBorder(:final borderRadius) => _corner(borderRadius),
        StadiumBorder() || CircleBorder() => 999,
        _ => 0,
      };

  static bool _painted(BoxDecoration d) => (d.color != null && d.color!.a > .02) || (d.gradient != null && d.gradient!.colors.every((c) => c.a > .5)) || d.image != null;

  /// true — форма вичерпує цей вузол, усередину йти не треба.
  bool _fill(Element e, double radius, bool inside) {
    final r = _rect(e);
    if (r == null || r.width < 8 || r.height < 8) return false;
    // Тло всього екрана — не картка.
    if (r.width >= width * .98 && r.height >= height * .8) return false;
    // Мала заливка (кнопка, мітка, аватар) — цілий брусок; велика — картка, йдемо всередину.
    final small = r.height <= 60 && r.width < width * .7;
    _add(small ? SkeletonShape.content : (inside ? SkeletonShape.slot : SkeletonShape.card), r, radius);
    return small;
  }

  void _walk(Element e, bool inside, double? clip) {
    if (_stop || _out.length >= SkeletonMemory.maxShapes || ++_nodes > _maxNodes) return;
    final w = e.widget;
    if (w is Navigator || w is Overlay || (w is Offstage && w.offstage) || (w is Visibility && !w.visible) || (w is Opacity && w.opacity < .05)) return;
    // Порожньо майже одразу — на екрані нічого немає; порожній блок унизу повної сторінки не заважає.
    if (((w is EmptyState || w is HiddenSection) && _out.length < 14) || w is ErrorWidget) {
      _stop = true;
      return;
    }
    if (w is Skeleton) {
      // Усередині ще вантажиться частина: беремо її нинішній скелетон.
      final box = e.renderObject;
      final r = _rect(e);
      if (box is! RenderBox || r == null) return;
      _RenderSkeleton? inner;
      void find(RenderObject o) => o is _RenderSkeleton ? inner = o : o.visitChildren(find);
      find(box);
      for (final s in inner?.shapes ?? const <SkeletonShape>[]) {
        _add(s.kind, Rect.fromLTWH(s.x * inner!._span / 1000, s.y.toDouble(), s.w * inner!._span / 1000, s.h.toDouble()).shift(r.topLeft + inner!._shift), s.r.toDouble());
      }
      return;
    }
    if (w is IndexedStack) {
      // Вкладки й випадні списки тримають усі варіанти один на одному: видно лише поточний.
      final shown = w.index == null ? null : w.children.elementAtOrNull(w.index!);
      void find(Element child) => identical(child.widget, shown) ? _walk(child, inside, clip) : child.visitChildren(find);
      return e.visitChildren(find);
    }
    if (e is StatefulElement && e.state is ScrollableState) {
      final position = (e.state as ScrollableState).position;
      if (position.axis == Axis.vertical && position.hasPixels && position.pixels > 2) {
        _stop = true;
        return;
      }
    }
    switch (w) {
      case RepaintBoundary():
        final r = _rect(e);
        if (r != null && !r.isEmpty && r.top > height) return;
      case Avatar():
        return _add(SkeletonShape.content, _rect(e), w.square ? w.size * .28 : 999);
      case NetImage():
        return _add(SkeletonShape.content, _rect(e), w.radius > 0 ? w.radius : clip ?? 0);
      case RawImage():
        return _add(SkeletonShape.content, _rect(e), clip ?? 0);
      case Switch() || Checkbox() || Slider() || ProgressIndicator():
        final r = _rect(e);
        if (r == null) return;
        // Дотикова ділянка вища за сам перемикач.
        return _add(SkeletonShape.content, Rect.fromCenter(center: r.center, width: r.width, height: w is Slider ? math.min(6, r.height) : math.min(30, r.height)), 15);
      case RichText():
        return _text(e);
      case EditableText():
        final r = _rect(e);
        if (r == null) return;
        return _add(SkeletonShape.content, Rect.fromLTWH(r.left, r.top + 4, math.min(r.width * .5, 140), math.min(13, r.height)), 6);
      case ClipRRect():
        clip = _corner(w.borderRadius);
      case ClipOval():
        clip = 999;
      case ColoredBox():
        if (w.color.a > .02) {
          if (_fill(e, clip ?? 0, inside)) return;
          inside = true;
          clip = null;
        }
      case DecoratedBox(:final BoxDecoration decoration):
        if (w.position == DecorationPosition.background && _painted(decoration)) {
          if (_fill(e, decoration.shape == BoxShape.circle ? 999 : math.max(_corner(decoration.borderRadius), clip ?? 0), inside)) return;
          inside = true;
          clip = null;
        }
      case DecoratedBox(:final ShapeDecoration decoration):
        if ((decoration.color?.a ?? 0) > .02) {
          if (_fill(e, _shape(decoration.shape), inside)) return;
          inside = true;
        }
      case Material():
        if (w.type != MaterialType.transparency && (w.color?.a ?? 0) > .02) {
          if (_fill(e, w.type == MaterialType.circle ? 999 : math.max(_corner(w.borderRadius), _shape(w.shape)), inside)) return;
          inside = true;
        }
      default:
    }
    final outer = _view;
    if (w is ClipRect || w is ClipRRect || w is ClipOval || w is ClipPath || w is Viewport || w is ShrinkWrappingViewport || w is SingleChildScrollView) {
      final r = _rect(e);
      if (r != null) _view = _view.intersect(r);
      if (_view.width < 4 || _view.height < 3) {
        _view = outer;
        return;
      }
    }
    e.visitChildren((child) => _walk(child, inside, clip));
    _view = outer;
  }

  void _text(Element e) {
    final p = e.renderObject;
    if (p is! RenderParagraph || !p.attached || !p.hasSize) return;
    final value = p.text.toPlainText();
    if (value.trim().isEmpty) return;
    final toBase = p.getTransformTo(base);
    // Значок — один символ зі шрифту значків.
    final code = value.runes.length == 1 ? value.runes.first : 0;
    if (code >= 0xE000 && code <= 0xF8FF || code >= 0xF0000) {
      return _add(SkeletonShape.content, _rect(e), 6);
    }
    var lines = 0;
    Rect? line;
    void flush() {
      if (line == null || lines >= 8) return;
      lines++;
      final r = MatrixUtils.transformRect(toBase, line).shift(-corner);
      _add(SkeletonShape.content, Rect.fromLTRB(r.left, r.top + r.height * .24, r.right, r.bottom - r.height * .24), 6);
    }

    for (final box in p.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: value.length))) {
      final r = box.toRect();
      if (r.top >= p.size.height) break;
      if (line != null && (r.center.dy - line.center.dy).abs() < line.height / 2) {
        line = line.expandToInclude(r);
      } else {
        flush();
        line = r;
      }
    }
    flush();
  }
}
