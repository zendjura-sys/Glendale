# Google Play: GameCon+ в приложении и проверка модераторами

## Каналы распространения

Правила ниже относятся к сборке Google Play. В CI телефонный AAB и Wear OS собираются без флага прямой оплаты. Для APK с сайта команда сборки — `flutter build apk --release --flavor phone --dart-define=GC_DIRECT_APK=true`. Эту сборку нельзя отправлять в Google Play.

Прямой APK использует разовую оплату monobank для GameCon+ на месяц или год, Студія+, Клан+ и номеров. Сначала разверните сервер и настройте эквайринг monobank и вебхук как для сайта. Карты и автопродление в APK не подключаются.

Внутренний API требует токен пользователя. Заголовок `X-GameCon-Distribution: direct-apk` обозначает канал и не удостоверяет происхождение приложения. Методы не входят в публичный Web SDK.

- `POST /api/v1/direct/billing/{plans|phone}/{product}/quote` возвращает название, скидку, расход с баланса и остаток к оплате в копейках.
- `POST /api/v1/direct/billing/{plans|phone}/{product}/purchase` принимает согласие, ожидаемую сумму и расход с баланса, а также данные клана или номера для соответствующего товара. Если сумма изменилась, пользователь должен подтвердить её заново.
- `POST /api/v1/direct/billing/orders/{order}` сверяет свой заказ с банком. Доступ выдаёт сервер. Возврат из браузера сам по себе покупку не подтверждает.

## Как устроено (мультиплатформенный аккаунт)

- GameCon+ привязан к **аккаунту GameCon**: купленный на сайте или в приложении, он действует везде.
- В сборке Google Play GameCon+ покупается **только через Google Play Billing** (`mobile/lib/play_billing.dart`,
  пакет `in_app_purchase` 3.3 + `in_app_purchase_android` 0.5.4 = **Play Billing Library 8**). Цены, периоды
  и пробные периоды показывает Google Play (ProductDetails); сервер отдаёт только ID подписок и `account_id`
  (`GET /api/v1/google-play` → obfuscatedAccountId).
- Каждую покупку проверяет сервер: токен → `POST /api/v1/google-play/verify` → Google Play Developer API
  (subscriptionsv2) → acknowledge → доступ в `plus_grants`. Приложение само доступ не включает.
- Продления, отмены и возвраты приходят через RTDN (Pub/Sub) и ежедневную проверку `billing:tick`.
- Статус: `GET /api/v1/user/subscription-status` (`is_pro`, `expires_at`, `plan_name`, `style`; для подписки
  из Google Play — `store`, `auto_renew`, `manage_url` на страницу подписки в Google Play).
- В приложении: Меню → GameCon+ — преимущества, статус, планы Google Play, «Відновити покупки»,
  «Керувати підпискою в Google Play», «Перевірити статус».

Код: `mobile/lib/play_billing.dart`, `mobile/lib/subscription.dart`, `app/Services/Billing/GooglePlay.php`,
`Api/GooglePlayController`, `GooglePlayRtdnController`. Тест `tests/Feature/AppSubscriptionStatusTest.php`
проверяет, что в ответах для приложения нет цен сайта, ссылок на оплату сайта и донат-сервисов.

## Номера телефона в приложении

- Красивый номер (+777) покупается тоже только через Google Play: разовые товары `phone_regular`, `phone_bronze`,
  `phone_silver`, `phone_gold`, `phone_platinum`, `phone_diamond` — цена по уровню номера задаётся в Play Console
  (скидка GameCon+ действует только на сайте).
- Приложение: проверка номера и «Підібрати» — через мост (`/api/v1/site/phone/check|suggest`), затем
  `POST /api/v1/google-play/phone/hold` бронирует номер и отдаёт `profile_id` → покупка с obfuscatedAccountId и
  obfuscatedProfileId → `POST /api/v1/google-play/phone/verify`: сервер проверяет покупку (purchases.products),
  включает именно забронированный номер и списывает покупку (consume). Если бронь пропала, покупка не
  подтверждается — Google вернёт деньги сам через 3 дня. Возврат (RTDN voided) освобождает номер.
- Включение: Админка → Інтеграції → Google Play → «Продавати номери телефону в застосунку».

## Актуальные требования Google (октябрь 2026)

- С 31 августа 2026 новые приложения и обновления должны использовать **Play Billing Library 8+**
  (продление по запросу — до 1 ноября 2026). У нас PBL 8.0.0 — требование выполнено.
- Внешние ссылки на оплату и альтернативный биллинг Google разрешает лишь в отдельных программах (ЕЭЗ,
  Великобритания, США) с отдельной регистрацией и комиссией — мы ими **не пользуемся**: в приложении только
  Google Play Billing.

## Включить продажу (один раз, владелец)

1. Play Console → Монетизация → Подписки: создать подписку с ID `gamecon_plus` (или свой — тогда указать его
   в админке), базовые планы (например, месяц и год), по желанию — пробный период.
2. Play Console → Пользователи и разрешения: дать сервисному аккаунту (Firebase или отдельный) права
   «Просмотр финансовых данных» и «Управление заказами и подписками».
3. Play Console → Монетизация → Настройки монетизации → Real-time developer notifications: Pub/Sub-топик
   с push-подпиской на адрес из Админка → Інтеграції → Google Play (`…/billing/google-play/rtdn?token=…`).
4. Админка → Інтеграції → Google Play: ключ сервисного аккаунта (или оставить ключ Firebase), ID подписок,
   включить «Продавати GameCon+ у застосунку».
5. Проверить покупку тестовым аккаунтом (Play Console → Тестирование лицензий) во внутреннем тесте.

