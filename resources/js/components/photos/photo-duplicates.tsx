import { Link, router } from '@inertiajs/react';
import { Copy, MapPinned, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Item = {
    id: number;
    url: string;
    width: number | null;
    height: number | null;
    size: number | null;
    album: string | null;
};
type Group = { best: number; photos: Item[] };

/** Дублікати й схожі фото: пропонуємо залишити найкраще; видаляє лише людина, по одному. */
export function PhotoDuplicates({ map }: { map: boolean }) {
    const [groups, setGroups] = useState<Group[] | null>(null);
    const [busy, setBusy] = useState(false);

    const load = async () => {
        setBusy(true);
        try {
            const r = await api<{ groups: Group[]; pending: number }>(
                'GET',
                '/photos/duplicates',
            );
            setGroups(r.groups);
            if (r.groups.length === 0) {
                toast(tr('Схожих фото не знайдено.'));
            }
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const remove = async (id: number) => {
        try {
            await api('DELETE', `/photos/${id}`);
            setGroups((list) =>
                (list ?? [])
                    .map((g) => ({
                        ...g,
                        photos: g.photos.filter((p) => p.id !== id),
                    }))
                    .filter((g) => g.photos.length > 1),
            );
            router.reload({ only: ['photos', 'albums', 'total'] });
        } catch (e) {
            toast.error((e as Error).message);
        }
    };

    return (
        <>
            <button
                type="button"
                disabled={busy}
                onClick={() => void load()}
                className="gc-ghost-btn inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50 sm:flex-none"
            >
                <Copy className="size-4" />
                {busy ? tr('Шукаємо…') : tr('Схожі фото')}
            </button>
            {map && (
                <Link
                    href="/photos/map"
                    className="gc-ghost-btn inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold sm:flex-none"
                >
                    <MapPinned className="size-4" />
                    {tr('Карта спогадів')}
                </Link>
            )}
            <Dialog
                open={(groups?.length ?? 0) > 0}
                onOpenChange={(o) => !o && setGroups(null)}
            >
                <DialogContent className="max-w-2xl">
                    <DialogTitle>{tr('Дублікати й схожі фото')}</DialogTitle>
                    <DialogDescription>
                        {tr(
                            'Позначено найкраще фото в кожній групі. Нічого не видаляємо без вас — приберіть зайві самі.',
                        )}
                    </DialogDescription>
                    <div className="max-h-[60vh] space-y-4 overflow-y-auto">
                        {(groups ?? []).map((g) => (
                            <div
                                key={g.best}
                                className="grid grid-cols-3 gap-2 sm:grid-cols-4"
                            >
                                {g.photos.map((p) => (
                                    <figure
                                        key={p.id}
                                        className={cn(
                                            'relative overflow-hidden rounded-xl ring-2',
                                            p.id === g.best
                                                ? 'ring-primary'
                                                : 'ring-transparent',
                                        )}
                                    >
                                        <img
                                            src={p.url}
                                            alt=""
                                            className="aspect-square w-full object-cover"
                                        />
                                        <figcaption className="absolute inset-x-0 bottom-0 bg-black/60 px-1.5 py-1 text-[11px] text-white/85">
                                            {p.id === g.best
                                                ? tr('Найкраще')
                                                : `${p.width ?? '?'}×${p.height ?? '?'}`}
                                            {p.album ? ` · ${p.album}` : ''}
                                        </figcaption>
                                        {p.id !== g.best && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void remove(p.id)
                                                }
                                                aria-label={tr(
                                                    'Видалити це фото',
                                                )}
                                                className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-black/70 text-white hover:bg-red-500"
                                            >
                                                <Trash2 className="size-3.5" />
                                            </button>
                                        )}
                                    </figure>
                                ))}
                            </div>
                        ))}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
