import { ModuleIcon } from '@/components/gc/module-icon';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import {
    Bell,
    Clapperboard,
    Crown,
    Gamepad2,
    Keyboard,
    Lightbulb,
    MessageCircle,
    MessageSquareHeart,
    Music,
    Newspaper,
    Phone,
    Sparkles,
    UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Останні оновлення сайту: нова версія — нова позначка в шапці. Також сторінка /changelog (№285). */
export const CHANGELOG = () => [
    {
        version: '2026.12.23',
        date: '2026-12-23',
        items: [
            tr(
                'Новий вигляд сайту «Лінії»: шість кольорів для розділів, спокійні картки, нова головна й футер. Сніг можна вимкнути в налаштуваннях вигляду.',
            ),
            tr(
                'Під час завантаження видно обриси саме тієї сторінки, яку ви відкриваєте.',
            ),
            tr(
                'Увечері в лобі з’являється «Підсумок дня»: що сталося у друзів, у сім’ї чи клані та що заплановано на завтра.',
            ),
            tr(
                'Вітрина кліпів у профілі: закріпіть до шести улюблених і виберіть, хто їх бачить.',
            ),
            tr(
                'Перевірка приватності: хто бачить вашу сторінку, хто може писати й чи захищений акаунт. Усе в одному списку.',
            ),
            tr(
                'Сім’ї та клани: завдання дня, випробувальний термін, скріми, зал слави, спільні плейлисти й чернетки звітів.',
            ),
            tr(
                'Спільноти: форум-канали, роль одним дотиком, згадки @ролі, шаблони та опитування з картинками.',
            ),
            tr(
                'Партнерство для серверів: знак партнера, офіційні новини, події та сім’ї сервера, які набирають людей.',
            ),
            tr(
                'Боти: команди, картки й кнопки в чаті, каталог і конструктор без коду.',
            ),
            tr(
                'Програма для ПК показує повідомлення поверх гри й робить кадр одразу в чернетку звіту.',
            ),
        ],
    },
    {
        version: '2026.11.22',
        date: '2026-11-22',
        items: [
            tr(
                'Глобальний пошук: люди, записи, статті, гайди, турніри, ігри, спільноти й музика — одним запитом.',
            ),
            tr(
                'Тижневі виклики в «Завданнях» і друзі зі Steam — заявки всім одним натиском.',
            ),
            tr(
                'GameCast стабільно підключається через Edge-сервер, а ШІ пише грамотною українською.',
            ),
            tr(
                'Розробникам: SDK для Unity, Unreal, Godot і Flutter, ідеї для інтеграцій і пакет Dev Pro.',
            ),
            tr(
                'GameCon для Windows: значок у треї й оверлей тривог поверх ігор.',
            ),
            tr(
                '«Новини GameCon на пошту» — лише за вашою згодою, відписка в кожному листі.',
            ),
        ],
    },
    {
        version: '2026.11.21',
        date: '2026-11-21',
        items: [
            tr(
                'Лобі з живих блоків: оберіть розділи й підрозділи — блоки з’являються самі, коли там щось відбувається.',
            ),
            tr(
                'Голосові кімнати: відеодзвінок і демонстрація екрана; у клані й сім’ї — так само.',
            ),
            tr(
                'Сім’я: помічник пише статут, ранги й звіти; оновлені вкладки, казна рахується правильно.',
            ),
            tr(
                'Записи для списку друзів (Рейд, Кіно, Робота), досягнення друзів у лобі й живі вікторини в спільнотах.',
            ),
            tr(
                'Профіль: вітрина стрімера, оцінка збірки ПК і статистика переглядів.',
            ),
            tr(
                'Режим «Простий», тур по розділах і батьківський контроль для підлітків.',
            ),
            tr(
                'GameCon+ на 5 акаунтів і магазин оформлення: рамки, кольори ніку й значки назавжди.',
            ),
            tr(
                'Прогнози на матчі турнірів, оцінки корисності гідів, еквалайзер у музиці й обговорення серій без спойлерів.',
            ),
        ],
    },
    {
        version: '2026.11.14',
        date: '2026-11-14',
        items: [
            tr(
                '«Вам сподобається» в «Кіно»: рекомендації за вашими оцінками й смаком схожих глядачів, з поясненням і кнопкою «Не цікаво».',
            ),
            tr(
                'Портал для розробників: власні застосунки, вхід через GameCon (OAuth 2.1 з PKCE), токени ботів і власний автентифікатор.',
            ),
            tr(
                'Тривоги: віджет на головний екран, плитка «Я в укритті», укриття поруч і режим «Тиша» в іграх під час тривоги.',
            ),
            tr(
                'Голосові повідомлення можна розшифрувати в текст одним натиском.',
            ),
            tr(
                '«Граємо зараз»: друзі в тій самій грі й спільна голосова кімната.',
            ),
            tr(
                'Новини й патчі ігор з вашої бібліотеки Steam та розумне групування сповіщень.',
            ),
        ],
    },
    {
        version: '2026.11.06',
        date: '2026-11-06',
        items: [
            tr(
                'Мапа тривог (лише для України): тривоги за областями з таймерами й рухомі цілі з курсом і слідом.',
            ),
            tr(
                'Фільтри шарів мапи, звук тривоги на сторінці й кнопка «В укритті» — статус бачать друзі.',
            ),
            tr(
                'Мітки цілей підтверджують кілька відкритих джерел; упевненість видно на мітці, перелік джерел — на сторінці.',
            ),
        ],
    },
    {
        version: '2026.11.01',
        date: '2026-11-01',
        items: [
            tr(
                '«Гра року» спільноти: голосування в грудні, підсумки з 1 січня й архів років — у каталозі ігор.',
            ),
            tr(
                'Гра з бажаного вийшла — прийде сповіщення; на сторінці гри, що ще не вийшла, видно відлік днів.',
            ),
            tr(
                'Ігрові ID у профілі: PSN, Xbox, Nintendo, Epic, Riot, Battle.net, EA й Ubisoft — з кнопкою «Копіювати».',
            ),
            tr(
                'Добірки фільмів: збирайте тайтли кнопкою «У добірку», вподобайте й стежте за чужими.',
            ),
            tr(
                'Рецензії на фільми й серіали зі спойлерами під розмиттям і стрічка рецензій друзів.',
            ),
            tr(
                'Пісня профілю: трек з медіатеки на вашій сторінці — гості слухають натиском.',
            ),
            tr(
                '«Що нового» — картками з прокруткою й історією попередніх оновлень.',
            ),
        ],
    },
    {
        version: '2026.10.31',
        date: '2026-10-31',
        items: [
            tr(
                'Конфіги й приціли: діліться кодом прицілу, конфігом чи біндами до гри — інші копіюють одним дотиком.',
            ),
            tr(
                'Ігровий вечір: покличте друзів, проголосуйте за час і гру — організатор призначає, усі отримують сповіщення.',
            ),
            tr(
                'Серії записів: об’єднайте записи в «Гайд, частина 1…5» — читачі гортають частини по порядку.',
            ),
            tr(
                'Підлітковий режим: для 13–17 років особисті лише від друзів, без незнайомців у пошуку й без мату.',
            ),
            tr(
                'Сторінка статусу /status: чи все працює, збої й хід робіт; під час збою — банер над стрічкою.',
            ),
            tr(
                'Посилання на профіль чи спільноту в месенджерах тепер показують картку з аватаром, ім’ям і описом.',
            ),
            tr(
                '«Що подивитися?» у «Кіно»: рулетка підбирає фільм, серіал чи аніме за типом, жанром і роком.',
            ),
            tr(
                '«Вгадай пісню» в «Музиці» й вікторина дня про ігри — з таблицею найкращих за день.',
            ),
            tr(
                'Ігровий щоденник: нотатки про ігри з настроєм і часом у грі; приватні або відкриті.',
            ),
            tr(
                'Чати: гілки в групах, до 10 закріплених, особиста нотатка до бесіди й фото на один перегляд.',
            ),
            tr(
                'Стікери спільноти: свій набір, який учасники надсилають у будь-якому чаті.',
            ),
            tr(
                'Серія днів поспіль, «Цього дня» зі спогадами, карта гравців і святкові рамки аватара.',
            ),
            tr(
                'Якщо розділ на техроботах, ви побачите пояснення команди замість помилки.',
            ),
            tr(
                'Огляди гравців на сторінках ігор, стрічка трейлерів і «Гравець місяця» в кланах.',
            ),
            tr(
                'Ctrl+K — палітра команд: розділи, дії й пошук з клавіатури. «Розділити екран» — чат чи музика поруч.',
            ),
            tr(
                'Віджети біля стрічки тепер налаштовуються: які показувати й у якому порядку.',
            ),
        ],
    },
    {
        version: '2026.10.27',
        date: '2026-10-27',
        items: [
            tr(
                'Голосові кімнати-«сцени»: слухачі піднімають руку, ведучий запрошує говорити.',
            ),
            tr(
                'Розклад стрімів на сторінці й анкета вступу до закритих спільнот.',
            ),
            tr(
                'Статистика автора, піксельний аватар, режим стримера й секретні досягнення — шукайте!',
            ),
            tr('Дошка ідей: пропонуйте, що додати, і голосуйте за чужі ідеї.'),
        ],
    },
    {
        version: '2026.10.16',
        date: '2026-10-16',
        items: [
            tr(
                'Оплата GameCon+ карткою Visa або Mastercard, через Apple Pay чи Google Pay. Баланс прибрано — платите напряму, залишок старого балансу зарахується в наступну оплату.',
            ),
            tr(
                'Автопродовження збереженою карткою (вмикається лише за вашим вибором), подарунок GameCon+ другу, нові промокоди: знижка на підписку чи перший платіж, безкоштовні місяці.',
            ),
            tr(
                'Документи оновлено за законодавством України: публічна оферта, політика конфіденційності й повернення коштів.',
            ),
        ],
    },
    {
        version: '2026.10.13',
        date: '2026-10-13',
        items: [
            tr(
                'Банка Monobank для сімей і спільнот: вставте посилання в налаштуваннях — на сторінці з’явиться картка «Підтримати» з прогресом збору.',
            ),
        ],
    },
    {
        version: '2026.10.12',
        date: '2026-10-12',
        items: [
            tr(
                'GameCon+: значок і колір ніку, рамка й GIF-аватар, більше місця, підняття паті, стікери й реакції. Можна подарувати другу.',
            ),
            tr(
                'GameCon+ для сім’ї: виділена картка, власні кольори сторінки й до 20 голосових кімнат.',
            ),
            tr(
                'Просування серверів: місце в топі, виділена картка й банер із позначкою «Реклама».',
            ),
            tr(
                'Кіно: ще один вбудований плеєр, порядок і фільтри озвучок в адмінці, автопарсинг TMDB з автододаванням популярних тайтлів, посерійний вибір серій.',
            ),
            tr(
                'Білінг у GameCon+: особистий рахунок, поповнення донатом (Donatello, Diaka та інші), покупки з рахунку й автопродовження. Нова картка GameCon+ у меню. Оформлення профілю: анімований нік (перелив, відблиск) і ефект шапки (сяйво, жива рамка). «Дивилися й слухали разом» — з назвою фільму чи треку, можна прибрати людину або сховати блок. Сторінки: умови використання, конфіденційність, повернення коштів і ціни — вісьмома мовами.',
            ),
        ],
    },
    {
        version: '2026.10.11.2',
        date: '2026-10-11',
        items: [
            tr(
                'Моменти: кліпи з YouTube, Twitch і Medal — стрічка, найкраще за тиждень і моменти на сторінці гри.',
            ),
            tr(
                '«Зараз у стрімі»: канал Twitch чи YouTube у профілі, позначка LIVE і «Друзі в ефірі» в стрічці.',
            ),
            tr(
                'Завдання дня й сезони: три завдання щодня, досвід у рівень і таблиця лідерів місяця.',
            ),
            tr(
                'Запрошення друзів: особисте посилання, досвід і бейджі за кожного друга.',
            ),
            tr(
                'Власникам серверів — аналітика за 30 днів: перегляди, переходи й голоси.',
            ),
        ],
    },
    {
        version: '2026.10.11',
        date: '2026-10-10',
        items: [
            tr(
                'Сервери: щоденне голосування, топ дня й місяця, голоси по днях для власника й бейдж «Голос спільноти».',
            ),
            tr(
                'Персонажі RP: біографія, історія, портрет і фото, сім’я на сервері — у профілі й на сторінці сервера.',
            ),
            tr(
                'Пошук паті: оголошення з грою, сервером, часом і ролями та своя голосова кімната для паті.',
            ),
            tr(
                'Сповіщення в браузері: лайки, коментарі й повідомлення приходять, навіть коли вкладку закрито.',
            ),
            tr(
                '«Увійти через GameCon» для серверів: власники підключають вхід і онлайн, гравці отримують позначку «підтверджений гравець».',
            ),
        ],
    },
    {
        version: '2026.10.10',
        date: '2026-10-10',
        items: [
            tr(
                'Спільноти: правила й довідник, черга постів на перевірку, мітки, свої заборонені слова, повільний режим, привітання й підписи ролей з кольором.',
            ),
            tr(
                'Акаунт: пристрої й сесії, журнал входів, завантаження своїх даних, заморожування, оскарження рішень і скарга на людину.',
            ),
            tr(
                'Події: черга, якщо місць немає, обкладинка, код відмітки, альбом після події, файл для календаря й нагадування за 10 хвилин – добу.',
            ),
            tr(
                'Стрічка: фільтр за мовою, «завтра подія вашого клану», мова оригіналу біля кожного запису.',
            ),
        ],
    },
];

/** Значок картки за темою пункту — довгий список легше гортати. */
function changeIcon(item: string): LucideIcon {
    const t = item.toLowerCase();
    if (t.includes('gamecon+')) return Crown;
    if (/музик|плеєр|трек|пісн|радіо|подкаст/.test(t)) return Music;
    if (/чат|повідомлен/.test(t)) return MessageCircle;
    if (/телефон|номер/.test(t)) return Phone;
    if (/кіно|подивитися|фільм|серіал|тайтл/.test(t)) return Clapperboard;
    if (/ігр|гра |гри|гравц/.test(t)) return Gamepad2;
    if (t.includes('сповіщ')) return Bell;
    if (/спільнот|клан|друз|подій|події/.test(t)) return UsersRound;
    if (/стрічк|запис/.test(t)) return Newspaper;
    return Sparkles;
}

const SEEN_KEY = 'gc-whats-new';
const FEEDBACK_EVENT = 'gc:feedback';
const SHORTCUTS_EVENT = 'gc:shortcuts';
const NEWS_EVENT = 'gc:whats-new';

function readSeen(): string | null {
    try {
        return window.localStorage.getItem(SEEN_KEY);
    } catch {
        return null;
    }
}

export function openFeedback() {
    window.dispatchEvent(new Event(FEEDBACK_EVENT));
}

export function openShortcuts() {
    window.dispatchEvent(new Event(SHORTCUTS_EVENT));
}

type Release = {
    version: string;
    codename: string;
    codename_note: string;
    date: string;
};

/** Версія сайту з кодовою назвою релізу — у «Що нового» й довідці. */
export function ReleaseLine({
    release,
    className,
}: {
    release: Release;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'mx-6 mb-3 flex items-start gap-3 rounded-2xl bg-white/[0.05] px-4 py-3',
                className,
            )}
        >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/20 text-sky-400">
                <Sparkles className="size-4" />
            </span>
            <div className="min-w-0">
                <p className="text-sm font-semibold text-white">
                    {tr('Версія {version}', { version: release.version })}{' '}
                    <span className="text-sky-400">«{release.codename}»</span>
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-white/55">
                    {tr(release.codename_note)}
                </p>
            </div>
        </div>
    );
}

