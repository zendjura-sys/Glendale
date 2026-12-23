---
version: 5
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

## Overview

**Creative North Star: "Мапа ліній"**

GameCon великий: чати, сім’ї, ігри, кіно, події. Щоб людина не губилась, кожна група розділів має свою лінію, як у метро. Колір видно в шапці, у значках і мітках, тож одразу ясно, де ти зараз. Усе інше спокійне: темно-синє тло, суцільні картки, один шрифт.

**Key Characteristics:**
- Шість ліній: головна, розмови, свої, гра, медіа, події. Хто де, вирішує `resources/js/lib/lines.ts`.
- Дія завжди синя, незалежно від розділу.
- Темна й світла теми рівноправні.
- Док унизу з кнопками за обставинами й панеллю дзвінка.
- Стилі лежать у `resources/css/lines.css`, останньому шарі над `base.css`.

## Colors

Значення для обох тем записано у шапці файла. У CSS: `--gc-page`, `--gc-l1/l2/l3`, `--gc-text/-2/-3`, `--gc-accent`, `--gc-accent-strong`, `--line-*`. Елемент із `data-line="club"` отримує `--line` і `--line-on` своєї лінії.

Акцент, обраний людиною, замінює синій через `--user-accent`. Кольори ліній при цьому лишаються.

### Named Rules
**The Line Rule.** Колір лінії показує розділ, і нічого більше. Кнопки дії сині в усіх розділах.

**The Contrast Fill Rule.** Білий текст стоїть лише на `action`; світлий `action-text` призначено для тексту на темному. Текст на кольорі лінії бере `--line-on`.

## Typography

Geologica (OFL, `resources/fonts/geologica`) для всього тексту: має повну українську абетку й знак гривні. Unbounded лишається тільки в логотипі.

- **Display** (700, −0.02em): заголовки сторінок.
- **Title** (700, 15.5px): назви карток.
- **Body** (400, 14px, 1.5): дописи, повідомлення, описи.
- **Label** (600, 12px): мітки, лічильники, підписи таблиць. Без капслоку.

### Named Rules
**The Tabular Numbers Rule.** Цифри (лічильники, баланс, час) — `tabular-nums`, щоб не стрибали.

## Layout

Один стовпець до 1240px. Головна складається з живих блоків, які людина розставляє сама. На телефоні блоки на всю ширину, поля сторінки 12–20px, торкання від 44px. Перехід від обкладинки до статистики плавний.

## Elevation & Depth
**The Solid Surface Rule.** Поверхні суцільні. Глибину дає тон: сторінка → картка → слот → підйом. Тінь мають лише плаваючі панелі: док, меню, вікна.

## Shapes
**The Classic Card Rule.** Блоки всіх розділів (сайт і Android) — рівні заокруглені картки без вирізів і без елементів, що вилазять за край. Мітка лежить усередині.

Картка 20px, великий блок 24px, кнопка й поле 12px. Повністю круглі лише аватари, знаки ліній, перемикачі й малі мітки.

## Components

### Buttons
Висота 48 / 40 / 32 / 24, радіус 12 (10 для малих). Головна: `action`, тонка світла грань зверху, темніша знизу. Друга: тон слота. Стани: наведення, натискання, фокус (кільце 3px), недоступна.

### Steps
`Stepper`, `StepTitle`, `StepActions`, `OptionCard`. Не більше трьох-чотирьох кроків. Помилка сервера повертає на крок, де лежить поле.

### CTA banner
`CtaBanner`: `solid` (суцільний синій) раз на сторінку, `quiet` (тон картки) у списках.

### Subscription marks
`SubscriptionMark`: Dev Pro, Гільдія+, Клан+, GameCon+. Однакові на сайті, ПК і Android.

### Navigation
Шапка з лінією поточного розділу під нею, пошук ⌘K. Унизу плаваючий док.

### Landing
`pages/welcome.tsx`: заголовок ліворуч, колаж із чотирьох кадрів праворуч, три переваги, карусель шести ліній, телефон на кольоровій фігурі, блок для лідерів, синій банер. Текст подає лише те, що працює.

## Do's and Don'ts

### Do:
- **Do** рух через motion для React з useReducedMotion: 160–240 мс, ease-out cubic-bezier(.2,.8,.2,1); пружина — лише для дока.
- **Do** один авторський момент руху: живі кнопки «виростають» з дока, коли з’являється обставина.
- **Do** значки — лише Lucide; знак розділу стоїть у кружку кольору лінії (`gc-bullet`).
- **Do** довгу форму ділити на кроки (`gc/steps.tsx`), заклик до дії збирати з `gc/cta-banner.tsx`.
- **Do** на головній показувати справжні кадри сайту для обох тем (`public/images/home`).

### Don't:
- **Don't** структура ВК: ліве меню з іконками, три колонки, таббар VKUI, сірі «блоки-стіни».
- **Don't** градієнтний текст, глоу, декоративне скло на картках.
- **Don't** надписи капслоком над заголовками, емодзі як іконки.
- **Don't** колір лінії на кнопках дії; фіолетовий як колір проєкту.
- **Don't** паралакс, «плаваючі» фони, анімації на скрол.
- **Don't** вигадані цифри, відгуки й логотипи партнерів на головній.
