import { Laptop, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ago, api } from '@/lib/api';
import { useMe } from '@/lib/me';
import { COPY_FORMAT, type CopyData, isEmptyCopy, lookPatch, mergeStudio, type Missing, pack, type PcCopy } from '@/lib/pc-copy';
import { readTheme, setTheme } from '@/lib/theme';
import type { StudioConfig } from '@/studio/engine';
import { Button, Modal } from './kit';

const URL = '/api/v1/site/pc/copies';
const DEVICE = 'gc-pc-device';
/** Чиї налаштування на цьому комп’ютері: інша людина не забере їх у свій акаунт. */
const OWNER = 'gc-pc-copy-owner';
const OFF = 'gc-pc-copy-off';
const NAMES: Record<PcCopy['platform'], string> = { windows: 'Windows', mac: 'Mac', linux: 'Linux' };
const WHY: Record<Missing['why'], string> = { file: 'файл', link: 'посилання', device: 'екран, вікно чи камера' };

const platform = (): PcCopy['platform'] => (/^Win/.test(navigator.platform) ? 'windows' : /^Mac/.test(navigator.platform) ? 'mac' : 'linux');

function deviceId(): string {
    const saved = localStorage.getItem(DEVICE);
    if (saved) return saved;
    const id = crypto.randomUUID();
    localStorage.setItem(DEVICE, id);
    return id;
}

async function localCopy(): Promise<CopyData> {
    const [settings, keys, studio] = await Promise.all([window.gamecon.settings.get(), window.gamecon.hotkeys.get(), window.gamecon.studio.load<StudioConfig>('studio')]);
    return pack(readTheme(), settings, keys.keys, studio);
}

const fetchOthers = async (): Promise<PcCopy[]> => (await api<{ copies: PcCopy[] }>('GET', URL)).copies.filter((c) => c.device !== deviceId());

/** Копія йде в акаунт сама, коли щось змінилося; на новому комп’ютері — один раз пропонуємо повернути. */
export function PcCopySync() {
    const { me, plugins } = useMe();
    const on = plugins?.pc_copy === true;
    const id = me?.id;
    const [offer, setOffer] = useState<PcCopy[] | null>(null);
    const sent = useRef('');
    useEffect(() => {
        if (!on || !id) return;
        let alive = true;
        const save = async (): Promise<void> => {
            if (localStorage.getItem(OFF) === '1') {
                sent.current = '';
                return;
            }
            const data = await localCopy();
            const json = JSON.stringify(data);
            if (isEmptyCopy(data) || json === sent.current) return;
            const owner = localStorage.getItem(OWNER);
            if (owner && owner !== String(id)) return;
            localStorage.setItem(OWNER, String(id));
            await api('PUT', URL, { device: deviceId(), platform: platform(), format: COPY_FORMAT, data: json });
            sent.current = json;
        };
        const start = async (): Promise<void> => {
            const seen = `gc-pc-copy-asked-${id}`;
            if (!localStorage.getItem(seen)) {
                if (isEmptyCopy(await localCopy())) {
                    const others = await fetchOthers();
                    if (alive && others.length) setOffer(others);
                }
                localStorage.setItem(seen, '1');
            }
            await save();
        };
        // Немає мережі — спробуємо наступного разу, місцеве нікуди не дінеться.
        void start().catch(() => undefined);
        const timer = window.setInterval(() => void save().catch(() => undefined), 60_000);
        return () => {
            alive = false;
            window.clearInterval(timer);
        };
    }, [on, id]);
    return offer ? <RestoreDialog copies={offer} onClose={() => setOffer(null)} /> : null;
}

type Part = keyof CopyData;

