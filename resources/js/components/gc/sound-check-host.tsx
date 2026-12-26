import { lazy, Suspense, useEffect, useState } from 'react';
import { onSoundCheck } from '@/lib/sound-check-open';

const SoundCheckDialog = lazy(() => import('@/components/gc/sound-check'));

/** «Перевірити звук» відкривають і з налаштувань, і з розмови; саме вікно вантажиться лише тоді. */
export function SoundCheckHost() {
    const [open, setOpen] = useState(false);
    useEffect(() => onSoundCheck(() => setOpen(true)), []);

    return open ? (
        <Suspense fallback={null}>
            <SoundCheckDialog onClose={() => setOpen(false)} />
        </Suspense>
    ) : null;
}
