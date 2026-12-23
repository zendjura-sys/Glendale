import 'i18n.dart';

/// Привітання на екрані входу: за часом доби на телефоні, щоразу інше, і на ім’я, якщо акаунт уже збережено.
/// Ті самі фрази — на сайті (resources/js/lib/greeting.ts), переклади перевірені в lang/glossary.json.
String authGreeting({required DateTime now, required int seed, String? name}) {
  final part = switch (now.hour) {
    >= 5 && < 11 => 0,
    >= 11 && < 17 => 1,
    >= 17 && < 23 => 2,
    _ => 3,
  };
  if (name != null && name.trim().isNotEmpty) {
    final who = {'name': name.trim()};
    if (seed.isOdd) return tr('З поверненням, {name}!', who);
    return switch (part) {
      0 => tr('Доброго ранку, {name}!', who),
      1 => tr('Добрий день, {name}!', who),
      2 => tr('Доброго вечора, {name}!', who),
      _ => tr('Не спиться, {name}?', who),
    };
  }
  final phrases = [
    ...switch (part) {
      0 => [tr('Доброго ранку! Лобі вже відкрите'), tr('Доброго ранку! Хто сьогодні в грі?')],
      1 => [tr('Добрий день! Час на гру?'), tr('Добрий день! Команда вже збирається')],
      2 => [tr('Доброго вечора! Лобі чекає на вас'), tr('Доброго вечора! Зіграємо?')],
      _ => [tr('Нічна зміна? Ми теж не спимо'), tr('Ще одна гра — і спати?')],
    },
    tr('Готові до нової гри?'),
  ];
  return phrases[seed % phrases.length];
}
