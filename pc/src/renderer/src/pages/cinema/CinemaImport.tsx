import { FileUp, ListPlus } from 'lucide-react';
import { useState } from 'react';
import { Button, Input, Modal, useToast } from '@/components/kit';
import { api } from '@/lib/api';

type Source = 'shikimori' | 'mal' | 'anixart' | 'letterboxd' | 'imdb' | 'trakt';
type Row = { movie_id: number; title: string; status: string; current: string | null };
type Preview = { matched: Row[]; total: number; missing: string[] };

const SOURCES: { id: Source; label: string; hint: string; accept: string }[] = [
    { id: 'shikimori', label: 'Shikimori', hint: 'Нік на Shikimori — профіль має бути відкритим.', accept: '' },
    { id: 'mal', label: 'MyAnimeList', hint: 'Профіль → Export Lists → Export My List — файл .xml або .xml.gz.', accept: '.xml,.gz' },
    { id: 'anixart', label: 'Anixart', hint: 'Профіль → Налаштування → Експорт закладок — файл .csv.', accept: '.csv' },
    { id: 'letterboxd', label: 'Letterboxd', hint: 'Settings → Import & Export → Export your data — архів .zip або watched.csv, ratings.csv чи watchlist.csv.', accept: '.zip,.csv' },
    { id: 'imdb', label: 'IMDb', hint: 'Your Ratings чи Watchlist → «⋯» → Export — файл .csv.', accept: '.csv' },
    { id: 'trakt', label: 'Trakt', hint: 'Settings → Data → Export — watched, ratings чи watchlist (.json).', accept: '.json' },
];

const STATUS: Record<string, string> = { planned: 'В планах', watching: 'Дивлюся', watched: 'Переглянуто', on_hold: 'Відкладено', dropped: 'Кинуто' };

/** Файл → base64 (архіви) або текст: запити ПК йдуть JSON, тож файл передаємо вмістом. */
async function readFile(file: File): Promise<{ content: string; base64: boolean }> {
    const binary = /\.(zip|gz)$/i.test(file.name);
    if (!binary) return { content: await file.text(), base64: false };
    const bytes = new Uint8Array(await file.arrayBuffer());
    let raw = '';
    for (let i = 0; i < bytes.length; i += 0x8000) raw += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { content: btoa(raw), base64: true };
}

/** Імпорт списків кіно й аніме: Shikimori, MyAnimeList, Anixart, Letterboxd, IMDb, Trakt. */
export function CinemaImport({ onClose }: { onClose: () => void }) {
    const toast = useToast();
    const [source, setSource] = useState<Source>('shikimori');
    const [nickname, setNickname] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [picked, setPicked] = useState<Set<number>>(new Set());
    const [busy, setBusy] = useState(false);
    const meta = SOURCES.find((s) => s.id === source)!;

    const find = async (): Promise<void> => {
        setBusy(true);
        try {
            const body = source === 'shikimori' ? { source, nickname: nickname.trim() } : file ? { source, filename: file.name, ...(await readFile(file)) } : { source };
            const res = await api<{ preview: Preview }>('POST', '/api/v1/site/cinema/import/preview', body);
            setPreview(res.preview);
            setPicked(new Set(res.preview.matched.filter((r) => !r.current).map((r) => r.movie_id)));
        } catch (e) {
            toast((e as Error).message, 'error');
        }
        setBusy(false);
    };

    const save = async (): Promise<void> => {
        setBusy(true);
        try {
            await api('POST', '/api/v1/site/cinema/import', { movies: [...picked] });
            toast(`Додано в списки: ${picked.size}.`);
            onClose();
        } catch (e) {
            toast((e as Error).message, 'error');
        }
        setBusy(false);
    };

    return (
        <Modal title="Імпорт списків кіно й аніме" onClose={onClose} wide>
            <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                    {SOURCES.map((s) => (
                        <button
                            key={s.id}
                            type="button"
                            onClick={() => (setSource(s.id), setFile(null), setPreview(null))}
                            className={`rounded-xl px-3 py-2 text-sm font-semibold ${source === s.id ? 'bg-[var(--primary)] text-white' : 'bg-white/5 text-white/70'}`}
                        >
                            {s.label}
                        </button>
                    ))}
                </div>
                <p className="text-xs text-white/50">{meta.hint}</p>
                {source === 'shikimori' ? (
                    <Input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Нік на Shikimori" />
                ) : (
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-white/20 px-4 py-3 text-sm text-white/70 hover:bg-white/5">
                        <FileUp size={16} />
                        {file?.name ?? 'Обрати файл експорту'}
                        <input type="file" accept={meta.accept} className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                    </label>
                )}
                <Button tone="primary" disabled={busy || (source === 'shikimori' ? !nickname.trim() : !file)} onClick={() => void find()}>
                    Знайти тайтли
                </Button>
                {preview && (
                    <div className="space-y-2">
                        <p className="text-sm text-white/70">
                            Знайдено в каталозі: {preview.matched.length} з {preview.total}
                        </p>
                        <div className="max-h-72 space-y-1 overflow-y-auto">
                            {preview.matched.map((r) => (
                                <label key={r.movie_id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-white/5">
                                    <input
                                        type="checkbox"
                                        disabled={!!r.current}
                                        checked={picked.has(r.movie_id)}
                                        onChange={(e) => {
                                            const next = new Set(picked);
                                            if (e.target.checked) next.add(r.movie_id);
                                            else next.delete(r.movie_id);
                                            setPicked(next);
                                        }}
                                    />
                                    <span className="flex-1 truncate">{r.title}</span>
                                    <span className="text-xs text-white/50">{r.current ? 'Уже у ваших списках' : (STATUS[r.status] ?? r.status)}</span>
                                </label>
                            ))}
                        </div>
                        <Button tone="primary" disabled={busy || picked.size === 0} onClick={() => void save()}>
                            <ListPlus size={14} /> Додати в списки: {picked.size}
                        </Button>
                    </div>
                )}
            </div>
        </Modal>
    );
}
