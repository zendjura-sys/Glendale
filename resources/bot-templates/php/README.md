# Стартовий бот GameCon (PHP)

Без Composer і залежностей: PHP 8.2+ з розширеннями sodium і curl (є в більшості збірок).
Перевірка підписів, команди `/ping`, `/roll` з кнопкою «Ще раз», `/mute` (тайм-аут через API модерації)
і прийом подій з вебхука.

## Запуск

1. На gamecon.online/developers створіть застосунок, увімкніть бота й створіть токен.
2. `cp .env.example .env` і заповніть: ID застосунку, токен `gcb_…`, публічний ключ.
3. `php register.php` — зареєструвати команди.
4. Розробка: `php -S 127.0.0.1:3000 -t public`. Сервер: nginx + php-fpm з коренем `public/` і https.
5. У порталі: Interactions Endpoint URL `https://ваш-домен/interactions`, вебхук подій `https://ваш-домен/events`.

## Структура

- `src/GameCon.php` — підписи й REST-клієнт (`request`, `send`).
- `src/Commands.php` — опис команд і обробники.
- `public/index.php` — точка входу.

Для `/mute` дайте боту право «Тимчасово забороняти писати (тайм-аут)». Власника й адміністраторів групи бот не обмежує.

Документація: https://gamecon.online/developers/bots
