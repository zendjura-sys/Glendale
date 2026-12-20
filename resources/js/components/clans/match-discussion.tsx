import { formatText } from '@/components/gc/inline-format';
import { MessageSquare, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { UserCard } from '@/types';

type Comment = { id: number; body: string; user: UserCard; created_at: string };

/** Обговорення матчу ліги: прогнози до гри й розбір після — для підписників і учасників. */
export function MatchDiscussion({
    matchId,
    count = 0,
}: {
    matchId: number;
    count?: number;
}) {
    const [open, setOpen] = useState(false);
    const [comments, setComments] = useState<Comment[] | null>(null);
    const [body, setBody] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const url = `/clans/league/matches/${matchId}/comments`;

    useEffect(() => {
        if (!open || comments !== null) return;
        api<{ comments: Comment[] }>('GET', url)
            .then((r) => setComments(r.comments))
            .catch((e: Error) => setError(e.message));
    }, [open, comments, url]);

    const send = () => {
        if (!body.trim()) return;
        setBusy(true);
        api<{ comments: Comment[] }>('POST', url, { body: body.trim() })
            .then((r) => {
                setComments(r.comments);
                setBody('');
                setError(null);
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    return (
        <div className="mt-2.5">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs text-white/60 hover:text-white"
            >
                <MessageSquare className="size-3.5" />
                {tr('Обговорення')}
                {(comments?.length ?? count) > 0 &&
                    ` · ${comments?.length ?? count}`}
            </button>
            {open && (
                <div className="mt-2 space-y-2">
                    {comments === null && !error && (
                        <p className="text-xs text-white/45">
                            {tr('Завантаження…')}
                        </p>
                    )}
                    {comments?.length === 0 && (
                        <p className="text-xs text-white/45">
                            {tr('Ще ніхто не писав — почніть розмову.')}
                        </p>
                    )}
                    {comments?.map((c) => (
                        <p key={c.id} className="text-sm text-white/80">
                            <span className="font-semibold text-white">
                                {c.user.name}
                            </span>{' '}
                            {formatText(c.body)}
                        </p>
                    ))}
                    {error && <p className="text-xs text-red-300">{error}</p>}
                    <form
                        className="flex gap-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            send();
                        }}
                    >
                        <input
                            value={body}
                            maxLength={500}
                            onChange={(e) => setBody(e.target.value)}
                            placeholder={tr('Ваша думка про матч')}
                            aria-label={tr('Ваша думка про матч')}
                            className="input-glass h-9 min-w-0 flex-1 rounded-control px-3 text-sm text-white placeholder:text-white/30 focus:outline-none"
                        />
                        <button
                            type="submit"
                            disabled={busy || !body.trim()}
                            aria-label={tr('Надіслати')}
                            className="btn-glow grid size-9 place-items-center rounded-control disabled:opacity-50"
                        >
                            <Send className="size-4" />
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}