/** «Що нового» в шапці: крапка, доки людина не відкрила список. */
export function WhatsNewButton({
    labeled = false,
    rail = false,
    onOpen,
}: {
    labeled?: boolean;
    /** Рядок бічної рейки. */
    rail?: boolean;
    /** Меню, з якого відкрили: воно має закритись. */
    onOpen?: () => void;
} = {}) {
    const latest = CHANGELOG()[0];
    const [seen, setSeen] = useState<string | null>(latest.version);

    useEffect(() => setSeen(readSeen()), []);

    const unseen = seen !== latest.version;
    const show = () => {
        onOpen?.();
        window.dispatchEvent(new Event(NEWS_EVENT));
        setSeen(latest.version);
        try {
            window.localStorage.setItem(SEEN_KEY, latest.version);
        } catch {
            // Без сховища позначка просто з’явиться знову.
        }
    };

    return (
        <button
            type="button"
            onClick={show}
            aria-label={tr('Що нового')}
            title={tr('Що нового')}
            className={rail ? 'gc-rail__item' : 'relative'}
        >
            {rail ? (
                <>
                    <span className="gc-rail__icon">
                        <ModuleIcon name="sparkles" animated size={21} />
                        {unseen && (
                            <span aria-hidden className="gc-rail__dot" />
                        )}
                    </span>
                    <span className="gc-rail__label">{tr('Що нового')}</span>
                </>
            ) : (
                <>
                    <ModuleIcon name="sparkles" animated size={19} />
                    {labeled && tr('Що нового')}
                </>
            )}
            {unseen && !rail && (
                <span
                    aria-hidden
                    className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary"
                />
            )}
        </button>
    );
}

