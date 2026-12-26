import 'dart:math' as math;

/// Одна форма скелетона: лише прямокутник, без тексту. [x] і [w] у тисячних ширини, решта в px.
/// Такий самий запис, як на сайті (resources/js/lib/skeleton-memory.ts).
class SkeletonShape {
  const SkeletonShape(this.kind, this.x, this.y, this.w, this.h, this.r);

  /// Картка, плитка в картці, вміст (рядок, картинка, кнопка).
  static const card = 0, slot = 1, content = 2;
  final int kind, x, y, w, h, r;

  int get bottom => y + h;

  static String encode(List<SkeletonShape> shapes) => [for (final s in shapes) '${s.kind},${s.x},${s.y},${s.w},${s.h},${s.r}'].join(';');

  /// Зіпсований запис дає null: тоді показуємо запасний вигляд.
  static List<SkeletonShape>? decode(String value) {
    final shapes = <SkeletonShape>[];
    for (final part in value.split(';')) {
      final n = [for (final v in part.split(',')) int.tryParse(v)];
      if (n.length != 6 || n.contains(null)) return null;
      shapes.add(SkeletonShape(n[0]!, n[1]!, n[2]!, n[3]!, n[4]!, n[5]!));
    }
    return shapes;
  }
}

/// Що з’явиться на місці скелетона. Потрібно лише для першого відкриття: далі малюємо запам’ятовану будову.
enum SkeletonLike {
  // Частини екрана
  people, conversations, rows, notes, groups, friends, persons, tracks, posters, shots, feed, activity, post, channels, chips, lines, avatars, switches, fields, map, board, families, numbers, canvas, confirm,
  // Цілі екрани
  catalog, familyCatalog, listing, group, community, profile, settings, form, stats, table, article, chat, thread, movie, cinema, stage, player, shelves, album, season, quiz, game, server, phone, hub, gallery, feedPage, trailers,
}

/// Малює будову [like] завширшки [width]; [scale] — збільшення тексту в системі, [count] — скільки повторів.
List<SkeletonShape> skeletonPlan(SkeletonLike like, {required double width, double scale = 1, int? count, double height = 900}) {
  if (width < 40) return const [];
  final pen = _Pen(width, scale, height);
  pen.draw(like, count);
  return pen.shapes;
}

class _Pen {
  _Pen(this.width, this.scale, this.height) : right = width;
  final double width, scale, height;
  final shapes = <SkeletonShape>[];
  double y = 0, left = 0, right;
  int _depth = 0;

  double get inner => right - left;
  bool get wide => width >= 600;

  void add(int kind, double x, double top, double w, double h, double r) {
    if (w <= 0 || h <= 0) return;
    int part(double v) => (v / width * 1000).round();
    shapes.add(SkeletonShape(kind, part(x), top.round(), part(w), h.round(), math.min(r, h / 2).round()));
  }

  void bit(double x, double top, double w, double h, [double r = 6]) => add(SkeletonShape.content, x, top, w, h, r);

  /// Висота рядка тексту такого кегля.
  double line(double size) => size * 1.32 * scale;

  /// Рядок тексту: смужка на половину висоти рядка. Повертає висоту рядка.
  double word(double x, double top, double w, double size) {
    final h = line(size);
    bit(x, top + h * .24, w, h * .52);
    return h;
  }

  void text(double size, [double part = .6]) => y += word(left, y, inner * part, size);

  void gap(double v) => y += v;

  void card(void Function() body, {double pad = 14, double radius = 24, double after = 12}) {
    final at = shapes.length, top = y;
    left += pad;
    right -= pad;
    y += pad;
    _depth++;
    body();
    _depth--;
    y += pad;
    left -= pad;
    right += pad;
    final kind = _depth == 0 ? SkeletonShape.card : SkeletonShape.slot;
    add(kind, left, top, inner, y - top, radius);
    shapes.insert(at, shapes.removeLast());
    y += after;
  }

