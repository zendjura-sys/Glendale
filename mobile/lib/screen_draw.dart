import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';

/// Малювання поверх показу екрана: олівець і стрілка, слід зникає за 3 секунди. Ніде не зберігається —
/// лише канал даних розмови. Дозвіл дає той, хто показує екран.
/// Той самий формат повідомлень, що в `resources/js/lib/screen-draw.ts` (сайт і ПК).
const drawTopic = 'gc-draw';
const drawTtl = Duration(seconds: 3);
const _fade = 600;

/// Не частіше 20 повідомлень на секунду: 60 мс — це 16.
const drawEvery = Duration(milliseconds: 60);
const _maxStrokes = 60;
const _maxPoints = 600;
const _maxChunk = 60;
const _maxPerSecond = 30;

enum DrawTool { pencil, arrow }

class DrawStroke {
  DrawStroke({required this.id, required this.who, required this.to, required this.tool, required this.points, required this.at});
  final String id;
  final String who;

  /// Чий екран.
  final String to;
  final DrawTool tool;

  /// Частки кадру: 0…1 від лівого верхнього кута.
  List<Offset> points;
  int at;
}

class _Pending {
  _Pending(this.stroke, this.points);
  final DrawStroke stroke;
  List<Offset> points;
}

const _colors = [Color(0xFFFF4D5E), Color(0xFFFFC53D), Color(0xFF3DDC84), Color(0xFF38BDF8), Color(0xFFC084FC), Color(0xFFFF8A3D), Color(0xFFF472B6), Color(0xFFA3E635)];

/// Колір — за учасником: у всіх однаковий (і на сайті, і на ПК).
Color drawColor(String who) {
  var hash = 0;
  for (final unit in who.codeUnits) {
    hash = (hash * 31 + unit) % 9973;
  }
  return _colors[hash % _colors.length];
}

/// Де всередині коробки лежить кадр, показаний цілком (з полями збоку чи згори).
Rect frameRect(Size box, Size frame) {
  if (box.isEmpty || frame.isEmpty) return Rect.zero;
  final scale = math.min(box.width / frame.width, box.height / frame.height);
  return Rect.fromCenter(center: box.center(Offset.zero), width: frame.width * scale, height: frame.height * scale);
}

double _clamp(double n) => (n.clamp(0.0, 1.0) * 10000).roundToDouble() / 10000;
Offset _inside(Offset p) => Offset(_clamp(p.dx), _clamp(p.dy));

class ScreenDraw extends ChangeNotifier {
  ScreenDraw(this._send, {int Function()? clock}) : _now = clock ?? (() => DateTime.now().millisecondsSinceEpoch);
  final void Function(List<int> bytes) _send;
  final int Function() _now;

  /// Змінюється лише з дозволом: сцена дзвінка не перебудовується з кожною точкою.
  final permission = ValueNotifier(0);
  final _allowed = <String>{};
  final _strokes = <String, DrawStroke>{};
  final _rate = <String, (int, int)>{};
  final _queue = <_Pending>[];
  String _me = '';
  DrawStroke? _current;
  Timer? _timer;
  int _sentAt = 0;
  int _serial = 0;

  void start(String me) {
    reset();
    _me = me;
  }

  void reset() {
    _timer?.cancel();
    _timer = null;
    _queue.clear();
    _current = null;
    _allowed.clear();
    _strokes.clear();
    _rate.clear();
    _me = '';
    permission.value++;
    notifyListeners();
  }

  bool isAllowed(String sharer) => _allowed.contains(sharer);

  /// Той, хто показує екран: дозволити чи забрати дозвіл.
  void allow(bool on) {
    if (_me.isEmpty || isAllowed(_me) == on) return;
    _setAllowed(_me, on);
    _post({'t': 'on', 'on': on});
  }

  /// З’явився чужий екран: спитати, чи дозволено малювати (ми могли зайти пізніше).
  void ask() {
    if (_me.isNotEmpty) _post({'t': '?'});
  }

  /// Показ скінчився.
  void closed(String sharer) => sharer == _me ? allow(false) : _setAllowed(sharer, false);

  void _setAllowed(String sharer, bool on) {
    if (on) {
      _allowed.add(sharer);
    } else {
      _allowed.remove(sharer);
      _strokes.removeWhere((_, s) => s.to == sharer);
      _queue.removeWhere((q) => q.stroke.to == sharer);
      if (_current?.to == sharer) _current = null;
    }
    permission.value++;
    notifyListeners();
  }

  void begin(String to, DrawTool tool, Offset point) {
    if (_me.isEmpty || !isAllowed(to)) return;
    final at = _inside(point);
    final stroke = DrawStroke(id: '${_now().toRadixString(36)}${++_serial}', who: _me, to: to, tool: tool, points: [at], at: _now());
    _current = stroke;
    _queue.add(_Pending(stroke, [at]));
    _put(stroke);
    _pump();
  }

