import { formatText } from '@/components/gc/inline-format';
import { MessageSquareText, Send } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Toggle } from '@/components/gc/admin';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';

type LiveItem = {
    id: number;
    at: number;
    body: string;
    spoiler: boolean;
    mine: boolean;
    user: { name?: string; username?: string; avatar_url?: string | null };
};

/** Скільки секунд реакція висить після свого моменту. */
const SHOW_FOR = 8;
const KEY = 'gc.cinema.live';

const clock = (s: number) =>
    `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const enabledByDefault = () => {
    try {
        return localStorage.getItem(KEY) !== '0';
    } catch {
        return true;
    }
};

/**
 * Живі коментарі: реакції інших глядачів спливають саме на своїй секунді серії; свою реакцію
 * можна лишити на поточному моменті. Спойлери розмиті до натискання, усе вимикається перемикачем.
 * Працює з плеєрами, що передають час (Kodik, Playerjs).
 */
export function LiveComments({
    slug,
    season,
    episode,
    time,
}: {
    slug: string;
    season: number;
    episode: number;
    time: number | null;
}) {
    const on = usePlugin('live_comments');
    const reduce = useReducedMotion();
    const [enabled, setEnabled] = useState(enabledByDefault);
    const [items, setItems] = useState<LiveItem[]>([]);
    const [text, setText] = useState('');
    const [spoiler, setSpoiler] = useState(false);
    const [revealed, setRevealed] = useState<number[]>([]);
    const base = `/cinema/${slug}/episodes/${season}/${episode}/live`;

    useEffect(() => {
        if (!on || !enabled) return;
        let alive = true;
        api<{ items: LiveItem[] }>('GET', base)
            .then((r) => alive && setItems(r.items))
            .catch(() => undefined);

        return () => {
            alive = false;
        };
    }, [on, enabled, base]);

    const now = useMemo(
        () =>
            time === null
                ? []
                : items
                      .filter((i) => i.at <= time && i.at > time - SHOW_FOR)
                      .slice(-3),
        [items, time],
    );

    if (!on || time === null) return null;

    const send = async () => {
        const body = text.trim();
        if (!body) return;
        try {
            const r = await api<{ message: string; items: LiveItem[] }>(
                'POST',
                base,
                { at: Math.floor(time), body, spoiler },
            );
            setItems(r.items);
            setText('');
            setSpoiler(false);
            toast.success(tr(r.message));
        } catch (e) {
            toast.error((e as Error).message);
        }
    };

    return (
        <div className="space-y-2" data-live-comments>
            {enabled && (
                <ul className="min-h-0 space-y-1" aria-live="polite">
                    <AnimatePresence initial={false}>
                        {now.map((i) => {
                            const hidden =
                                i.spoiler && !revealed.includes(i.id);

                            return (
                                <m.li
                                    key={i.id}
                                    layout={!reduce}
                                    initial={
                                        reduce ? false : { opacity: 0, y: 8 }
                                    }
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={reduce ? undefined : { opacity: 0 }}
                                    className="flex items-start gap-2 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-sm"
                                >
                                    <span className="shrink-0 font-semibold text-white/80">
                                        {i.user.name ?? i.user.username}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={!hidden}
                                        onClick={() =>
                                            setRevealed((r) => [...r, i.id])
                                        }
                                        className={cn(
                                            'min-w-0 flex-1 text-left text-white/75',
                                            hidden &&
                                                'cursor-pointer blur-sm select-none',
                                        )}
                                        aria-label={
                                            hidden
                                                ? tr(
                                                      'Спойлер — натисніть, щоб показати',
                                                  )
                                                : undefined
                                        }
                                    >
                                        {formatText(i.body)}
                                    </button>
                                    <span className="shrink-0 text-xs text-white/35 tabular-nums">
                                        {clock(i.at)}
                                    </span>
                                </m.li>
                            );
                        })}
                    </AnimatePresence>
                </ul>
            )}
            <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="inline-flex items-center gap-2 text-white/70">
                    <Toggle
                        checked={enabled}
                        onChange={(v) => {
                            setEnabled(v);
                            try {
                                localStorage.setItem(KEY, v ? '1' : '0');
                            } catch {
                                /* приватний режим */
                            }
                        }}
                        label={tr('Живі коментарі')}
                    />
                    <MessageSquareText className="size-4 text-white/45" />
                    {tr('Живі коментарі')}
                </span>
                {enabled && (
                    <form
                        className="flex min-w-60 flex-1 items-center gap-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void send();
                        }}
                    >
                        <input
                            value={text}
                            maxLength={200}
                            onChange={(e) => setText(e.target.value)}
                            placeholder={tr('Реакція на {t}', {
                                t: clock(time),
                            })}
                            aria-label={tr('Реакція на цей момент')}
                            className="input-glass h-8 min-w-0 flex-1 rounded-lg px-2.5 text-xs text-white"
                        />
                        <label className="inline-flex items-center gap-1 text-xs text-white/55">
                            <input
                                type="checkbox"
                                checked={spoiler}
                                onChange={(e) => setSpoiler(e.target.checked)}
                            />
                            {tr('Спойлер')}
                        </label>
                        <button
                            type="submit"
                            disabled={!text.trim()}
                            aria-label={tr('Надіслати')}
                            className="grid size-8 place-items-center rounded-lg bg-primary text-white disabled:opacity-40"
                        >
                            <Send className="size-3.5" />
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
}