  void title({bool back = false, bool action = false, bool sub = true}) {
    final from = back ? left + 60 : left;
    if (back) bit(left, y, 46, 46, 23);
    if (action) bit(right - 108, y, 108, 42, 21);
    final free = right - from - (action ? 124 : 0);
    var h = word(from, y, free * (action ? .8 : .5), 24);
    if (sub) h += 6 + word(from, y + h + 6, free * .82, 13.5);
    y += math.max(h, back ? 46 : (action ? 42 : 0)) + 14;
  }

  /// Рядок списку: картинка, два чи три рядки тексту й дія праворуч.
  void row({double size = 46, double radius = 99, int lines = 2, double action = 0, double after = 14, int i = 0}) {
    final x = left + (size > 0 ? size + 12 : 0);
    final free = math.min(right - x - (action > 0 ? action + 12 : 0), 340 * scale);
    final h = line(15) + 2 + (lines - 1) * line(12.5);
    final box = math.max(size, h);
    if (size > 0) bit(left, y + (box - size) / 2, size, size, radius);
    var top = y + (box - h) / 2;
    top += word(x, top, free * (i.isEven ? .62 : .46), 15) + 2;
    for (var l = 1; l < lines; l++) {
      top += word(x, top, free * (l == 1 ? (i.isEven ? .82 : .7) : .4), 12.5);
    }
    if (action > 0) bit(right - action, y + (box - math.min(action, 40)) / 2, action, math.min(action, 40), 20);
    y += box + after;
  }

  void rows(int n, {double size = 46, double radius = 99, int lines = 2, double action = 0, double after = 14}) {
    for (var i = 0; i < n; i++) {
      row(size: size, radius: radius, lines: lines, action: action, after: i == n - 1 ? 0 : after, i: i);
    }
  }

  void heading({bool more = false}) {
    gap(10);
    if (more) bit(right - 60, y + 6, 60, 12 * scale);
    text(19, .42);
    gap(12);
  }

  void cardTitle() {
    bit(left, y + 2, 16, 16);
    y += word(left + 24, y, inner * .45, 16) + 12;
  }

  void pills(List<double> parts, {double h = 34}) {
    var x = left;
    for (final p in parts) {
      final w = inner * p;
      if (x + w > right + 1) break;
      bit(x, y, w, h, h / 2);
      x += w + 8;
    }
    y += h;
  }

  void segmented([int n = 3]) {
    add(_depth == 0 ? SkeletonShape.card : SkeletonShape.slot, left, y, inner, 46, 23);
    final w = inner / n;
    for (var i = 0; i < n; i++) {
      bit(left + w * i + w * .2, y + 17, w * .6, 12);
    }
    y += 58;
  }

  void field({double h = 50}) {
    add(SkeletonShape.slot, left, y, inner, h, 16);
    bit(left + 16, y + 18, math.min(inner * .45, 150), 13);
    y += h + 10;
  }

  void button({double part = 1, double h = 48}) {
    bit(left, y, inner * part, h, h / 2);
    y += h;
  }

  void tiles(int n, {double h = 76, double between = 10, bool center = true}) {
    final w = (inner - between * (n - 1)) / n;
    for (var i = 0; i < n; i++) {
      final x = left + (w + between) * i;
      add(_depth == 0 ? SkeletonShape.card : SkeletonShape.slot, x, y, w, h, 20);
      bit(center ? x + w * .3 : x + 14, y + h * .24, w * .4, h * .26);
      bit(center ? x + w * .18 : x + 14, y + h * .64, w * .64, h * .14);
    }
    y += h;
  }

  /// Сітка картинок; [ratio] — ширина до висоти, [caption] — рядків підпису.
  void grid(int columns, int n, {double ratio = 1, int caption = 0, double between = 10, double radius = 14}) {
    final w = (inner - between * (columns - 1)) / columns, h = w / ratio;
    for (var i = 0; i < n; i += columns) {
      for (var c = 0; c < columns && i + c < n; c++) {
        final x = left + (w + between) * c;
        bit(x, y, w, h, radius);
        for (var l = 0; l < caption; l++) {
          word(x, y + h + 6 + l * line(12.5), w * (l == 0 ? .8 : .5), 12.5);
        }
      }
      y += h + (caption > 0 ? 6 + caption * line(12.5) : 0) + between;
    }
  }

