import { tr } from '@/lib/i18n';

/** Привітання на сторінці входу: за часом доби й щоразу інше. Ті самі фрази — у mobile/lib/auth_greeting.dart. */
export function authGreeting(hour: number, seed: number): string {
    const phrases =
        hour >= 5 && hour < 11
            ? [
                  tr('Доброго ранку! Лобі вже відкрите'),
                  tr('Доброго ранку! Хто сьогодні в грі?'),
              ]
            : hour >= 11 && hour < 17
              ? [
                    tr('Добрий день! Час на гру?'),
                    tr('Добрий день! Команда вже збирається'),
                ]
              : hour >= 17 && hour < 23
                ? [
                      tr('Доброго вечора! Лобі чекає на вас'),
                      tr('Доброго вечора! Зіграємо?'),
                  ]
                : [
                      tr('Нічна зміна? Ми теж не спимо'),
                      tr('Ще одна гра — і спати?'),
                  ];
    phrases.push(tr('Готові до нової гри?'));

    return phrases[seed % phrases.length];
}
