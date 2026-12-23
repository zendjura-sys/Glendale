---
version: 6
name: GameCon
direction: Лінії
description: Соцмережа для гравців як мапа метро — шість розділів мають шість кольорів, дія завжди синя, поверхні суцільні й спокійні.
skills:
    - impeccable
    - design-taste-frontend
    - frontend-design
colors:
    page: "#0d121c"
    surface: "#161c29"
    slot: "#202838"
    raised: "#2b3448"
    ink: "#f1f4fa"
    mute: "#a6b0c6"
    action: "#2f5df0"
    action-text: "#7ea2ff"
    paper: "#edf0f6"
    paper-card: "#ffffff"
    paper-slot: "#f2f5fa"
    paper-raised: "#e2e8f2"
    line-home: "#7ea2ff"
    line-talk: "#3cc6d6"
    line-club: "#ff8f66"
    line-play: "#4fce8c"
    line-media: "#f58ac4"
    line-event: "#f3c04b"
    line-home-light: "#2350dd"
    line-talk-light: "#0a7280"
    line-club-light: "#bd4218"
    line-play-light: "#0f7546"
    line-media-light: "#ad2674"
    line-event-light: "#855a00"
typography:
    display:
        fontFamily: "Geologica, system-ui, sans-serif"
        fontWeight: 700
        letterSpacing: "-0.02em"
    title:
        fontFamily: "Geologica, system-ui, sans-serif"
        fontSize: "15.5px"
        fontWeight: 700
    body:
        fontFamily: "Geologica, system-ui, sans-serif"
        fontSize: "14px"
        fontWeight: 400
        lineHeight: 1.5
    label:
        fontFamily: "Geologica, system-ui, sans-serif"
        fontSize: "12px"
        fontWeight: 600
rounded:
    control: "12px"
    card: "20px"
    block: "24px"
    round: "9999px"
spacing:
    gap: "12px"
    card-pad: "20px"
    content-max: "1240px"
components:
    button-primary:
        backgroundColor: "{colors.action}"
        textColor: "#ffffff"
        rounded: "{rounded.control}"
        height: "40px"
        padding: "0 16px"
    card:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.ink}"
        rounded: "{rounded.card}"
        padding: "{spacing.card-pad}"
    field:
        backgroundColor: "{colors.slot}"
        textColor: "{colors.ink}"
        rounded: "{rounded.control}"
    dock:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.mute}"
        rounded: "{rounded.card}"
---

# Design System: GameCon

