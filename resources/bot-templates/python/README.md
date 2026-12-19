# Стартовий бот GameCon (Python)

Flask + PyNaCl. Перевірка підписів, команди `/ping`, `/roll` з кнопкою «Ще раз», `/mute`
(тайм-аут через API модерації) і прийом подій з вебхука.

## Запуск

1. На gamecon.online/developers створіть застосунок, увімкніть бота й створіть токен.
2. `python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt`
3. `cp .env.example .env` і заповніть: ID застосунку, токен `gcb_…`, публічний ключ.
4. `python register.py` — зареєструвати команди.
5. Розробка: `python app.py`. Сервер: `gunicorn -b 127.0.0.1:3000 -w 2 app:app` за nginx з https.
6. У порталі: Interactions Endpoint URL `https://ваш-домен/interactions`, вебхук подій `https://ваш-домен/events`.

## Структура

- `gamecon.py` — підписи й REST-клієнт (`api`, `send`).
- `commands.py` — опис команд і обробники. Нова команда: опис у `DEFINITIONS` + функція в `HANDLERS`, потім `python register.py`.
- `app.py` — HTTP-сервер.

Для `/mute` дайте боту право «Тимчасово забороняти писати (тайм-аут)». Власника й адміністраторів групи бот не обмежує.

Документація: https://gamecon.online/developers/bots
