import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/auth_greeting.dart';

void main() {
  String at(int hour, {int seed = 0, String? name}) => authGreeting(now: DateTime(2026, 12, 23, hour), seed: seed, name: name);

  test('Привітання за часом доби, на ім’я і щоразу інше', () {
    expect(at(8), startsWith('Доброго ранку'));
    expect(at(13), startsWith('Добрий день'));
    expect(at(20), startsWith('Доброго вечора'));
    expect(at(2), startsWith('Нічна зміна'));
    expect({for (var i = 0; i < 6; i++) at(20, seed: i)}, hasLength(3));
    expect(at(20, name: 'Марк'), 'Доброго вечора, Марк!');
    expect(at(20, seed: 1, name: 'Марк'), 'З поверненням, Марк!');
    expect(at(20, name: ' '), startsWith('Доброго вечора!'));
  });
}