## Ответы на отзывы Google Play (Админка → Відгуки Google Play)

Работает тем же сервисным аккаунтом, что и покупки (Админка → Інтеграції → Google Play). Продажи для этого включать не нужно.

1. Google Cloud Console → проект сервисного аккаунта → включить **Google Play Android Developer API** (если ещё не включён).
2. Play Console → **Пользователи и разрешения** → сервисный аккаунт → дать право **«Ответы на отзывы»** (Reply to reviews)
   для приложения GameCon. Права начинают действовать не сразу.
3. Открыть Админка → Відгуки Google Play. Если прав не хватает, страница скажет об этом.

Ограничения Google: API отдаёт только отзывы с текстом, только из рабочей версии и только за последние 7 дней; ответ до
350 символов; 200 чтений в час и 2000 ответов в сутки. Поэтому список лежит в кеше 10 минут. Ответ отправляет только
человек кнопкой, в журнал пишутся автор и текст ответа.

## Безопасность данных (Data safety): скорость запуска

С версии 1.2612.12.0 приложение примерно в одном запуске из десяти отправляет `POST /api/v1/app/start`: платформа, версия,
класс устройства (low/mid/high), время до первого экрана и до свежей ленты. Без аккаунта, IP и модели телефона.

В Play Console → Содержание приложения → Безопасность данных отметить: **Информация о приложении и его работе → Диагностика**
(Diagnostics) — собирается, не передаётся третьим лицам, шифруется при передаче, **необязательно** (выключатель:
Настройки → Застосунок → «Анонімна статистика швидкості»), цель — «Аналитика». К личности не привязывается.

С версии 1.2612.12.6 запросы несут заголовок `X-Screen` — раздел на экране (например, `music`). Сервер считает только, сколько
людей за день открыли раздел: без имён и аккаунта в записи. Это **Действия в приложении → Взаимодействие с приложением**, цель —
«Аналитика», третьим лицам не передаётся.

## Play Integrity: сигнал против ботов

По умолчанию **выключено**. Google подтверждает, что вход или регистрацию отправило настоящее приложение GameCon. Это только
сигнал: никого не блокирует, а добавляет вес в очереди новичков (Админка → Модерація) и запись в журнал антиспама.
Телефон без сервисов Google, старая версия приложения и сбой Google веса не добавляют.

Включить один раз:

1. Google Cloud Console → проект сервисного аккаунта → **APIs & Services** → включить **Google Play Integrity API**.
2. Play Console → GameCon → **Защита с помощью Google Play** (Protected with Play) → **Play Integrity API** → привязать этот
   же проект Google Cloud (Link Cloud project).
3. Google Cloud Console → главная страница проекта → скопировать **номер проекта** (только цифры, это не ID проекта).
4. Админка → Інтеграції → Google Play → поле «Номер проєкту Google Cloud (Play Integrity)».
5. Админка → Android → отпечатки подписи (SHA-256): должны быть указаны и подпись Google Play, и подпись APK с сайта. Без них
   сервер не судит о подписи, а с неполным списком APK с сайта получил бы лишний вес.
6. Выпустить версию приложения с Play Integrity и только потом включить плагин «Перевірка застосунку Google»
   (Админка → Плагіни → Безпека).

Бесплатный лимит Google: 10 000 запросов токена и 10 000 расшифровок в сутки. При исчерпании сервер 15 минут не просит новых
проверок, вход работает как обычно. Отключить: выключить плагин. Токены на сервере не хранятся, почта в Google не передаётся
(только SHA-256 от действия, адреса и одноразового ключа).

## Чего в приложении быть не должно (иначе бан)

1. Оплаты мимо Google Play Billing: ссылок и WebView на `/plus`, `/pricing`, `/plus/billing`, донат-сервисы.
2. Цен сайта и своих цен — в приложении только цены, которые вернул Google Play.
3. Текстов в духе «купите на сайте», «на сайте дешевле».

Эти правила продублированы в `AGENTS.md`, `docs/web-vs-app-checklist.md` и в начале `subscription.dart`.

## Тестовый аккаунт для модераторов

На сервере (после деплоя):

```bash
cd /var/www/gamecon
php artisan plus:review-account
```

Команда создаст или обновит аккаунт `play-review@gamecon.online` с подтверждённой почтой и GameCon+
на 365 дней и **один раз** покажет новый пароль. Чтобы только продлить GameCon+, не меняя пароль:
`php artisan plus:review-account --keep-password`. Перед каждой отправкой версии на проверку
убедитесь, что срок не истекает в ближайшие недели.

## Текст для Play Console → App content → App access

Выберите **«All or some functionality is restricted»** → **Add new instructions**:

- **Name:** GameCon+ test account
- **Username:** `play-review@gamecon.online`
- **Password:** (пароль из команды выше)
- **Any other information required to access your app:**

```
GameCon is a multi-platform social network for gamers. Accounts are shared between our
website and this Android app. Optional premium features (GameCon+) are granted to the user
account. In the app GameCon+ is sold only through Google Play Billing (subscriptions); there are
no links to external payment pages.

We provide pre-activated test credentials so the review team can test all GameCon+ features
directly without payment. Sign in with the email and password above on the login screen
("Email" sign-in). The GameCon+ status is shown in Menu → GameCon+ ("Check status" refreshes
it from the server).

The account has no two-factor authentication.
```

Если у аккаунта включена двухфакторная проверка, модератор не сможет войти: не включайте её
на этом аккаунте. Проверяющие Google обычно заходят из США: если в Админка → «Блокування країн»
закрыты какие-то страны, убедитесь, что США среди них нет.