  void move(Offset point) {
    final stroke = _current;
    if (stroke == null) return;
    final at = _inside(point);
    if ((at - stroke.points.last).distance < 0.002) return;
    if (stroke.tool == DrawTool.pencil && stroke.points.length >= _maxPoints) return;
    var waiting = _queue.where((q) => q.stroke == stroke).firstOrNull;
    if (waiting == null) _queue.add(waiting = _Pending(stroke, []));
    if (stroke.tool == DrawTool.arrow) {
      stroke.points = [stroke.points.first, at];
      waiting.points = [...stroke.points];
    } else {
      stroke.points.add(at);
      waiting.points.add(at);
    }
    stroke.at = _now();
    _put(stroke);
    _pump();
  }

  void end() => _current = null;

  /// Одне повідомлення за [drawEvery], скільки б точок не назбиралося.
  void _pump() {
    if (_timer != null || _queue.isEmpty) return;
    final wait = _sentAt + drawEvery.inMilliseconds - _now();
    if (wait > 0) {
      _timer = Timer(Duration(milliseconds: wait), () {
        _timer = null;
        _pump();
      });
      return;
    }
    final next = _queue.first;
    final points = next.points.take(_maxChunk).toList();
    next.points = next.stroke.tool == DrawTool.arrow ? [] : next.points.skip(points.length).toList();
    if (next.points.isEmpty) _queue.removeAt(0);
    _sentAt = _now();
    _post({
      't': 's',
      'to': next.stroke.to,
      'id': next.stroke.id,
      'k': next.stroke.tool == DrawTool.arrow ? 'a' : 'p',
      'p': [
        for (final p in points) [p.dx, p.dy],
      ],
    });
    _pump();
  }

  void _post(Map<String, dynamic> message) => _send(utf8.encode(jsonEncode(message)));

  /// [who] дає сервер голосу, підробити його не можна; решту перевіряємо.
  void receive(String who, List<int> bytes) {
    if (who.isEmpty || who == _me || bytes.length > 4096) return;
    final now = _now();
    final (from, count) = _rate[who] ?? (0, 0);
    if (now - from >= 1000) {
      _rate[who] = (now, 1);
    } else {
      _rate[who] = (from, count + 1);
      if (count + 1 > _maxPerSecond) return;
    }
    final Object? message;
    try {
      message = jsonDecode(utf8.decode(bytes));
    } on FormatException {
      return;
    }
    if (message is! Map) return;
    switch (message['t']) {
      case '?':
        if (isAllowed(_me)) _post({'t': 'on', 'on': true});
      case 'on':
        final on = message['on'] == true;
        if (isAllowed(who) != on) _setAllowed(who, on);
      case 's':
        _stroke(who, message, now);
    }
  }

  void _stroke(String who, Map<Object?, Object?> m, int now) {
    final (to, id, p) = (m['to'], m['id'], m['p']);
    if (to is! String || !isAllowed(to)) return;
    if (id is! String || id.isEmpty || id.length > 24 || p is! List || p.length > _maxChunk) return;
    final points = [
      for (final v in p)
        if (v case [final num x, final num y] when x.isFinite && y.isFinite) _inside(Offset(x.toDouble(), y.toDouble())),
    ];
    if (points.isEmpty) return;
    final tool = m['k'] == 'a' ? DrawTool.arrow : DrawTool.pencil;
    final all = tool == DrawTool.arrow ? [points.first, points.last] : [...?_strokes['$who:$id']?.points, ...points];
    _put(DrawStroke(id: id, who: who, to: to, tool: tool, points: all.length > _maxPoints ? all.sublist(all.length - _maxPoints) : all, at: now));
  }

  void _put(DrawStroke stroke) {
    _strokes['${stroke.who}:${stroke.id}'] = stroke;
    while (_strokes.length > _maxStrokes) {
      _strokes.remove(_strokes.keys.first);
    }
    notifyListeners();
  }

  /// Живі штрихи на цьому екрані; старі прибираємо тут же.
  List<DrawStroke> on(String sharer) {
    final now = _now();
    _strokes.removeWhere((_, s) => now - s.at >= drawTtl.inMilliseconds);
    return [
      for (final s in _strokes.values)
        if (s.to == sharer) s,
    ];
  }

  double alpha(DrawStroke s) => ((drawTtl.inMilliseconds - (_now() - s.at)) / _fade).clamp(0.0, 1.0);
}

