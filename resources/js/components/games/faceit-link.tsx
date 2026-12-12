import { router } from '@inertiajs/react';
import { Link2, Unlink } from 'lucide-react';
import { useState } from 'react';
import { tr } from '@/lib/i18n';

/**
 * Посилання на кімнату Faceit для матчу турніру чи ліги кланів: результат зараховується сам,
 * щойно гра завершиться (сервер перевіряє кожні 5 хвилин).
 */
export function FaceitLink({
    url,
    linked,
    onDone,
}: {
    url: string;
    linked: boolean;
    onDone?: () => void;
}) {
    const [room, setRoom] = useState('');
    const [busy, setBusy] = useState(false);
    const send = (value: string | null) => {
        setBusy(true);
        router.post(
            url,
            { url: value },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setRoom('');
                    onDone?.();
                },
                onFinish: () => setBusy(false),
            },
        );
    };

    return (
        <div className="gc-solid-2 space-y-2 rounded-control p-3">
            <p className="text-xs text-white/60">
                {linked
                    ? tr(
                          'Матч прив’язано до Faceit — результат з’явиться сам, щойно гра завершиться.',
                      )
                    : tr(
                          'Грали на Faceit? Вставте посилання на кімнату — рахунок зарахується сам.',
                      )}
            </p>
            <form
                className="flex gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (room.trim()) send(room.trim());
                }}
            >
                <input
                    value={room}
                    maxLength={300}
                    onChange={(e) => setRoom(e.target.value)}
                    placeholder="faceit.com/…/room/1-…"
                    aria-label={tr('Посилання на кімнату Faceit')}
                    className="input-glass h-9 min-w-0 flex-1 rounded-control px-3 text-sm text-white placeholder:text-white/30 focus:outline-none"
                />
                <button
                    type="submit"
                    disabled={busy || !room.trim()}
                    className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-sm font-semibold disabled:opacity-50"
                >
                    <Link2 className="size-4" />
                    {tr('Faceit')}
                </button>
                {linked && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => send(null)}
                        aria-label={tr('Відв’язати Faceit')}
                        className="grid size-9 place-items-center rounded-control text-white/55 hover:bg-white/10 hover:text-white disabled:opacity-50"
                    >
                        <Unlink className="size-4" />
                    </button>
                )}
            </form>
        </div>
    );
}
