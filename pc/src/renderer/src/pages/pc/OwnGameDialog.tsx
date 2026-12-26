import { FolderOpen, Gamepad2, ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Cover, Field, Input, Modal, useToast } from '@/components/kit';
import { api } from '@/lib/api';
import type { OwnGameDraft } from '../../../../preload';

/** Що редагуємо: щойно вибраний файл (draft) або наявну свою гру (id). */
export type OwnGameEdit = { id?: string; draft?: OwnGameDraft; title: string; file: string; cover: string | null };
type CatalogGame = { id: number; name: string; cover: string | null };

/** Картинка → квадрат 320 px у JPEG: зберігаємо маленьку копію, сам файл людини не чіпаємо. */
async function squareCover(file: File): Promise<string> {
    const image = await createImageBitmap(file);
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#101218';
    ctx.fillRect(0, 0, 320, 320);
    ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 320, 320);
    image.close();
    return canvas.toDataURL('image/jpeg', 0.86);
}

/** «Додати свою гру»: назва (з підказками каталогу), обкладинка й файл. */
export function OwnGameDialog({ edit, onClose, onSaved }: { edit: OwnGameEdit; onClose: () => void; onSaved: () => void }) {
    const toast = useToast();
    const [draft, setDraft] = useState(edit.draft);
    const [title, setTitle] = useState(edit.title);
    // undefined — не чіпали, null — прибрали.
    const [cover, setCover] = useState<string | null | undefined>(undefined);
    const [hints, setHints] = useState<CatalogGame[]>([]);
    const [chosen, setChosen] = useState<CatalogGame | null>(null);
    const [busy, setBusy] = useState(false);
    const image = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const q = title.trim();
        if (q.length < 2 || chosen?.name === q) return setHints([]);
        let live = true;
        const timer = setTimeout(() => {
            void api<{ games: CatalogGame[] }>('GET', `/api/v1/games/search?q=${encodeURIComponent(q)}`).then(
                (r) => live && setHints(r.games.slice(0, 4)),
                () => live && setHints([]),
            );
        }, 300);
        return () => {
            live = false;
            clearTimeout(timer);
        };
    }, [title, chosen]);

    const repick = async (): Promise<void> => {
        const res = await window.gamecon.games.pick();
        if (!res) return;
        if ('error' in res) return toast(res.error, 'error');
        setDraft(res);
    };
    const save = async (): Promise<void> => {
        setBusy(true);
        const res = await window.gamecon.games.save({ id: edit.id, token: draft?.token, title, cover });
        setBusy(false);
        if (!res.ok) return toast(res.message, 'error');
        toast(edit.id ? 'Збережено.' : 'Гру додано.');
        onSaved();
    };
    const shown = cover === undefined ? (edit.cover ?? draft?.icon) : (cover ?? draft?.icon);

    return (
        <Modal title={edit.id ? 'Змінити гру' : 'Додати гру'} onClose={onClose}>
            <form
                className="space-y-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    void save();
                }}
            >
                <div className="flex items-center gap-4">
                    <Cover src={chosen?.cover && !cover ? chosen.cover : shown} className="size-20 shrink-0 rounded-2xl" fallback={<Gamepad2 size={26} />} />
                    <div className="flex flex-wrap gap-2">
                        <Button small onClick={() => image.current?.click()}>
                            <ImagePlus size={14} /> Своя обкладинка
                        </Button>
                        {(cover || (edit.id && cover === undefined && edit.cover)) && (
                            <Button small onClick={() => setCover(null)}>
                                <Trash2 size={14} /> Прибрати
                            </Button>
                        )}
                        <input
                            ref={image}
                            type="file"
                            accept="image/*"
                            aria-label="Своя обкладинка"
                            className="hidden"
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) void squareCover(file).then(setCover, () => toast('Не вдалося відкрити картинку.', 'error'));
                            }}
                        />
                    </div>
                </div>
                <Field label="Назва гри" hint="Якщо гра є в каталозі GameCon, виберіть її: друзі побачать, у що ви граєте.">
                    <Input value={title} maxLength={160} autoFocus onChange={(e) => setTitle(e.target.value)} />
                </Field>
                {hints.length > 0 && (
                    <ul className="-mt-2 space-y-1">
                        {hints.map((g) => (
                            <li key={g.id}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setChosen(g);
                                        setTitle(g.name);
                                    }}
                                    className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-ink/10"
                                >
                                    <Cover src={g.cover} className="size-8 shrink-0 rounded-lg" fallback={<Gamepad2 size={14} />} />
                                    <span className="truncate">{g.name}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                <div className="flex items-center gap-3 rounded-xl bg-ink/[0.06] px-3 py-2">
                    <div className="min-w-0 flex-1">
                        <p className="text-xs text-ink/65">Файл гри</p>
                        <p className="truncate text-sm">{draft?.file ?? edit.file}</p>
                    </div>
                    <Button small onClick={() => void repick()}>
                        <FolderOpen size={14} /> Інший файл
                    </Button>
                </div>
                <p className="text-xs text-ink/65">Додавайте лише ті ігри, яким довіряєте. На сайт потрапляють назва й час у грі, а розташування файлу лишається на цьому комп’ютері.</p>
                <div className="flex justify-end gap-2">
                    <Button onClick={onClose}>Скасувати</Button>
                    <Button type="submit" tone="primary" disabled={busy || !title.trim()}>
                        {edit.id ? 'Зберегти' : 'Додати гру'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
