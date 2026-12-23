import 'package:material_ui/material_ui.dart';

// Знаки підписок GameCon+, Клан+, Гільдія+ і Dev Pro: ті самі контури, що на сайті
// (resources/js/components/gc/subscription-mark.tsx). Колір — кольору «лінії» сайту під тему.

enum SubscriptionKind {
  gamecon('GameCon+', Color(0xFF7EA2FF), Color(0xFF2350DD), 20),
  clan('Clan+', Color(0xFFFF8F66), Color(0xFFBD4218), 20),
  guild('Guild+', Color(0xFFF3C04B), Color(0xFF855A00), 44),
  dev('Dev Pro', Color(0xFF4FCE8C), Color(0xFF0F7546), 44);

  const SubscriptionKind(this.title, this.onDark, this.onLight, this.round);
  final String title;
  final Color onDark;
  final Color onLight;

  /// Округлення кутів: товщина обведення того ж кольору на полотні 1932 × 1932.
  final double round;
}

const _shapes = {
  SubscriptionKind.gamecon:
      'M1305 377V495H1235A75 75 0 0 0 1160 570V615A410 410 0 1 0 1250 1272V1120H1000L872 882H1497V1410A686 686 0 1 1 1305 377Z',
  SubscriptionKind.clan:
      'M358 383L622 466L966 822L1158 622V660A78 78 0 0 0 1235 742H1303V805L1315 848L1147 1008L1301 1167L1383 1088L1445 1150L1333 1268L1541 1476L1565 1460L1617 1512L1475 1655L1427 1605L1440 1578L1232 1370L1115 1480L1053 1418L1130 1336L966 1173L802 1336L878 1418L817 1480L700 1370L492 1578L505 1605L456 1655L316 1512L366 1460L392 1476L599 1268L487 1150L546 1088L630 1167L785 1008L428 658Z',
  SubscriptionKind.guild:
      'M232 756L604 932L966 412L1138 666A96 96 0 0 0 1234 762H1284V816A92 92 0 0 0 1376 908H1480A92 92 0 0 0 1572 818L1704 752L1550 1362Q966 1206 386 1364ZM415 1455Q966 1299 1517 1455L1492 1535Q966 1405 440 1535Z',
  SubscriptionKind.dev:
      'M315 966L626 652L669 695L414 966L669 1237L626 1280ZM1617 966L1306 652L1263 695L1518 966L1263 1237L1306 1280ZM1075 493L1145 515L857 1452L787 1430Z',
};
const _plus =
    'M1384 405H1469A28 28 0 0 1 1497 433V548H1611A28 28 0 0 1 1639 576V661A28 28 0 0 1 1611 689H1497V803A28 28 0 0 1 1469 831H1384A28 28 0 0 1 1356 803V689H1241A28 28 0 0 1 1213 661V576A28 28 0 0 1 1241 548H1356V433A28 28 0 0 1 1384 405Z';
const _pill = 'M1347 374H1543A101 101 0 0 1 1543 576H1347A101 101 0 0 1 1347 374Z';

/// Контур із рядка SVG: великі літери M, L, H, V, A, Q, Z (повторні координати — продовження команди).
@visibleForTesting
Path markPath(String d) {
  final path = Path();
  final tokens = RegExp(r'[MLHVAQZ]|-?\d+(?:\.\d+)?').allMatches(d).map((m) => m[0]!).toList();
  var i = 0, command = '';
  var x = 0.0, y = 0.0;
  double next() => double.parse(tokens[i++]);
  while (i < tokens.length) {
    if (RegExp('[A-Z]').hasMatch(tokens[i])) command = tokens[i++];
    switch (command) {
      case 'M':
        path.moveTo(x = next(), y = next());
        command = 'L';
      case 'L':
        path.lineTo(x = next(), y = next());
      case 'H':
        path.lineTo(x = next(), y);
      case 'V':
        path.lineTo(x, y = next());
      case 'Q':
        final cx = next(), cy = next();
        path.quadraticBezierTo(cx, cy, x = next(), y = next());
      case 'A':
        final rx = next(), ry = next();
        next();
        final large = next() == 1, sweep = next() == 1;
        x = next();
        y = next();
        path.arcToPoint(Offset(x, y), radius: Radius.elliptical(rx, ry), largeArc: large, clockwise: sweep);
      case 'Z':
        path.close();
      default:
        throw FormatException('Невідома команда контуру', d);
    }
  }
  return path;
}

class SubscriptionMark extends StatelessWidget {
  const SubscriptionMark(this.kind, {this.size = 16, super.key});
  final SubscriptionKind kind;
  final double size;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Tooltip(
      message: kind.title,
      child: Semantics(
        label: kind.title,
        image: true,
        child: CustomPaint(size: Size.square(size), painter: _MarkPainter(kind, dark ? kind.onDark : kind.onLight)),
      ),
    );
  }
}

class _MarkPainter extends CustomPainter {
  const _MarkPainter(this.kind, this.color);
  final SubscriptionKind kind;
  final Color color;

  static final _paths = <SubscriptionKind, (Path, Path)>{};

  @override
  void paint(Canvas canvas, Size size) {
    final (shape, addon) =
        _paths.putIfAbsent(kind, () => (markPath(_shapes[kind]!), markPath(kind == SubscriptionKind.dev ? _pill : _plus)));
    canvas
      ..scale(size.width / 1540)
      ..translate(-196, -196)
      ..drawPath(shape, Paint()..color = color)
      ..drawPath(
        shape,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeJoin = StrokeJoin.round
          ..strokeWidth = kind.round,
      )
      ..drawPath(addon, Paint()..color = color);
  }

  @override
  bool shouldRepaint(_MarkPainter old) => old.kind != kind || old.color != color;
}
