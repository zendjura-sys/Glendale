import { router, usePage } from '@inertiajs/react';

/** Вимикач падаючого снігу. available — лише поки триває новорічний сезон і прикраси ввімкнено. */
export function useSnow() {
    const { holiday: season, snow = false } = usePage().props;

    return {
        available: season === 'newyear',
        on: snow,
        set: (on: boolean) =>
            router.put(
                '/settings/snow',
                { snow: on },
                { preserveScroll: true, preserveState: true },
            ),
    };
}