  void paragraph(int n, {double size = 14.5}) {
    for (var i = 0; i < n; i++) {
      text(size, i == n - 1 ? .55 : (i.isEven ? .98 : .92));
      gap(4);
    }
  }

  void toggle(int i) {
    final h = math.max(48.0, line(14));
    word(left, y + (h - line(14)) / 2, inner * (i.isEven ? .5 : .38), 14);
    bit(right - 50, y + (h - 28) / 2, 50, 28, 14);
    y += h;
  }

  void post({bool media = true}) => card(() {
    row(size: 44, action: 24, after: 12);
    paragraph(media ? 2 : 3);
    gap(8);
    if (media) {
      bit(left, y, inner, inner * .6, 18);
      y += inner * .6 + 12;
    }
    pills([.2, .2, .14], h: 36);
  });

  void coverCard() => card(() {
    bit(left - 14, y - 14, inner + 28, 74, 24);
    gap(38);
    row(size: 60, radius: 17, lines: 1, after: 10);
    text(13, .92);
    gap(10);
    bit(right - 104, y, 104, 36, 18);
    word(left, y, inner * .4, 12);
    word(left, y + line(12) + 4, inner * .3, 12);
    gap(36);
  });

  void draw(SkeletonLike like, int? count) {
    final n = count;
    switch (like) {
      case SkeletonLike.people:
        card(() => rows(n ?? 6), pad: 12);
      case SkeletonLike.conversations:
        // Рядки вже стоять у картці списку бесід.
        for (var i = 0; i < (n ?? 7); i++) {
          bit(right - 40, y + 8, 40, 11 * scale);
          row(size: 52, after: 20, action: 0, i: i);
        }
      case SkeletonLike.rows:
        rows(n ?? 6, size: 36, radius: 10, after: 20);
      case SkeletonLike.notes:
        for (var i = 0; i < (n ?? 4); i++) {
          card(() {
            text(15.5, i.isEven ? .66 : .5);
            gap(6);
            text(13, .92);
            gap(4);
            text(12, .4);
          }, after: 10);
        }
      case SkeletonLike.groups:
        for (var i = 0; i < (n ?? 4); i++) {
          coverCard();
        }
      case SkeletonLike.families:
        for (var i = 0; i < (n ?? 5); i++) {
          card(() => row(size: 72, radius: 18, lines: 4, action: 16, after: 0, i: i), pad: 12, after: 10);
        }
      case SkeletonLike.friends:
        for (var i = 0; i < (n ?? 7); i++) {
          card(() => row(size: 48, action: 40, after: 0, i: i), pad: 10, after: 8);
        }
      case SkeletonLike.persons:
        _persons(n ?? 6);
      case SkeletonLike.tracks:
        rows(n ?? 7, size: 48, radius: 12, action: 34, after: 12);
      case SkeletonLike.posters:
        grid(wide ? 6 : 3, n ?? (wide ? 12 : 9), ratio: 2 / 3, caption: 1);
      case SkeletonLike.shots:
        grid(wide ? 5 : 3, n ?? (wide ? 15 : 12), between: 6, radius: 12);
      case SkeletonLike.feed:
        for (var i = 0; i < (n ?? 3); i++) {
          post(media: i.isEven);
        }
      case SkeletonLike.activity:
        for (var i = 0; i < (n ?? 6); i++) {
          card(() => row(size: 40, lines: 3, after: 0, i: i), pad: 12, after: 10);
        }
      case SkeletonLike.post:
        post();
      case SkeletonLike.channels:
        for (final c in [2, 4, 2]) {
          card(() {
            cardTitle();
            rows(c, size: 20, radius: 6, lines: 1, after: 20);
          });
        }
      case SkeletonLike.chips:
        for (final p in const [[.3, .24, .34], [.26, .36, .24], [.34, .22, .3]].take(n ?? 3)) {
          pills(p, h: 40);
          gap(8);
        }
      case SkeletonLike.lines:
        paragraph(n ?? 12, size: 16);
      case SkeletonLike.avatars:
        for (var i = 0; i < 5; i++) {
          bit(left + i * 40, y, 34, 34, 17);
        }
        gap(36);
      case SkeletonLike.switches:
        for (var i = 0; i < (n ?? 5); i++) {
          toggle(i);
          gap(6);
        }
      case SkeletonLike.fields:
        for (var i = 0; i < (n ?? 4); i++) {
          field();
        }
        gap(4);
        button();
      case SkeletonLike.map:
        final h = math.min(height * .8, inner * .7);
        bit(left, math.max(0, (height - h) / 2 - 20), inner, h, 24);
        y = h;
      case SkeletonLike.board:
        card(() {
          text(20, .5);
          gap(8);
          paragraph(2, size: 13.5);
          gap(8);
          button();
        });
      case SkeletonLike.numbers:
        card(() {
          cardTitle();
          _numbers(4);
        });
        draw(SkeletonLike.people, 5);
      case SkeletonLike.canvas:
        title();
        bit(left, y, inner, math.min(inner, 460), 24);
        gap(math.min(inner, 460) + 12);
        pills([.3, .26, .3], h: 40);
        gap(12);
        draw(SkeletonLike.people, 3);
      case SkeletonLike.confirm:
        bit(left + inner / 2 - 28, y, 56, 56, 18);
        gap(72);
        bit(left + inner * .2, y, inner * .6, 18 * scale);
        gap(30 * scale);
        bit(left + inner * .1, y, inner * .8, 12 * scale);
        gap(34 * scale);
        button();
        gap(10);
        button();
      case SkeletonLike.catalog:
        title(action: true, sub: false);
        card(() {
          text(20, .55);
          gap(6);
          paragraph(2, size: 13.5);
          gap(8);
          tiles(3);
        }, pad: 16);
        field();
        gap(2);
        draw(SkeletonLike.groups, 3);
      case SkeletonLike.familyCatalog:
        title(action: true, sub: false);
        card(() {
          bit(left, y, 22, 22);
          gap(34);
          text(18, .45);
          gap(6);
          paragraph(2, size: 13);
          gap(8);
          button(part: .48, h: 38);
        }, pad: 16);
        card(() => _numbers(3));
        gap(4);
        pills([.24, .28], h: 38);
        gap(14);
        draw(SkeletonLike.families, 5);
      case SkeletonLike.listing:
        title();
        segmented();
        draw(SkeletonLike.notes, n ?? 5);
      case SkeletonLike.group:
        _group();
      case SkeletonLike.community:
        card(() {
          bit(left - 14, y - 14, inner + 28, 150, 26);
          bit(left + 4, y + 90, 96, 96, 27);
          gap(198);
          text(22, .55);
          gap(8);
          pills([.26, .3], h: 28);
          gap(14);
          _numbers(3);
          gap(12);
          button(part: .5, h: 42);
        }, radius: 26);
        segmented();
        post();
      case SkeletonLike.profile:
        card(() {
          bit(left - 14, y - 14, inner + 28, 216, 26);
          bit(left, y + 86, 88, 88, 44);
          word(left + 100, y + 100, inner * .4, 21);
          word(left + 100, y + 104 + line(21), inner * .26, 14);
          gap(214);
          text(13, .25);
          gap(4);
          text(14, .38);
          gap(14);
          add(SkeletonShape.slot, left, y, inner, 38 + 40 * scale, 22);
          gap(8);
          _numbers(4);
          gap(14);
          text(14, .8);
          gap(10);
          rows(2, size: 18, radius: 6, lines: 1, after: 10);
        }, radius: 26);
        card(() {
          cardTitle();
          paragraph(2, size: 13);
        });
        card(() {
          cardTitle();
          for (var x = left; x + 56 <= math.min(right, left + 460); x += 76) {
            bit(x, y, 56, 56, 28);
            word(x + 6, y + 60, 44, 12);
          }
          gap(60 + line(12));
        });
        post();
      case SkeletonLike.settings:
        title();
        card(() {
          cardTitle();
          draw(SkeletonLike.switches, 6);
        });
        card(() {
          cardTitle();
          draw(SkeletonLike.switches, 3);
        });
      case SkeletonLike.form:
        title(back: true, sub: false);
        card(() {
          cardTitle();
          draw(SkeletonLike.fields, n ?? 4);
        });
        card(() {
          cardTitle();
          paragraph(3);
        });
      case SkeletonLike.stats:
        title();
        tiles(2, h: 92, center: false);
        gap(10);
        tiles(2, h: 92, center: false);
        gap(12);
        card(() {
          cardTitle();
          final w = inner / 7;
          for (final (i, p) in const [.4, .65, .5, .9, .7, .35, .55].indexed) {
            bit(left + w * i + w * .2, y + 110 * (1 - p), w * .6, 110 * p, 6);
          }
          gap(110);
        });
        draw(SkeletonLike.people, 4);
      case SkeletonLike.table:
        title();
        card(() {
          cardTitle();
          for (var i = 0; i < (n ?? 8); i++) {
            word(left, y + 6, 14, 14);
            bit(left + 28, y, 34, 34, 17);
            word(left + 74, y + 17 - line(14) / 2, inner * (i.isEven ? .4 : .3), 14);
            bit(right - 44, y + 11, 44, 12 * scale);
            gap(48);
          }
        });
      case SkeletonLike.article:
        title(sub: false);
        text(12.5, .6);
        gap(16);
        card(() {
          paragraph(6);
          gap(10);
          text(18, .5);
          gap(8);
          paragraph(7);
        });
        draw(SkeletonLike.notes, 2);
      case SkeletonLike.chat:
        _chat();
      case SkeletonLike.thread:
        title();
        card(() {
          row(size: 40, after: 12);
          paragraph(4);
        });
        text(13, .35);
        gap(12);
        rows(5, size: 36, lines: 3, after: 20);
      case SkeletonLike.movie:
        _movie();
      case SkeletonLike.cinema:
        bit(left, y, inner, wide ? 340 : inner * 1.05, 28);
        y += (wide ? 340 : inner * 1.05) + 6;
        heading(more: true);
        final w = wide ? 150.0 : 132.0;
        for (var x = left; x < right; x += w + 10) {
          bit(x, y, math.min(w, right - x), w * 1.5, 16);
          word(x, y + w * 1.5 + 8, math.min(w * .8, right - x), 13);
        }
        y += w * 1.5 + 40;
        heading(more: true);
        draw(SkeletonLike.posters, null);
      case SkeletonLike.stage:
        row(size: 44, action: 40, after: 14);
        bit(left, y, inner, math.min(inner * 9 / 16, 420), 24);
        y += math.min(inner * 9 / 16, 420) + 12;
        pills([.32, .28, .24], h: 44);
        gap(14);
        card(() {
          cardTitle();
          rows(5, size: 32, after: 16);
        });
      case SkeletonLike.player:
        final side = math.min(inner * .72, 320.0);
        bit(left + (inner - side) / 2, y + 8, side, side, 28);
        gap(side + 24);
        bit(left + inner * .2, y, inner * .6, 18 * scale);
        gap(28 * scale);
        bit(left + inner * .32, y, inner * .36, 12 * scale);
        gap(28 * scale);
        bit(left, y, inner, 6, 3);
        gap(24);
        for (final (i, s) in const [44.0, 60.0, 44.0].indexed) {
          bit(left + inner * (.28 + .22 * i) - s / 2, y + (60 - s) / 2, s, s, s / 2);
        }
        gap(78);
        card(() {
          cardTitle();
          draw(SkeletonLike.tracks, 4);
        });
      case SkeletonLike.shelves:
        segmented(4);
        gap(10);
        title(action: true);
        heading(more: true);
        draw(SkeletonLike.tracks, 4);
        heading();
        for (var x = left; x < right; x += 162) {
          bit(x, y, math.min(150, right - x), 150, 18);
        }
        gap(160);
      case SkeletonLike.album:
        card(() {
          row(size: 96, radius: 18, lines: 3, after: 14);
          pills([.46, .4], h: 44);
        });
        draw(SkeletonLike.tracks, 8);
      case SkeletonLike.season:
        card(() {
          pills([.3], h: 26);
          gap(12);
          text(26, .7);
          gap(8);
          paragraph(2, size: 13.5);
          gap(10);
          bit(left, y, inner, 10, 5);
          gap(26);
          pills([.46, .4], h: 44);
        }, pad: 18, radius: 28);
        for (var i = 0; i < 6; i++) {
          card(() => row(size: 48, radius: 14, action: 76, after: 0, i: i), after: 8);
        }
      case SkeletonLike.quiz:
        title();
        card(() {
          bit(left + inner / 2 - 28, y + 6, 56, 56, 18);
          gap(80);
          bit(left + inner * .2, y, inner * .6, 18 * scale);
          gap(36 * scale);
          for (var i = 0; i < 4; i++) {
            field(h: 52);
          }
          button();
        });
      case SkeletonLike.game:
        final cover = math.min(inner * .56, 320.0);
        bit(left, y, inner, cover, 26);
        gap(cover + 14);
        text(24, .6);
        gap(8);
        pills([.24, .3, .2], h: 28);
        gap(14);
        pills([.46, .3, .16], h: 44);
        gap(14);
        card(() {
          cardTitle();
          paragraph(4);
        });
        card(() {
          cardTitle();
          tiles(3);
        });
      case SkeletonLike.server:
        title(back: true, sub: false);
        card(() {
          row(size: 64, radius: 18, lines: 3, after: 14);
          tiles(3);
          gap(12);
          pills([.5, .4], h: 44);
        });
        card(() {
          cardTitle();
          paragraph(2);
          gap(6);
          button();
        });
        draw(SkeletonLike.people, 4);
      case SkeletonLike.phone:
        title();
        card(() {
          bit(left + inner * .25, y, inner * .5, 24 * scale);
          gap(24 * scale + 20);
          final s = math.min(68.0, inner / 3.6);
          for (var r = 0; r < 4; r++) {
            for (var c = 0; c < 3; c++) {
              bit(left + inner / 2 + (c - 1) * (s + 18) - s / 2, y, s, s, s / 2);
            }
            gap(s + 12);
          }
        });
        draw(SkeletonLike.people, 3);
      case SkeletonLike.gallery:
        card(() {
          text(20, .45);
          gap(6);
          text(13, .7);
          gap(12);
          pills([.42, .3], h: 40);
        }, pad: 16);
        draw(SkeletonLike.shots, null);
      case SkeletonLike.feedPage:
        title();
        draw(SkeletonLike.feed, 3);
      case SkeletonLike.trailers:
        title(sub: false);
        for (var i = 0; i < 3; i++) {
          card(() {
            bit(left, y, inner, inner * 9 / 16, 16);
            gap(inner * 9 / 16 + 10);
            text(15, i.isEven ? .6 : .45);
          });
        }
      case SkeletonLike.hub:
        for (var i = 0; i < 8; i++) {
          bit(12, y + i * 58, 48, 48, 16);
        }
        left += 74;
        title(sub: false);
        rows(9, size: 44, after: 18);
        left -= 74;
    }
  }

