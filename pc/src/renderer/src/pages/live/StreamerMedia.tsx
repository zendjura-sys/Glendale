import { Briefcase, Check, Copy, Crop, Download, ImagePlus, Printer, Scissors, Smartphone, Sparkles, Vote } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Card, Loading, Modal, useToast } from '@/components/kit';
import { api } from '@/lib/api';
import { useMe } from '@/lib/me';

/** Група 8B у ПК, як на сайті: ШІ-таймкоди з нарізкою, ШІ-обкладинки, медіакит, 9:16 і «Кліп тижня» в іграх. */

export type Highlight = { index: number; at: number; label: string; score: number; url: string | null; can_cut: boolean };

const stamp = (s: number): string => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(Math.floor(s % 60)).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`;
};

/** Плагін увімкнено для людини (режим і налаштування сайту). */
export function usePluginOn(key: string): boolean {
    const { plugins } = useMe();
    return plugins?.[key] === true;
}

/** ШІ-таймкоди ефіру: сплески чату, подарунків і міток, «Нарізати» в «Моменти». */
export function Highlights({ id, initial }: { id: number; initial: Highlight[] }): React.JSX.Element {
    const toast = useToast();
    const [items, setItems] = useState(initial);
    const [cut, setCut] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);
    return (
        <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles size={14} className="text-neon-cyan" />
                <span className="flex-1">ШІ-таймкоди</span>
                <button
                    type="button"
                    disabled={busy}
                    className="text-xs text-white/50 hover:text-white"
                    onClick={() => {
                        setBusy(true);
                        void api<{ highlights: Highlight[] }>('POST', `/api/v1/site/livecast/${id}/highlights`)
                            .then((r) => setItems(r.highlights), (e: Error) => toast(e.message, 'error'))
                            .finally(() => setBusy(false));
                    }}
                >
                    {busy ? 'Шукаємо…' : 'Знайти ще раз'}
                </button>
            </div>
            {items.length === 0 && <p className="text-xs text-white/50">Яскравих сплесків не знайшли: чат і подарунки йшли рівно. Мітки глядачів у записі допоможуть.</p>}
            {items.map((h) => (
                <div key={h.index} className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-1.5 text-sm">
                    <span className="font-mono text-xs font-bold text-neon-cyan">{stamp(h.at)}</span>
                    <span className="min-w-0 flex-1 truncate">{h.label}</span>
                    {h.can_cut && (
                        <Button
                            small
                            disabled={cut.includes(h.index)}
                            onClick={() =>
                                void api('POST', `/api/v1/site/livecast/${id}/highlights/${h.index}/cut`).then(
                                    () => (setCut([...cut, h.index]), toast('Нарізаємо — за хвилину «Момент» з’явиться в розділі.')),
                                    (e: Error) => toast(e.message, 'error'),
                                )
                            }
                        >
                            {cut.includes(h.index) ? <Check size={13} /> : <Scissors size={13} />} {cut.includes(h.index) ? 'У «Моментах»' : 'Нарізати'}
                        </Button>
                    )}
                </div>
            ))}
        </div>
    );
}

/** ШІ-обкладинка для ефіру, «Моменту» чи допису — в стилі гри з підписом. */
export function CoverButton({ target, id, title, onDone }: { target: 'livecast' | 'moment' | 'post'; id?: number; title?: string; onDone: (url: string) => void }): React.JSX.Element | null {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    if (!usePluginOn('stream_covers')) return null;
    return (
        <Button
            small
            disabled={busy}
            onClick={() => {
                setBusy(true);
                void api<{ url: string }>('POST', '/api/v1/site/covers', { target, id, title })
                    .then((r) => onDone(r.url), (e: Error) => toast(e.message, 'error'))
                    .finally(() => setBusy(false));
            }}
        >
            <ImagePlus size={13} /> {busy ? 'Малюємо…' : 'ШІ-обкладинка'}
        </Button>
    );
}

type MomentLike = { id: number; vertical?: string | null; vertical_status?: string | null; can_vertical?: boolean; mine?: boolean; thumbnail: string | null };

/** Дії «Моменту»: вертикальна 9:16 з субтитрами (автор), завантаження готової, ШІ-обкладинка. */
export function MomentMedia({ m, onChanged }: { m: MomentLike; onChanged: () => void }): React.JSX.Element | null {
    const toast = useToast();
    const [status, setStatus] = useState(m.vertical_status ?? null);
    const make = (mode: 'crop' | 'fit'): void =>
        void api('POST', `/api/v1/site/moments/${m.id}/vertical`, { mode, subtitles: true }).then(
            () => (setStatus('processing'), toast('Готуємо вертикальну версію з субтитрами — за хвилину.')),
            (e: Error) => toast(e.message, 'error'),
        );
    if (!m.vertical && !m.can_vertical && !m.mine) return null;
    return (
        <div className="mt-3 flex flex-wrap items-center gap-2">
            {m.vertical && (
                <a href={m.vertical} download className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/5 px-3 text-xs ring-1 ring-white/10 hover:bg-white/10">
                    <Download size={13} /> Вертикально 9:16
                </a>
            )}
            {m.can_vertical &&
                (status === 'processing' ? (
                    <span className="text-xs text-white/50">Готуємо 9:16…</span>
                ) : (
                    <>
                        <Button small onClick={() => make('crop')}>
                            <Crop size={13} /> 9:16 по центру
                        </Button>
                        <Button small onClick={() => make('fit')}>
                            <Smartphone size={13} /> 9:16 увесь кадр
                        </Button>
                    </>
                ))}
            {m.mine && <CoverButton target="moment" id={m.id} onDone={onChanged} />}
        </div>
    );
}

type Kit = {
    url: string;
    public: boolean;
    audience: { friends: number; subscribers: number; peak_viewers: number; avg_viewers_30d: number; chatters: number };
    streams: { total: number; last_30d: number; hours: number; likes: number; messages: number; categories: { name: string; streams: number }[] };
    moments: { total: number; likes: number; clip_wins: number } | null;
};

/** Медіакит стримера: аудиторія, ефіри, «Моменти»; посилання для спонсорів і PDF. */
export function MediaKitModal({ onClose }: { onClose: () => void }): React.JSX.Element {
    const toast = useToast();
    const [kit, setKit] = useState<Kit | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        void api<{ kit: Kit }>('GET', '/api/v1/site/media-kit').then(
            (r) => setKit(r.kit),
            (e: Error) => setError(e.message),
        );
    }, []);
    const tile = (label: string, n: number): React.JSX.Element => (
        <div key={label} className="rounded-xl bg-white/[0.04] px-3 py-2">
            <p className="text-lg font-bold">{n}</p>
            <p className="text-xs text-white/50">{label}</p>
        </div>
    );
    return (
        <Modal title="Медіакит стримера" onClose={onClose} wide>
            {!kit ? (
                <Loading id="live.MediaKitModal" like="overview" error={error ?? undefined} />
            ) : (
                <div className="space-y-4">
                    <Card>
                        <label className="flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={kit.public}
                                onChange={(e) => void api<{ kit: Kit }>('PATCH', '/api/v1/site/media-kit', { public: e.target.checked }).then((r) => setKit(r.kit), (er: Error) => toast(er.message, 'error'))}
                            />
                            <span className="flex-1">Відкрити за посиланням</span>
                            <span className="truncate text-xs text-white/45">{kit.public ? kit.url : 'Поки бачите лише ви.'}</span>
                        </label>
                        <div className="mt-3 flex gap-2">
                            {kit.public && (
                                <Button small onClick={() => void navigator.clipboard.writeText(kit.url).then(() => toast('Скопійовано'))}>
                                    <Copy size={13} /> Копіювати посилання
                                </Button>
                            )}
                            <Button small onClick={() => window.open(`${kit.url}?print=1`)}>
                                <Printer size={13} /> PDF
                            </Button>
                        </div>
                    </Card>
                    <p className="text-xs font-semibold text-white/50">Аудиторія</p>
                    <div className="grid grid-cols-4 gap-2">
                        {tile('Пік глядачів', kit.audience.peak_viewers)}
                        {tile('У середньому за 30 днів', kit.audience.avg_viewers_30d)}
                        {tile('Глядачів у чаті', kit.audience.chatters)}
                        {tile('Друзі й підписники', kit.audience.friends + kit.audience.subscribers)}
                    </div>
                    <p className="text-xs font-semibold text-white/50">Ефіри</p>
                    <div className="grid grid-cols-4 gap-2">
                        {tile('Ефірів усього', kit.streams.total)}
                        {tile('Годин в ефірі', kit.streams.hours)}
                        {tile('Вподобань', kit.streams.likes)}
                        {tile('Повідомлень у чаті', kit.streams.messages)}
                    </div>
                    {kit.streams.categories.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                            {kit.streams.categories.map((c) => (
                                <span key={c.name} className="rounded-lg bg-white/5 px-2 py-1 text-xs">
                                    {c.name} · {c.streams}
                                </span>
                            ))}
                        </div>
                    )}
                    {kit.moments && (
                        <div className="grid grid-cols-4 gap-2">
                            {tile('Кліпів', kit.moments.total)}
                            {tile('«Кліп тижня»', kit.moments.clip_wins)}
                        </div>
                    )}
                </div>
            )}
        </Modal>
    );
}

/** Кнопка «Медіакит» (лише з плагіном). */
export function MediaKitButton(): React.JSX.Element | null {
    const [open, setOpen] = useState(false);
    if (!usePluginOn('media_kit')) return null;
    return (
        <>
            <Button small onClick={() => setOpen(true)}>
                <Briefcase size={13} /> Медіакит
            </Button>
            {open && <MediaKitModal onClose={() => setOpen(false)} />}
        </>
    );
}

export type Board<M> = {
    game: { id: number; slug: string; name: string };
    mine: number | null;
    candidates: (M & { id: number; votes: number; can_vote?: boolean })[];
    winner: { week: string; votes: number; moment: M } | null;
};

/** «Кліп тижня» в грі: без гри — вибір гри, з грою — голосування (один голос на гру). */
export function GameVote<M extends { id: number }>({
    board,
    onPick,
    render,
}: {
    board: Board<M> | null;
    onPick: (slug: string) => void;
    render: (m: M) => React.JSX.Element;
}): React.JSX.Element {
    const toast = useToast();
    const [b, setB] = useState(board);
    const [games, setGames] = useState<{ slug: string; name: string; moments: number }[] | null>(null);
    useEffect(() => setB(board), [board]);
    useEffect(() => {
        if (board) return;
        void api<{ games: { slug: string; name: string; moments: number }[] }>('GET', '/api/v1/site/moments/votes').then(
            (r) => setGames(r.games),
            () => setGames([]),
        );
    }, [board]);
    if (!b) {
        return (
            <Card
                title={
                    <span className="flex items-center gap-2">
                        <Vote size={15} className="text-neon-cyan" /> Кліп тижня в іграх
                    </span>
                }
            >
                <p className="mb-3 text-sm text-white/55">Оберіть гру й віддайте голос найкращому «Моменту» тижня. Щопонеділка переможець кожної гри отримує бейдж і місце в лобі в усіх.</p>
                {games === null ? (
                    <Loading id="live.GameVote" like="covers" />
                ) : games.length === 0 ? (
                    <p className="text-sm text-white/45">Цього тижня ще немає кліпів з іграми</p>
                ) : (
                    <div className="flex flex-wrap gap-1.5">
                        {games.map((g) => (
                            <button key={g.slug} type="button" onClick={() => onPick(g.slug)} className="h-8 rounded-lg px-3 text-sm ring-1 ring-white/10 hover:bg-white/5">
                                {g.name} · {g.moments}
                            </button>
                        ))}
                    </div>
                )}
            </Card>
        );
    }
    const vote = (m: { id: number }): void =>
        void api<Board<M>>(b.mine === m.id ? 'DELETE' : 'POST', b.mine === m.id ? `/api/v1/site/moments/votes/${b.game.id}` : `/api/v1/site/moments/${m.id}/vote`).then(setB, (e: Error) => toast(e.message, 'error'));
    return (
        <div className="space-y-4">
            <Card
                title={
                    <span className="flex items-center gap-2">
                        <Vote size={15} className="text-neon-cyan" /> Кліп тижня: {b.game.name}
                    </span>
                }
            >
                <p className="text-sm text-white/55">Один голос на гру. Підсумок — у понеділок.</p>
                {b.winner && <p className="mt-2 text-xs text-amber-300">Минулого тижня: {b.winner.votes} голосів</p>}
            </Card>
            {b.candidates.length === 0 && <p className="text-sm text-white/45">За цю гру поки немає кліпів тижня</p>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                {b.candidates.map((m) => (
                    <div key={m.id} className="space-y-1.5">
                        {render(m)}
                        {m.can_vote && (
                            <Button small tone={b.mine === m.id ? 'primary' : 'ghost'} onClick={() => vote(m)}>
                                {b.mine === m.id ? <Check size={13} /> : <Vote size={13} />} {b.mine === m.id ? 'Ваш голос' : 'Голосувати'} · {m.votes}
                            </Button>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}
