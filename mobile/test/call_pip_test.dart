import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/call_pip.dart';
import 'package:gamecon/call_stage.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  const channel = MethodChannel('gamecon/pip');

  testWidgets('у віконці — лише відео, а сторінка під ним лишається в розмірі екрана', (tester) async {
    final sent = <Object?>[];
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(channel, (call) async => sent.add(call.arguments));
    CallPip.instance.attach(force: true);
    await tester.pump();
    // Дзвінка немає — система не повинна відкривати віконце.
    expect((sent.single! as Map)['active'], isFalse);

    Future<void> mode(bool inside) async {
      await messenger.handlePlatformMessage(channel.name, const StandardMethodCodec().encodeMethodCall(MethodCall('mode', inside)), (_) {});
      await tester.pump();
    }

    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(400, 800);
    addTearDown(tester.view.reset);
    final page = GlobalKey();
    await tester.pumpWidget(MaterialApp(builder: (_, child) => CallPipFrame(child: child!), home: Scaffold(key: page, body: const Text('стрічка'))));
    expect(find.byType(PipVideo), findsNothing);

    tester.view.physicalSize = const Size(150, 200);
    await mode(true);
    expect(find.byType(PipVideo), findsOneWidget);
    expect(tester.getSize(find.byType(PipVideo)), const Size(150, 200));
    expect(page.currentContext!.size, const Size(400, 800));

    tester.view.physicalSize = const Size(400, 800);
    await mode(false);
    expect(find.byType(PipVideo), findsNothing);
    expect(find.text('стрічка'), findsOneWidget);
  });
}
