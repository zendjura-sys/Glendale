# GameCon — технічна специфікація для Codex

Довідник «з нуля»: що це за проєкт, з чого складається, якими інструментами збирається й перевіряється.
Правила (що можна й не можна) — у [`AGENTS.md`](../AGENTS.md). Журнал змін і **список того, що лишилось** —
у [`CODEX_WORKLOG.md`](CODEX_WORKLOG.md). Детальна карта зв’язків — у [`ARCHITECTURE.md`](ARCHITECTURE.md).

Оновлено: 2026-12-13.

---

## 1. Продукт

**GameCon** (gamecon.online) — соцмережа для геймерів українською. Розділи: стрічка й «Лобі» з живими
блоками, друзі, повідомлення й дзвінки, спільноти (як сервери Discord), сім’ї / клани / гільдії
(RP-сервери, кіберспорт, MMO), ігри й сервери, турніри й ліги, LiveCast і GameCast (ефіри), «Моменти»
(кліпи), кіно й серіали з озвучками, музика, фото, події, квести, сезони, магазин і GameCon+.

**Одна база й один бекенд** обслуговують чотири клієнти:

| Клієнт                | Де в репозиторії                 | Як говорить із сервером                                          |
| --------------------- | -------------------------------- | ---------------------------------------------------------------- |
| Сайт                  | `resources/js` (Inertia + React) | Inertia-сторінки, `fetch` до тих самих контролерів               |
| Android-застосунок    | `mobile/` (Flutter)              | `/api/v1/*` і «міст» `/api/v1/site/*` (ті самі контролери сайту) |
| Годинник Wear OS      | `mobile/` (flavor `wear`)        | те саме API                                                      |
| ПК-програма (Windows) | `pc/` (Electron)                 | те саме API + нативні можливості (оверлей, студія, HUD)          |

**Режими** (Геймер / Класика / Пригоди / Кіноман / Мінімал) визначають, які розділи людина бачить.
Розділи вмикаються **модулями** (`config/modules.php`, `module:<ім’я>`), дрібні функції — **плагінами**
(`config/plugins.php`, `Plugins::ensure`). Нема розділу в режимі — нема й сторінок, віджетів, сповіщень.

---

## 2. Стек і версії

### 2.1. Сервер

- **PHP 8.3+**, **Laravel 13** (`laravel/framework ^13.17`).
- Вхід і безпека: **Fortify** (2FA, passkeys `@laravel/passkeys`), власна система акаунтів **GC ID**.
- Реалтайм: **Laravel Reverb** (WebSocket) + **Laravel Echo** на клієнтах.
- Черги й кеш: **Redis**; БД: **MariaDB**. Фонові процеси — systemd `gamecon-queue`, `gamecon-reverb`,
  `gamecon-scheduler` (`deploy/systemd`), розклад у `routes/console.php`.
- Inertia: `inertiajs/inertia-laravel ^3`; типізовані маршрути для TS — **Wayfinder** (`laravel/wayfinder`).
- Бібліотеки: `intervention/image` (зображення), `james-heinrich/getid3` (метадані аудіо/відео),
  `chillerlan/php-qrcode` (QR), `maxmind-db/reader` (геолокація).
- Голос і відео: **LiveKit** (окремий сервер, `deploy/livekit`), edge-вузол — `deploy/edge`, `docs/edge.md`.
- Push: Firebase Cloud Messaging (застосунок) і Web Push VAPID (сайт).
- Інструменти розробки: **Pint** (стиль PHP), **Larastan/PHPStan** (`phpstan.neon`), **PHPUnit 12**,
  Pail, Sail, Collision, Mockery, Faker.

Обсяг: ~270 моделей (`app/Models`), ~290 міграцій, ~290 файлів тестів у `tests/Feature`,
маршрути — `routes/web.php` (~1600 рядків `Route::`), `routes/api.php` (~1300), `routes/settings.php` та ін.

