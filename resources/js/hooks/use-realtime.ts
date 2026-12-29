import '@/lib/echo';
import { useChannel, useConnectionStatus } from '@laravel/echo-react';
import { useEffect, useEffectEvent, useRef } from 'react';

type Handler = (payload: never) => void;

type WhisperChannel = {
    listen: (event: string, callback: (payload: unknown) => void) => unknown;
    stopListening: (
        event: string,
        callback?: (payload: unknown) => void,
    ) => unknown;
    whisper?: (event: string, data: unknown) => unknown;
};

/**
 * Підписка на приватний канал з набором обробників подій.
 * Ключі — назви подій із `broadcastAs()` (без крапки) або `client-*` для whisper.
 * Повертає функцію whisper для клієнтських подій (набір тексту тощо).
 */
export function useRealtime(
    channelName: string,
    handlers: Record<string, Handler>,
) {
    const { channel } = useChannel(channelName, 'private');
    const events = Object.keys(handlers).sort().join('|');

    const dispatch = useEffectEvent((event: string, payload: unknown) => {
        (handlers[event] as ((payload: unknown) => void) | undefined)?.(
            payload,
        );
    });

    useEffect(() => {
        const ch = channel() as WhisperChannel | null;

        if (!ch || !events) {
            return;
        }

        const bound = events.split('|').map((event) => {
            const name = `.${event}`;
            const callback = (payload: unknown) => dispatch(event, payload);
            ch.listen(name, callback);

            return [name, callback] as const;
        });

        return () =>
            bound.forEach(([name, callback]) =>
                ch.stopListening(name, callback),
            );
    }, [channel, events]);

    return (event: string, data: unknown) => {
        const ch = channel() as WhisperChannel | null;
        ch?.whisper?.(event, data);
    };
}

/** Вкладка спала довше — події за цей час могли не дійти, навіть якщо з’єднання «живе». */
const SLEEP_MS = 60_000;

/**
 * Викликає `resync`, коли події могли загубитись: з’єднання відновилось або вкладка прокинулась.
 * Сокет не повторює пропущене — сторінка має сама забрати свіже.
 */
export function useResync(resync: () => void) {
    const status = useConnectionStatus();
    const wasConnected = useRef(false);
    const lost = useRef(false);
    const run = useEffectEvent(resync);

    useEffect(() => {
        if (status === 'connected') {
            if (lost.current) run();
            wasConnected.current = true;
            lost.current = false;
        } else if (wasConnected.current) {
            lost.current = true;
        }
    }, [status]);

    useEffect(() => {
        let hiddenAt = 0;
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') hiddenAt = Date.now();
            else if (hiddenAt && Date.now() - hiddenAt > SLEEP_MS) run();
        };
        document.addEventListener('visibilitychange', onVisibility);

        return () =>
            document.removeEventListener('visibilitychange', onVisibility);
    }, []);
}
