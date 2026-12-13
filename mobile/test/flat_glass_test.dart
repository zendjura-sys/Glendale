import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/ui/flat_glass.dart';
import 'package:gamecon/ui/gc_id_auth_shell.dart';

void main() {
  testWidgets('Medium uses one blur across nested surfaces', (t) async {
    await t.pumpWidget(const MaterialApp(home: FlatGlass(child: FlatGlass(child: Text('GC')))));
    expect(find.byType(BackdropFilter), findsOneWidget);
  });

  testWidgets('GC ID accepts a pasted code as six digits', (t) async {
    final code = TextEditingController();
    addTearDown(code.dispose);
    await t.pumpWidget(MaterialApp(home: Scaffold(body: GcOtp(controller: code, onSubmit: () {}))));
    await t.enterText(find.byType(TextField), '123 4567');
    await t.pump();
    expect(code.text, '123456');
    for (final digit in '123456'.split('')) {
      expect(find.text(digit), findsOneWidget);
    }
  });
}
