import { useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';

type Version = { id: number; body: string | null; at: string | null };

/** Історія правок запису: теперішній текст і попередні. Бачать автор і модератори. */
export function PostHistoryDialog({
    postId,
    onClose,
}: {
    postId: number;
    onClose: () => void;
}) {
    const [versions, setVersions] = useState<Version[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let live = true;
        api<{ versions: Version[] }>('GET', `/posts/${postId}/history`)
            .then((data) => live && setVersions(data.versions))
            .catch((e: Error) => live && setError(e.message));

        return () => {
            live = false;
        };
    }, [postId]);

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[min(640px,85dvh)] flex-col gap-3 sm:max-w-lg">
                <DialogTitle className="font-display text-lg font-semibold text-[var(--gc-text)]">
                    {tr('Історія правок')}
                </DialogTitle>
                <DialogDescription>
                    {tr('Її бачать лише автор і модератори.')}
                </DialogDescription>
                {error !== null && (
                    <p role="alert" className="text-sm text-(--gc-danger)">
                        {error}
                    </p>
                )}
                {error === null && versions === null && (
                    <p className="text-sm text-[var(--gc-text-2)]">
                        {tr('Завантажуємо…')}
                    </p>
                )}
                <ol className="space-y-2 overflow-y-auto">
                    {versions?.map((version, i) => (
                        <li
                            key={version.id}
                            className="rounded-xl bg-[var(--gc-l2)] p-3"
                        >
                            <p className="text-xs text-[var(--gc-text-2)]">
                                {i === 0 && `${tr('Зараз')} · `}
                                {version.at && timeAgo(version.at)}
                            </p>
                            <p className="mt-1 text-sm break-words whitespace-pre-wrap text-[var(--gc-text)]">
                                {version.body}
                            </p>
                        </li>
                    ))}
                </ol>
                {versions?.length === 1 && (
                    <p className="text-sm text-[var(--gc-text-2)]">
                        {tr('Попередні версії цього запису не збереглися.')}
                    </p>
                )}
            </DialogContent>
        </Dialog>
    );
}
