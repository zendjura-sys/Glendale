import { FileText, ImageIcon, Mic, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api, ApiError } from '@/lib/api';
import { LOCALE, tr } from '@/lib/i18n';
import type { ChatGame, ChatMessage } from '@/types/messenger';

type Streak = { count: number; best: number; today: boolean; at_risk: boolean };

/** Серія з другом: 🔥 N днів поспіль, коли писали обоє. Тьмяний вогник — сьогодні ще не зараховано. */
export function StreakFlame({
    conversationId,
    lastId,
}: {
    conversationId: number;
    lastId: number;
}) {
    const [streak, setStreak] = useState<Streak | null>(null);
    useEffect(() => {
        void api<{ streak: Streak | null }>(
            'GET',
            `/messages/${conversationId}/streak`,
        )
            .then((r) => setStreak(r.streak))
            .catch(() => undefined);
    }, [conversationId, lastId]);
    if (!streak || streak.count < 1) return null;

    return (
        <span
            className={
                streak.today
                    ? 'text-sm text-orange-300'
                    : 'text-sm text-orange-300/50'
            }
            title={
                streak.at_risk
                    ? tr('Серія згорить опівночі — напишіть одне одному')
                    : `${tr('Серія')}: ${streak.count} · ${tr('рекорд')} ${streak.best}`
            }
        >
            🔥{streak.count}
        </span>
    );
}

/** 2–3 ШІ-варіанти відповіді на останнє повідомлення співрозмовника. */
export function SmartReplies({
    conversationId,
    last,
    onPick,
}: {
    conversationId: number;
    last: ChatMessage | null;
    onPick: (text: string) => void;
}) {
    const [replies, setReplies] = useState<string[]>([]);
    const lastId = last?.id ?? 0;
    useEffect(() => {
        setReplies([]);
        if (!lastId) return;
        let alive = true;
        void api<{ replies: string[] }>(
            'GET',
            `/messages/${conversationId}/replies`,
        )
            .then((r) => alive && setReplies(r.replies))
            .catch(() => undefined);

        return () => {
            alive = false;
        };
    }, [conversationId, lastId]);
    if (replies.length === 0) return null;

    return (
        <div
            className="flex flex-wrap gap-1.5 px-3 pb-2"
            aria-label={tr('Підказки відповіді')}
        >
            {replies.map((r) => (
                <button
                    key={r}
                    type="button"
                    onClick={() => {
                        setReplies([]);
                        onPick(r);
                    }}
                    className="rounded-full bg-white/[0.07] px-3 py-1 text-xs text-white/85 transition hover:bg-white/[0.14]"
                >
                    {r}
                </button>
            ))}
        </div>
    );
}

type SearchType = 'all' | 'image' | 'file';

