import { FolderSearch, Gamepad2, LoaderCircle, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Cover, Modal, useToast } from '@/components/kit';
import type { FindResult, FoundGameItem } from '../../../../preload';

const WINDOWS = /^Win/.test(navigator.platform);

/** «Знайти ігри»: ярлики й установлені програми або вибрана тека. У список іде лише позначене. */
export function FindGamesDialog({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState<{ seen: number; found: number } | null>(null);
    const [result, setResult] = useState<Exclude<FindResult, { error: string } | null> | null>(null);
    const [chosen, setChosen] = useState<Set<string>>(new Set());
    const last = useRef<'installed' | 'folder'>('installed');
    const live = useRef(true);

    const find = async (kind: 'installed' | 'folder'): Promise<void> => {
        last.current = kind;
        setBusy(true);
        setProgress(null);
        const res = await window.gamecon.games.find(kind).catch(() => ({ error: 'Не вдалося завершити пошук. Спробуйте ще раз.' }));
        if (!live.current) return;
        setBusy(false);
        if (!res) return;
        if ('error' in res) return toast(res.error, 'error');
        setResult(res);
        setChosen(new Set(res.items.filter((g) => g.likely).map((g) => g.id)));
    };
    useEffect(() => {
        live.current = true;
        const off = window.gamecon.games.onFindProgress(setProgress);
        if (WINDOWS) void find('installed');
        return () => {
            live.current = false;
            off();
            void window.gamecon.games.findStop();
        };
    }, []);

    const toggle = (id: string): void =>
        setChosen((old) => {
            const next = new Set(old);
            if (!next.delete(id)) next.add(id);
            return next;
        });
    const add = async (): Promise<void> => {
        setBusy(true);
        const res = await window.gamecon.games.findAdd([...chosen]);
        setBusy(false);
        toast(res.skipped ? `Додано ігор: ${res.added}. Не вдалося додати: ${res.skipped}.` : `Додано ігор: ${res.added}.`, res.skipped ? 'error' : undefined);
        onAdded();
    };
    const items = result?.items ?? [];

    return (
        <Modal title="Знайти ігри" onClose={onClose} wide>
            <p className="text-sm text-ink/80">{WINDOWS ? 'Шукаємо серед ярликів і встановлених програм.' : 'Виберіть теку, де лежать ігри.'} Знайдені файли не запускаємо й нікуди не надсилаємо.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                {WINDOWS && (
                    <Button small disabled={busy} onClick={() => void find('installed')}>
                        <Search size={14} /> Шукати на комп’ютері
                    </Button>
                )}
                <Button small disabled={busy} onClick={() => void find('folder')}>
                    <FolderSearch size={14} /> Шукати в теці
                </Button>
                {!!result?.hidden && (
                    <Button
                        small
                        disabled={busy}
                        onClick={() => {
                            toast('Під час наступного пошуку покажемо все.');
                            void window.gamecon.games.findReset().then(() => (last.current === 'installed' ? find('installed') : setResult({ ...result, hidden: 0 })));
                        }}
                    >
                        Показати відхилені: {result.hidden}
                    </Button>
                )}
            </div>
            {busy && (
                <div role="status" className="mt-4 flex items-center gap-3 rounded-xl bg-ink/[0.06] px-3 py-2.5 text-sm">
                    <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" />
                    <span className="flex-1">{progress ? `Переглянуто файлів: ${progress.seen}. Знайдено: ${progress.found}` : 'Шукаємо…'}</span>
                    <Button small onClick={() => void window.gamecon.games.findStop()}>
                        Зупинити
                    </Button>
                </div>
            )}
            {!busy && result && items.length === 0 && <p className="py-8 text-center text-sm text-ink/65">Нових ігор не знайшли. Виберіть теку з іграми або додайте гру вручну.</p>}
            {!busy && items.length > 0 && (
                <>
                    {result?.capped && <p className="mt-3 text-sm text-ink/80">Тека дуже велика, тому переглянули лише частину. Виберіть вужчу теку.</p>}
                    <ul className="mt-3 max-h-[42vh] divide-y divide-ink/5 overflow-y-auto">
                        {items.map((g) => (
                            <FoundRow key={g.id} game={g} on={chosen.has(g.id)} onToggle={() => toggle(g.id)} />
                        ))}
                    </ul>
                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                        <p className="min-w-0 flex-1 text-xs text-ink/65">Без позначки — більше не пропонуватимемо. Додавайте лише ті ігри, яким довіряєте.</p>
                        <Button onClick={onClose}>Скасувати</Button>
                        <Button tone="primary" disabled={chosen.size === 0} onClick={() => void add()}>
                            Додати: {chosen.size}
                        </Button>
                    </div>
                </>
            )}
        </Modal>
    );
}

function FoundRow({ game, on, onToggle }: { game: FoundGameItem; on: boolean; onToggle: () => void }) {
    return (
        <li>
            <label className="flex cursor-pointer items-center gap-3 py-2">
                <input type="checkbox" checked={on} onChange={onToggle} className="size-4 shrink-0" />
                <Cover src={game.icon} className="size-9 shrink-0 rounded-lg" fallback={<Gamepad2 size={16} />} />
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{game.title}</span>
                    <span className="block truncate text-xs text-ink/65">
                        {game.folder} · {game.file}
                    </span>
                </span>
            </label>
        </li>
    );
}
