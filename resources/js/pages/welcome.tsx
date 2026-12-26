import { Head, Link } from '@inertiajs/react';
import {
    ArrowRight,
    ChevronLeft,
    ChevronRight,
    Globe,
    Monitor,
    Smartphone,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { SiteBackground } from '@/components/backgrounds/site-background';
import { CtaBanner } from '@/components/gc/cta-banner';
import { ModuleIcon } from '@/components/gc/module-icon';
import { Seasonal } from '@/components/gc/seasonal';
import { SiteFooter } from '@/components/gc/site-footer';
import { UserAvatar } from '@/components/gc/user-avatar';
import { GuestHeader } from '@/components/guest/guest-header';
import { compactNumber, plural } from '@/lib/format';
import { useAppLabel, useAppPlatforms } from '@/lib/app-platforms';
import { tr } from '@/lib/i18n';
import type { Line } from '@/lib/lines';
import { cn } from '@/lib/utils';
import { login, register } from '@/routes';
import type { UserCard } from '@/types';

type Props = {
    stats: { users: number; online: number; posts: number };
    members: UserCard[];
    canRegister: boolean;
    tagline?: string;
};

/** Скільки учасників має бути, щоб показувати лічильник (менше виглядає порожньо). */
const PROOF_FROM = 50;

function Cta({
    href,
    ghost = false,
    children,
}: {
    href: string;
    ghost?: boolean;
    children: ReactNode;
}) {
    return (
        <Link
            href={href}
            className={cn('gc-home-cta', ghost && 'gc-home-cta--ghost')}
        >
            {children}
        </Link>
    );
}

/** Кадри самого сайту: розмір і чи є опис для читачів екрана. */
const SHOTS = {
    chat: [720, 846],
    community: [720, 678],
    event: [720, 366],
    family: [720, 556],
    phone: [640, 1284],
    'family-wide': [1000, 836],
    'community-wide': [900, 1004],
} as const;

/** Кадр сайту: окремий для темної й світлої теми, видно лише потрібний. */
function Shot({
    name,
    className,
    alt = '',
    eager = false,
}: {
    name: keyof typeof SHOTS;
    className?: string;
    alt?: string;
    eager?: boolean;
}) {
    const [width, height] = SHOTS[name];
    // Одразу вантажимо лише кадр поточної теми; прихований кадр іншої теми чекає, доки його покажуть.
    const current =
        typeof document === 'undefined'
            ? 'dark'
            : document.documentElement.dataset.theme;

    return (
        <div className={className}>
            {(['dark', 'light'] as const).map((theme) => (
                <img
                    key={theme}
                    src={`/images/home/${name}-${theme}.webp`}
                    alt={alt}
                    width={width}
                    height={height}
                    loading={eager && theme === current ? 'eager' : 'lazy'}
                    decoding="async"
                    className={`gc-shot-${theme}`}
                />
            ))}
        </div>
    );
}

function Bullet({ line, icon }: { line: Line; icon: string }) {
    return (
        <span className="gc-bullet" data-line={line} aria-hidden>
            <ModuleIcon name={icon} size={22} strokeWidth={2.2} />
        </span>
    );
}

/** Колаж у шапці: чотири кадри сайту, між ними — лінії зі станціями. */
function Collage() {
    return (
        <div className="gc-collage">
            <svg
                viewBox="0 0 640 680"
                preserveAspectRatio="none"
                fill="none"
                aria-hidden
            >
                <path data-line="talk" d="M150 90 V40 Q150 14 176 14 H280" />
                <circle data-line="talk" cx="288" cy="14" r="9" />
                <path
                    data-line="club"
                    d="M590 250 H604 Q628 250 628 274 V506"
                />
                <circle data-line="club" cx="628" cy="516" r="9" />
                <path
                    data-line="event"
                    d="M180 600 V642 Q180 666 206 666 H380"
                />
                <circle data-line="event" cx="390" cy="666" r="9" />
            </svg>
            <div>
                <Shot
                    name="chat"
                    eager
                    alt={tr('Чат сім’ї: домовляються про рейд')}
                />
                <Shot name="event" eager alt={tr('Картка події з квитком')} />
                <Bullet line="talk" icon="message-circle" />
            </div>
            <div>
                <Shot name="community" eager alt={tr('Сторінка спільноти')} />
                <Shot
                    name="family"
                    eager
                    alt={tr('Підсумки сім’ї за тиждень')}
                />
                <Bullet line="club" icon="crown" />
            </div>
        </div>
    );
}

type Route = {
    line: Line;
    icon: string;
    title: string;
    text: string;
    stops: string[];
};

/** Шість ліній сайту словами: що на кожній і навіщо. */
function routes(): Route[] {
    return [
        {
            line: 'home',
            icon: 'newspaper',
            title: tr('Твоє лобі'),
            text: tr(
                'Головна збирається з блоків, які ти обираєш сам. Записи друзів, фото й усе, що відбувається просто зараз.',
            ),
            stops: [tr('Лобі'), tr('Стрічка'), tr('Профіль'), tr('Статті')],
        },
        {
            line: 'talk',
            icon: 'message-circle',
            title: tr('Розмови'),
            text: tr(
                'Особисті й групові чати, голосові кімнати й дзвінки. Свій внутрішній номер: випадковий безкоштовно, гарний на вибір.',
            ),
            stops: [tr('Чати'), tr('Друзі'), tr('Дзвінки'), tr('Телефон')],
        },
        {
            line: 'club',
            icon: 'crown',
            title: tr('Свої'),
            text: tr(
                'Штаб для тих, хто тримається разом: спільний банк, звіти, чергування, правила й ролі.',
            ),
            stops: [tr('Сім’ї'), tr('Клани'), tr('Гільдії'), tr('Спільноти')],
        },
        {
            line: 'play',
            icon: 'gamepad-2',
            title: tr('Гра'),
            text: tr(
                'Знайди компанію на вечір, стеж за улюбленими серверами й закривай завдання з нагородами.',
            ),
            stops: [
                tr('Ігри'),
                tr('Сервери'),
                tr('Пошук паті'),
                tr('Завдання'),
            ],
        },
        {
            line: 'media',
            icon: 'music',
            title: tr('Дивитись і слухати'),
            text: tr(
                'Музика й кіно разом з друзями, короткі відео та живі розмовні ефіри з гостями й питаннями з залу.',
            ),
            stops: [tr('Музика'), tr('Кіно'), tr('Моменти'), 'GameCast'],
        },
        {
            line: 'event',
            icon: 'calendar-days',
            title: tr('Події'),
            text: tr(
                'Зустрічі, турніри й сезонні події з нагородами для профілю. Нагадаємо вчасно.',
            ),
            stops: [tr('Календар'), tr('Турніри'), tr('Сезони')],
        },
    ];
}

/** Шість ліній каруселлю: гортається пальцем, колесом, кнопками й клавіатурою. */
function Lines() {
    const track = useRef<HTMLUListElement>(null);
    const [edge, setEdge] = useState<'start' | 'end' | null>('start');
    const go = (dir: 1 | -1) => {
        const el = track.current;
        const card = el?.firstElementChild;
        if (el && card) {
            el.scrollBy({
                left: dir * (card.clientWidth + 24),
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'auto'
                    : 'smooth',
            });
        }
    };

    return (
        <section className="gc-home-wrap gc-home-section">
            <div className="flex items-end justify-between gap-6">
                <div>
                    <h2 className="gc-home-h2">
                        {tr('Шість ліній, одне місце')}
                    </h2>
                    <p className="gc-home-lead mt-4">
                        {tr(
                            'Кожен розділ має свій колір, тож ти завжди знаєш, де ти зараз і куди перейти далі.',
                        )}
                    </p>
                </div>
                <div className="gc-home-arrows">
                    <button
                        type="button"
                        aria-label={tr('Попередні')}
                        disabled={edge === 'start'}
                        onClick={() => go(-1)}
                    >
                        <ChevronLeft className="size-6" />
                    </button>
                    <button
                        type="button"
                        aria-label={tr('Наступні')}
                        disabled={edge === 'end'}
                        onClick={() => go(1)}
                    >
                        <ChevronRight className="size-6" />
                    </button>
                </div>
            </div>
            <ul
                ref={track}
                className="gc-home-lines"
                tabIndex={0}
                aria-label={tr('Шість ліній, одне місце')}
                onScroll={(e) => {
                    const el = e.currentTarget;
                    setEdge(
                        el.scrollLeft < 8
                            ? 'start'
                            : el.scrollLeft + el.clientWidth >
                                el.scrollWidth - 8
                              ? 'end'
                              : null,
                    );
                }}
            >
                {routes().map((r) => (
                    <li key={r.line} data-line={r.line}>
                        <div className="gc-home-lines__top">
                            <ModuleIcon
                                name={r.icon}
                                size={56}
                                strokeWidth={1.8}
                            />
                            <ol>
                                {r.stops.map((stop) => (
                                    <li key={stop}>{stop}</li>
                                ))}
                            </ol>
                        </div>
                        <h3>{r.title}</h3>
                        <p>{r.text}</p>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export default function Welcome({
    stats,
    members,
    canRegister,
    tagline,
}: Props) {
    const appLabel = useAppLabel();
    const platforms = useAppPlatforms();
    return (
        <>
            <Head title={tr('Соцмережа, де свої поруч')} />
            <SiteBackground />
            <Seasonal />
            <GuestHeader />

            <main
                id="main-content"
                tabIndex={-1}
                className="gc-home relative outline-none"
            >
                <section className="gc-home-hero">
                    <div>
                        <h1 className="gc-home-h1">
                            {tr('Твої люди.')}
                            <br />
                            <span className="text-(--gc-accent)">
                                {tr('Твоє місце.')}
                            </span>
                        </h1>
                        <p className="gc-home-lead mt-6">
                            {tagline ||
                                tr(
                                    'Друзі, спільноти й сім’ї, живі чати й голосові кімнати, події та ефіри — усе, щоб завжди бути поруч зі своїми.',
                                )}
                        </p>
                        <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                            {canRegister && (
                                <Cta href={register.url()}>
                                    {tr('Створити акаунт')}
                                    <ArrowRight className="size-4" />
                                </Cta>
                            )}
                            <Cta href={login.url()} ghost>
                                {tr('У мене вже є акаунт')}
                            </Cta>
                        </div>
                        {stats.users >= PROOF_FROM && (
                            <div className="mt-9 flex items-center gap-3">
                                <div className="flex -space-x-2">
                                    {members.slice(0, 5).map((mb) => (
                                        <UserAvatar
                                            key={mb.id}
                                            user={mb}
                                            size="sm"
                                            showOnline={false}
                                            className="rounded-full ring-2 ring-(--gc-page)"
                                        />
                                    ))}
                                </div>
                                <p className="text-sm text-(--gc-text-2)">
                                    <span className="font-semibold text-(--gc-text)">
                                        {compactNumber(stats.users)}{' '}
                                        {plural(stats.users, [
                                            'учасник',
                                            'учасники',
                                            'учасників',
                                        ])}
                                    </span>
                                    {stats.online > 0 && (
                                        <>
                                            {', '}
                                            {stats.online} {tr('зараз онлайн')}
                                        </>
                                    )}
                                </p>
                            </div>
                        )}
                    </div>
                    <Collage />
                </section>

                <ul
                    className="gc-home-wrap gc-home-where"
                    aria-label={tr('Де працює GameCon')}
                >
                    <li>
                        <Globe aria-hidden /> {tr('Сайт')}
                    </li>
                    {platforms.map((platform) => (
                        <li key={platform}>
                            {['Android', 'iPhone'].includes(platform) ? (
                                <Smartphone aria-hidden />
                            ) : (
                                <Monitor aria-hidden />
                            )}{' '}
                            {platform}
                        </li>
                    ))}
                </ul>

                <section className="gc-home-wrap gc-home-section">
                    <h2 className="gc-home-h2">{tr('Чому тут зручно')}</h2>
                    <ul className="gc-home-why">
                        <li>
                            <Bullet line="talk" icon="message-circle" />
                            <h3>{tr('Усе в одному місці')}</h3>
                            <p>
                                {tr(
                                    'Чати, голос, події й штаб сім’ї поруч. Не треба тримати п’ять програм заради однієї гри.',
                                )}
                            </p>
                        </li>
                        <li>
                            <Bullet line="home" icon="layout-grid" />
                            <h3>{tr('Збираєш під себе')}</h3>
                            <p>
                                {tr(
                                    'Сам обираєш, що стоїть на головній, який вигляд має сайт і які розділи тобі взагалі потрібні.',
                                )}
                            </p>
                        </li>
                        <li>
                            <Bullet line="play" icon="shield" />
                            <h3>{tr('Захищений вхід')}</h3>
                            <p>
                                {tr(
                                    'Один акаунт GC ID на сайт, телефон і ПК. Ключі доступу й перевірка в два кроки вже всередині.',
                                )}
                            </p>
                        </li>
                    </ul>
                </section>

                <Lines />

                <section className="gc-home-pocket">
                    <div className="gc-home-pocket__shape">
                        <Shot
                            name="phone"
                            className="gc-phone"
                            alt={tr('Чат GameCon на телефоні')}
                        />
                    </div>
                    <div className="gc-home-pocket__text">
                        <h2 className="gc-home-h2">
                            {tr('Свої завжди під рукою')}
                        </h2>
                        <p className="gc-home-lead mt-5">
                            {tr(
                                'Почни розмову на сайті, продовж у телефоні, а під час гри відповідай просто з ПК-програми.',
                            )}
                        </p>
                        <dl>
                            <div>
                                <dt>{tr('людей в одному груповому чаті')}</dt>
                                <dd>{tr('до {n}', { n: 200 })}</dd>
                            </div>
                            <div>
                                <dt>
                                    {tr('рангів у сім’ї, назви й права свої')}
                                </dt>
                                <dd>10</dd>
                            </div>
                            <div>
                                <dt>{tr('режимів сайту під твій настрій')}</dt>
                                <dd>5</dd>
                            </div>
                            <div>
                                <dt>{tr('за сім’ю, клан чи спільноту')}</dt>
                                <dd>0 ₴</dd>
                            </div>
                        </dl>
                    </div>
                </section>

                <section className="gc-home-wrap gc-home-section gc-home-lead-grid">
                    <div>
                        <h2 className="gc-home-h2">
                            {tr('Для лідерів спільнот і сімей')}
                        </h2>
                        <p className="gc-home-lead mt-5">
                            {tr(
                                'Менше таблиць і нагадувань у чаті. Сайт рахує й нагадує сам.',
                            )}
                        </p>
                        <ul>
                            <li>
                                <Bullet line="club" icon="crown" />
                                <div>
                                    <h3>{tr('Штаб сім’ї')}</h3>
                                    <p>
                                        {tr(
                                            'Анкета новачка, чергування, спільний банк і підсумки сезону однією картинкою.',
                                        )}
                                    </p>
                                </div>
                            </li>
                            <li>
                                <Bullet line="event" icon="calendar-days" />
                                <div>
                                    <h3>{tr('Події з відповідями')}</h3>
                                    <p>
                                        {tr(
                                            'Видно, хто прийде. Нагадування надійде кожному вчасно.',
                                        )}
                                    </p>
                                </div>
                            </li>
                            <li>
                                <Bullet line="media" icon="users-round" />
                                <div>
                                    <h3>{tr('Сторінка спільноти')}</h3>
                                    <p>
                                        {tr(
                                            'Правила, адміни, канали й власна стіна. Перевірені спільноти мають значок.',
                                        )}
                                    </p>
                                </div>
                            </li>
                        </ul>
                    </div>
                    <div className="gc-home-pair">
                        <Shot
                            name="community-wide"
                            alt={tr('Сторінка спільноти')}
                        />
                        <Shot
                            name="family-wide"
                            alt={tr('Штаб сім’ї з розділами')}
                        />
                    </div>
                </section>

                <div className="gc-home-wrap pb-20 lg:pb-28">
                    <CtaBanner
                        tone="solid"
                        title={tr('Твої вже тут')}
                        text={tr(
                            'Реєстрація займає хвилину. Без реклами в стрічці друзів.',
                        )}
                        actions={
                            <>
                                {canRegister && (
                                    <Cta href={register.url()}>
                                        {tr('Приєднатися безкоштовно')}
                                        <ArrowRight className="size-4" />
                                    </Cta>
                                )}
                                <Cta href="/app" ghost>
                                    {appLabel}
                                </Cta>
                            </>
                        }
                    />
                </div>
            </main>

            <SiteFooter className="px-5 pb-8" />
        </>
    );
}
