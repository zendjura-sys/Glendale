import { router } from '@inertiajs/react';
import { Moon } from 'lucide-react';
import { useEffect } from 'react';
import { setNightFeed } from '@/lib/data-saver';
import { tr } from '@/lib/i18n';

/**
 * Нічний режим стрічки (23:00–06:00 за часом пристрою): лише друзі й сім’я, без автоплею, темніше.
 * Банер радить відпочити й дає вимкнути режим (Налаштування → Оформлення).
 */
export function NightFeedBanner({ night }: { night: boolean }) {
    useEffect(() => {
        setNightFeed(night);

        return () => setNightFeed(false);
    }, [night]);

    if (!night) return null;

    return (
        <div className="flex items-start gap-3 px-5 pt-3 pb-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--gc-accent,#6b8afd)]/15 text-[var(--gc-accent,#6b8afd)]">
                <Moon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="font-semibold text-white">
                    {tr('Нічна стрічка')}
                </p>
                <p className="mt-0.5 text-sm text-white/65">
                    {tr(
                        'Уже пізно — лишили тільки друзів і сім’ю, відео самі не грають. Завтра тут буде все. Може, час відпочити?',
                    )}
                </p>
                <button
                    type="button"
                    onClick={() =>
                        router.patch(
                            '/settings/night-feed',
                            { night_feed: false },
                            { preserveScroll: true },
                        )
                    }
                    className="mt-2 text-xs text-white/50 underline-offset-2 hover:text-white hover:underline"
                >
                    {tr('Вимкнути нічний режим')}
                </button>
            </div>
        </div>
    );
}
