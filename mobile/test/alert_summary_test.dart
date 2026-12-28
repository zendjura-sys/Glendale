import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/alerts.dart';

void main() {
  test('Без офіційних даних не пишемо «тривог немає»', () {
    expect(alertSummary(active: 0, threatened: 0, stale: true), isNot(contains('тривог немає')));
    expect(alertSummary(active: 0, threatened: 6, stale: true), contains('6'));
    expect(alertSummary(active: 0, threatened: 6, stale: false), contains('6'));
    expect(alertSummary(active: 2, threatened: 6, stale: false), 'Зараз тривога в 2 регіонах');
    expect(alertSummary(active: 0, threatened: 0, stale: false), 'Зараз тривог немає');
  });
}