<!-- impeccable:design-map -->
Name: GameCon
Colors: primary: action #2f5df0 (текст #7ea2ff); neutral: page #0d121c, surface #161c29, slot #202838; secondary: шість ліній home, talk, club, play, media, event (+світлі пари)
Fonts: Geologica (display, title, body, label); Unbounded лише в логотипі
Spacing: gap 12px, card-pad 20px, content-max 1240px
Radius: control 12px, card 20px, block 24px
North Star: "Мапа ліній"
Rules:
- The Line Rule. Колір лінії показує розділ, і нічого більше. Кнопки дії сині в усіх розділах.
- The Contrast Fill Rule. Білий текст стоїть лише на `action`; світлий `action-text` призначено для тексту на темному. Текст на кольорі лінії бере `--line-on`.
- The Tabular Numbers Rule. Цифри (лічильники, баланс, час) — `tabular-nums`, щоб не стрибали.
- The Glass Shell Rule. Сайт від 768px (`resources/css/glass-shell.css`): угорі плаваюча скляна панель (назва, пошук, кнопки швидкого переходу, сповіщення, «Створити»), ліворуч рейка всіх розділів 72px, яка розкривається при наведенні, з клавіатури й дотиком; її можна закріпити. Тло — м'який синьо-фіолетовий перелив. Справжнє розмиття мають лише шапка й рейка. Картки сторінок напівпрозорі без розмиття, з тонкою світлою рамкою. Усе, що лежить поверх тексту (меню, липкі смуги), щільне: `--shell-dense`.
- The White Key Rule. Білі (у світлій темі чорнильні) лише «Створити» й відкритий розділ у шапці. Дії на сторінках сині.
- The Solid Surface Rule (телефон, адмінка, застосунки). Поверхні суцільні. Глибину дає тон: сторінка → картка → слот → підйом. Тінь мають лише плаваючі панелі: док, меню, вікна.
- The Classic Card Rule. Блоки всіх розділів (сайт і Android) — рівні заокруглені картки без вирізів і без елементів, що вилазять за край. Мітка лежить усередині.
Don't:
- Don't структура ВК: три колонки, таббар VKUI, сірі «блоки-стіни».
- Don't градієнтний текст, глоу, окреме розмиття (`backdrop-filter`) на картках.
- Don't надписи капслоком над заголовками, емодзі як іконки.
- Don't колір лінії на кнопках дії; фіолетовий на кнопках і в тексті (він лише в тлі оболонки).
- Don't паралакс, рухомі фони оболонки, анімації на скрол.
- Don't вигадані цифри, відгуки й логотипи партнерів на головній.
Do:
- Do рух через motion для React з useReducedMotion: 160–240 мс, ease-out cubic-bezier(.2,.8,.2,1); пружина — лише для дока.
- Do один авторський момент руху: живі кнопки «виростають» з дока, коли з’являється обставина.
- Do значки — лише Lucide; знак розділу стоїть у кружку кольору лінії (`gc-bullet`).
- Do довгу форму ділити на кроки (`resources/js/components/gc/steps.tsx`), заклик до дії збирати з `resources/js/components/gc/cta-banner.tsx`.
- Do на головній показувати справжні кадри сайту для обох тем (`public/images/home`).
Full: .impeccable/design-full.md (read a section when you need its detail)

## Брендбук GameCon і GC ID Protect

| Знак | Де використовувати | Мінімальний розмір у CSS-пікселях |
|---|---|---|
| [Прозора G](mobile/assets/brand/src/GameCon.svg) | Шапка, заставка, підпис продукту | 24 × 24 |
| [Іконка GameCon](mobile/assets/brand/src/GameCon-app.svg) | Фавікон і плитка застосунку | 16 × 16 |
| [Щит GC ID](mobile/assets/brand/src/GC_ID.svg) | Вузькі кнопки й футер | 26 × 26 |
| [GC ID Protect на світлому](mobile/assets/brand/src/gcid-logo.svg) · [на темному](mobile/assets/brand/src/gcid-logo-dark.svg) | Вхід, згода на доступ, картка акаунта | 136 × 36 |

![GC ID Protect на світлому фоні](public/images/gcid/gcid-logo.png)

У щиті зверху розташовано GC, під ним меншим кеглем ID. Праворуч стоїть PROTECT. Літери побудовано кривими. У тексті інтерфейсу називаємо обліковий запис **GC ID**, а захист акаунта — **GC ID Protect**.

### Колір і компонування

- Контур щита й G переходить від синього `#2334DC` через `#417AFF` до бірюзового `#29F6FF`. Підкладка квадратної іконки — `#0C1226`.
- Для PROTECT на світлому тлі використовуйте градієнт `#0E238B → #0250BB → #009CD9`, на темному — `#5275FF → #369FFF → #2DF5FF`. Градієнт належить до логотипа. Заголовки й кнопки зберігають кольори теми.
- Залишайте довкола знака вільне поле щонайменше ⅛ його висоти. Для висоти 48 px це 6 px з кожного боку. Масштабуйте пропорційно. Якщо повна композиція не вміщується, виберіть щит.
- Не дублюйте G чи GC поруч зі щитом, не набирайте напис системним шрифтом, не додавайте круглу підкладку й додаткове сяйво. Не обрізайте контур, не обертайте знак і не змінюйте розташування ID.
- Для PNG зберігайте прозорість і перевіряйте вигляд на обох темах. Копії кожного PNG GC ID для сайту, Android і ПК мають збігатися. Монохромний силует G призначено для системних сповіщень і тематичних іконок Android.