### 2.2. Сайт (JS/TS)

- **React 19** + **TypeScript 7**, **Inertia 3** (`@inertiajs/react`, `@inertiajs/vite`).
- **Node.js 26 LTS** (CI і сервер; підійде й 22.18+ чи 24.11+ — `engines` у `package.json`).
- Збирач — **Vite 8** через **Vite+** (`vite-plus`, команда `vp`): `vp dev`, `vp build`, `vp check`
  (лінт і формат). Плагіни у `vite.config.ts`: `laravel-vite-plugin`, Inertia, `@vitejs/plugin-react`,
  **React Compiler** (`babel-plugin-react-compiler` через `@rolldown/plugin-babel`), `@tailwindcss/vite`,
  Wayfinder (`@laravel/vite-plugin-wayfinder`, генерує `resources/js/wayfinder`, `resources/js/routes`, `resources/js/actions`).
- Стилі: **Tailwind CSS 4**, `tw-animate-css`, `class-variance-authority`, `clsx`, `tailwind-merge`;
  шрифти `@fontsource-variable/onest` (основний), Manrope, Montserrat, Unbounded.
- UI: **Radix UI** (dialog, dropdown, select, tooltip…), частина компонентів — **VKUI** (`@vkontakte/vkui`,
  імпорт по компонентах через alias на `dist/cssm`), іконки **lucide-react**, тости **sonner**.
- Рух: **motion** (`motion/react`, з `useReducedMotion`), плавний скрол **lenis**.
- Реалтайм: `laravel-echo` + `pusher-js` (протокол Reverb), `@laravel/echo-react`.
- Голос/відео: **livekit-client**; шумодав — `@sapphi-red/web-noise-suppressor` (RNNoise WASM) і
  `deepfilternet3-noise-filter` (модель з нашого сервера) — спільний `lib/noise.ts`.
- Карти: `d3-geo`, `topojson-client`, `world-atlas`. Push: `firebase`. QR: `qrcode-generator`. OTP: `input-otp`.
- Окремий бандл SDK для оверлеїв і вбудовувань — `vite.sdk.config.ts` (`npm run sdk:build`).
- Структура: `resources/js/pages/<розділ>` (~95 розділів), `components`, `layouts`, `hooks`, `lib`
  (у т. ч. `lib/i18n`), `types`, `sdk`.

### 2.3. ПК-програма (`pc/`)

- **Electron 45**, збирання **electron-vite 6** (main / preload / renderer), інсталятор — **electron-builder 26**
  (Squirrel для Windows, `npm run dist:win`), CI — `.github/workflows/pc-build.yml`.
- Renderer: React 19, Tailwind 4, lucide-react, livekit-client; TypeScript ~5.9; тести **Vitest 3** (`pc/test`).
- Нативний модуль **Rust** через **napi-rs** (`pc/native`, `lib.rs` → `gamecon-core.*.node`): гра у фокусі,
  метрики заліза, оверлей тощо; `npm run native:build`.
- Студія LiveCast (аналог OBS) — `pc/src/renderer/src/studio`:
    - `engine.ts` — рушій (полотно 16:9 і 9:16, сцени, джерела, Web Audio мікшер, вихід у LiveKit / RTMP / файл);
    - `Studio.tsx` — інтерфейс; `pure.ts` — чиста логіка з тестами (фільтри, переходи, LUT, маска, звук);
    - `templates.ts`, `TemplatesDialog.tsx` — шаблони сцен і теми стримерів; `collections.ts`, `obs-import.ts`;
    - `segment.ts` — ШІ-фон (**@mediapipe/tasks-vision**, модель `assets/selfie_segmenter.tflite`);
    - `media-store.ts` — великі файли (стінгер, медіа, LUT) в IndexedDB.
