import {
    Download,
    Eye,
    FileText,
    Image as ImageIcon,
    Link2,
    Mic,
    Video,
} from 'lucide-react';
import { ListSkeleton } from '@/components/gc/skeletons';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { formatBytes, formatDate, monthLabel } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { DocPreviewDialog } from './doc-preview';
import type { PreviewFile, PreviewKind } from './doc-preview';

type Kind = 'photos' | 'videos' | 'files' | 'links' | 'voice';

type SharedItem = {
    id: number | string;
    message_id: number;
    type?: string;
    url: string;
    preview?: PreviewKind | null;
    name?: string | null;
    mime?: string | null;
    size?: number | null;
    duration?: number | null;
    host?: string;
    author: string | null;
    created_at: string;
};

type Page = {
    items: SharedItem[];
    next: number | null;
    counts: Record<Kind, number> | null;
};

const KINDS: { value: Kind; icon: LucideIcon }[] = [
    { value: 'photos', icon: ImageIcon },
    { value: 'videos', icon: Video },
    { value: 'files', icon: FileText },
    { value: 'voice', icon: Mic },
    { value: 'links', icon: Link2 },
];

/**
 * «Матеріали чату»: фото, відео, файли, голосові й посилання з бесіди, за місяцями.
 * Клік по елементу — перехід до повідомлення в історії.
 */
