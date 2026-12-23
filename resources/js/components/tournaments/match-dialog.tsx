import { router } from '@inertiajs/react';
import { Crown, RotateCcw, UserX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FaceitLink } from '@/components/games/faceit-link';
import { LiveControls } from '@/components/tournaments/spectator';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { EntryAvatar, type Match } from '@/pages/tournaments/show';

/** Матч: організатор вносить результат, неявку чи перегравання; учасник — оскаржує результат. */
export function MatchDialog({
    tournamentId,
    match,
    canManage,
    onClose,
    spectator,
    faceit,
}: {
    tournamentId: number;
    match: Match | null;
    canManage: boolean;
    onClose: () => void;
    spectator: boolean;
    faceit: boolean;
}) {
    return (
        <Dialog
            open={match !== null}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent className="glass-strong rounded-dialog sm:max-w-sm">
                {match &&
                    (canManage ? (
                        <Manage
                            key={match.id}
                            url={`/tournaments/${tournamentId}/matches/${match.id}`}
                            tournamentId={tournamentId}
                            match={match}
                            onClose={onClose}
                            spectator={spectator}
                            faceit={faceit}
                        />
                    ) : (
                        <Dispute
                            key={match.id}
                            url={`/tournaments/${tournamentId}/matches/${match.id}/dispute`}
                            match={match}
                            onClose={onClose}
                        />
                    ))}
            </DialogContent>
        </Dialog>
    );
}

const action =
    'gc-solid-2 flex min-h-11 w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-sm transition hover:bg-[var(--gc-l3)] disabled:opacity-50';

function Manage({
    url,
    tournamentId,
    match,
    onClose,
    spectator,
    faceit,
}: {
    url: string;
    tournamentId: number;
    match: Match;
    onClose: () => void;
    spectator: boolean;
    faceit: boolean;
}) {
    const [score, setScore] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(
        () => setScore(match.score ?? match.live_score ?? ''),
        [match.score, match.live_score],
    );
    const visit = {
        preserveScroll: true,
        onSuccess: onClose,
        onFinish: () => setBusy(false),
    };
    const send = (
        path: string,
        data: Record<string, string | number | null>,
    ) => {
        setBusy(true);
        router.post(url + path, data, visit);
    };
    const sides = [
        ['a', match.a],
        ['b', match.b],
    ] as const;
    const disputer = [match.a, match.b].find(
        (e) => e && e.id === match.dispute?.by_entry,
    );

    return (
        <>
            <DialogTitle className="font-display text-lg">
                {tr('Хто переміг?')}
            </DialogTitle>
            <DialogDescription className="sr-only">
                {tr('Результат матчу, неявка або перегравання.')}
            </DialogDescription>
            {match.dispute && (
                <div className="gc-solid-2 space-y-2 rounded-control p-3 text-sm">
                    <p className="font-semibold">
                        {disputer
                            ? tr('{name} не згоден з результатом', {
                                  name: disputer.name,
                              })
                            : tr('Результат оскаржено')}
                    </p>
                    <p className="break-words whitespace-pre-line text-[var(--gc-text-2)]">
                        {match.dispute.reason}
                    </p>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                            setBusy(true);
                            router.delete(`${url}/dispute`, visit);
                        }}
                        className="gc-ghost-btn h-10 rounded-control px-3 text-sm"
                    >
                        {tr('Лишити результат')}
                    </button>
                </div>
            )}
            <input
                value={score}
                maxLength={20}
                onChange={(e) => setScore(e.target.value)}
                aria-label={tr('Рахунок')}
                placeholder={tr('Рахунок, наприклад 2:1 (необов’язково)')}
                className="input-glass h-11 w-full rounded-control px-3 text-sm focus:outline-none"
            />
            {spectator && !match.done && (
                <LiveControls
                    tournamentId={tournamentId}
                    match={match}
                    score={score}
                    live={match.live === true}
                />
            )}
            {faceit && !match.done && (
                <FaceitLink
                    url={`${url}/faceit`}
                    linked={match.faceit === true}
                    onDone={onClose}
                />
            )}
            <div className="grid gap-2">
                {sides.map(
                    ([, entry]) =>
                        entry && (
                            <button
                                key={entry.id}
                                type="button"
                                disabled={busy}
                                aria-pressed={match.winner_id === entry.id}
                                onClick={() =>
                                    send('', {
                                        winner_id: entry.id,
                                        score: score.trim() || null,
                                    })
                                }
                                className={cn(
                                    action,
                                    'font-medium',
                                    match.winner_id === entry.id &&
                                        'bg-[var(--gc-l3)]',
                                )}
                            >
                                <EntryAvatar entry={entry} />
                                <span className="min-w-0 flex-1 break-words">
                                    {entry.name}
                                </span>
                                <Crown
                                    className={cn(
                                        'size-4',
                                        match.winner_id === entry.id
                                            ? 'text-primary'
                                            : 'opacity-40',
                                    )}
                                />
                            </button>
                        ),
                )}
            </div>
            {match.done && (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => send('/replay', {})}
                    className={action}
                >
                    <RotateCcw className="size-4" />
                    {tr('Переграти матч')}
                </button>
            )}
            <details open={match.absent != null}>
                <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[var(--gc-text-2)]">
                    <UserX className="size-4" />
                    {tr('Хтось не з’явився')}
                </summary>
                <div className="grid gap-2 pt-1">
                    {sides.map(
                        ([side, entry]) =>
                            entry && (
                                <button
                                    key={side}
                                    type="button"
                                    disabled={busy}
                                    aria-pressed={match.absent === side}
                                    onClick={() =>
                                        send('/no-show', { absent: side })
                                    }
                                    className={action}
                                >
                                    {tr('Немає: {name}', { name: entry.name })}
                                </button>
                            ),
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        aria-pressed={match.absent === 'both'}
                        onClick={() => send('/no-show', { absent: 'both' })}
                        className={action}
                    >
                        {tr('Немає обох')}
                    </button>
                </div>
            </details>
        </>
    );
}

