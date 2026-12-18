// Швидка прокрутка: фото декодуються під розмір на екрані, а не в повному розмірі.
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/widgets.dart';

void main() {
  test('аватарка 40 px на екрані ×3 — декодування 128 px, а не повне фото', () {
    expect(NetImage.decodeWidth(40, 40, 3), 128);
  });

  test('картка на всю ширину: більша сторона, округлено вгору до 64', () {
    expect(NetImage.decodeWidth(360, 200, 2.75), 1024);
  });

  test('невідомий розмір чи завеликий — без обмеження', () {
    expect(NetImage.decodeWidth(double.infinity, double.infinity, 3), isNull);
    expect(NetImage.decodeWidth(0, 0, 3), isNull);
    expect(NetImage.decodeWidth(1600, 900, 3), isNull);
  });

  test('висота задана, ширина невідома — береться висота', () {
    expect(NetImage.decodeWidth(double.infinity, 100, 2), 256);
  });
}
