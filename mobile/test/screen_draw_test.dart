import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/call_stage.dart';
import 'package:gamecon/screen_draw.dart';
import 'package:gamecon/theme.dart';
import 'package:material_ui/material_ui.dart';

import 'support/shots.dart';

/// Малювання на екрані друга (T98).
void main() {
  setUpAll(loadShotFonts);

  var now = 0;
  late List<Map<String, dynamic>> sent;
  late ScreenDraw me;
  void from(String who, Object? message) => me.receive(who, utf8.encode(jsonEncode(message)));

  setUp(() {
    now = 1000000;
    sent = [];
    me = ScreenDraw((b) => sent.add(jsonDecode(utf8.decode(b)) as Map<String, dynamic>), clock: () => now)..start('u2');
  });

  test('без дозволу не малюємо й чужого не показуємо', () {
    me.begin('u1', DrawTool.pencil, Offset.zero);
    from('u3', {'t': 's', 'to': 'u1', 'id': 'a', 'k': 'p', 'p': [[0, 0]]});
    expect(sent, isEmpty);
    expect(me.on('u1'), isEmpty);
  });

  test('формат той самий, що на сайті; слід зникає за три секунди', () {
    from('u1', {'t': 'on', 'on': true});
    me.begin('u1', DrawTool.arrow, const Offset(0.1, 0.2));
    me.move(const Offset(1.4, 0.5));
    expect(sent.single['p'], [[0.1, 0.2]]);
    expect(sent.single['k'], 'a');
    from('u3', {'t': 's', 'to': 'u1', 'id': 'b', 'k': 'p', 'p': [[0.5, 0.5], [1, 1]]});
    expect(me.on('u1').first.points, const [Offset(0.1, 0.2), Offset(1, 0.5)]);
    expect(me.on('u1').last.points, const [Offset(0.5, 0.5), Offset(1, 1)]);
    now += 3000;
    expect(me.on('u1'), isEmpty);
    me.reset();
  });

  testWidgets('не частіше двадцяти разів на секунду', (tester) async {
    from('u1', {'t': 'on', 'on': true});
    me.begin('u1', DrawTool.pencil, Offset.zero);
    for (var i = 1; i <= 200; i++) {
      me.move(Offset(i / 200, (i % 7) / 7));
      now += 5;
      await tester.pump(const Duration(milliseconds: 5));
    }
    expect(sent.length, lessThanOrEqualTo(20));
    now += 200;
    await tester.pump(const Duration(milliseconds: 200));
    now += 200;
    await tester.pump(const Duration(milliseconds: 200));
    expect([for (final m in sent) ...m['p'] as List].length, 201);
  });

  test('дозвіл: питають — відповідаємо, забрали — слідів немає', () {
    from('u1', {'t': '?'});
    expect(sent, isEmpty);
    me.allow(true);
    from('u1', {'t': '?'});
    expect(sent, [{'t': 'on', 'on': true}, {'t': 'on', 'on': true}]);
    from('u1', {'t': 's', 'to': 'u2', 'id': 'a', 'k': 'p', 'p': [[0, 0]]});
    expect(me.on('u2'), hasLength(1));
    me.closed('u2');
    expect(me.on('u2'), isEmpty);
    expect(sent.last, {'t': 'on', 'on': false});
  });

  test('сміття й завал не проходять', () {
    me.allow(true);
    for (final bad in [null, 5, [], {'t': 's'}, {'t': 's', 'to': 'u2', 'id': 'a', 'p': [['x', 1], 4]}]) {
      from('u9', bad);
    }
    me.receive('u9', [255, 1, 2]);
    expect(me.on('u2'), isEmpty);
    for (var i = 0; i < 500; i++) {
      from('u9', {'t': 's', 'to': 'u2', 'id': '$i', 'k': 'p', 'p': [[0, 0]]});
    }
    expect(me.on('u2').length, lessThanOrEqualTo(30));
  });

  test('кадр із полями й колір як на сайті', () {
    expect(frameRect(const Size(400, 400), const Size(1600, 900)), const Rect.fromLTWH(0, 87.5, 400, 225));
    expect(frameRect(const Size(400, 400), const Size(900, 1600)), const Rect.fromLTWH(87.5, 0, 225, 400));
    expect(frameRect(const Size(400, 400), Size.zero), Rect.zero);
    expect(drawColor('u1'), isNot(drawColor('u2')));
  });

  testWidgets('дотики: вимкнений олівець їх пропускає, поворот посеред малювання точок не зсуває', (tester) async {
    tester.view.physicalSize = const Size(800, 900);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final frame = ValueNotifier(const Size(16, 9));
    var under = 0;
    DrawTool? tool;
    late StateSetter redraw;
    await tester.pumpWidget(RepaintBoundary(
      key: const ValueKey('shot'),
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: gameConTheme(),
        home: Scaffold(
          backgroundColor: Colors.black,
          body: StatefulBuilder(builder: (context, set) {
            redraw = set;
            return Column(children: [
              SizedBox(height: 50, child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [DrawToolButtons(tool: tool, onPick: (t) => set(() => tool = t))])),
              SizedBox(
                width: 400,
                height: 400,
                child: Stack(fit: StackFit.expand, children: [
                  GestureDetector(onTap: () => under++, child: const Center(child: AspectRatio(aspectRatio: 16 / 9, child: ColoredBox(color: Color(0xFF35507A))))),
                  DrawLayer(draw: me, sharer: 'u1', frame: frame, tool: tool),
                ]),
              ),
            ]);
          }),
        ),
      ),
    ));
    from('u1', {'t': 'on', 'on': true});
    await tester.pump();
    await tester.tapAt(const Offset(200, 250));
    expect(under, 1);
    await tester.tap(find.byTooltip('Стрілка'));
    await tester.pump();
    // Кадр 16:9 у квадраті 400: зверху й знизу поля по 87,5. Дотик у полі не малює.
    await tester.tapAt(const Offset(200, 60));
    expect(me.on('u1'), isEmpty);
    final finger = await tester.startGesture(const Offset(100, 250));
    await finger.moveTo(const Offset(300, 200));
    await tester.pump(const Duration(milliseconds: 16));
    expect(under, 1);
    expect(me.on('u1').single.points, const [Offset(0.25, 0.5), Offset(0.75, 0.2778)]);
    from('u3', {'t': 's', 'to': 'u1', 'id': 'b', 'k': 'p', 'p': [[0.1, 0.8], [0.2, 0.7], [0.35, 0.85], [0.5, 0.75]]});
    await tester.pump(const Duration(milliseconds: 16));
    await saveShot(tester, 'screen_draw');
    frame.value = const Size(9, 16);
    await finger.moveTo(const Offset(200, 250));
    expect(me.on('u1').first.points.last, const Offset(0.5, 0.5));
    // Дозвіл забрали, палець ще на екрані.
    from('u1', {'t': 'on', 'on': false});
    await finger.moveTo(const Offset(220, 300));
    await finger.up();
    expect(me.on('u1'), isEmpty);
    redraw(() => tool = null);
    now += 5000;
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    me.reset();
    await tester.pumpWidget(const SizedBox());
  });
}
