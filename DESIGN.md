---
version: 4
name: GameCon
direction: Лобі (Графіт і індиго)
description: Соцмережа для гравців у форматі «лобі перед матчем» — тихий графіт, один акцент індиго, живий док замість структури ВК.
skills:
    - impeccable
    - design-taste-frontend
    - frontend-design
colors:
    page: "#131313"
    surface: "#22252c"
    slot: "#2e333d"
    raised: "#393f4b"
    ink: "#ffffff"
    mute: "#9aa1ad"
    indigo: "#6b8afd"
    indigo-text: "#8fa5ff"
    ember: "#ff7a55"
    live: "#3ee0a8"
    paper: "#f9fafc"
    paper-card: "#ffffff"
    paper-slot: "#f0f1f8"
    lavender: "#e4e5fb"
    paper-ink: "#202022"
    paper-mute: "#6b6d7a"
    violet: "#7678ed"
    violet-text: "#4f51d4"
typography:
    display:
        fontFamily: "Onest Variable, Manrope Variable, ui-sans-serif, system-ui, sans-serif"
        fontWeight: 700
        letterSpacing: "-0.02em"
    title:
        fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
        fontSize: "15.5px"
        fontWeight: 700
    body:
        fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
        fontSize: "14px"
        fontWeight: 400
        lineHeight: 1.5
    label:
        fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
        fontSize: "11px"
        fontWeight: 700
rounded:
    chip: "9999px"
    card: "16px"
    post: "20px"
    notch: "17px"
spacing:
    gap: "6px"
    card-pad: "14px"
    content-max: "1180px"
components:
    button-primary:
        backgroundColor: "{colors.indigo}"
        textColor: "{colors.ink}"
        rounded: "{rounded.chip}"
        height: "38px"
        padding: "0 14px"
    card-notched:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.ink}"
        rounded: "{rounded.card}"
        padding: "{spacing.card-pad}"
    notch-badge:
        backgroundColor: "{colors.slot}"
        textColor: "{colors.mute}"
        typography: "{typography.label}"
        rounded: "{rounded.chip}"
        padding: "4px 9px"
    field:
        backgroundColor: "{colors.slot}"
        textColor: "{colors.ink}"
        rounded: "{rounded.chip}"
    dock:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.mute}"
        rounded: "{rounded.chip}"
---

# Design System: GameCon

<!-- impeccable:design-map -->
Name: GameCon
Colors: primary: indigo #6b8afd; secondary: ember #ff7a55; neutral: page #131313; primary: indigo-text #8fa5ff; primary: violet #7678ed; secondary: live #3ee0a8; neutral: surface #22252c (+2 more in the sidecar)
Fonts: Onest Variable (display, title, body, label)
Spacing: gap 6px, card-pad 14px, content-max 1180px
Radius: chip 9999px, card 16px, post 20px, notch 17px
North Star: "Лобі перед матчем"
Rules:
- The One Voice Rule. На екрані — один акцентний колір.
- The Contrast Fill Rule. Білий текст стоїть лише на затемненій заливці акценту; світлий акцент — лише для тексту на графіті.
- The Tabular Numbers Rule. Цифри (лічильники, баланс, час) — `tabular-nums`, щоб не стрибали.
- The Glass-Only-Where-Scrolled Rule. Розмиття — тільки там, де під ним рухається вміст (док, шапка).
- The Classic Card Rule. Блоки всіх розділів (сайт і Android) — рівні заокруглені картки без вирізів і без елементів, що вилазять за край; мітка-капсула лежить усередині правого верхнього кута з рівним відступом (10px), заголовок резервує під неї місце.
Don't:
- Don't структура ВК: ліве меню з іконками, три колонки, таббар VKUI, сірі «блоки-стіни».
- Don't градієнтний текст, «веселковий» глоу, декоративне скло на картках.
- Don't кикери-надписи капслоком над заголовками, емодзі як іконки.
- Don't більше одного акцентного кольору на екрані.
- Don't паралакс, «плаваючі» фони, анімації на скрол.
Do:
- Do рух через бібліотеку motion для React з useReducedMotion: 160–240 мс, ease-out cubic-bezier(.2,.8,.2,1); пружина — лише для дока.
- Do один авторський момент руху: живі кнопки «виростають» з дока, коли з’являється обставина.
- Do значки — лише Lucide.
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
