import { Bookmark, Clapperboard, Headphones, Link2, Play, Scissors, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Card, Loading, PageHeader, Tabs, useSite, useToast } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api, type User } from '@/lib/api';
import { useMe } from '@/lib/me';
import { useNav } from '@/lib/nav';

export type Recording = {
    id: number;
    kind: 'livecast' | 'show';
    title: string;
    audio_only: boolean;
    status: 'pending' | 'recording' | 'ready' | 'failed';
    error: string | null;
    duration: number | null;
    views: number;
    created_at: string | null;
    url: string;
    mine: boolean;
    host: User | null;
};
type Mark = { id: number; at: number; label: string; user: { id: number; name: string } | null; host: boolean; can_delete: boolean };
type Page = { recording: Recording; media: string | null; marks: Mark[]; can_mark: boolean; can_cut: boolean; max_clip: number };

const STATUS: Record<Recording['status'], string> = { pending: 'Чекає ефіру', recording: 'Пишеться', ready: '', failed: 'Не вдалося' };

/** 3725 → «1:02:05», 75 → «1:15». */
export function clock(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Плагін «Записи ефірів» увімкнено для людини (режим і налаштування сайту). */
export function useRecordingsOn(): boolean {
    const { plugins } = useMe();
    return plugins?.broadcast_recordings === true;
}

/** Вкладки «Ефіри · Записи» для LiveCast / GameCast (без плагіна — нічого). */
export function LiveTabs<T extends string = 'live' | 'recordings'>({ value, onChange, plus }: { value: T; onChange: (v: T) => void; plus?: string }) {
    const recordings = useRecordingsOn();
    if (!recordings && !plus) return null;
    return (
        <Tabs
            tabs={
                [
                    { id: 'live', label: 'Ефіри' },
                    ...(recordings ? [{ id: 'recordings', label: 'Записи' }] : []),
                    ...(plus ? [{ id: 'plus', label: plus }] : []),
                ] as { id: T; label: string }[]
            }
            value={value}
            onChange={onChange}
        />
    );
}

/** Сітка записів розділу (kind) або ведучого (user). */
export function RecordingsGrid({ kind, user }: { kind?: 'livecast' | 'show'; user?: number }) {
    const query = new URLSearchParams();
    if (kind) query.set('kind', kind);
    if (user) query.set('user', String(user));
    const page = useSite<{ recordings: Recording[] }>(`/recordings?${query}`);
    const nav = useNav();
    if (!page.data) return <Loading id="live.RecordingsGrid" like="covers" error={page.error} />;
    if (page.data.recordings.length === 0) {
        return (
            <div className="grid place-items-center rounded-2xl border border-dashed border-white/10 py-16 text-center">
                <Clapperboard size={36} className="mb-3 text-white/25" />
                <p className="font-semibold">Записів поки немає</p>
                <p className="mt-1 max-w-sm text-sm text-white/45">Ведучі вмикають «Записувати ефір» на старті — записи з’являться тут після завершення.</p>
            </div>
        );
    }
    return (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {page.data.recordings.map((r) => {
                const Icon = r.audio_only ? Headphones : Play;
                return (
                    <button
                        key={r.id}
                        type="button"
                        onClick={() => nav.go(`/recordings/${r.id}`)}
                        className="group overflow-hidden rounded-2xl bg-white/[0.04] text-left ring-1 ring-white/10 transition hover:-translate-y-0.5 hover:ring-neon-cyan/40"
                    >
                        <div className="relative grid aspect-video place-items-center bg-gradient-to-br from-neon-violet/20 via-neon-cyan/10 to-black">
                            <Icon size={36} className="text-white/60" />
                            <span className="absolute top-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold">{r.kind === 'show' ? 'GameCast' : 'LiveCast'}</span>
                            {r.duration !== null && <span className="absolute right-2 bottom-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[11px]">{clock(r.duration)}</span>}
                        </div>
                        <div className="p-3">
                            <p className="truncate font-semibold">{r.title}</p>
                            <p className="truncate text-xs text-white/50">
                                {r.host?.name}
                                {r.status === 'ready' ? ` · ${r.views} переглядів` : ` · ${STATUS[r.status]}`}
                            </p>
                        </div>
                    </button>
                );
            })}
        </div>
    );
}

/** Запис ефіру: плеєр, таймкоди (клік — перемотка), «Вирізати момент», видалення власником. */
export function RecordingView({ id, at }: { id: number; at?: number }) {
    const [page, setPage] = useState<Page | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [now, setNow] = useState(0);
    const [label, setLabel] = useState('');
    const [cut, setCut] = useState<{ start: number; length: number; title: string } | null>(null);
    const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
    const toast = useToast();
    const nav = useNav();
    const base = `/api/v1/site/recordings/${id}`;

    useEffect(() => {
        api<Page>('GET', base).then(setPage, (e: Error) => setError(e.message));
    }, [base]);

    const fail = (e: unknown) => toast((e as Error).message, 'error');
    const seek = (s: number) => {
        if (!player.current) return;
        player.current.currentTime = s;
        void player.current.play().catch(() => undefined);
    };

    if (!page) return <Loading id="live.RecordingView" like="video" error={error} />;
    const r = page.recording;

    const addMark = async () => {
        try {
            const res = await api<Page>('POST', `${base}/marks`, { at: Math.floor(now), label: label.trim() });
            setPage({ ...page, marks: res.marks });
            setLabel('');
        } catch (e) {
            fail(e);
        }
    };
    const removeMark = async (markId: number) => {
        try {
            const res = await api<Page>('DELETE', `${base}/marks/${markId}`);
            setPage({ ...page, marks: res.marks });
        } catch (e) {
            fail(e);
        }
    };
    const submitCut = async () => {
        if (!cut) return;
        try {
            const res = await api<{ moment: number | null; link: string; message: string }>('POST', `${base}/cut`, { start: cut.start, end: cut.start + cut.length, title: cut.title.trim() });
            if (res.moment === null) await navigator.clipboard.writeText(`https://gamecon.online${res.link}`).catch(() => undefined);
            toast(res.message);
            setCut(null);
        } catch (e) {
            fail(e);
        }
    };
    const remove = async () => {
        if (!window.confirm('Видалити запис назавжди? Файл і всі мітки зникнуть.')) return;
        try {
            await api('DELETE', base);
            nav.go(r.kind === 'show' ? '/shows' : '/livecast');
        } catch (e) {
            fail(e);
        }
    };
    const share = async () => {
        await navigator.clipboard.writeText(`https://gamecon.online/recordings/${r.id}?t=${Math.floor(now)}`).catch(() => undefined);
        toast('Посилання на цей момент скопійовано.');
    };

    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title={r.title}
                subtitle={`${r.host?.name ?? ''}${r.duration !== null ? ` · ${clock(r.duration)}` : ''} · ${r.views} переглядів`}
                image={r.host ? <Avatar user={r.host} size={44} /> : undefined}
                actions={
                    <>
                        {page.media && (
                            <Button onClick={() => void share()}>
                                <Link2 size={15} /> Посилання з таймкодом
                            </Button>
                        )}
                        {page.media && (
                            <Button tone="primary" onClick={() => setCut({ start: Math.max(0, Math.floor(now) - 15), length: 30, title: '' })}>
                                <Scissors size={15} /> Вирізати момент
                            </Button>
                        )}
                        {r.mine && (
                            <Button tone="danger" onClick={() => void remove()}>
                                <Trash2 size={15} /> Видалити
                            </Button>
                        )}
                    </>
                }
            />
            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_340px] gap-5 overflow-y-auto p-5 max-[1100px]:grid-cols-1">
                <div className="min-w-0 space-y-4">
                    <div className="overflow-hidden rounded-2xl bg-black ring-1 ring-white/10">
                        {!page.media ? (
                            <div className="grid place-items-center gap-2 p-12 text-center text-white/60">
                                <Clapperboard size={32} className="text-white/30" />
                                {r.status === 'failed' ? (r.error ?? 'Запис не вдався.') : 'Запис ще обробляється — зайдіть за кілька хвилин.'}
                            </div>
                        ) : r.audio_only ? (
                            <div className="grid place-items-center gap-4 p-8">
                                <Headphones size={48} className="text-neon-cyan/70" />
                                <audio
                                    ref={player}
                                    src={page.media}
                                    controls
                                    preload="metadata"
                                    className="w-full"
                                    onLoadedMetadata={(e) => at && (e.currentTarget.currentTime = at)}
                                    onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
                                />
                            </div>
                        ) : (
                            <video
                                ref={player}
                                src={page.media}
                                controls
                                preload="metadata"
                                className="aspect-video w-full"
                                onLoadedMetadata={(e) => at && (e.currentTarget.currentTime = at)}
                                onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
                            />
                        )}
                    </div>
                    {cut && (
                        <Card title="Вирізати момент" actions={<button type="button" aria-label="Закрити" onClick={() => setCut(null)}><X size={15} /></button>}>
                            <p className="mb-3 text-sm text-white/55">
                                {page.can_cut ? `Кліп до ${page.max_clip} секунд з’явиться в Моментах після обробки.` : 'Для звукового запису — посилання, що відкриває запис на цій секунді.'}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 text-sm">
                                <span>
                                    Початок: <b className="font-mono">{clock(cut.start)}</b>
                                </span>
                                <Button small onClick={() => setCut({ ...cut, start: Math.floor(now) })}>
                                    З плеєра
                                </Button>
                                {page.can_cut && (
                                    <label className="flex items-center gap-2">
                                        Тривалість
                                        <input type="range" min={5} max={page.max_clip} step={5} value={cut.length} onChange={(e) => setCut({ ...cut, length: Number(e.target.value) })} />
                                        <b className="w-8 font-mono">{cut.length}</b>с
                                    </label>
                                )}
                            </div>
                            <div className="mt-3 flex gap-2">
                                <input
                                    className="min-w-0 flex-1 rounded-lg bg-white/5 px-3 py-2 text-sm outline-none ring-1 ring-white/10 focus:ring-neon-cyan/50"
                                    placeholder="Назва моменту"
                                    maxLength={140}
                                    value={cut.title}
                                    onChange={(e) => setCut({ ...cut, title: e.target.value })}
                                />
                                <Button tone="primary" disabled={cut.title.trim().length < 2} onClick={() => void submitCut()}>
                                    <Scissors size={15} /> {page.can_cut ? 'Вирізати' : 'Скопіювати посилання'}
                                </Button>
                            </div>
                        </Card>
                    )}
                </div>
                <aside>
                    <Card title={<span className="flex items-center gap-2"><Bookmark size={14} /> Таймкоди</span>}>
                        {page.marks.length === 0 && <p className="text-sm text-white/45">Міток ще немає. Поставте першу — на поточній секунді плеєра.</p>}
                        <ul className="space-y-1">
                            {page.marks.map((m) => (
                                <li key={m.id} className="flex items-center gap-2 rounded-lg p-1 hover:bg-white/[0.04]">
                                    <button type="button" onClick={() => seek(m.at)} className="rounded-md bg-neon-cyan/15 px-2 py-0.5 font-mono text-xs text-neon-cyan">
                                        {clock(m.at)}
                                    </button>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm">{m.label}</span>
                                        <span className="block truncate text-[11px] text-white/40">{m.host ? 'Ведучий' : m.user?.name}</span>
                                    </span>
                                    {m.can_delete && (
                                        <button type="button" aria-label="Прибрати мітку" onClick={() => void removeMark(m.id)} className="text-white/40 hover:text-white">
                                            <X size={14} />
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                        {page.can_mark && page.media && (
                            <div className="mt-3 flex gap-2">
                                <span className="rounded-lg bg-white/5 px-2 py-2 font-mono text-xs text-white/60">{clock(now)}</span>
                                <input
                                    className="min-w-0 flex-1 rounded-lg bg-white/5 px-3 py-2 text-sm outline-none ring-1 ring-white/10 focus:ring-neon-cyan/50"
                                    placeholder="Що тут відбувається?"
                                    maxLength={80}
                                    value={label}
                                    onChange={(e) => setLabel(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && label.trim() && void addMark()}
                                />
                                <Button small tone="primary" disabled={!label.trim()} onClick={() => void addMark()}>
                                    Мітка
                                </Button>
                            </div>
                        )}
                    </Card>
                </aside>
            </div>
        </div>
    );
}
