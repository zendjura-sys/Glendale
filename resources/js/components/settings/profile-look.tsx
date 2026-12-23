import { router } from '@inertiajs/react';
import {
    ChevronDown,
    ChevronUp,
    Eye,
    EyeOff,
    Languages,
    UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import { SettingsCard, SettingsSwitch } from '@/layouts/settings/layout';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

/** Одне поле вигляду сторінки: діє одразу, а якщо сервер відмовив — повертається. */
function useSaved<T>(field: string, initial: T): [T, (next: T) => void] {
    const [value, setValue] = useState(initial);
    const save = (next: T) => {
        const before = value;
        setValue(next);
        router.put('/settings/appearance', { [field]: next } as never, {
            preserveScroll: true,
            preserveState: true,
            onError: () => setValue(before),
        });
    };

    return [value, save];
}

export type SeenProps = {
    languages: string[];
    looking_for_group: boolean;
    show_visitors: boolean;
    languageOptions: { code: string; native: string }[];
};

/** «Як тебе бачать»: мови, «шукаю групу», «хто заходив». */
export function HowSeen(props: SeenProps) {
    const groupOn = usePlugin('looking_for_group');
    const visitorsOn = usePlugin('profile_visitors');
    const languagesOn = usePlugin('spoken_languages');
    const [languages, setLanguages] = useSaved('languages', props.languages);
    const [group, setGroup] = useSaved(
        'looking_for_group',
        props.looking_for_group,
    );
    const [visitors, setVisitors] = useSaved(
        'show_visitors',
        props.show_visitors,
    );
    const { languageOptions } = props;

    return (
        <>
            {(groupOn || visitorsOn || languagesOn) && (
                <SettingsCard
                    list
                    title={tr('Як тебе бачать')}
                    description={tr(
                        'Мови спілкування і прапорець для тих, хто шукає групу.',
                    )}
                >
                    {groupOn && (
                        <SettingsSwitch
                            icon={<UsersRound />}
                            label={tr('Шукаю групу')}
                            checked={group}
                            onChange={(on) => setGroup(on)}
                        />
                    )}
                    {visitorsOn && (
                        <SettingsSwitch
                            icon={<Eye />}
                            label={tr('Хто заходив')}
                            checked={visitors}
                            onChange={(on) => setVisitors(on)}
                        />
                    )}
                    {languagesOn && (
                        <div
                            className={cn(
                                'pb-4',
                                (groupOn || visitorsOn) &&
                                    '-mx-4 border-[var(--gc-hairline)] px-4 sm:-mx-5 sm:px-5',
                            )}
                        >
                            <p className="mt-4 mb-2 flex items-center gap-2 text-[13px] text-white/50">
                                <Languages className="size-3.5" />
                                {tr('Мови, якими говорю')}
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {languageOptions.map((language) => {
                                    const on = languages.includes(
                                        language.code,
                                    );

                                    return (
                                        <button
                                            key={language.code}
                                            type="button"
                                            onClick={() =>
                                                setLanguages(
                                                    on
                                                        ? languages.filter(
                                                              (c) =>
                                                                  c !==
                                                                  language.code,
                                                          )
                                                        : [
                                                              ...languages,
                                                              language.code,
                                                          ],
                                                )
                                            }
                                            aria-pressed={on}
                                            className={cn(
                                                'min-h-11 rounded-control px-3 text-sm',
                                                on
                                                    ? 'bg-white text-gc-ink'
                                                    : 'gc-solid-2 text-white/75',
                                            )}
                                        >
                                            {language.native}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </SettingsCard>
            )}
        </>
    );
}

/** «Близькі»: хто бачить історії й блоки з цією позначкою. */
export function CloseFriends({
    friends,
    closeFriends,
}: {
    friends: UserCard[];
    closeFriends: number[];
}) {
    const [close, setClose] = useSaved('close_friends', closeFriends);

    return (
        <SettingsCard
            title={tr('Близькі')}
            description={tr('Лише вони бачать історії з позначкою «Близьким».')}
        >
            <div className="flex flex-wrap gap-2">
                {friends.length === 0 && (
                    <p className="text-sm text-white/45">
                        {tr('Спершу додайте друзів.')}
                    </p>
                )}
                {friends.map((friend) => {
                    const on = close.includes(friend.id);

                    return (
                        <button
                            key={friend.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() =>
                                setClose(
                                    on
                                        ? close.filter((id) => id !== friend.id)
                                        : [...close, friend.id].slice(0, 30),
                                )
                            }
                            className={cn(
                                'min-h-11 rounded-control px-3 text-sm',
                                on
                                    ? 'bg-white text-gc-ink'
                                    : 'gc-solid-2 text-white/75',
                            )}
                        >
                            {friend.first_name}
                        </button>
                    );
                })}
            </div>
        </SettingsCard>
    );
}

const BLOCK_LABELS: Record<string, string> = {
    track: 'Пісня профілю',
    platforms: 'Платформи й ігрові ID',
    steam: 'Бібліотека Steam',
    steam_achievements: 'Досягнення Steam',
    matches: 'Статистика матчів',
    inventory: 'Інвентар CS2',
    setup: 'Мій сетап',
    stream_schedule: 'Розклад стрімів',
    cards: 'Колекційні картки',
    games: 'Ігри: граю зараз',
    cinema_stats: tr('Статистика кіно'),
    about: 'Про себе',
    achievements: 'Досягнення',
    characters: 'Персонажі RP',
    audio: 'Аудіозаписи',
    friends: 'Друзі',
    photos: 'Фото',
};

/** Блоки своєї сторінки: що показати й у якому порядку. */
export function ProfileOrder({
    initial,
    initialHidden,
}: {
    initial: string[];
    initialHidden: string[];
}) {
    const [blocks, setBlocks] = useSaved('profile_blocks', initial);
    const [hidden, setHidden] = useSaved('profile_hidden', initialHidden);
    const move = (index: number, by: number) => {
        const next = [...blocks];
        const [key] = next.splice(index, 1);
        next.splice(index + by, 0, key);
        setBlocks(next);
    };
    const button =
        'inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-white/70 hover:text-white disabled:opacity-30';

    return (
        <SettingsCard
            list
            title={tr('Блоки сторінки')}
            description={tr(
                'Перші блоки видно одразу, решта — за кнопкою «Показати більше». Зайве сховайте оком: дані нікуди не зникнуть.',
            )}
        >
            {blocks.map((key, index) => {
                const off = hidden.includes(key);
                const name = tr(BLOCK_LABELS[key] ?? key);

                return (
                    <div
                        key={key}
                        className="gc-row flex min-h-12 items-center gap-1"
                    >
                        <span
                            className={cn(
                                'min-w-0 flex-1 truncate text-[15px]',
                                off ? 'text-white/45' : 'text-white',
                            )}
                        >
                            {name}
                        </span>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={!off}
                            aria-label={tr('Показувати: {name}', { name })}
                            onClick={() =>
                                setHidden(
                                    off
                                        ? hidden.filter((item) => item !== key)
                                        : [...hidden, key],
                                )
                            }
                            className={button}
                        >
                            {off ? (
                                <EyeOff className="size-4" />
                            ) : (
                                <Eye className="size-4" />
                            )}
                        </button>
                        <button
                            type="button"
                            aria-label={tr('Вище: {name}', { name })}
                            disabled={index === 0}
                            onClick={() => move(index, -1)}
                            className={button}
                        >
                            <ChevronUp className="size-4" />
                        </button>
                        <button
                            type="button"
                            aria-label={tr('Нижче: {name}', { name })}
                            disabled={index === blocks.length - 1}
                            onClick={() => move(index, 1)}
                            className={button}
                        >
                            <ChevronDown className="size-4" />
                        </button>
                    </div>
                );
            })}
        </SettingsCard>
    );
}
