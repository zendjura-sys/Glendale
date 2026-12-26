import { thumb } from '@/lib/thumb';
import { Head, Link } from '@inertiajs/react';
import {
    BellOff,
    Clapperboard,
    Gauge,
    Gamepad2,
    Keyboard,
    MonitorDown,
    Users,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/gc/widget';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { UserCard } from '@/types';

type LibraryGame = {
    id: number;
    launcher: string;
    key: string;
    title: string;
    last_played_at: string | null;
    minutes: number;
    game: { name: string; slug: string; cover: string | null } | null;
    friends_now: UserCard[];
    friends_own: number;
    devices: string[];
};
type Library = {
    games: LibraryGame[];
    devices: { id: string; name: string; games: number }[];
    launchers: Record<string, string>;
    synced_at: string | null;
    playing_now: number;
};
type FocusSettings = {
    focus_auto: boolean;
    focus_phone: boolean;
    focus_close_calls: boolean;
};
type Props = {
    library: Library | null;
    focus: {
        state: { since: string; game: string | null } | null;
        settings: FocusSettings;
        close_friends: number;
    } | null;
    fps: {
        title: string;
        gpu: string | null;
        avg_fps: number;
        low_fps: number | null;
        minutes: number;
        day: string;
    }[];
    replay: boolean;
    hud: boolean;
    chat_overlay: boolean;
    report_shots: boolean;
};

function Toggle({
    on,
    onChange,
    label,
    hint,
}: {
    on: boolean;
    onChange: (v: boolean) => void;
    label: string;
    hint: string;
}) {
    return (
        <label className="flex cursor-pointer items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-white/50">{hint}</span>
            </span>
            <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={label}
                onClick={() => onChange(!on)}
                className="gc-switch"
            />
        </label>
    );
}

function Section({
    icon: Icon,
    title,
    children,
}: {
    icon: typeof Gauge;
    title: string;
    children: React.ReactNode;
}) {
    return (
        <section className="gc-solid rounded-3xl p-4 sm:p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
                <Icon className="size-4 text-white/60" />
                {title}
            </h2>
            {children}
        </section>
    );
}

/** «ПК-програма»: мої ігри з лаунчерів, «Не турбувати» в грі, мій FPS і гарячі клавіші. */
export default function PcPage({
    library: initial,
    focus,
    fps,
    replay,
    hud,
    chat_overlay,
    report_shots,
}: Props) {
    const [settings, setSettings] = useState(focus?.settings ?? null);
    const [library, setLibrary] = useState(initial);
    const forget = async (device: Library['devices'][number]) => {
        if (
            !window.confirm(
                tr(
                    'Прибрати список ігор комп’ютера «{name}»? Якщо відкрити на ньому GameCon, список з’явиться знову.',
                    { name: device.name },
                ),
            )
        )
            return;
        try {
            setLibrary(
                await api<Library>('DELETE', `/pc/library/${device.id}`),
            );
        } catch {
            toast.error(tr('Не вдалося прибрати. Спробуйте ще раз.'));
        }
    };
    const save = async (patch: Partial<FocusSettings>) => {
        if (!settings) return;
        const prev = settings;
        setSettings({ ...settings, ...patch });
        try {
            const res = await api<{ settings: FocusSettings }>(
                'PUT',
                '/pc/focus/settings',
                patch,
            );
            setSettings(res.settings);
        } catch {
            setSettings(prev);
            toast.error(tr('Не вдалося зберегти. Спробуйте ще раз.'));
        }
    };
    const keys: [string, string][] = [
        ['Ctrl+Shift+S', tr('Скриншот гри в альбом «Скріни з гри»')],
        ['Ctrl+Shift+X', tr('Шматочок екрана в чат або в буфер')],
        ...(replay
            ? ([
                  [
                      'Ctrl+Shift+R',
                      tr('Останні 30 секунд гри — кліпом у «Моменти»'),
                  ],
              ] as [string, string][])
            : []),
        ...(hud
            ? ([
                  [
                      'Ctrl+Shift+F',
                      tr(
                          'Показники в куті гри: FPS, пінг, процесор і відеокарта',
                      ),
                  ],
              ] as [string, string][])
            : []),
        ...(report_shots
            ? ([
                  [
                      'Ctrl+Shift+D',
                      tr('Кадр у чернетку звіту сім’ї, надсилаєте ви самі'),
                  ],
              ] as [string, string][])
            : []),
        ...(chat_overlay
            ? ([
                  [
                      'Ctrl+Shift+Y',
                      tr('Швидка відповідь у чат, не виходячи з гри'),
                  ],
              ] as [string, string][])
            : []),
        ['Ctrl+Shift+M', tr('Мікрофон у голосовій кімнаті')],
        ['Ctrl+Shift+G', tr('Показати GameCon')],
    ];

    return (
        <>
            <Head title={tr('ПК-програма')} />
            <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6">
                <header className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-semibold">
                            {tr('ПК-програма')}
                        </h1>
                        <p className="text-sm text-white/55">
                            {tr(
                                'Усі ігри з лаунчерів, тиша під час гри, повтори й FPS — програма для Windows робить це сама.',
                            )}
                        </p>
                    </div>
                    <Link
                        href="/app"
                        className="gc-solid-2 inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium hover:bg-white/10"
                    >
                        <MonitorDown className="size-4" />
                        {tr('Завантажити для Windows')}
                    </Link>
                </header>

                <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
                    {library && (
                        <Section icon={Gamepad2} title={tr('Мої ігри на ПК')}>
                            {library.playing_now > 0 && (
                                <p className="mb-2 flex items-center gap-2 text-sm text-emerald-300">
                                    <Users className="size-4" />
                                    {tr('Друзі зараз у {n} ваших іграх', {
                                        n: library.playing_now,
                                    })}
                                </p>
                            )}
                            {library.devices.length > 1 && (
                                <ul className="mb-3 space-y-1 text-sm">
                                    {library.devices.map((d) => (
                                        <li
                                            key={d.id}
                                            className="flex items-center gap-2"
                                        >
                                            <span className="min-w-0 flex-1 truncate">
                                                {d.name}
                                                <span className="text-white/45">
                                                    {' · '}
                                                    {tr('ігор: {n}', {
                                                        n: d.games,
                                                    })}
                                                </span>
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => void forget(d)}
                                                aria-label={tr(
                                                    'Прибрати комп’ютер {name}',
                                                    { name: d.name },
                                                )}
                                                className="grid size-9 shrink-0 place-items-center rounded-lg text-white/60 hover:bg-white/8 hover:text-white"
                                            >
                                                <X className="size-4" />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {library.games.length === 0 ? (
                                <EmptyState
                                    icon={Gamepad2}
                                    title={tr('Ігор ще немає')}
                                    text={tr(
                                        'Відкрийте ПК-програму: вона знайде ігри з лаунчерів і покаже їх тут.',
                                    )}
                                />
                            ) : (
                                <ul className="divide-y divide-white/6">
                                    {library.games.map((g) => (
                                        <li
                                            key={g.id}
                                            className="flex items-center gap-3 py-2.5"
                                        >
                                            {g.game?.cover ? (
                                                <img
                                                    src={thumb(
                                                        g.game.cover,
                                                        640,
                                                    )}
                                                    alt=""
                                                    className="size-10 rounded-xl object-cover"
                                                />
                                            ) : (
                                                <span className="grid size-10 place-items-center rounded-xl bg-white/6">
                                                    <Gamepad2 className="size-4 text-white/40" />
                                                </span>
                                            )}
                                            <div className="min-w-0 flex-1">
                                                {g.game ? (
                                                    <Link
                                                        href={`/games/${g.game.slug}`}
                                                        className="block truncate font-medium hover:underline"
                                                    >
                                                        {g.game.name}
                                                    </Link>
                                                ) : (
                                                    <p className="truncate font-medium">
                                                        {g.title}
                                                    </p>
                                                )}
                                                <p className="truncate text-xs text-white/45">
                                                    {library.launchers[
                                                        g.launcher
                                                    ] ?? g.launcher}
                                                    {g.minutes >= 60 &&
                                                        ' · ' +
                                                            tr(
                                                                '{h} год у грі',
                                                                {
                                                                    h: Math.floor(
                                                                        g.minutes /
                                                                            60,
                                                                    ),
                                                                },
                                                            )}
                                                    {g.friends_own > 0 &&
                                                        ' · ' +
                                                            tr(
                                                                'є в {n} друзів',
                                                                {
                                                                    n: g.friends_own,
                                                                },
                                                            )}
                                                    {library.devices.length >
                                                        1 &&
                                                        g.devices.length > 0 &&
                                                        ` · ${g.devices.join(', ')}`}
                                                </p>
                                            </div>
                                            {g.friends_now.length > 0 && (
                                                <div
                                                    className="flex items-center gap-1.5"
                                                    title={g.friends_now
                                                        .map((f) => f.name)
                                                        .join(', ')}
                                                >
                                                    <div className="flex -space-x-2">
                                                        {g.friends_now
                                                            .slice(0, 3)
                                                            .map((f) => (
                                                                <UserAvatar
                                                                    key={f.id}
                                                                    user={f}
                                                                    size="xs"
                                                                    showOnline={
                                                                        false
                                                                    }
                                                                />
                                                            ))}
                                                    </div>
                                                    <span className="text-xs text-emerald-300">
                                                        {tr('грають')}
                                                    </span>
                                                </div>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Section>
                    )}

                    <div className="space-y-4">
                        {focus && settings && (
                            <Section
                                icon={BellOff}
                                title={tr('«Не турбувати» в грі')}
                            >
                                {focus.state && (
                                    <p className="mb-2 rounded-xl bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
                                        {focus.state.game
                                            ? tr('Зараз ви в грі: {game}', {
                                                  game: focus.state.game,
                                              })
                                            : tr('Зараз ви в грі')}
                                    </p>
                                )}
                                <Toggle
                                    on={settings.focus_auto}
                                    onChange={(v) =>
                                        void save({ focus_auto: v })
                                    }
                                    label={tr('Вмикати в повноекранній грі')}
                                    hint={tr(
                                        'Сповіщення на ПК чекають, після гри — зведення.',
                                    )}
                                />
                                <Toggle
                                    on={settings.focus_phone}
                                    onChange={(v) =>
                                        void save({ focus_phone: v })
                                    }
                                    label={tr('Телефон теж мовчить')}
                                    hint={tr(
                                        'Поки йде гра на ПК, пуші на телефон не приходять.',
                                    )}
                                />
                                <Toggle
                                    on={settings.focus_close_calls}
                                    onChange={(v) =>
                                        void save({ focus_close_calls: v })
                                    }
                                    label={tr('Близькі проходять')}
                                    hint={tr(
                                        'Дзвінки й повідомлення від близьких друзів — одразу ({n} у списку).',
                                        { n: focus.close_friends },
                                    )}
                                />
                                <Link
                                    href="/settings/privacy-check"
                                    className="mt-1 inline-block text-xs text-white/50 underline"
                                >
                                    {tr('Хто в близьких друзях')}
                                </Link>
                            </Section>
                        )}

                        <Section icon={Keyboard} title={tr('Гарячі клавіші')}>
                            <ul className="space-y-2">
                                {keys.map(([key, label]) => (
                                    <li
                                        key={key}
                                        className="flex items-center gap-3 text-sm"
                                    >
                                        <kbd className="shrink-0 rounded-lg bg-white/8 px-2 py-1 font-mono text-xs">
                                            {key}
                                        </kbd>
                                        <span className="text-white/70">
                                            {label}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </Section>
                    </div>
                </div>

                {fps.length > 0 && (
                    <Section icon={Gauge} title={tr('Мій FPS у іграх')}>
                        <ul className="divide-y divide-white/6">
                            {fps.map((r) => (
                                <li
                                    key={`${r.title}-${r.day}`}
                                    className="flex items-center gap-3 py-2 text-sm"
                                >
                                    <span className="min-w-0 flex-1 truncate">
                                        {r.title}
                                    </span>
                                    <span className="hidden text-xs text-white/45 sm:inline">
                                        {r.gpu}
                                    </span>
                                    <span className="w-28 text-right tabular-nums">
                                        {r.avg_fps} FPS
                                        {r.low_fps ? (
                                            <span className="text-white/45">
                                                {' '}
                                                / {r.low_fps}
                                            </span>
                                        ) : null}
                                    </span>
                                    <span className="w-24 text-right text-xs text-white/45">
                                        {r.day}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </Section>
                )}

                {replay && (
                    <p className="flex items-center gap-2 text-sm text-white/55">
                        <Clapperboard className="size-4" />
                        {tr('Повтори з ПК потрапляють у')}{' '}
                        <Link href="/moments" className="underline">
                            {tr('«Моменти»')}
                        </Link>
                    </p>
                )}
            </div>
        </>
    );
}