- Main (`pc/src/main`): `studio.ts` (IPC студії, запис, RTMP через **ffmpeg-static**), `encoders.ts`
  (NVENC/AMF/QSV/x264), `record-pure.ts` (MKV/MP4, доріжки, нарізка), `restream*.ts` (рестрім і спільний
  чат Twitch/YouTube/Kick), `remote*.ts` («Пульт стріму», HTTP у LAN, порт 47800), `replay.ts`,
  `browser-source.ts`, `windows.ts`, `metrics.ts`, `launchers.ts`, `ping.ts`, `session.ts`.
- Правило: чистий модуль із `src/main`, який імпортує renderer, треба додати в `include` у `pc/tsconfig.web.json`.

### 2.4. Застосунок Android і годинник (`mobile/`)

- **Flutter / Dart 3**. Версія: `gamecon_version` (Г.ГГММ.X.Y, зараз 1.2612.4.4) + semver `version` (1.2612.4+210).
- Пакети: `go_router` (навігація, StatefulShellRoute), `http`, `shared_preferences`, `cached_network_image`,
  `just_audio` + `audio_service` + `audio_session` (музика у фоні), `video_player` (плеєр кіно),
  `webview_flutter` (плеєри балансерів), **`livekit_client`** + `flutter_webrtc` (голос), `record`,
  `firebase_core` + `firebase_messaging` + `flutter_local_notifications`, `home_widget` (віджети),
  `packages/flutter_overlay_window` (наша копія з виправленнями) + власний `packages/gc_overlay_picker` (ігровий оверлей), `in_app_purchase`
  (**лише Google Play Billing**), `mobile_scanner` + `qr_flutter`, `google_sign_in`, `app_links`,
  `image_picker`, `file_picker`, `share_plus`, `connectivity_plus`, `sensors_plus`, `flutter_tts`,
  `google_fonts`, `lucide_icons_flutter`.
- Нативний Kotlin у `mobile/android` (віджети, оверлей, детектор гри, «живі» сповіщення).
- Годинник — flavor `wear` того самого проєкту (`wear.dart`, `wear_actions.dart`).
- Код: ~200 файлів у `mobile/lib`. Великі розділи поділено на теки (`ui/`, `families/`, `people/`, `communities/`, `parity/`),
  старий файл поруч лише віддає їх через `export`. Решта — по файлу на розділ (`clans.dart`, `livecast.dart`, `studio_remote.dart`…),
  ядро — `api.dart`, `state.dart`, `shell.dart`, `theme.dart`, `i18n.dart`, `main.dart` (маршрути).

---

## 3. Як дані ходять між частинами

1. **Сайт**: Inertia-контролер → React-сторінка. Дії — POST/PUT на ті самі контролери.
2. **«Міст» для застосунку й ПК**: `Route::prefix('site')` у `routes/api.php` віддає ті самі контролери
   як JSON (`BridgeSiteAction`). Нова функція сайту, потрібна застосунку → додати маршрут у міст і перевірку в
   `tests/Feature/AppSiteParityTest.php`, інакше застосунок покаже «Цей розділ запрацює після оновлення сайту».
3. **Власний API** `/api/v1/*` (`app/Http/Controllers/Api`, токен `AuthenticateApiToken`) — для речей,
   яких нема на сайті (білінг Google Play, оновлення ПК, тест швидкості студії тощо).
4. **Реалтайм**: Reverb-канали (`routes/channels.php`) → Echo (сайт, ПК) / свій WebSocket-клієнт (застосунок).
5. **Голос/ефіри**: токени LiveKit видає сервер, медіа йде напряму в LiveKit.
6. **Лобі**: категорії й підкатегорії — `config/lobby.php` (з датою `'added'`, 7 днів бірка «New!»),
   живі блоки — `resources/js/pages/feed/index.tsx`.

---

## 4. Обов’язкові домовленості