function Dispute({
    url,
    match,
    onClose,
}: {
    url: string;
    match: Match;
    onClose: () => void;
}) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);

    return (
        <>
            <DialogTitle className="font-display text-lg">
                {match.dispute
                    ? tr('Результат оскаржено')
                    : tr('Не згодні з результатом?')}
            </DialogTitle>
            <DialogDescription className="text-sm text-[var(--gc-text-2)]">
                {match.dispute
                    ? tr(
                          'Організатор уже розглядає. Відповідь прийде в сповіщення.',
                      )
                    : tr(
                          'Напишіть організатору, що сталося. Він змінить результат, призначить перегравання або залишить усе як є.',
                      )}
            </DialogDescription>
            {match.dispute ? (
                match.dispute.reason && (
                    <p className="gc-solid-2 rounded-control p-3 text-sm break-words whitespace-pre-line">
                        {match.dispute.reason}
                    </p>
                )
            ) : (
                <form
                    className="space-y-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        setBusy(true);
                        router.post(
                            url,
                            { reason: reason.trim() },
                            {
                                preserveScroll: true,
                                onSuccess: onClose,
                                onFinish: () => setBusy(false),
                            },
                        );
                    }}
                >
                    <textarea
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        minLength={5}
                        maxLength={500}
                        rows={4}
                        required
                        aria-label={tr('Що сталося')}
                        placeholder={tr('Що сталося')}
                        className="input-glass w-full rounded-control px-3 py-2 text-sm focus:outline-none"
                    />
                    <button
                        type="submit"
                        disabled={busy || reason.trim().length < 5}
                        className="h-11 w-full rounded-control bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                    >
                        {tr('Надіслати організатору')}
                    </button>
                </form>
            )}
        </>
    );
}