/** Вікно «Що нового». Живе окремо від кнопки: меню, з якого його відкрили, закривається одразу. */
export function WhatsNewDialog() {
    const release = usePage().props.site.release;
    const entries = CHANGELOG();
    const latest = entries[0];
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const onOpen = () => setOpen(true);
        window.addEventListener(NEWS_EVENT, onOpen);

        return () => window.removeEventListener(NEWS_EVENT, onOpen);
    }, []);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="glass-strong flex max-h-[calc(100dvh-196px)] flex-col gap-0 overflow-hidden rounded-dialog p-0 text-white sm:max-w-lg md:max-h-[85dvh]">
                <div className="flex items-center gap-2 px-6 pt-6 pb-3">
                    <Sparkles className="size-5 text-sky-400" />
                    <DialogTitle className="font-display text-lg">
                        {tr('Що нового')}
                    </DialogTitle>
                    <span className="mr-8 ml-auto rounded-chip bg-white/[0.07] px-2.5 py-0.5 text-xs font-semibold text-white/70">
                        {formatDate(latest.date)}
                    </span>
                </div>
                {release && <ReleaseLine release={release} />}
                <DialogDescription className="sr-only">
                    {tr('Оновлення від {date}', {
                        date: formatDate(latest.date),
                    })}
                </DialogDescription>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3">
                    {entries.map((entry, index) => (
                        <section key={entry.version} className="mb-3">
                            <h3 className="px-2 pt-2 pb-2 text-xs font-semibold text-white/50">
                                {index === 0
                                    ? tr('Нове')
                                    : tr('Раніше · {date}', {
                                          date: formatDate(entry.date),
                                      })}
                            </h3>
                            <ul className="space-y-2">
                                {entry.items.map((item) => {
                                    const Icon = changeIcon(item);
                                    return (
                                        <li
                                            key={item}
                                            className={cn(
                                                'flex gap-3 rounded-2xl px-3 py-3 text-sm leading-relaxed',
                                                index === 0
                                                    ? 'bg-primary/15 text-white/90'
                                                    : 'gc-solid-2 text-white/75',
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'flex size-8 shrink-0 items-center justify-center rounded-xl',
                                                    index === 0
                                                        ? 'bg-primary/25 text-sky-400'
                                                        : 'bg-white/[0.07] text-white/60',
                                                )}
                                            >
                                                <Icon className="size-4" />
                                            </span>
                                            <span className="min-w-0 pt-1">
                                                {item}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-6 py-4">
                    <Link
                        href="/ideas"
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-2 text-sm font-medium text-sky-400 hover:text-white"
                    >
                        <Lightbulb className="size-4" />
                        {tr('Дошка ідей')}
                    </Link>
                    <button
                        type="button"
                        onClick={() => {
                            setOpen(false);
                            openFeedback();
                        }}
                        className="inline-flex items-center gap-2 text-sm font-medium text-sky-400 hover:text-white"
                    >
                        <MessageSquareHeart className="size-4" />
                        {tr('Розкажіть, що думаєте')}
                    </button>
                </div>
                <Link
                    href="/changelog"
                    onClick={() => setOpen(false)}
                    className="block border-t border-white/[0.06] px-6 py-3 text-center text-sm font-medium text-sky-400 hover:text-white"
                >
                    {tr('Усі оновлення')}
                </Link>
            </DialogContent>
        </Dialog>
    );
}

const KINDS = () => [
    { value: 'idea', label: tr('Ідея') },
    { value: 'bug', label: tr('Помилка') },
    { value: 'other', label: tr('Інше') },
];

/** Відгук адмінам: відкривається з меню, з «Що нового» чи з клавіш. */
export function FeedbackDialog() {
    const [open, setOpen] = useState(false);
    const form = useForm({ kind: 'idea', body: '', url: '' });

    useEffect(() => {
        const onOpen = () => {
            form.setData('url', window.location.pathname);
            setOpen(true);
        };
        window.addEventListener(FEEDBACK_EVENT, onOpen);

        return () => window.removeEventListener(FEEDBACK_EVENT, onOpen);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="glass-strong rounded-dialog p-6 text-white sm:max-w-md">
                <DialogTitle className="font-display text-lg">
                    {tr('Відгук адмінам')}
                </DialogTitle>
                <DialogDescription className="text-sm text-white/50">
                    {tr(
                        'Ідея, помилка чи просто думка — читаємо все. Адреса сторінки додасться сама.',
                    )}
                </DialogDescription>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.post('/feedback', {
                            preserveScroll: true,
                            onSuccess: () => {
                                setOpen(false);
                                form.reset('body');
                            },
                        });
                    }}
                    className="space-y-3"
                >
                    <div className="gc-solid-2 flex gap-1 rounded-xl p-1">
                        {KINDS().map((kind) => (
                            <button
                                key={kind.value}
                                type="button"
                                onClick={() => form.setData('kind', kind.value)}
                                aria-pressed={form.data.kind === kind.value}
                                className={cn(
                                    'h-9 flex-1 rounded-lg text-sm font-medium transition',
                                    form.data.kind === kind.value
                                        ? 'bg-white/10 text-white'
                                        : 'text-white/55 hover:text-white',
                                )}
                            >
                                {kind.label}
                            </button>
                        ))}
                    </div>
                    <textarea
                        value={form.data.body}
                        onChange={(event) =>
                            form.setData('body', event.target.value)
                        }
                        rows={5}
                        maxLength={3000}
                        placeholder={tr('Що варто покращити?')}
                        className="input-glass w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none"
                    />
                    {form.errors.body && (
                        <p className="text-xs text-red-400">
                            {form.errors.body}
                        </p>
                    )}
                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={
                                form.processing ||
                                form.data.body.trim().length < 5
                            }
                            className="btn-glow h-10 rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
                        >
                            {tr('Надіслати')}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

type Shortcut = { keys: string[]; label: string };
type ShortcutGroup = {
    id: string;
    title: string;
    paths: string[];
    items: Shortcut[];
};

/** Групи гарячих клавіш; група поточного розділу показується першою. */
const SHORTCUT_GROUPS = (): ShortcutGroup[] => [
    {
        id: 'nav',
        title: tr('Навігація'),
        paths: [],
        items: [
            { keys: ['/'], label: tr('Пошук') },
            { keys: ['Ctrl', 'K'], label: tr('Командна палітра') },
            { keys: ['G', 'F'], label: tr('Новини') },
            { keys: ['G', 'M'], label: tr('Повідомлення') },
            { keys: ['G', 'P'], label: tr('Моя сторінка') },
            { keys: ['G', 'N'], label: tr('Сповіщення') },
            { keys: ['G', 'C'], label: tr('Кіно') },
            { keys: ['G', 'U'], label: tr('Музика') },
            { keys: ['G', 'I'], label: tr('Ігри') },
            { keys: ['G', 'S'], label: tr('Налаштування') },
            { keys: ['?'], label: tr('Ця підказка') },
        ],
    },
    {
        id: 'feed',
        title: tr('Стрічка'),
        paths: ['/feed', '/posts'],
        items: [
            { keys: ['J'], label: tr('Наступний запис у стрічці') },
            { keys: ['K'], label: tr('Попередній запис') },
            { keys: ['L'], label: tr('Вподобати вибраний запис') },
        ],
    },
    {
        id: 'chat',
        title: tr('Чат'),
        paths: ['/messages'],
        items: [
            { keys: ['Enter'], label: tr('Надіслати повідомлення') },
            { keys: ['Shift', 'Enter'], label: tr('Новий рядок') },
            { keys: ['↑'], label: tr('Змінити останнє своє повідомлення') },
            { keys: ['Esc'], label: tr('Скасувати відповідь чи зміну') },
        ],
    },
    {
        id: 'player',
        title: tr('Плеєр'),
        paths: ['/music'],
        items: [
            {
                keys: ['Space'],
                label: tr('Пауза / грати (на сторінці музики)'),
            },
            { keys: ['Esc'], label: tr('Згорнути повноекранний плеєр') },
        ],
    },
];

const GO: Record<string, (username: string) => string> = {
    f: () => '/feed',
    m: () => '/messages',
    p: (username) => `/${username}`,
    n: () => '/notifications',
    s: () => '/settings/profile',
    c: () => '/cinema',
    u: () => '/music',
    i: () => '/games',
};

/** J/K: перейти до наступного чи попереднього запису стрічки й позначити його для L. */
function stepPost(step: number) {
    const list = Array.from(
        document.querySelectorAll<HTMLElement>('article.gc-post'),
    );
    if (list.length === 0) return;
    let index = list.findIndex((el) => el.hasAttribute('data-hotkey-focus'));
    if (index < 0) {
        // Ще не ходили клавішами — від запису, що зараз угорі екрана.
        index =
            list.findIndex((el) => el.getBoundingClientRect().bottom > 120) -
            (step > 0 ? 1 : 0);
    }
    const next = list[Math.min(list.length - 1, Math.max(0, index + step))];
    list.forEach((el) => el.removeAttribute('data-hotkey-focus'));
    next.setAttribute('data-hotkey-focus', '');
    const reduce = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
    ).matches;
    window.scrollTo({
        top: next.getBoundingClientRect().top + window.scrollY - 96,
        behavior: reduce ? 'auto' : 'smooth',
    });
}

function typing(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) return false;

    return (
        el.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
    );
}

/** Гарячі клавіші сайту й підказка до них (клавіша «?»). */
export function KeyboardShortcuts({ username }: { username: string }) {
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState('');
    const { url } = usePage();
    const q = filter.trim().toLowerCase();
    const groups = SHORTCUT_GROUPS()
        .map((g) => ({
            ...g,
            items: q
                ? g.items.filter(
                      (i) =>
                          i.label.toLowerCase().includes(q) ||
                          i.keys.join(' ').toLowerCase().includes(q),
                  )
                : g.items,
        }))
        .filter((g) => g.items.length > 0)
        .sort(
            (a, b) =>
                Number(b.paths.some((p) => url.startsWith(p))) -
                Number(a.paths.some((p) => url.startsWith(p))),
        );

    useEffect(() => {
        let pendingG = 0;
        const onKey = (event: KeyboardEvent) => {
            if (
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                typing(event.target)
            ) {
                return;
            }
            const key = event.key.toLowerCase();
            if (event.key === '?') {
                event.preventDefault();
                setFilter('');
                setOpen(true);

                return;
            }
            if (key === '/') {
                event.preventDefault();
                window.dispatchEvent(
                    new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }),
                );

                return;
            }
            if (key === 'j' || key === 'k') {
                event.preventDefault();
                stepPost(key === 'j' ? 1 : -1);

                return;
            }
            if (key === 'l') {
                document
                    .querySelector('article.gc-post[data-hotkey-focus]')
                    ?.dispatchEvent(new CustomEvent('gc:like'));

                return;
            }
            if (key === 'g') {
                pendingG = Date.now();

                return;
            }
            if (pendingG && Date.now() - pendingG < 1200 && GO[key]) {
                event.preventDefault();
                pendingG = 0;
                router.visit(GO[key](username));
            }
        };
        const onOpen = () => {
            setFilter('');
            setOpen(true);
        };
        window.addEventListener('keydown', onKey);
        window.addEventListener(SHORTCUTS_EVENT, onOpen);

        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener(SHORTCUTS_EVENT, onOpen);
        };
    }, [username]);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="glass-strong rounded-dialog p-6 text-white sm:max-w-md">
                <DialogTitle className="flex items-center gap-2 font-display text-lg">
                    <Keyboard className="size-5 text-sky-400" />
                    {tr('Гарячі клавіші')}
                </DialogTitle>
                <DialogDescription className="text-sm text-white/50">
                    {tr(
                        'Працюють, коли курсор не в полі введення. Клавіші цього розділу — першими.',
                    )}
                </DialogDescription>
                <input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder={tr('Знайти дію…')}
                    autoFocus
                    className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/35"
                />
                <div className="-mr-2 max-h-[60vh] space-y-4 overflow-y-auto pr-2">
                    {groups.map((group) => (
                        <section key={group.id}>
                            <h3 className="mb-1.5 text-xs font-semibold text-white/45">
                                {group.title}
                            </h3>
                            <ul className="space-y-1.5">
                                {group.items.map((item) => (
                                    <li
                                        key={item.label}
                                        className="gc-solid-2 flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm text-white/80"
                                    >
                                        {item.label}
                                        <span className="flex shrink-0 gap-1">
                                            {item.keys.map((key) => (
                                                <kbd
                                                    key={key}
                                                    className="gc-solid-2 min-w-7 rounded-md px-1.5 py-0.5 text-center font-sans text-xs text-white"
                                                >
                                                    {key}
                                                </kbd>
                                            ))}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                    {groups.length === 0 && (
                        <p className="py-4 text-center text-sm text-white/45">
                            {tr('Нічого не знайшли')}
                        </p>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
