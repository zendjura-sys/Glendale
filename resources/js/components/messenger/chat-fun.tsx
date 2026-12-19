import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { ChatMessage } from '@/types/messenger';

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

/** Пошук у чаті: текст і розшифровки голосових. */
export function ChatSearchDialog({
    conversationId,
    open,
    onOpenChange,
}: {
    conversationId: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const [q, setQ] = useState('');
    const [results, setResults] = useState<ChatMessage[] | null>(null);
    useEffect(() => {
        if (q.trim().length < 2) {
            setResults(null);

            return;
        }
        const t = window.setTimeout(() => {
            void api<{ messages: ChatMessage[] }>(
                'GET',
                `/messages/${conversationId}/search?q=${encodeURIComponent(q.trim())}`,
            )
                .then((r) => setResults(r.messages))
                .catch((e) =>
                    toast.error(
                        e instanceof ApiError ? e.message : tr('Не вдалося'),
                    ),
                );
        }, 350);

        return () => window.clearTimeout(t);
    }, [q, conversationId]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogTitle>{tr('Пошук у чаті')}</DialogTitle>
                <DialogDescription>
                    {tr('Шукає і в текстах, і в голосових повідомленнях.')}
                </DialogDescription>
                <label className="flex items-center gap-2 rounded-xl bg-white/[0.06] px-3">
                    <Search className="size-4 text-white/45" />
                    <input
                        autoFocus
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder={tr('Що шукаємо?')}
                        className="h-10 flex-1 bg-transparent text-sm text-white outline-none"
                    />
                </label>
                <ul className="max-h-80 space-y-1 overflow-y-auto">
                    {results?.length === 0 && (
                        <li className="py-6 text-center text-sm text-white/45">
                            {tr('Нічого не знайдено')}
                        </li>
                    )}
                    {results?.map((m) => {
                        const transcript = m.attachments.find(
                            (a) => a.type === 'voice',
                        )?.transcript;

                        return (
                            <li
                                key={m.id}
                                className="rounded-xl bg-white/[0.04] px-3 py-2"
                            >
                                <p className="text-xs text-white/45">
                                    {m.user?.name} ·{' '}
                                    {new Date(m.created_at).toLocaleString()}
                                </p>
                                <p className="text-sm text-white/90">
                                    {m.body ??
                                        (transcript ? `🎤 ${transcript}` : '')}
                                </p>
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
    kind: 'trivia' | 'guess' | 'tictac',
): Promise<ChatMessage | null> {
    try {
        const res = await api<{ message: ChatMessage }>(
            'POST',
            `/messages/${conversationId}/games`,
            { kind },
        );

        return res.message;
    } catch (e) {
        toast.error(e instanceof ApiError ? e.message : tr('Не вдалося'));

        return null;
    }
}
