# Аудит руху й скла — карта екранів і план

Спільний аудит для двох спек: [MOTION_ZERO_LOADING_SPEC.md](MOTION_ZERO_LOADING_SPEC.md) і
[ACHROMATIC_GLASS_DESIGN_SPEC.md](ACHROMATIC_GLASS_DESIGN_SPEC.md). Фаза 1 обох — один шар токенів;
екрани потім переводимо одним проходом: одразу на Zero-Loading і на нове скло.

## Фаза 1 — зроблено (єдиний шар токенів)

| Поверхня   | Файл                                                    | Що дає                                                                                            |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Сайт       | `resources/css/foundation.css`                          | `--motion-*`, криві, `--glass-*` (темна/світла), класи `.gs*`, фолбеки доступності                |
| Сайт       | `resources/js/lib/motion.ts`                            | `DURATION`, криві, `SPRING_SNAPPY/SMOOTH/GENTLE`, `EXIT`, `CROSSFADE`; старі імена — без відскоку |
| Сайт       | `resources/js/app.tsx`                                  | `MotionConfig` = `SPRING_SMOOTH`; прогрів ассетів руху після першого кадру                        |
| Сайт       | `resources/js/components/gc/glass-surface.tsx`          | `GlassSurface` (tier, blur, interactive, grain, radius) + `innerRadius()`                         |
| Сайт       | `resources/js/lib/motion-assets.ts`                     | реєстр `.riv/.lottie`, дедуплікований кеш, `warmMotionAssets()`                                   |
| Застосунок | `mobile/lib/core/theme/motion_tokens.dart`              | `MotionDurations`, `MotionCurves`, `MotionSprings`, `context.motion()`, `Haptics`                 |
| Застосунок | `mobile/lib/core/theme/glass_theme.dart`                | `GlassThemeExtension` (dark/light), зареєстровано в `theme.dart`                                  |
| Застосунок | `mobile/lib/core/widgets/achromatic_glass_surface.dart` | `AchromaticGlassSurface`; розмиття лише в `optical`                        |
| Застосунок | `mobile/lib/core/motion_assets.dart`                    | `MotionAssetPreloader` (rootBundle-кеш)                                                           |
| ПК         | `pc/src/renderer/src/styles/foundation.css`             | та сама копія CSS (тест `pc/test/foundation.test.ts` стежить за збігом)                           |
| ПК         | `pc/src/renderer/src/lib/motion.ts`                     | `DURATION`, криві, `ms()` з урахуванням reduced-motion                                            |

Рішення: скло стає ахроматичним (лише білий/чорний з альфою); акцент індиго лишається тільки на
суцільних головних кнопках і активних станах. Кольорові обідки (`borderSapphire`, `--gc-gradient` на
склі) приберемо під час переведення екранів.

## Фаза 2 — застосунок: оболонка (зроблено частково)

- Пресет «Liquid Glass — Medium» у `GlassThemeExtension` і базовому `ArcticGlassContainer` (478 місць
  `Glass`): bento `rgba(28,30,34,.68)` / `rgba(255,255,255,.64)`, капсули `rgba(34,36,40,.50)+.04` /
  `rgba(255,255,255,.48)`, sigma 16, супереліптичні кути; вигляд плаский — без тіней, кромок і об'єму. Кольорові свічення й неон прибрано.
- `BackdropGroup` в `AppShell` + `BackdropFilter.grouped` + `RepaintBoundary`; радіус blur не анімується.
- Шапка за макетом (лого, «GameCon», підпис, круглі скляні кнопки), рядок заголовка з кнопкою «Назад»,
  ковзна пілюля активної вкладки в доці, переходи екранів на токенах руху.
- Новий дизайн лише для Android: сайт і ПК не змінюються (класи `.gs-*` у CSS не підключені до сторінок).
- Нові логотипи GameCon і GC ID у застосунку, іконки лаунчера й сповіщень.
- Вкладки дока тримають стан без міграції на `StatefulShellRoute`: шар `KeptTabs` (`mobile/lib/kept_tabs.dart`)
  зберігає корені закріплених вкладок (`tab_screens.dart`), неактивні — поза сценою з вимкненими тікерами;
  `TabSlot` у маршруті не будує екран вдруге. Корінь із query-параметрами будується наново.
- Перший дотик: `TapThroughScrollPhysics` — дотик у хвості інерції прокрутки не з'їдається;
  вибір групи/підрозділу (сім'я, клан, спільнота) підсвічується одразу, без очікування мережі.
- Каталоги кланів і спільнот — у стилі сімей (`CatalogStatsCard`, `CoverCard` у `community_shell.dart`);
  сторінка спільноти: «Стіна» / «Канали» / «Розділи».

## Фаза 3 (Android) — стрічка й лобі

- Лайки постів — оптимістичні з відкатом (вже були); лайк коментаря тепер теж відкочується з поясненням.
- Спінери → скелети: вибір треку в редакторі запису, «Новий пост» з камери, звіти сім'ї.
- `Swap` (зміна вмісту вкладок/секцій) — на токенах руху: поява `standard`, зникнення `exit`.

## Карта екранів

| Поверхня   | Обсяг                                                                                                                               |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Сайт       | 282 сторінки: admin 58, families 22, music 18, settings 16, cinema 13, communities 11, auth 11, games 9, developers 8, servers 6, … |
| ПК         | 49 сторінок і 10 модулів                                                                                                            |
| Застосунок | 184 dart-файли                                                                                                                      |

## Борг, який прибирає перехід

| Що                                                       | Сайт | ПК  | Застосунок          |
| -------------------------------------------------------- | ---- | --- | ------------------- |
| Спінери (`Loader2`/`animate-spin`/`CircularProgress…`)   | 50   | 2   | 50                  |
| Старі класи скла (`glass`, `liquid-glass`, `gc-glass-*`) | 237  | —   | 19 (`ArcticGlass*`) |
| `backdrop-blur` / `BackdropFilter`                       | 45   | 19  | 9                   |
| Кольоровий обідок на склі                                | 2    | —   | 0                   |

## План наступних фаз (один прохід на екран)

1. **Фаза 2 — оболонка й навігація.** Док, шапка, листи, меню → `optical`; переходи екранів на
   `--motion-screen`. Застосунок: `ShellRoute` → `StatefulShellRoute` (вкладки зберігають стан).
   ПК: кеш для `useSite` (stale-while-revalidate замість `null` і нового запиту). Сайт: Inertia prefetch
   основних розділів (уже частково — `warmIdle`).
2. **Фаза 3 — стрічка й лобі.** Картки → `bento` без розмиття; скелети замість спінерів з кросфейдом
   `--motion-crossfade`; оптимістичні дії (лайк, підписка, звіт).
3. **Фаза 4 — решта розділів** за обсягом: сім'ї, музика, налаштування, кіно, спільноти, адмінка.
   На кожному екрані: старе скло → `GlassSurface`/`AchromaticGlassSurface`, спінер → скелет, пружини з
   токенів, тактильний відгук через `Haptics`.

Після кожної фази — короткий звіт: що змінено, файли, відсоток покриття, результати перевірок.
