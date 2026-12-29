import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Copy, Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { tr } from '@/lib/i18n';

const SECTIONS: [string, string][] = [
    ['start', tr('З чого почати')],
    ['archive', tr('Що в архіві')],
    ['card', 'mod.json'],
    ['story', tr('Сценарій')],
    ['commands', tr('Усі команди')],
    ['choices', tr('Вибори та змінні')],
    ['art', tr('Малюнки та звук')],
    ['ready', tr('Що вже є в грі')],
    ['limits', tr('Обмеження й правила')],
    ['share', tr('Поділитися модом')],
];

const CARD = `{
  "game": "wrong-system",
  "format": 1,
  "id": "my-first-mod",
  "name": "${tr('Мій перший мод')}",
  "author": "${tr('Ваш нік')}",
  "version": "1.0",
  "about": "${tr('Коротко про що історія')}",
  "cover": "cover",
  "start": "start"
}`;

const TREE = `my-first-mod.zip
├── mod.json
├── story/
│   └── 01-start.txt
├── images/
│   ├── cover.jpg
│   ├── sea.jpg
│   ├── anna.webp
│   └── anna_joy.webp
└── audio/
    └── waves.ogg`;

const STORY = `hero anna "${tr('Анна')}" #ffcc88

label start
scene sea dissolve
music waves
> ${tr('Ранок. Море тихе.')}
show anna center
anna: ${tr('Привіт! Ти теж любиш світанки?')}
choice ${tr('Що відповісти?')}
* ${tr('Так, дуже')} -> yes
* ${tr('Я просто не спав')} -> no

label yes
show anna joy
anna joy: ${tr('Тоді ходімо до води!')}
end

label no
anna: ${tr('Буває. Сідай, поговоримо.')}
end`;

const LOGIC = `label shop
set coins 3
ask name ${tr('Як тебе звати?')}
> ${tr('{name}, у тебе {coins} монети.', { name: '{name}', coins: '{coins}' })}
add coins 2
if coins >= 5 -> rich
jump street

label street
choice ${tr('Куди йти?')}
* ${tr('До крамниці')} -> shop
* ${tr('До палацу')} -> rich if coins >= 5`;

const COMMANDS: [string, string][] = [
    ['# …', tr('Нотатка для себе: у грі її не видно')],
    [`hero anna "${tr('Анна')}" #ffcc88`, tr('Новий герой: ім’я та колір')],
    ['label start', tr('Мітка: місце, куди можна перейти')],
    ['> …', tr('Слова оповідача')],
    ['anna: …', tr('Репліка героя')],
    ['anna joy: …', tr('Репліка з емоцією: малюнок anna_joy')],
    ['me joy: …', tr('Репліка головного героя')],
    [
        'scene sea dissolve',
        tr(
            'Нове місце. Перехід: dissolve, none, clock, flame, portal, page. scene black — темрява',
        ),
    ],
    ['show anna joy left', tr('Герой на сцені: left, center або right')],
    ['hide anna', tr('Прибрати героя')],
    ['music waves', tr('Музика. music stop — тиша')],
    ['ambience surf', tr('Тихе тло: вітер, прибій')],
    ['sound bell', tr('Короткий звук')],
    [
        `title ${tr('Розділ 1')} | ${tr('Берег')} | sea | portal`,
        tr('Заставка розділу: clock, flame, portal або page'),
    ],
    ['choice …', tr('Питання з варіантами: далі рядки з *')],
    ['* … -> label', tr('Варіант і мітка, куди він веде')],
    ['set coins 3', tr('Записати значення')],
    ['add coins 2', tr('Додати число. Від’ємне — відняти')],
    ['ask name …', tr('Гравець пише відповідь сам')],
    ['if coins >= 5 -> rich', tr('Перейти, якщо умова справджується')],
    ['jump street', tr('Перейти до мітки')],
    ['pause 1.5', tr('Пауза в секундах')],
    ['shake', tr('Екран здригається')],
    ['end', tr('Кінець історії')],
];

function Code({ children }: { children: string }) {
    return (
        <div className="relative">
            <pre className="gc-solid-2 overflow-x-auto rounded-xl p-3 pr-12 font-mono text-[12.5px] leading-relaxed text-(--gc-text)">
                {children}
            </pre>
            <button
                type="button"
                aria-label={tr('Копіювати')}
                onClick={() => {
                    void navigator.clipboard?.writeText(children);
                    toast.success(tr('Скопійовано.'));
                }}
                className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-lg text-(--gc-text-2) hover:bg-white/10 hover:text-(--gc-text)"
            >
                <Copy className="size-4" />
            </button>
        </div>
    );
}