/// Полотно поверх відео. [tool] null — лише показує й дотиків не перехоплює.
/// [frame] — розмір кадру зараз: телефон можуть повернути посеред малювання.
class DrawLayer extends StatefulWidget {
  const DrawLayer({required this.draw, required this.sharer, required this.frame, this.tool, super.key});
  final ScreenDraw draw;
  final String sharer;
  final ValueListenable<Size> frame;
  final DrawTool? tool;

  @override
  State<DrawLayer> createState() => _DrawLayerState();
}

class _DrawLayerState extends SafeState<DrawLayer> with SingleTickerProviderStateMixin {
  late final Ticker _ticker = createTicker((_) => _tick());
  final _frame = ValueNotifier(0);
  int? _finger;

  @override
  void initState() {
    super.initState();
    widget.draw.addListener(_wake);
  }

  @override
  void didUpdateWidget(DrawLayer old) {
    super.didUpdateWidget(old);
    if (old.draw != widget.draw) {
      old.draw.removeListener(_wake);
      widget.draw.addListener(_wake);
    }
    if (widget.tool == null) _stop();
  }

  @override
  void dispose() {
    widget.draw.removeListener(_wake);
    _ticker.dispose();
    _frame.dispose();
    super.dispose();
  }

  /// Кадри йдуть, лише поки є що стирати.
  void _wake() {
    if (!_ticker.isActive) unawaited(_ticker.start());
  }

  void _tick() {
    _frame.value++;
    if (widget.draw.on(widget.sharer).isEmpty) _ticker.stop();
  }

  void _stop() {
    if (_finger == null) return;
    _finger = null;
    widget.draw.end();
  }

  Offset? _at(Offset local, Size box) {
    final r = frameRect(box, widget.frame.value);
    return r.isEmpty ? null : Offset((local.dx - r.left) / r.width, (local.dy - r.top) / r.height);
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, box) {
          final size = box.biggest;
          final canvas = RepaintBoundary(
            child: CustomPaint(size: size, painter: _StrokePainter(widget.draw, widget.sharer, widget.frame, repaint: _frame)),
          );
          final tool = widget.tool;
          if (tool == null) return IgnorePointer(child: canvas);
          return Listener(
            behavior: HitTestBehavior.opaque,
            onPointerDown: (e) {
              final p = _at(e.localPosition, size);
              // Поля навколо кадру — не екран; другий палець не малює.
              if (_finger != null || p == null || p.dx < 0 || p.dy < 0 || p.dx > 1 || p.dy > 1) return;
              _finger = e.pointer;
              widget.draw.begin(widget.sharer, tool, p);
            },
            onPointerMove: (e) {
              final p = e.pointer == _finger ? _at(e.localPosition, size) : null;
              if (p != null) widget.draw.move(p);
            },
            onPointerUp: (e) => e.pointer == _finger ? _stop() : null,
            onPointerCancel: (e) => e.pointer == _finger ? _stop() : null,
            child: canvas,
          );
        },
      );
}

class _StrokePainter extends CustomPainter {
  _StrokePainter(this.draw, this.sharer, this.frame, {required Listenable repaint}) : super(repaint: Listenable.merge([repaint, frame]));
  final ScreenDraw draw;
  final String sharer;
  final ValueListenable<Size> frame;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = frameRect(size, frame.value);
    if (rect.isEmpty) return;
    final width = math.max(3.0, rect.shortestSide / 110);
    for (final stroke in draw.on(sharer)) {
      final pts = [for (final p in stroke.points) Offset(rect.left + p.dx * rect.width, rect.top + p.dy * rect.height)];
      final path = Path()..moveTo(pts.first.dx, pts.first.dy);
      if (pts.length == 1) path.lineTo(pts.first.dx + 0.1, pts.first.dy);
      for (final p in pts.skip(1)) {
        path.lineTo(p.dx, p.dy);
      }
      if (stroke.tool == DrawTool.arrow && pts.length > 1) {
        final way = pts.last - pts.first;
        final head = math.min(width * 6, way.distance * 0.5);
        for (final side in const [-0.5, 0.5]) {
          final tip = pts.last - Offset.fromDirection(way.direction + side, head);
          path
            ..moveTo(pts.last.dx, pts.last.dy)
            ..lineTo(tip.dx, tip.dy);
        }
      }
      final alpha = draw.alpha(stroke);
      final pen = Paint()
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round;
      // Темна облямівка: видно й на світлому, і на темному екрані.
      canvas.drawPath(path, pen
        ..color = Colors.black.withValues(alpha: 0.55 * alpha)
        ..strokeWidth = width + 3);
      canvas.drawPath(path, pen
        ..color = drawColor(stroke.who).withValues(alpha: alpha)
        ..strokeWidth = width);
    }
  }

  @override
  bool shouldRepaint(_StrokePainter old) => old.draw != draw || old.sharer != sharer || old.frame != frame;
}
