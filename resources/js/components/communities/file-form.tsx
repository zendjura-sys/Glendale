import { router } from '@inertiajs/react';
import { FileUp } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatBytes } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { withUploads } from '@/lib/upload';
import type { CommunityFileItem } from '@/pages/communities/files';

const field =
    'input-glass mt-1.5 w-full rounded-xl px-3.5 text-sm text-white placeholder:text-white/30 focus:outline-none';

/** Новий файл або нова версія наявного. Великий файл іде частинами: обрив не починає все спочатку. */
export function FileForm({
    base,
    file,
    limits,
    onClose,
}: {
    base: string;
    file: CommunityFileItem | null;
    limits: { mb: number; types: string[] };
    onClose: () => void;
}) {
    const [title, setTitle] = useState(file?.title ?? '');
    const [version, setVersion] = useState(file?.version ?? '');
    const [description, setDescription] = useState(file?.description ?? '');
    const [picked, setPicked] = useState<File | null>(null);
    const [progress, setProgress] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    const pick = (next: File | null) => {
        if (!next) return;
        const type = next.name.split('.').pop()?.toLowerCase() ?? '';
        if (!limits.types.includes(type)) {
            setError(
                tr('Такий файл не приймаємо. Можна: {types}.', {
                    types: limits.types.join(', '),
                }),
            );
            return;
        }
        if (next.size > limits.mb * 1024 * 1024) {
            setError(tr('Файл більший за {n} МБ.', { n: limits.mb }));
            return;
        }
        setError(null);
        setPicked(next);
        if (!title) setTitle(next.name.replace(/\.[^.]+$/, '').slice(0, 120));
    };

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setError(null);
        setProgress(0);
        try {
            const ready = picked
                ? await withUploads({ file: picked }, setProgress)
                : {};
            router.post(
                file ? `${base}/${file.id}` : base,
                {
                    ...(ready as Record<string, File>),
                    title: title.trim(),
                    version: version.trim(),
                    description: description.trim(),
                },
                {
                    forceFormData: true,
                    preserveScroll: true,
                    onError: (errors) =>
                        setError(
                            Object.values(errors)[0] ??
                                tr('Не вдалося завантажити.'),
                        ),
                    onFinish: () => setProgress(null),
                    onSuccess: onClose,
                },
            );
        } catch (problem) {
            setProgress(null);
            setError(
                problem instanceof Error
                    ? problem.message
                    : tr('Не вдалося завантажити.'),
            );
        }
    };
    const busy = progress !== null;

    return (
        <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
            <DialogContent>
                <DialogTitle>
                    {file ? tr('Змінити файл') : tr('Додати файл')}
                </DialogTitle>
                <DialogDescription>
                    {tr('До {mb} МБ: {types}.', {
                        mb: limits.mb,
                        types: limits.types.join(', '),
                    })}
                </DialogDescription>
                <form onSubmit={submit} className="space-y-4">
                    <label className="gc-solid-2 flex cursor-pointer items-center gap-3 rounded-xl p-4 text-sm focus-within:ring-2 focus-within:ring-(--gc-accent)">
                        <FileUp className="size-5 shrink-0 text-sky-400" />
                        <span className="min-w-0 flex-1 truncate text-white/80">
                            {picked
                                ? `${picked.name} · ${formatBytes(picked.size)}`
                                : file
                                  ? tr('Обрати нову версію файлу')
                                  : tr('Обрати файл')}
                        </span>
                        <input
                            type="file"
                            accept={limits.types.map((t) => `.${t}`).join(',')}
                            disabled={busy}
                            className="sr-only"
                            onChange={(e) => pick(e.target.files?.[0] ?? null)}
                        />
                    </label>
                    <div className="grid grid-cols-[1fr_7rem] gap-3">
                        <label className="text-sm text-white/70">
                            {tr('Назва')}
                            <input
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                maxLength={120}
                                required
                                className={`${field} h-11`}
                            />
                        </label>
                        <label className="text-sm text-white/70">
                            {tr('Версія')}
                            <input
                                value={version}
                                onChange={(e) => setVersion(e.target.value)}
                                maxLength={30}
                                placeholder="1.0"
                                className={`${field} h-11`}
                            />
                        </label>
                    </div>
                    <label className="block text-sm text-white/70">
                        {tr('Опис')}
                        <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            rows={4}
                            maxLength={3000}
                            placeholder={tr('Що всередині та як установити')}
                            className={`${field} resize-y py-3`}
                        />
                    </label>
                    {error && (
                        <p role="alert" className="text-sm text-red-400">
                            {error}
                        </p>
                    )}
                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={
                                busy ||
                                title.trim().length < 2 ||
                                (!file && !picked)
                            }
                            className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                        >
                            {busy
                                ? tr('Надсилаємо… {n}%', {
                                      n: Math.round(progress),
                                  })
                                : file
                                  ? tr('Зберегти')
                                  : tr('Додати')}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
