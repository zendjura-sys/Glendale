import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { ChatHistory, ChatMessage } from '@/types';

type Day = {
    message_id: number | null;
    messages: ChatMessage[];
    has_more: boolean;
    has_newer: boolean;
};

/** Місцева дата «рік-місяць-день» — саме її чекають поле дати й сервер. */
export function dayValue(at: Date): string {
    const two = (n: number) => String(n).padStart(2, '0');

    return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/**
 * Чат, відкритий на даті: замість останніх повідомлень — сторінка навколо вибраного дня. Жива стрічка чекає
 * збоку й приймає нове; догорнули до кінця або натиснули «До останніх» — вона повертається.
 */
export function useChatPast({
    id,
    messages,
    setMessages,
    hasMore,
    setHasMore,
    scrollRef,
    stickRef,
    onLive,
}: {
    id: number;
    messages: ChatMessage[];
    setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
    hasMore: boolean;
    setHasMore: (value: boolean) => void;
    scrollRef: RefObject<HTMLDivElement | null>;
    stickRef: RefObject<boolean>;
    /** Повернулись до живої стрічки — дочитати пропущене. */
    onLive: () => void;
}) {
    const [past, setPast] = useState(false);
    const pastRef = useRef(false);
    const live = useRef<{ messages: ChatMessage[]; more: boolean } | null>(
        null,
    );
    const focus = useRef<number | null>(null);
    const loading = useRef(false);
    const asked = useRef(0);
    const picker = useRef<HTMLInputElement>(null);
    const wait = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(wait.current), []);

    const back = useEffectEvent(onLive);
    const wasPast = useRef(false);
    useEffect(() => {
        if (wasPast.current && !past) back();
        wasPast.current = past;
    }, [past]);

    /** Свої, що ще в дорозі: живуть у живій стрічці. */
    const waiting = () => live.current?.messages.filter((m) => m.pending) ?? [];

    const open = (date: string) => {
        const ask = ++asked.current;
        void api<Day>('GET', `/messages/${id}/day?date=${date}`)
            .then((day) => {
                if (ask !== asked.current) return;
                if (day.message_id === null) {
                    toast(tr('Після цієї дати повідомлень немає.'));

                    return;
                }
                if (!pastRef.current)
                    live.current = { messages, more: hasMore };
                pastRef.current = day.has_newer;
                stickRef.current = false;
                focus.current = day.message_id;
                setPast(day.has_newer);
                setHasMore(day.has_more);
                setMessages([
                    ...day.messages,
                    ...(day.has_newer ? [] : waiting()),
                ]);
                // Кінець чату вже у вікні — це і є жива стрічка.
                if (!day.has_newer) onLive();
            })
            .catch((error: Error) => toast.error(error.message));
    };

    const leave = () => {
        if (!pastRef.current) return;
        asked.current++;
        pastRef.current = false;
        stickRef.current = true;
        setPast(false);
        setMessages(live.current?.messages ?? []);
        setHasMore(live.current?.more ?? true);
    };

    /** Нове повідомлення, поки читають старе: чекає в живій стрічці. */
    const hold = (message: ChatMessage, localId?: string): boolean => {
        if (!pastRef.current || !live.current) return false;
        live.current.messages = [
            ...live.current.messages.filter(
                (m) =>
                    m.id !== message.id && (!localId || m.local_id !== localId),
            ),
            message,
        ];

        return true;
    };

    const newer = () => {
        const last = messages.findLast((m) => !m.pending && m.id > 0);
        if (!pastRef.current || loading.current || !last) return;
        loading.current = true;
        const ask = asked.current;
        void api<ChatHistory & { has_newer: boolean }>(
            'GET',
            `/messages/${id}/history?after=${last.id}`,
        )
            .then((page) => {
                if (ask !== asked.current) return;
                setMessages((current) => {
                    const known = new Set(current.map((m) => m.id));

                    return [
                        ...current,
                        ...page.messages.filter((m) => !known.has(m.id)),
                        ...(page.has_newer ? [] : waiting()),
                    ];
                });
                if (page.has_newer) return;
                pastRef.current = false;
                setPast(false);
            })
            .catch(() => undefined)
            .finally(() => {
                loading.current = false;
            });
    };

    /** Стати на вибраному дні; викликає розкладка після зміни повідомлень. */
    const place = (): boolean => {
        const el = scrollRef.current;
        const target = focus.current;
        if (!el || target === null) return false;
        focus.current = null;
        const align = () => {
            const row = el.querySelector(`[data-row="${target}"]`);
            if (row)
                el.scrollTop +=
                    row.getBoundingClientRect().top -
                    el.getBoundingClientRect().top;
        };
        align();
        // Далекі рядки отримують справжню висоту лише коли їх видно.
        requestAnimationFrame(align);

        return true;
    };

    const pick = (iso: string) => {
        const input = picker.current;
        if (!input) return;
        input.value = dayValue(new Date(iso));
        input.max = dayValue(new Date());
        input.showPicker();
    };

    const field = (
        <input
            ref={picker}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            className="pointer-events-none absolute top-9 left-1/2 size-px opacity-0"
            onChange={(event) => {
                const date = event.target.value;
                window.clearTimeout(wait.current);
                // На iPhone коліщатко дат надсилає зміну на кожному кроці.
                if (date)
                    wait.current = window.setTimeout(() => open(date), 400);
            }}
        />
    );

    return { past, pastRef, open, leave, hold, newer, place, pick, field };
}
