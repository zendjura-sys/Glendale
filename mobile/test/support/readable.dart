// Ловить «біле на білому»: малює весь екран і міряє контраст кожного видимого напису й значка за пікселями.
// Кольори з коду не допомогли б: скло, фото фону й затемнення складаються лише на готовому кадрі.
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';

/// Менше за це напис уже губиться. Норма дизайну вища (4,5:1), тут — межа «так випускати не можна».
/// 2,8, а не 3: дрібні літери на знімку блідіші за свій колір, а картка може стати просто над сонцем на фото.
const _textFloor = 2.8;

/// Значки: лише зовсім невидимі, бо тонка лінія на знімку завжди блідіша за свій колір.
const _iconFloor = 1.8;

double _linear(int v) {
  final c = v / 255;
  return c <= .04045 ? c / 12.92 : math.pow((c + .055) / 1.055, 2.4).toDouble();
}

final _table = Float64List.fromList([for (var i = 0; i < 256; i++) _linear(i)]);

double _ratio(double a, double b) => (math.max(a, b) + .05) / (math.min(a, b) + .05);

/// Перевіряє видиме зараз на екрані. [allow] — написи, які навмисно бліді (вимкнена кнопка, підказка поля).
Future<void> expectReadable(WidgetTester tester, {Set<String> allow = const {}}) async {
  // Фото фону декодуються поза часом тесту, а пелена під них проявляється 300 мс.
  await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60)));
  await tester.pump(const Duration(milliseconds: 50));
  await tester.pump(const Duration(milliseconds: 400));
  final view = tester.binding.renderViews.first;
  final density = view.flutterView.devicePixelRatio;
  final zoom = math.max(1, (3 / density).round());
  final spots = <(String, bool, Rect)>[];
  for (final element in find.byType(RichText).hitTestable().evaluate()) {
    final box = element.renderObject;
    if (box is! RenderParagraph || !box.hasSize) continue;
    final plain = box.text.toPlainText(includePlaceholders: false).trim();
    final icon = (box.text.style?.fontFamily ?? '').contains('Lucide') || (box.text.style?.fontFamily ?? '') == 'MaterialIcons';
    if (plain.isEmpty || allow.contains(plain) || (!icon && !plain.contains(RegExp(r'[\p{L}\p{N}]', unicode: true)))) continue;
    // Неактивна кнопка бліда навмисно.
    var off = false;
    element.visitAncestorElements((e) => !(off = e.widget is Semantics && (e.widget as Semantics).properties.enabled == false));
    if (off) continue;
    if (element.findAncestorWidgetOfExactType<PrimaryButton>() case final button? when button.onPressed == null || button.busy) continue;
    if (element.findAncestorWidgetOfExactType<GhostButton>()?.onPressed == null && element.findAncestorWidgetOfExactType<GhostButton>() != null) continue;
    final boxes = box.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: box.text.toPlainText().length));
    if (boxes.isEmpty) continue;
    final rect = MatrixUtils.transformRect(box.getTransformTo(null), boxes.first.toRect());
    final screen = Offset.zero & view.size;
    // Обрізані краєм екрана чи списку написи міряти нечесно: видно лише частину.
    if (rect.width < 3 || rect.height < 3 || !screen.contains(rect.topLeft) || !screen.contains(rect.bottomRight)) continue;
    spots.add((plain, icon, rect));
  }
  final failures = <String>[];
  Uint8List? png;
  await tester.runAsync(() async {
    // ignore: invalid_use_of_protected_member
    final image = await (view.debugLayer! as OffsetLayer).toImage(view.paintBounds, pixelRatio: zoom.toDouble());
    final pixels = (await image.toByteData())!.buffer.asUint8List();
    final width = image.width, height = image.height;
    if (Platform.environment['GC_FAILED_SHOTS'] != null) png = (await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
    image.dispose();
    final scale = density * zoom;
    for (final (label, icon, rect) in spots) {
      final left = (rect.left * scale).floor().clamp(0, width - 1), right = (rect.right * scale).ceil().clamp(1, width);
      final top = (rect.top * scale).floor().clamp(0, height - 1), bottom = (rect.bottom * scale).ceil().clamp(1, height);
      final light = Float64List((right - left) * (bottom - top));
      var n = 0;
      for (var y = top; y < bottom; y++) {
        for (var x = left; x < right; x++) {
          final p = (y * width + x) * 4;
          light[n++] = .2126 * _table[pixels[p]] + .7152 * _table[pixels[p + 1]] + .0722 * _table[pixels[p + 2]];
        }
      }
      light.sort();
      // Тло — найчастіша яскравість (медіана), напис — найдальша від неї, без поодиноких пікселів.
      final back = light[n ~/ 2], edge = math.max(1, n ~/ 200);
      final got = math.max(_ratio(back, light[edge]), _ratio(back, light[n - 1 - edge]));
      if (got < (icon ? _iconFloor : _textFloor)) failures.add('${icon ? 'значок U+${label.runes.first.toRadixString(16)}' : '«$label»'} — ${got.toStringAsFixed(2)}:1 у ${rect.topLeft}');
    }
  });
  final report = Platform.environment['GC_CONTRAST'];
  if (report != null) {
    File(report).writeAsStringSync([for (final f in failures) '${tester.testDescription}\t$f\n'].join(), mode: FileMode.append);
    return;
  }
  if (failures.isNotEmpty) {
    // У GitHub знімки з помилками додаються до результату перевірки.
    final dir = Platform.environment['GC_FAILED_SHOTS'];
    if (dir != null) {
      final name = tester.testDescription.replaceAll(RegExp(r'[^\p{L}\p{N}-]+', unicode: true), '_');
      Directory(dir).createSync(recursive: true);
      File('$dir/$name.png').writeAsBytesSync(png!);
    }
  }
  expect(failures, isEmpty, reason: 'Написи, яких майже не видно');
}
