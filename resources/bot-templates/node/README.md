# Стартовий бот GameCon (Node.js)

Без залежностей: потрібен лише Node.js 22+ (вбудований WebSocket). Усередині — бібліотека `gamecon.js`. Перевірка підписів, команди `/ping`, `/roll` з кнопкою
«Ще раз», `/mute` (тайм-аут через API модерації) і прийом подій з вебхука.

## Запуск

1. На gamecon.online/developers створіть застосунок, увімкніть бота й створіть токен.
2. `cp .env.example .env` і заповніть: ID застосунку, токен `gcb_…`, публічний ключ.
3. `npm run register` — зареєструвати команди.
4. `npm start` — сервер на порту 3000.
5. Дайте серверу публічну адресу https (nginx + Let’s Encrypt, див. документацію «Розміщення на VDS»)
   і вкажіть у порталі Interactions Endpoint URL: `https://ваш-домен/interactions`.
   Для подій — адресу вебхука `https://ваш-домен/events` і секрет у `.env`.

## Без сервера: шлюз реального часу

Немає домену й https? Запустіть бота через шлюз — він сам підключиться до GameCon по WebSocket
(як бот Discord через Gateway) і отримуватиме команди, кнопки й повідомлення:

```bash
npm run register
npm run gateway
```

У порталі для цього **не** задавайте Interactions Endpoint URL і не вмикайте конструктор.
Після обриву зв’язку клієнт перепідключиться сам і дочитає пропущені події (до 24 годин).

```js
import { Client } from './gamecon.js';

const client = new Client(); // токен — з GAMECON_TOKEN
client.on('ready', (me) => console.log('Увійшов як', me.username));
client.on('messageCreate', (m) => m.content === '!ping' && client.reply(m, 'Понг!'));
client.on('interaction', (i) => i.reply('Привіт!'));
client.login();
```

## Структура

- `src/gamecon.js` — бібліотека: `Client` (шлюз, події, `send`, `reply`), `Interaction` (`reply`, `defer`, `update`, `followUp`), REST `api` і перевірка підписів.
- `src/gateway.js` — бот через шлюз, без власного сервера.
- `src/commands.js` — опис команд і обробники. Нова команда: опис + функція, потім `npm run register`.
- `src/index.js` — HTTP-сервер: `/interactions`, `/events`, `/health`.

## Права

Для `/mute` під час встановлення бота дайте право «Тимчасово забороняти писати (тайм-аут)».
Власника й адміністраторів групи бот не обмежує.

Документація: https://gamecon.online/developers/bots