export function ChatSearchDialog({
    conversationId,
    open,
    onOpenChange,
    onJump,
}: {
    conversationId: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onJump: (id: number) => void;
}) {
    const [q, setQ] = useState('');
    const [type, setType] = useState<SearchType>('all');
    const [results, setResults] = useState<ChatMessage[] | null>(null);
    const [error, setError] = useState('');
    const term = q.trim();
    const enabled = type !== 'all' || Array.from(term).length >= 2;
    useEffect(() => {
        setResults(null);
        setError('');
        if (!open || !enabled) return;
        let active = true;
        const t = window.setTimeout(
            () => {
                const params = new URLSearchParams({ type, q: term });
                void api<{ messages: ChatMessage[] }>(
                    'GET',
                    `/messages/${conversationId}/search?${params}`,
                )
                    .then((r) => {
                        if (active) setResults(r.messages);
                    })
                    .catch((e) => {
                        if (active)
                            setError(
                                e instanceof ApiError
                                    ? e.message
                                    : tr('Не вдалося. Спробуйте ще раз.'),
                            );
                    });
            },
            term ? 350 : 0,
        );
        return () => {
            active = false;
            window.clearTimeout(t);
        };
    }, [term, type, conversationId, open, enabled]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto text-(--gc-text)">
                <DialogTitle>{tr('Пошук у чаті')}</DialogTitle>
                <DialogDescription>
                    {tr(
                        'Введіть від двох символів або оберіть фото чи файли без запиту.',
                    )}
                </DialogDescription>
                <label className="flex items-center gap-2 rounded-xl bg-(--gc-surface-slot) px-3 focus-within:ring-2">
                    <Search className="size-4 shrink-0" />
                    <input
                        autoFocus
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder={tr('Текст, голосове або назва файла')}
                        aria-label={tr('Пошук у чаті')}
                        className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
                    />
                </label>
                <div className="flex gap-1">
                    {(
                        [
                            ['all', tr('Усі')],
                            ['image', tr('Фото')],
                            ['file', tr('Файли')],
                        ] as const
                    ).map(([key, label]) => (
                        <button
                            type="button"
                            key={key}
                            aria-pressed={type === key}
                            onClick={() => setType(key)}
                            className="min-h-11 flex-1 rounded-xl text-sm aria-pressed:bg-(--gc-surface-slot) aria-pressed:font-bold"
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <ul
                    aria-live="polite"
                    className="max-h-80 space-y-1 overflow-y-auto"
                >
                    {error ? (
                        <li role="alert">{error}</li>
                    ) : enabled && results === null ? (
                        <li>{tr('Пошук…')}</li>
                    ) : (
                        results?.length === 0 && (
                            <li>{tr('Нічого не знайдено')}</li>
                        )
                    )}
                    {results?.map((m) => {
                        const items = m.attachments.filter((a) =>
                            type === 'all'
                                ? a.type !== 'video_note'
                                : a.type === type,
                        );
                        const item =
                            items.find(
                                (a) =>
                                    term &&
                                    (a.type === 'voice' ? a.transcript : a.name)
                                        ?.toLowerCase()
                                        .includes(term.toLowerCase()),
                            ) ?? items[0];
                        const Icon =
                            item?.type === 'voice'
                                ? Mic
                                : item?.type === 'image'
                                  ? ImageIcon
                                  : FileText;
                        return (
                            <li key={m.id}>
                                <button
                                    type="button"
                                    className="w-full rounded-xl bg-(--gc-surface-slot) px-3 py-2 text-left text-sm wrap-anywhere"
                                    onClick={() => {
                                        onOpenChange(false);
                                        onJump(m.id);
                                    }}
                                >
                                    <span className="block text-xs text-(--gc-text-2)">
                                        {m.user?.name} ·{' '}
                                        {new Date(m.created_at).toLocaleString(
                                            LOCALE,
                                        )}
                                    </span>
                                    {item && (
                                        <span className="flex items-center gap-2">
                                            {item.type === 'image' &&
                                            item.url &&
                                            !item.view_once ? (
                                                <img
                                                    src={item.url}
                                                    loading="lazy"
                                                    alt=""
                                                    className="size-11 shrink-0 rounded-lg object-cover"
                                                />
                                            ) : (
                                                <Icon className="size-4 shrink-0" />
                                            )}
                                            {item.type === 'voice'
                                                ? item.transcript ||
                                                  tr('Голосове')
                                                : item.name ||
                                                  (item.type === 'image'
                                                      ? tr('Фото')
                                                      : tr('Файл'))}
                                        </span>
                                    )}
                                    {m.body}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </DialogContent>
        </Dialog>
    );
}

/** Почати міні-гру в чаті. */
export async function startChatGame(
    conversationId: number,
    kind: ChatGame['kind'],
    extra: { set?: string; phrases?: string[] } = {},
): Promise<ChatMessage | null> {
    try {
        const res = await api<{ message: ChatMessage }>(
            'POST',
            `/messages/${conversationId}/games`,
            { kind, ...extra },
        );

        return res.message;
    } catch (e) {
        toast.error(
            e instanceof ApiError
                ? e.message
                : tr('Не вдалося. Спробуйте ще раз.'),
        );

        return null;
    }
}
