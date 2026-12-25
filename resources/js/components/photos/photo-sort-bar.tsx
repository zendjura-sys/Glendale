import { thumb } from '@/lib/thumb';
import { router } from '@inertiajs/react';
import { Sparkles, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

type Suggestion = { photo_id: number; thumb: string; from: string; to: string };
type SortResult = { message: string; moved: number; suggestions: Suggestion[] };

/**
 * Фото без альбомів і ШІ-сортування: завантаження без вибору альбому («Без альбому»)
 * і «Розкласти» — ШІ створює альбоми за категоріями; свої альбоми лише пропонує впорядкувати.
 */
export function PhotoSortBar() {
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState<'upload' | 'sort' | null>(null);
    const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
    const [picked, setPicked] = useState<number[]>([]);

    const upload = async (files: FileList | null) => {
        if (!files || files.length === 0) {
            return;
        }
        const form = new FormData();
        Array.from(files).forEach((f) => form.append('photos[]', f));
        setBusy('upload');
        try {
            const r = await api<{ message: string }>(
                'POST',
                '/photos/upload',
                form,
            );
            toast.success(tr(r.message));
            router.reload();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(null);
            if (input.current) {
                input.current.value = '';
            }
        }
    };

    const sort = async () => {
        setBusy('sort');
        try {
            const r = await api<SortResult>('POST', '/photos/sort');
            toast.success(tr(r.message));
            setSuggestions(r.suggestions);
            setPicked(r.suggestions.map((s) => s.photo_id));
            router.reload();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(null);
        }
    };

    const apply = async () => {
        const moves = suggestions
            .filter((s) => picked.includes(s.photo_id))
            .map((s) => ({ photo_id: s.photo_id, to: s.to }));
        try {
            const r = await api<{ message: string }>(
                'POST',
                '/photos/sort/apply',
                { moves },
            );
            toast.success(tr(r.message));
            setSuggestions([]);
            router.reload();
        } catch (e) {
            toast.error((e as Error).message);
        }
    };

    return (
        <>
            <div className="flex w-full gap-2 sm:w-auto">
                <input
                    ref={input}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => void upload(e.target.files)}
                />
                <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => input.current?.click()}
                    className="gc-ghost-btn inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap disabled:opacity-50 sm:flex-none sm:px-4"
                >
                    <Upload className="size-4" />
                    {busy === 'upload'
                        ? tr('Завантажуємо…')
                        : tr('Додати фото')}
                </button>
                <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void sort()}
                    title={tr('ШІ розкладе фото по альбомах за категоріями')}
                    className="gc-ghost-btn inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap disabled:opacity-50 sm:flex-none sm:px-4"
                >
                    <Sparkles className="size-4 text-primary" />
                    {busy === 'sort' ? tr('Розкладаємо…') : tr('Розкласти ШІ')}
                </button>
            </div>
            <Dialog
                open={suggestions.length > 0}
                onOpenChange={(o) => !o && setSuggestions([])}
            >
                <DialogContent className="max-w-lg">
                    <DialogTitle>
                        {tr('Перемістити зі своїх альбомів?')}
                    </DialogTitle>
                    <DialogDescription>
                        {tr(
                            'Свої альбоми ШІ не чіпає. Позначте фото, які варто перенести до запропонованих альбомів.',
                        )}
                    </DialogDescription>
                    <ul className="max-h-80 space-y-2 overflow-y-auto">
                        {suggestions.map((s) => (
                            <li key={s.photo_id}>
                                <label className="flex cursor-pointer items-center gap-3 rounded-xl p-1.5 hover:bg-white/5">
                                    <input
                                        type="checkbox"
                                        checked={picked.includes(s.photo_id)}
                                        onChange={(e) =>
                                            setPicked((p) =>
                                                e.target.checked
                                                    ? [...p, s.photo_id]
                                                    : p.filter(
                                                          (id) =>
                                                              id !== s.photo_id,
                                                      ),
                                            )
                                        }
                                    />
                                    <img
                                        src={thumb(s.thumb, 640)}
                                        alt=""
                                        className="size-12 rounded-lg object-cover"
                                    />
                                    <span className="text-sm text-white/80">
                                        {s.from} →{' '}
                                        <b className="text-white">{s.to}</b>
                                    </span>
                                </label>
                            </li>
                        ))}
                    </ul>
                    <button
                        type="button"
                        disabled={picked.length === 0}
                        onClick={() => void apply()}
                        className="btn-glow h-11 rounded-xl text-sm font-semibold disabled:opacity-40"
                    >
                        {tr('Перемістити ({n})', { n: picked.length })}
                    </button>
                </DialogContent>
            </Dialog>
        </>
    );
}