  void _numbers(int n) {
    final w = inner / n;
    for (var i = 0; i < n; i++) {
      bit(left + w * i + w * .32, y + 6, w * .36, 18 * scale);
      bit(left + w * i + w * .2, y + 14 + 18 * scale, w * .6, 10 * scale);
    }
    y += 20 + 28 * scale;
  }

  void _persons(int n) {
    final columns = wide ? 4 : 2, w = (inner - 10 * (columns - 1)) / columns;
    final h = 14 + 56 + 8 + line(13) + 2 + line(11) + 8 + 36 + 12;
    for (var i = 0; i < n; i += columns) {
      for (var c = 0; c < columns; c++) {
        final x = left + (w + 10) * c;
        add(SkeletonShape.card, x, y, w, h, 24);
        bit(x + w / 2 - 28, y + 14, 56, 56, 28);
        word(x + w * .22, y + 78, w * .56, 13);
        word(x + w * .32, y + 80 + line(13), w * .36, 11);
        bit(x + w * .14, y + h - 48, w * .72, 36, 18);
      }
      y += h + 10;
    }
  }

  /// Сім’я чи клан: логотип і назва, особиста картка, швидкі дії, вкладки, зведення.
  void _group() {
    row(size: 52, radius: 16, action: 40, after: 14);
    card(() {
      text(14, .4);
      gap(6);
      pills([.26], h: 24);
      gap(12);
      bit(right - 96, y, 96, 40, 20);
      word(left, y, inner * .2, 11.5);
      word(left, y + line(11.5), inner * .36, 18);
      gap(42);
    }, radius: 22, after: 10);
    tiles(4, h: 68, between: 8);
    gap(12);
    segmented(4);
    card(() {
      cardTitle();
      paragraph(2);
      gap(4);
      text(12, .4);
    });
    card(() {
      cardTitle();
      rows(4, size: 40);
    });
  }

