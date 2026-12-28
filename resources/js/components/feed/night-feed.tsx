import { router } from '@inertiajs/react';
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
        <div className="px-5 pt-2 pb-5">
            <div className="min-w-0 flex-1">
                <p className="text-[15px] text-white">
                    {tr(
                        'До шостої ранку тут лише друзі й сім’я, а відео самі не грають.',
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