export function ChatSharedDialog({
    conversationId,
    open,
    onOpenChange,
    onJump,
}: {
    conversationId: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onJump: (messageId: number) => void;
}) {
    const [kind, setKind] = useState<Kind>('photos');
    const [items, setItems] = useState<SharedItem[]>([]);
    const [next, setNext] = useState<number | null>(null);
    const [counts, setCounts] = useState<Record<Kind, number> | null>(null);
    const [loading, setLoading] = useState(false);
    const [preview, setPreview] = useState<PreviewFile | null>(null);

    const load = useCallback(
        (which: Kind, before: number | null) => {
            setLoading(true);
            const query = new URLSearchParams({ kind: which });
            if (before) query.set('before', String(before));
            void api<Page>('GET', `/messages/${conversationId}/shared?${query}`)
                .then((page) => {
                    setItems((current) =>
                        before ? [...current, ...page.items] : page.items,
                    );
                    setNext(page.next);
                    if (page.counts) setCounts(page.counts);
                })
                .finally(() => setLoading(false));
        },
        [conversationId],
    );

    useEffect(() => {
        if (open) load(kind, null);
    }, [open, kind, load]);

    const labels: Record<Kind, string> = {
        photos: tr('Фото'),
        videos: tr('Відео'),
        files: tr('Файли'),
        links: tr('Посилання'),
        voice: tr('Голосові'),
    };
    const grid = kind === 'photos' || kind === 'videos';
    const months: { title: string; items: SharedItem[] }[] = [];
    for (const item of items) {
        const title = monthLabel(item.created_at);
        const last = months.at(-1);
        if (last?.title === title) last.items.push(item);
        else months.push({ title, items: [item] });
    }
    const jump = (id: number) => {
        onOpenChange(false);
        window.setTimeout(() => onJump(id), 150);
    };

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 sm:max-w-2xl">
                    <div>
                        <DialogTitle className="font-display text-lg font-semibold text-white">
                            {tr('Матеріали чату')}
                        </DialogTitle>
                        <DialogDescription className="mt-1 text-sm text-white/50">
                            {tr(
                                'Усе, чим ділилися в бесіді. Натисніть, щоб перейти до повідомлення.',
                            )}
                        </DialogDescription>
                    </div>

                    <div className="gc-solid-2 flex gap-1 overflow-x-auto rounded-xl p-1">
                        {KINDS.map((item) => (
                            <button
                                key={item.value}
                                type="button"
                                onClick={() => {
                                    setItems([]);
                                    setKind(item.value);
                                }}
                                className={cn(
                                    'inline-flex h-9 flex-1 shrink-0 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition',
                                    kind === item.value
                                        ? 'bg-white/10 text-white'
                                        : 'text-white/50 hover:text-white',
                                )}
                            >
                                <item.icon className="size-4" />
                                {labels[item.value]}
                                {counts && counts[item.value] > 0 && (
                                    <span className="text-[11px] text-white/45 tabular-nums">
                                        {counts[item.value]}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>

                    <div className="-mx-1 max-h-[60dvh] min-h-48 overflow-y-auto px-1">
                        {items.length === 0 && !loading && (
                            <p className="py-12 text-center text-sm text-white/45">
                                {tr('Тут поки нічого немає.')}
                            </p>
                        )}

                        {months.map((month) => (
                            <section key={month.title} className="mb-4">
                                <h3 className="py-2 text-sm font-semibold text-white/70">
                                    {month.title}
                                </h3>
                                {grid && (
                                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                                        {month.items.map((item) => (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() =>
                                                    jump(item.message_id)
                                                }
                                                aria-label={tr(
                                                    'Перейти до повідомлення',
                                                )}
                                                className="group gc-solid-2 relative aspect-square overflow-hidden rounded-lg"
                                            >
                                                {kind === 'videos' ? (
                                                    <video
                                                        src={item.url}
                                                        muted
                                                        preload="metadata"
                                                        className={cn(
                                                            'size-full object-cover',
                                                            item.type ===
                                                                'video_note' &&
                                                                'rounded-full p-1',
                                                        )}
                                                    />
                                                ) : (
                                                    <img
                                                        src={item.url}
                                                        alt=""
                                                        loading="lazy"
                                                        className="size-full object-cover transition group-hover:scale-[1.03]"
                                                    />
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {!grid && (
                                    <ul className="divide-y divide-white/[0.06]">
                                        {month.items.map((item) => (
                                            <li
                                                key={item.id}
                                                className="flex items-center gap-3 py-2.5"
                                            >
                                                <span className="gc-solid-2 flex size-10 shrink-0 items-center justify-center rounded-xl text-white/60">
                                                    {kind === 'files' ? (
                                                        <FileText className="size-4" />
                                                    ) : kind === 'links' ? (
                                                        <Link2 className="size-4" />
                                                    ) : (
                                                        <Mic className="size-4" />
                                                    )}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        jump(item.message_id)
                                                    }
                                                    className="min-w-0 flex-1 text-left"
                                                >
                                                    <span className="block truncate text-sm font-medium text-white">
                                                        {kind === 'links'
                                                            ? item.url
                                                            : kind === 'voice'
                                                              ? tr(
                                                                    'Голосове повідомлення',
                                                                )
                                                              : (item.name ??
                                                                tr('Файл'))}
                                                    </span>
                                                    <span className="block truncate text-xs text-white/45">
                                                        {[
                                                            kind === 'links'
                                                                ? item.host
                                                                : kind ===
                                                                    'files'
                                                                  ? formatBytes(
                                                                        item.size,
                                                                    )
                                                                  : item.duration
                                                                    ? `${Math.floor(item.duration / 60)}:${String(item.duration % 60).padStart(2, '0')}`
                                                                    : null,
                                                            item.author,
                                                            formatDate(
                                                                item.created_at,
                                                                false,
                                                            ),
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' · ')}
                                                    </span>
                                                </button>
                                                {kind === 'files' &&
                                                    item.preview && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setPreview({
                                                                    id: Number(
                                                                        item.id,
                                                                    ),
                                                                    name: item.name,
                                                                    url: item.url,
                                                                    size: item.size,
                                                                    preview:
                                                                        item.preview,
                                                                })
                                                            }
                                                            aria-label={tr(
                                                                'Переглянути',
                                                            )}
                                                            title={tr(
                                                                'Переглянути',
                                                            )}
                                                            className="flex size-9 shrink-0 items-center justify-center rounded-xl text-white/55 transition hover:bg-[var(--gc-l3)] hover:text-white"
                                                        >
                                                            <Eye className="size-4" />
                                                        </button>
                                                    )}
                                                {kind === 'files' && (
                                                    <a
                                                        href={item.url}
                                                        download={
                                                            item.name ?? true
                                                        }
                                                        aria-label={tr(
                                                            'Завантажити',
                                                        )}
                                                        title={tr(
                                                            'Завантажити',
                                                        )}
                                                        className="flex size-9 shrink-0 items-center justify-center rounded-xl text-white/55 transition hover:bg-[var(--gc-l3)] hover:text-white"
                                                    >
                                                        <Download className="size-4" />
                                                    </a>
                                                )}
                                                {kind === 'links' && (
                                                    <a
                                                        href={item.url}
                                                        target="_blank"
                                                        rel="noopener noreferrer nofollow"
                                                        className="shrink-0 text-xs font-semibold text-sky-400 hover:underline"
                                                    >
                                                        {tr('Відкрити')}
                                                    </a>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        ))}

                        {loading && (
                            <div className="pt-3">
                                <ListSkeleton
                                    rows={3}
                                    avatar="square"
                                    card={false}
                                />
                            </div>
                        )}
                        {next && !loading && (
                            <button
                                type="button"
                                onClick={() => load(kind, next)}
                                className="gc-solid-2 mt-3 h-10 w-full rounded-xl text-sm text-white/70 transition hover:bg-[var(--gc-l3)] hover:text-white"
                            >
                                {tr('Показати ще')}
                            </button>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
            <DocPreviewDialog file={preview} onClose={() => setPreview(null)} />
        </>
    );
}
