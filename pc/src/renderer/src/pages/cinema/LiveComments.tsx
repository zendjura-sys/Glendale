import { MessageSquareText, Send } from 'lucide-react';
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Button, Input, useToast } from '@/components/kit';
import { api } from '@/lib/api';
import { useMe } from '@/lib/me';

type LiveItem = { id: number; at: number; body: string; spoiler: boolean; mine: boolean; user: { name?: string; username?: string } };

const SHOW_FOR = 8;
const KEY = 'gc.cinema.live';
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Живі коментарі під плеєром: реакції глядачів спливають на своїй секунді (час — з подій плеєра
 * Kodik/Playerjs), свою реакцію можна лишити на поточному моменті. Спойлер розмитий до натискання.
 */
export function LiveComments({ frame, slug, season, episode }: { frame: RefObject<HTMLIFrameElement | null>; slug: string; season: number; episode: number }) {
    const { plugins } = useMe();
    const toast = useToast();
    const [enabled, setEnabled] = useState(() => localStorage.getItem(KEY) !== '0');
    const [time, setTime] = useState<number | null>(null);
    const [items, setItems] = useState<LiveItem[]>([]);
    const [text, setText] = useState('');
    const [spoiler, setSpoiler] = useState(false);
    const [revealed, setRevealed] = useState<number[]>([]);
    const on = plugins?.live_comments === true;
    const base = `/api/v1/site/cinema/${slug}/episodes/${season}/${episode}/live`;

    useEffect(() => {
        setTime(null);
        if (!on || !enabled) return;
        void api<{ items: LiveItem[] }>('GET', base).then(
            (r) => setItems(r.items),
            () => undefined,
        );
    }, [on, enabled, base]);

    useEffect(() => {
        const listen = (message: MessageEvent): void => {
            if (message.source !== frame.current?.contentWindow) return;
            const data = message.data as { key?: string; event?: string; value?: unknown; data?: unknown } | null;
            if (!data || typeof data !== 'object') return;
            const name = String(data.key ?? data.event ?? '');
            if (!/time_update|^time$|timeupdate/i.test(name)) return;
            const raw = data.value ?? data.data;
            const t = typeof raw === 'number' ? raw : Number((raw as { time?: unknown })?.time);
            if (Number.isFinite(t)) setTime(t);
        };
        window.addEventListener('message', listen);
        return () => window.removeEventListener('message', listen);
    }, [frame]);

    const now = useMemo(() => (time === null ? [] : items.filter((i) => i.at <= time && i.at > time - SHOW_FOR).slice(-3)), [items, time]);
    if (!on || time === null) return null;

    const send = async (): Promise<void> => {
        if (!text.trim()) return;
        try {
            const r = await api<{ message: string; items: LiveItem[] }>('POST', base, { at: Math.floor(time), body: text.trim(), spoiler });
            setItems(r.items);
            setText('');
            setSpoiler(false);
            toast(r.message);
        } catch (e) {
            toast((e as Error).message, 'error');
        }
    };

    return (
        <div className="mt-3 space-y-2">
            {enabled &&
                now.map((i) => {
                    const hidden = i.spoiler && !revealed.includes(i.id);
                    return (
                        <div key={i.id} className="flex items-start gap-2 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-sm">
                            <span className="shrink-0 font-semibold">{i.user.name ?? i.user.username}</span>
                            <button
                                type="button"
                                disabled={!hidden}
                                onClick={() => setRevealed((r) => [...r, i.id])}
                                title={hidden ? 'Спойлер — натисніть, щоб показати' : undefined}
                                className={`min-w-0 flex-1 text-left text-white/75 ${hidden ? 'blur-sm select-none' : ''}`}
                            >
                                {i.body}
                            </button>
                            <span className="text-xs text-white/35 tabular-nums">{clock(i.at)}</span>
                        </div>
                    );
                })}
            <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="inline-flex items-center gap-2 text-white/70">
                    <input type="checkbox" checked={enabled} onChange={(e) => (setEnabled(e.target.checked), localStorage.setItem(KEY, e.target.checked ? '1' : '0'))} />
                    <MessageSquareText size={14} /> Живі коментарі
                </label>
                {enabled && (
                    <form className="flex min-w-60 flex-1 items-center gap-2" onSubmit={(e) => (e.preventDefault(), void send())}>
                        <Input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder={`Реакція на ${clock(time)}`} className="flex-1" />
                        <label className="inline-flex items-center gap-1 text-xs text-white/55">
                            <input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} /> Спойлер
                        </label>
                        <Button type="submit" small disabled={!text.trim()}>
                            <Send size={13} />
                        </Button>
                    </form>
                )}
            </div>
        </div>
    );
}