function RestoreDialog({ copies, onClose }: { copies: PcCopy[]; onClose: () => void }) {
    const [picked, setPicked] = useState(copies[0]);
    const [parts, setParts] = useState<Part[]>(['look', 'hotkeys', 'studio']);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState<Missing[] | null>(null);
    const newer = picked.format > COPY_FORMAT;
    const { look, hotkeys, studio } = picked.data;
    const scenes = studio?.collections.reduce((n, c) => n + c.scenes.length, 0) ?? 0;
    const rows = [
        look && { id: 'look' as const, title: 'Вигляд програми', hint: 'Тема, модулі, оверлей і показники в грі' },
        hotkeys && { id: 'hotkeys' as const, title: 'Клавіші', hint: 'Ваші поєднання замість поточних' },
        studio && { id: 'studio' as const, title: `Сцени студії: ${scenes}`, hint: 'Якщо тут уже є свої сцени, ці додадуться поруч' },
    ].filter((r) => !!r);
    const chosen = rows.filter((r) => parts.includes(r.id));
    const restore = async (): Promise<void> => {
        setBusy(true);
        setError(null);
        try {
            const withStudio = !!studio && parts.includes('studio');
            if (withStudio && (await window.gamecon.studio.isOpen())) throw new Error('Закрийте студію ефіру й спробуйте ще раз.');
            if (look && parts.includes('look')) {
                setTheme(['dark', 'light', 'system'].includes(look.theme) ? look.theme : 'dark');
                await window.gamecon.settings.set(lookPatch(look));
            }
            if (hotkeys && parts.includes('hotkeys')) await window.gamecon.hotkeys.import(hotkeys);
            if (withStudio) {
                const { defaultConfig, uid } = await import('@/studio/engine');
                await window.gamecon.studio.persist('studio', mergeStudio(await window.gamecon.studio.load<StudioConfig>('studio'), defaultConfig(), studio, uid));
            }
            setDone(withStudio ? (studio.missing ?? []) : []);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    if (done) {
        return (
            <Modal title="Налаштування повернуто" onClose={onClose}>
                <p className="text-sm text-ink/75">На цьому комп’ютері виберіть самі: мікрофон, камеру, папку запису й ключі трансляцій. Вони не копіюються.</p>
                {done.length > 0 && (
                    <>
                        <h3 className="mt-4 mb-1.5 text-sm font-semibold">Чого бракує у сценах</h3>
                        <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
                            {done.map((m, i) => (
                                <li key={i} className="flex gap-3 rounded-lg bg-ink/5 px-3 py-2">
                                    <span className="min-w-0 flex-1 truncate">{m.name}</span>
                                    <span className="shrink-0 text-ink/65">
                                        {m.scene} · {WHY[m.why]}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
                <div className="mt-5 flex justify-end">
                    <Button tone="primary" onClick={onClose}>Зрозуміло</Button>
                </div>
            </Modal>
        );
    }
    return (
        <Modal title="Повернути налаштування з іншого комп’ютера?" onClose={onClose}>
            {copies.length > 1 && (
                <div className="mb-4 space-y-1">
                    {copies.map((c) => (
                        <label key={c.device} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-ink/5">
                            <input type="radio" name="pc-copy" checked={picked.device === c.device} onChange={() => setPicked(c)} className="accent-gc-accent" />
                            {NAMES[c.platform]} <span className="text-ink/65">· {ago(c.updated_at)}</span>
                        </label>
                    ))}
                </div>
            )}
            {copies.length === 1 && (
                <p className="mb-3 text-sm text-ink/70">
                    {NAMES[picked.platform]} · збережено {ago(picked.updated_at)}
                </p>
            )}
            {newer ? (
                <p className="rounded-xl bg-ink/5 px-3 py-2.5 text-sm">Копію зробила новіша версія програми. Оновіть GameCon на цьому комп’ютері.</p>
            ) : (
                <div className="space-y-1.5">
                    {rows.map((r) => (
                        <label key={r.id} className="flex cursor-pointer items-start gap-3 rounded-xl bg-ink/5 px-3 py-2.5">
                            <input type="checkbox" checked={parts.includes(r.id)} onChange={() => setParts((p) => (p.includes(r.id) ? p.filter((x) => x !== r.id) : [...p, r.id]))} className="mt-1 accent-gc-accent" />
                            <span className="text-sm">
                                <span className="block font-medium">{r.title}</span>
                                <span className="text-ink/65">{r.hint}</span>
                            </span>
                        </label>
                    ))}
                </div>
            )}
            {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
                <Button tone="ghost" onClick={onClose}>
                    Не зараз
                </Button>
                {!newer && (
                    <Button tone="primary" onClick={() => void restore()} disabled={busy || chosen.length === 0}>
                        Повернути
                    </Button>
                )}
            </div>
        </Modal>
    );
}

/** Рядок у налаштуваннях: чи зберігати копію, і копії з інших комп’ютерів. */
export function PcCopySettings() {
    const [on, setOn] = useState(() => localStorage.getItem(OFF) !== '1');
    const [copies, setCopies] = useState<PcCopy[] | null>(null);
    const [open, setOpen] = useState<PcCopy | null>(null);
    const [error, setError] = useState<string | null>(null);
    const load = useCallback(() => fetchOthers().then(setCopies, (e: Error) => setError(e.message)), []);
    useEffect(() => void load(), [load]);
    const remove = (device: string): Promise<unknown> => api('DELETE', `${URL}/${device}`).then(load, (e: Error) => setError(e.message));
    const toggle = (next: boolean): void => {
        setOn(next);
        localStorage.setItem(OFF, next ? '0' : '1');
        if (!next) void remove(deviceId());
    };
    return (
        <div className="space-y-2 text-sm">
            <label className="flex cursor-pointer items-center gap-2.5 px-3">
                <input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} className="accent-gc-accent" />
                Зберігати копію цього комп’ютера
            </label>
            {copies?.map((c) => (
                <div key={c.device} className="flex items-center gap-2.5 rounded-xl bg-ink/5 py-1.5 pr-1.5 pl-3">
                    <Laptop size={16} className="shrink-0 text-ink/65" />
                    <span className="min-w-0 flex-1 truncate">
                        {NAMES[c.platform]} <span className="text-ink/65">· {ago(c.updated_at)}</span>
                    </span>
                    <Button small tone="ghost" onClick={() => setOpen(c)}>
                        <RotateCcw size={14} /> Повернути
                    </Button>
                    <button type="button" aria-label="Видалити копію" title="Видалити копію" onClick={() => void remove(c.device)} className="grid size-9 place-items-center rounded-lg text-ink/65 hover:bg-ink/10 hover:text-ink">
                        <Trash2 size={15} />
                    </button>
                </div>
            ))}
            {error && <p role="alert" className="px-3 text-rose-300">{error}</p>}
            {open && <RestoreDialog copies={[open]} onClose={() => setOpen(null)} />}
        </div>
    );
}