  /// Бесіда: шапка, бульбашки з обох боків і поле вводу внизу.
  void _chat() {
    card(() => row(size: 40, action: 36, after: 0), pad: 8, radius: 22, after: 14);
    final end = math.max(y + 260, height - 74);
    const talk = [(false, .56, 2), (false, .4, 1), (true, .5, 1), (true, .68, 3), (false, .62, 2), (true, .36, 1), (false, .5, 1), (true, .6, 2), (false, .7, 3), (true, .44, 1)];
    for (final (own, part, lines) in talk) {
      final h = 18 + lines * line(14.5), w = inner * part;
      if (y + h > end - 10) break;
      final x = own ? right - w : left + 40;
      if (!own) bit(left, y + h - 30, 30, 30, 15);
      add(SkeletonShape.card, x, y, w, h, 18);
      for (var l = 0; l < lines; l++) {
        word(x + 12, y + 9 + l * line(14.5), (w - 24) * (l == lines - 1 ? .6 : .95), 14.5);
      }
      y += h + 10;
    }
    y = end;
    add(SkeletonShape.card, left, y, inner, 54, 27);
    bit(left + 14, y + 15, 24, 24, 12);
    bit(left + 52, y + 21, inner * .4, 13);
    bit(right - 46, y + 8, 38, 38, 19);
    y += 60;
  }

  /// Фільм: на телефоні постер посередині картки, на планшеті ліворуч від тексту.
  void _movie() {
    if (wide) {
      const poster = 220.0;
      bit(left, y, poster, poster * 1.5, 20);
      left += poster + 24;
      text(28, .6);
      gap(6);
      text(14, .4);
      gap(12);
      pills([.16, .2, .18], h: 28);
      gap(16);
      pills([.4, .2], h: 48);
      gap(18);
      paragraph(5);
      left -= poster + 24;
      y = math.max(y, poster * 1.5) + 18;
    } else {
      card(() {
        bit(left, y, 46, 46, 14);
        bit(right - 46, y, 46, 46, 14);
        gap(50);
        final w = inner * .64;
        bit(left + (inner - w) / 2, y, w, w * 1.5, 22);
        gap(w * 1.5);
      });
      text(24, .6);
      gap(4);
      text(14, .3);
      gap(10);
      pills([.16, .2, .18], h: 26);
      gap(14);
      pills([.56, .18, .18], h: 50);
      gap(16);
      paragraph(4);
      gap(10);
    }
    bit(left, y, inner, math.min(inner * 9 / 16, 460), 20);
    y += math.min(inner * 9 / 16, 460);
  }
}
