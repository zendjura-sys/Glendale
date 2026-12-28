# GameCon API 1.3.0

Базовий шлях залишається `/api/developer/v1`. У цьому пакеті файл
`gamecon-api.json` містить методи, шляхи, вимоги доступу, обмеження маршрутів,
права OAuth, події вебхуків і перелік інтеграцій. Актуальна копія на сервері
доступна без токена через `GET /api/developer/v1/catalog`. Поле `path`
додається до базового шляху без кінцевої косої риски.

## Виклики Web SDK 1.3

Завантажте `/sdk/v1/gamecon-sdk.js`. Якщо ваш застосунок уже має токен, створіть окремий клієнт без оверлею. Він не змінює активну сесію гри. Для готового оверлею з входом залишається `await GameConSDK.init(options)`.

```js
const sdk = GameConSDK.client({ token: accessToken });
const first = await sdk.posts.list(undefined, 10);
if (first.next_cursor) {
    const next = await sdk.posts.list(first.next_cursor, 10);
}
const photos = await sdk.chat.search(42, '', 'image');
```

Приклад потребує прав `posts:read` і `chat`. У каталозі `operations[].sdk_method` — назва виклику відносно `sdk`, а `access` — потрібне право або тип авторизації. Для операцій без клієнтського OAuth поле `sdk_method` дорівнює `null`. Виклики `server/*` виконуйте тільки на сервері гри. Не передавайте секрет клієнта в браузер.

- `account.me()`, `account.userinfo()`, `account.profile(username)`, `account.notifications()`, `account.friends(cursor, perPage)` — профілі, сповіщення та друзі.
- `posts.list(cursor, perPage)`, `posts.create(body, visibility)`, `account.setStatus(kind, id, note, hours)`, `account.clearStatus()` — публікації та ігровий статус.
- `overlay.get()`, `overlay.save({ enabled, prefs })`, `overlay.reset()` — серверні налаштування оверлею.
- `onlineFriends()`, `achievements()`, `leaderboard(board, { friends, order, limit })`, `submitScore(board, score, order)` — друзі, досягнення та результати. Для часу проходження вказуйте `asc` і під час запису, і під час читання.

## Нове у 1.3 — пошук у бесіді

`GET /chat/conversations/{conversation}/search` потребує права `chat`, активної участі в бесіді й увімкненого модуля повідомлень. Оновлення пакета не надає нових прав. Ліміт маршруту — 30 запитів за хвилину.

```sh
curl -G -H "Authorization: Bearer $TOKEN" --data-urlencode "q=план" --data "type=file" "$BASE/api/developer/v1/chat/conversations/42/search"
```

- `type=all` (типово) шукає за текстом, назвою вкладення і, коли ввімкнено голосовий пошук, розшифровкою. Параметр `q` містить 2–255 символів.
- `type=image` та `type=file` обмежують результати фотографіями або файлами. Можна пропустити `q` або вказати до 255 символів для пошуку за підписом чи збереженою назвою. Звичайні фотографії не зберігають імені файла.
- Масив `data` містить до 30 повідомлень від нових до старих. Відповіді в гілках, відкладені, видалені й прострочені повідомлення виключено. Для одноразових фото `url` дорівнює `null`.

JS SDK — `sdk.chat.search(42, 'план', 'file')`. Flutter — `sdk.searchMessages(42, '', type: 'image')`. Спільний клієнт PHP — `$client->searchMessages($accessToken, 42, 'план', 'file')`.

## Перехід з 1.1

Оновіть пакет за інструкцією для своєї платформи у розділі «Розробникам».
Збережіть налаштування застосунку й адресу повернення. Звичайний вхід не
потребує нових прав. Для нових методів додайте лише потрібні права в
налаштуваннях застосунку та повторіть OAuth із підтвердженням користувача.
Оновлення токена не розширює попередньої згоди. Секрет клієнта зберігайте
лише на сервері. Для мобільного клієнта використовуйте PKCE.

## Можливості акаунта

```sh
curl -H "Authorization: Bearer $TOKEN" "$BASE/api/developer/v1/me/capabilities"
```

Потрібне право `capabilities`. Відповідь містить `version`, списки
`data.modules` і `data.plugins` з полями `key`, `name`, `description`,
а також `data.family_forum` для перевірки ввімкнення модулів сімей та обговорень.
Списки залежать від акаунта. Наявність функції в застосунку не надає
дозволу на операції через API. Перевіряйте `operations[].access` окремо.
Не кешуйте відповідь між користувачами.

## Читання форуму GameCon Family

```sh
curl -H "Authorization: Bearer $TOKEN" "$BASE/api/developer/v1/groups/families/forum?category=family_help&sort=new&page=1"
```

Потрібне право `forum:read`. Доступні взаємодопомога (`family_help`),
союзи (`family_alliance`), події (`family_events`), навчання (`family_training`)
і пошук сім’ї (`family_recruiting`). Без `category` запит охоплює всі
доступні розділи форуму. Приймає `q` до 80 символів, `sort` зі значенням
`active`, `new` або `top`, `page` від 1 до 10000. До 20 тем на сторінці.
Відповідь містить словник `categories`, масив `data` із заголовками,
категоріями й лічильниками тем та `meta` з полями `current_page`,
`last_page`, `total`. Тіла повідомлень та профілі авторів не передаються.

У JS SDK викликайте `capabilities()` та `groups.forum(page)`, у Flutter
`capabilities()` та `familyForum(page: 1)`, у спільному PHP-клієнті
`capabilities($accessToken)` та `familyForum($accessToken, 1)`.
В інших клієнтах можна скористатися HTTP-запитами вище.

Для обох методів 401 означає відсутній або недійсний токен, 403 — недостатні
права, 404 — недоступну функцію, 422 — помилку параметрів, 429 — перевищення
ліміту. Не повторюйте запит з тими самими параметрами після 422.
