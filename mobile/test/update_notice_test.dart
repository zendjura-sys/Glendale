import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/offline.dart';
import 'package:gamecon/theme.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  tearDown(() => Api.updateAt.value = null);

  test('оголошення видно від 15 хвилин до 1 хвилини перед оновленням', () {
    final now = DateTime(2026, 12, 26, 3);
    ({bool on, Duration? next}) left(Duration d) => UpdateNoticePill.at(now.add(d).millisecondsSinceEpoch ~/ 1000, now);
    expect(left(const Duration(hours: 1)), (on: false, next: const Duration(minutes: 45)));
    expect(left(const Duration(minutes: 15)), (on: true, next: const Duration(minutes: 14)));
    expect(left(const Duration(minutes: 1)), (on: false, next: null));
    expect(left(const Duration(minutes: -3)).on, isFalse);
    expect(UpdateNoticePill.at(null, now).on, isFalse);
  });

  testWidgets('сервер сказав час — оголошення з’явилося; скасували — зникло', (tester) async {
    await tester.pumpWidget(MaterialApp(theme: gameConTheme(), home: const Center(child: UpdateNoticePill())));
    expect(find.textContaining('сайт оновиться'), findsNothing);
    Api.updateAt.value = DateTime.now().add(const Duration(minutes: 10)).millisecondsSinceEpoch ~/ 1000;
    await tester.pump();
    expect(find.textContaining('сайт оновиться'), findsOneWidget);
    Api.updateAt.value = null;
    await tester.pump();
    expect(find.textContaining('сайт оновиться'), findsNothing);
  });
}