- **Мова**: інтерфейс українською, усі рядки через `tr()` (сайт — `resources/js/lib/i18n`, застосунок —
  `mobile/lib/i18n.dart`), після змін `npm run i18n:extract` (каталог `lang/catalog.json`), перевірка `npm run i18n:check`.
- **Адмінка**: кожна дія пише аудит-журнал.
- **Міграції**: лише нові файли; старі не редагувати. Дані користувачів не видаляти.
- **Кіно**: `movie_sources` лише додаються/оновлюються; зникле позначається `missing_since` (див. AGENTS.md).
- **Оплата в застосунку** — тільки Google Play Billing, кожну покупку перевіряє сервер.
- **Секрети** не комітити (репозиторій публічний) — `docs/SECRETS.md`.
- **Git**: без force-push і переписування історії; маленькі коміти з поясненням «що й навіщо».
- **Дизайн**: система «Лобі v2» (Графіт + Індиго, Onest) — `DESIGN.md`, `docs/plans/lobby-v2-redesign.md`,
  спеки руху й скла — `docs/MOTION_ZERO_LOADING_SPEC.md`, `docs/ACHROMATIC_GLASS_DESIGN_SPEC.md`.

---

## 5. Команди перевірки

```bash
# Сайт і сервер (з кореня)
vendor/bin/pint && npm run check && npm run types:check && npm run i18n:check
vendor/bin/phpstan analyse --memory-limit=2G
php artisan test                       # LinkPreviewPhotosTest без інтернету падає — відомо

# ПК (з pc/)
npx tsc --noEmit -p tsconfig.node.json && npx tsc --noEmit -p tsconfig.web.json
npx vitest run

# Застосунок (з mobile/)
flutter analyze && flutter test
```

CI (`.github/workflows`): `tests.yml` (сайт), `app-build.yml` (APK + AAB), `app-audio-check.yml`
(фонове аудіо на емуляторі), `pc-build.yml` (Windows-збірка ПК).

---

## 6. Скріншоти й ручна перевірка ПК-студії

Студію можна відкрити в звичайному Chromium без Electron (так зроблено всі скріни `docs/screenshots/pc-studio`):

1. Тимчасова HTML-сторінка в `pc/src/renderer/` підміняє `window.gamecon` заглушками (load/persist, encoders,
   remote, recOpen… — повертають фіктивні дані) і монтує `Studio`.
2. Vite з окремим конфігом (порт 5199, корінь `pc/src/renderer`, alias `@`) — конфіг **не комітити**.
3. Playwright (вже встановлений) відкриває сторінку, клікає, знімає PNG; `convert … -quality 82 *.webp`.
4. Тимчасові HTML і картинки видалити перед комітом.

---

## 7. Деплой

`deploy/` — nginx, php.ini, systemd-сервіси, LiveKit, пошта, LibreTranslate, скрипти `deploy.sh`,
`server-deploy.sh`, `smoke.sh` / `smoke.mjs`. Після змін схеми на сервері — `php artisan migrate`.
Сервер і секрети без прямого прохання власника не чіпати.

---

## 8. Де що шукати

| Питання                       | Файл                                                           |
| ----------------------------- | -------------------------------------------------------------- |
| Правила для агентів           | `AGENTS.md`                                                    |
| Архітектура й зв’язки         | `docs/ARCHITECTURE.md`                                         |
| Що зроблено й **що лишилось** | `docs/CODEX_WORKLOG.md` (розділ «Що лишилось — повний список») |
| Беклог за групами             | `docs/backlog.md`                                              |
| Попередня передача роботи     | `docs/CODEX_HANDOFF.md`, `docs/PROJECT_PROMPT.md`              |
| Сайт ↔ застосунок             | `docs/web-vs-app-checklist.md`                                 |
| Секрети                       | `docs/SECRETS.md`                                              |
| Google Play                   | `docs/google-play-review.md`                                   |
| Дизайн                        | `DESIGN.md`, `PRODUCT.md`, `design-refs/`                      |
