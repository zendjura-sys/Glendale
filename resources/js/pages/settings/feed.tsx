import { Head, router } from '@inertiajs/react';
import { useState } from 'react';
import { NightFeedSwitch } from '@/components/settings/data-saver-switch';
import { FeedLess, type FeedLessItem } from '@/components/settings/feed-less';
import { FollowedTopics } from '@/components/settings/followed-topics';
import { SettingsCard, SettingsSwitch } from '@/layouts/settings/layout';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

const MAX_WORDS = 20;
const options = { preserveScroll: true, preserveState: true };

/** Налаштування → Стрічка: чого не показувати. Кожна зміна діє одразу. */
export default function FeedSettings({
    muteWords,
    hideSpoilers,
    hideProfanity,
    feedLess,
    topics,
}: {
    muteWords: string[];
    hideSpoilers: boolean;
    hideProfanity: boolean;
    feedLess: FeedLessItem[];
    topics: string[] | null;
}) {
    const mutedOn = usePlugin('muted_words');
    const spoilersOn = usePlugin('spoiler_switch');
    const [phrase, setPhrase] = useState('');
    const save = (data: { mute_words?: string[]; hide_spoilers?: boolean }) =>
        router.put('/settings/appearance', data, options);
    const add = () => {
        const next = phrase.trim();
        if (!next || muteWords.includes(next) || muteWords.length >= MAX_WORDS)
            return;
        save({ mute_words: [...muteWords, next] });
        setPhrase('');
    };

    return (
        <>
            <Head title={tr('Стрічка')} />
            <SettingsCard
                list
                title={tr('Що ховати')}
                description={tr(
                    'Лише для вас: в інших людей нічого не зникає.',
                )}
            >
                {spoilersOn && (
                    <SettingsSwitch
                        label={tr('Ховати спойлери на всьому сайті')}
                        checked={hideSpoilers}
                        onChange={(on) => save({ hide_spoilers: on })}
                    />
                )}
                <SettingsSwitch
                    label={tr('Приховувати образливі слова')}
                    hint={tr('Мат зірочками в записах, коментарях і чатах')}
                    checked={hideProfanity}
                    onChange={(hide) =>
                        router.put(
                            '/settings/account/profanity',
                            { hide },
                            options,
                        )
                    }
                />
                <NightFeedSwitch />
            </SettingsCard>

            {mutedOn && (
                <SettingsCard
                    title={tr('Заглушені слова')}
                    description={tr(
                        'Записи з цими словами зникають зі стрічки, а сповіщення про них не приходять.',
                    )}
                >
                    <form
                        className="flex gap-2"
                        onSubmit={(event) => {
                            event.preventDefault();
                            add();
                        }}
                    >
                        <input
                            value={phrase}
                            onChange={(event) => setPhrase(event.target.value)}
                            maxLength={40}
                            aria-label={tr('Слово або фраза')}
                            placeholder={tr('Слово або фраза')}
                            className="input-glass h-11 min-w-0 flex-1 rounded-xl px-3 text-sm text-white"
                        />
                        <button
                            type="submit"
                            disabled={
                                !phrase.trim() || muteWords.length >= MAX_WORDS
                            }
                            className="gc-primary-btn disabled:opacity-50"
                        >
                            {tr('Додати')}
                        </button>
                    </form>
                    {muteWords.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                            {muteWords.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    aria-label={tr('Повернути: {name}', {
                                        name: item,
                                    })}
                                    onClick={() =>
                                        save({
                                            mute_words: muteWords.filter(
                                                (word) => word !== item,
                                            ),
                                        })
                                    }
                                    className="gc-solid-2 min-h-11 rounded-control px-3 text-sm text-white/80"
                                >
                                    {item} ×
                                </button>
                            ))}
                        </div>
                    )}
                </SettingsCard>
            )}

            {topics && <FollowedTopics initial={topics} />}
            <FeedLess initial={feedLess} />
        </>
    );
}