function Part({ id, children }: { id: string; children: ReactNode }) {
    return (
        <section id={id} className="scroll-mt-24 space-y-3">
            <h2 className="text-lg font-semibold text-(--gc-text)">
                {SECTIONS.find(([key]) => key === id)?.[1]}
            </h2>
            {children}
        </section>
    );
}

const Word = ({ children }: { children: ReactNode }) => (
    <code className="gc-solid-2 rounded-md px-1.5 py-0.5 font-mono text-[0.85em] text-(--gc-text)">
        {children}
    </code>
);

/** Як зробити мод до гри: будова архіву, сценарій, обмеження. Код у модах не потрібен і не виконується. */
export default function DeveloperMods({
    sample,
    files,
}: {
    sample: string;
    files: boolean;
}) {
    return (
        <>
            <Head title={tr('Моди до наших ігор')} />
            <div className="mx-auto w-full max-w-5xl min-w-0 py-2">
                <div className="flex flex-wrap items-center gap-3">
                    <Link
                        href="/developers"
                        aria-label={tr('Назад')}
                        className="gc-solid-2 flex size-10 shrink-0 items-center justify-center rounded-xl text-white/70 hover:text-white"
                    >
                        <ArrowLeft className="size-5" />
                    </Link>
                    <h1 className="gc-page-title min-w-0 flex-1">
                        {tr('Моди')}
                    </h1>
                    <a
                        href={sample}
                        download
                        className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                        <Download className="size-4" />
                        {tr('Готовий приклад, ZIP')}
                    </a>
                </div>
                <p className="mt-3 max-w-prose text-(--gc-text-2)">
                    {tr(
                        'Напишіть власну історію для новели «{game}»: свої герої, місця, музика й кінцівки. Програмувати не треба, вистачить текстового редактора.',
                        { game: 'Не той призов, не та Система' },
                    )}
                </p>

                <div className="mt-6 grid gap-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
                    <nav
                        aria-label={tr('Зміст')}
                        className="flex flex-wrap gap-x-4 gap-y-1 self-start text-sm lg:sticky lg:top-24 lg:flex-col"
                    >
                        {SECTIONS.map(([id, title]) => (
                            <a
                                key={id}
                                href={`#${id}`}
                                className="py-1.5 text-(--gc-text-2) hover:text-(--gc-text)"
                            >
                                {title}
                            </a>
                        ))}
                    </nav>

                    <div className="min-w-0 space-y-10 leading-relaxed text-(--gc-text-2)">
                        <Part id="start">
                            <ol className="max-w-prose list-decimal space-y-1.5 pl-5">
                                <li>
                                    {tr(
                                        'Завантажте готовий приклад і розпакуйте його.',
                                    )}
                                </li>
                                <li>
                                    {tr(
                                        'Змініть тексти, покладіть свої малюнки й звуки.',
                                    )}
                                </li>
                                <li>{tr('Запакуйте теку назад у ZIP.')}</li>
                                <li>
                                    {tr(
                                        'У грі відкрийте «Моди», натисніть «Додати ZIP» і оберіть архів.',
                                    )}
                                </li>
                            </ol>
                            <p className="max-w-prose">
                                {tr(
                                    'Гра одразу перевірить мод. Якщо щось не так, вона назве файл і рядок, де помилка.',
                                )}
                            </p>
                        </Part>

                        <Part id="archive">
                            <Code>{TREE}</Code>
                            <p className="max-w-prose">
                                {tr(
                                    'Назви файлів пишіть малими латинськими літерами. Файлів сценарію може бути кілька: гра читає їх за абеткою.',
                                )}
                            </p>
                        </Part>

                        <Part id="card">
                            <Code>{CARD}</Code>
                            <ul className="max-w-prose list-disc space-y-1.5 pl-5">
                                <li>
                                    <Word>game</Word> {tr('і')}{' '}
                                    <Word>format</Word>{' '}
                                    {tr('лишіть як у прикладі.')}
                                </li>
                                <li>
                                    <Word>id</Word>{' '}
                                    {tr(
                                        '— власна назва латиницею. Мод із тим самим id замінює старий, тож для оновлення її не змінюйте.',
                                    )}
                                </li>
                                <li>
                                    <Word>cover</Word>{' '}
                                    {tr('— обкладинка з теки images.')}
                                </li>
                                <li>
                                    <Word>start</Word>{' '}
                                    {tr('— мітка, з якої починається історія.')}
                                </li>
                            </ul>
                        </Part>

                        <Part id="story">
                            <p className="max-w-prose">
                                {tr(
                                    'Один рядок — одна дія. Файл зберігайте в кодуванні UTF-8.',
                                )}
                            </p>
                            <Code>{STORY}</Code>
                            <p className="max-w-prose">
                                {tr(
                                    'Історія може говорити трьома мовами: пишіть українську, російську й англійську в одному рядку через знак ¦. Гра покаже мову гравця.',
                                )}
                            </p>
                            <p className="max-w-prose">
                                {tr('Виділити слово:')}{' '}
                                <Word>{'{b}…{/b}'}</Word>{' '}
                                <Word>{'{i}…{/i}'}</Word>{' '}
                                <Word>{'{color=#ff8800}…{/color}'}</Word>{' '}
                                <Word>{'{size=+8}…{/size}'}</Word>
                            </p>
                        </Part>

                        <Part id="commands">
                            <dl className="divide-y divide-white/[0.06]">
                                {COMMANDS.map(([command, text]) => (
                                    <div
                                        key={command}
                                        className="grid gap-x-6 gap-y-1 py-2.5 sm:grid-cols-[19rem_minmax(0,1fr)]"
                                    >
                                        <dt className="font-mono text-[13px] break-words text-(--gc-text)">
                                            {command}
                                        </dt>
                                        <dd className="text-sm">{text}</dd>
                                    </div>
                                ))}
                            </dl>
                        </Part>

                        <Part id="choices">
                            <Code>{LOGIC}</Code>
                            <p className="max-w-prose">
                                {tr(
                                    'Змінна — це коробочка зі значенням. Порівнювати можна знаками >=, <=, ==, !=, > та <. Варіант з умовою видно лише тоді, коли вона справджується.',
                                )}
                            </p>
                        </Part>

                        <Part id="art">
                            <ul className="max-w-prose list-disc space-y-1.5 pl-5">
                                <li>{tr('Місця: 1920×1080, JPG або WebP.')}</li>
                                <li>
                                    {tr(
                                        'Герої: PNG або WebP з прозорим тлом, висота близько 1066 точок.',
                                    )}
                                </li>
                                <li>
                                    {tr(
                                        'Емоція — окремий файл: anna_joy.webp, anna_sad.webp. Тримайте однаковий розмір, щоб герой не стрибав.',
                                    )}
                                </li>
                                <li>{tr('Звук: OGG, OPUS або MP3.')}</li>
                            </ul>
                        </Part>

                        <Part id="ready">
                            <p className="max-w-prose">
                                {tr(
                                    'Ці назви працюють без власних файлів, їх можна брати в мод.',
                                )}
                            </p>
                            <dl className="space-y-3 text-sm">
                                {(
                                    [
                                        [
                                            tr('Герої'),
                                            'elia, toru, kaede, lisa, nei, soara, merchant, archivist, me',
                                        ],
                                        [
                                            tr('Місця'),
                                            'crossroads, dungeon, gate, guild, hall, inn room, meadow, mountains, pharmacy, road, tavern, tavern inside',
                                        ],
                                        [
                                            tr('Музика'),
                                            'shore_theme, road_theme, evening_theme, stone_theme, danger',
                                        ],
                                        [tr('Тло'), 'surf, wind'],
                                        [
                                            tr('Звуки'),
                                            'bell, chime, chisel, hit, splash, wood',
                                        ],
                                    ] as const
                                ).map(([title, names]) => (
                                    <div key={title}>
                                        <dt className="text-(--gc-text)">
                                            {title}
                                        </dt>
                                        <dd className="mt-0.5 font-mono text-[13px] break-words">
                                            {names}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        </Part>

                        <Part id="limits">
                            <ul className="max-w-prose list-disc space-y-1.5 pl-5">
                                <li>
                                    {tr(
                                        'Архів — до 200 МБ, один файл — до 40 МБ, файлів — до 2000. Сторона малюнка — до 4096 точок.',
                                    )}
                                </li>
                                <li>{tr('Без пароля на архіві.')}</li>
                                <li>
                                    {tr(
                                        'Програмний код гра не виконує: мод безпечний для того, хто його ставить.',
                                    )}
                                </li>
                                <li>
                                    {tr(
                                        'Беріть лише свої малюнки, музику й тексти або ті, на які маєте дозвіл.',
                                    )}
                                </li>
                                <li>
                                    {tr(
                                        'Без вмісту 18+. Любовні лінії — лише між дорослими героями; Каеде 16 років, з нею тільки дружба.',
                                    )}
                                </li>
                            </ul>
                        </Part>

                        <Part id="share">
                            <p className="max-w-prose">
                                {files
                                    ? tr(
                                          'Викладайте архів у розділ «Файли» своєї спільноти чи спільноти гри: там є версії, опис і лічильник завантажень. Розмір — до 100 МБ.',
                                      )
                                    : tr('Поділіться архівом у спільноті гри.')}
                            </p>
                            <Link
                                href="/communities"
                                className="gc-solid-2 inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-(--gc-text)"
                            >
                                {tr('До спільнот')}
                            </Link>
                        </Part>
                    </div>
                </div>
            </div>
        </>
    );
}
