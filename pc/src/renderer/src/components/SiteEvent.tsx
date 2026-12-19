import { Gift, PartyPopper } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type Task = { metric: string; target: number; done: number };
type SiteEvent = {
    slug: string;
    title: string;
    theme: string;
    ends_at: string;
    tasks: Task[];
    reward: { type: string; name: string }[];
    complete: boolean;
    claimed: boolean;
    badge_until?: string | null;
};

/** Кольори обкладинки за темою свята — ті самі, що на сайті (site-event-theme). */
export const EVENT_THEMES: Record<string, string[]> = {
    none: ['#4f46e5', '#0ea5e9'],
    newyear: ['#0c4a6e', '#38bdf8'],
    valentine: ['#9f1239', '#fb7185'],
    easter: ['#4d7c0f', '#facc15'],
    independence: ['#0057b7', '#ffd700'],
    halloween: ['#431407', '#f97316', '#7e22ce'],
    anniversary: ['#6b8afd', '#ec4899', '#facc15'],
};

const METRICS: Record<string, string> = {
    posts: 'Записи',
    comments: 'Коментарі',
    moments: 'Моменти',
    plays: 'Прослухані треки',
    photos: 'Фото',
    reviews: 'Огляди ігор',
};

export function metricName(metric: string): string {
    return METRICS[metric] ?? metric;
}

/** Скільки днів лишилось до кінця події (не менше 0). */
export function daysLeft(endsAt: string, now = Date.now()): number {
    return Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / 86_400_000));
}

/** Сезонна подія (свято) у стрічці ПК: завдання з прогресом і «Забрати нагороду». */
export function SiteEventCard() {
    const [event, setEvent] = useState<SiteEvent | null>(null);
    const [busy, setBusy] = useState(false);

    const load = async (): Promise<void> => {
        try {
            let r = await api<{ redirect?: string; event?: SiteEvent | null }>('GET', '/api/v1/site/season-events');
            // Без slug сайт перенаправляє на поточну подію.
            if (r.redirect?.startsWith('/season-events/')) r = await api('GET', `/api/v1/site${r.redirect}`);
            setEvent(r.event ?? null);
        } catch {
            setEvent(null);
        }
    };
    useEffect(() => void load(), []);

    if (!event) return null;
    const claim = (): void => {
        setBusy(true);
        api('POST', `/api/v1/site/season-events/${event.slug}/claim`)
            .then(load)
            .catch(() => undefined)
            .finally(() => setBusy(false));
    };
    return (
        <section className="overflow-hidden rounded-2xl ring-1 ring-white/10">
            <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ backgroundImage: `linear-gradient(120deg, ${(EVENT_THEMES[event.theme] ?? EVENT_THEMES.none).join(', ')})` }}>
                <PartyPopper size={18} />
                <span className="flex-1 truncate text-sm font-semibold">{event.title}</span>
                <span className="text-xs text-white/80">Ще {daysLeft(event.ends_at)} дн.</span>
            </div>
            <div className="space-y-2 bg-obsidian-solid/80 p-4">
                {event.tasks.map((t) => (
                    <div key={t.metric}>
                        <div className="flex justify-between text-xs text-white/70">
                            <span>{metricName(t.metric)}</span>
                            <span>
                                {t.done} / {t.target}
                            </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                            <div className="h-full rounded-full bg-[#6b8afd]" style={{ width: `${Math.min(100, (t.done / Math.max(1, t.target)) * 100)}%` }} />
                        </div>
                    </div>
                ))}
                <div className="flex items-center gap-2 pt-1">
                    <Gift size={15} className="text-[#6b8afd]" />
                    <span className="flex-1 truncate text-xs text-white/70">
                        {event.reward.map((r) => r.name).join(', ')}
                        {event.badge_until && ` · до ${new Date(event.badge_until).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}`}
                    </span>
                    <button
                        type="button"
                        disabled={!event.complete || event.claimed || busy}
                        onClick={claim}
                        className="rounded-lg bg-[#6b8afd] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                    >
                        {event.claimed ? 'Отримано' : 'Забрати'}
                    </button>
                </div>
            </div>
        </section>
    );
}
