import { Link } from '@inertiajs/react';
import { X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { SettingsCard } from '@/layouts/settings/layout';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';

const MAX = 50;

/** Хештеги, за якими стежить людина: додати, відкрити тему, прибрати. */
export function FollowedTopics({ initial }: { initial: string[] }) {
    const [topics, setTopics] = useState(initial);
    const [value, setValue] = useState('');
    const [busy, setBusy] = useState(false);
    const tag = value.trim().replace(/^#/, '').toLowerCase();

    const toggle = async (topic: string) => {
        setBusy(true);
        try {
            const response = await api<{ topics: string[] }>(
                'POST',
                `/t/${encodeURIComponent(topic)}/follow`,
            );
            setTopics(response.topics);
            setValue('');
        } catch (error) {
            toast.error(
                error instanceof ApiError
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        }
        setBusy(false);
    };

    return (
        <SettingsCard
            title={tr('Хештеги, за якими ви стежите')}
            description={tr(
                'Записи з ними з’являються у стрічці з підписом і займають не більше її чверті. Сповіщень не буде. Можна до 50.',
            )}
        >
            <form
                className="flex gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (tag && !topics.includes(tag)) void toggle(tag);
                }}
            >
                <input
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    maxLength={41}
                    aria-label={tr('Хештег')}
                    placeholder="#rp"
                    className="input-glass h-11 min-w-0 flex-1 rounded-xl px-3 text-sm text-white"
                />
                <button
                    type="submit"
                    disabled={
                        busy ||
                        tag.length < 2 ||
                        topics.includes(tag) ||
                        topics.length >= MAX
                    }
                    className="gc-primary-btn disabled:opacity-50"
                >
                    {tr('Стежити')}
                </button>
            </form>
            {topics.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                    {topics.map((topic) => (
                        <li
                            key={topic}
                            className="gc-solid-2 flex min-h-11 items-center rounded-control text-sm text-white/80"
                        >
                            <Link
                                href={`/t/${encodeURIComponent(topic)}`}
                                className="py-2 pl-3 hover:underline"
                            >
                                #{topic}
                            </Link>
                            <button
                                type="button"
                                disabled={busy}
                                aria-label={tr('Не стежити за #{tag}', {
                                    tag: topic,
                                })}
                                onClick={() => void toggle(topic)}
                                className="grid size-11 place-items-center text-[var(--gc-text-2)] transition hover:text-[var(--gc-text)]"
                            >
                                <X className="size-4" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </SettingsCard>
    );
}
