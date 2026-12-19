import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowLeft,
    Bookmark,
    Check,
    Clapperboard,
    Link2,
    Scissors,
    Trash2,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { UserAvatar } from '@/components/gc/user-avatar';
import { clock } from '@/components/recordings/recordings-list';
import type { RecordingCard } from '@/components/recordings/recordings-list';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Mark = {
    id: number;
    at: number;
    label: string;
    user: { id: number; name: string; username: string } | null;
    host: boolean;
    can_delete: boolean;
};

type Props = {
    recording: RecordingCard;
    media: string | null;
    marks: Mark[];
    can_mark: boolean;
    can_cut: boolean;
    max_clip: number;
};

/** Запис ефіру: плеєр, таймкоди від ведучого й глядачів, «Вирізати момент», видалення власником. */
export default function RecordingShow(props: Props) {
    const {
        recording: r,
        media,
        can_mark: canMark,
        can_cut: canCut,
        max_clip: maxClip,
    } = props;
    const [marks, setMarks] = useState<Mark[]>(props.marks);
    const [now, setNow] = useState(0);
    const [label, setLabel] = useState('');
    const [cutting, setCutting] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);

    // ?t=123 — відкрити запис з потрібної секунди (посилання «Вирізати момент» для звуку).
    useEffect(() => {
        const t = Number(new URLSearchParams(window.location.search).get('t'));
        if (player.current && Number.isFinite(t) && t > 0) {
            player.current.currentTime = t;
        }
    }, []);

    const seek = (at: number) => {
        if (!player.current) return;
        player.current.currentTime = at;
        void player.current.play().catch(() => undefined);
    };

    const fail = (e: unknown) =>
        setError(
            e instanceof ApiError
                ? e.message
                : tr('Щось пішло не так. Спробуйте ще раз.'),
        );

    const addMark = async (e: FormEvent) => {
        e.preventDefault();
        if (label.trim() === '') return;
        setError(null);
        try {
            const res = await api<Props>('POST', `/recordings/${r.id}/marks`, {
                at: Math.floor(now),
                label: label.trim(),
            });
            setMarks(res.marks);
            setLabel('');
        } catch (err) {
            fail(err);
        }
    };

    const removeMark = async (id: number) => {
        try {
            const res = await api<Props>(
                'DELETE',
                `/recordings/${r.id}/marks/${id}`,
            );
            setMarks(res.marks);
        } catch (err) {
            fail(err);
        }
    };

    const remove = async () => {
        if (
            !window.confirm(
                tr('Видалити запис назавжди? Файл і всі мітки зникнуть.'),
            )
        )
            return;
        try {
            await api('DELETE', `/recordings/${r.id}`);
            router.visit(r.kind === 'show' ? '/shows' : '/livecast');
        } catch (err) {
            fail(err);
        }
    };

    const shareAt = async () => {
        const link = `${window.location.origin}/recordings/${r.id}?t=${Math.floor(now)}`;
        await navigator.clipboard?.writeText(link).catch(() => undefined);
        setNotice(tr('Посилання на цей момент скопійовано.'));
    };

    return (
        <>
            <Head title={r.title} />
            <div className="mx-auto w-full max-w-4xl space-y-4 px-1 py-2 pb-28">
                <Link
                    href={r.kind === 'show' ? '/shows' : '/livecast'}
                    className="inline-flex items-center gap-1.5 text-sm text-white/60 hover:text-white"
                >
                    <ArrowLeft className="size-4" />
                    {r.kind === 'show' ? 'GameCast' : 'LiveCast'}
                </Link>

                <div className="gc-solid overflow-hidden rounded-2xl">
                    {media === null ? (
                        <div className="grid place-items-center gap-2 p-10 text-center text-white/60">
                            <Clapperboard className="size-8 text-white/40" />
                            <p>
                                {r.status === 'failed'
                                    ? (r.error ?? tr('Запис не вдався.'))
                                    : tr(
                                          'Запис ще обробляється — зайдіть за кілька хвилин.',
                                      )}
                            </p>
                        </div>
                    ) : r.audio_only ? (
                        <div className="p-4">
                            <audio
                                ref={player}
                                src={media}
                                controls
                                preload="metadata"
                                onTimeUpdate={(e) =>
                                    setNow(e.currentTarget.currentTime)
                                }
                                className="w-full"
                            />
                        </div>
                    ) : (
                        <video
                            ref={player}
                            src={media}
                            controls
                            playsInline
                            preload="metadata"
                            onTimeUpdate={(e) =>
                                setNow(e.currentTarget.currentTime)
                            }
                            className="aspect-video w-full bg-black"
                        />
                    )}
                </div>

                <header className="flex flex-wrap items-start gap-3">
                    {r.host && <UserAvatar user={r.host} size="md" />}
                    <div className="min-w-0 flex-1">
                        <h1 className="font-display text-2xl font-bold text-white">
                            {r.title}
                        </h1>
                        <p className="text-sm text-white/55">
                            {r.host?.name}
                            {r.duration !== null && ` · ${clock(r.duration)}`}
                            {` · ${tr('{n} переглядів', { n: r.views })}`}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {media !== null && (
                            <button
                                type="button"
                                onClick={shareAt}
                                className="gc-solid-2 inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm text-white"
                            >
                                <Link2 className="size-4" />
                                {tr('Посилання з таймкодом')}
                            </button>
                        )}
                        {media !== null && (
                            <button
                                type="button"
                                onClick={() => setCutting((v) => !v)}
                                aria-expanded={cutting}
                                className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-white"
                            >
                                <Scissors className="size-4" />
                                {tr('Вирізати момент')}
                            </button>
                        )}
                        {r.mine && (
                            <button
                                type="button"
                                onClick={remove}
                                className="inline-flex h-10 items-center gap-2 rounded-xl bg-rose-500/15 px-3 text-sm text-rose-300"
                            >
                                <Trash2 className="size-4" />
                                {tr('Видалити запис')}
                            </button>
                        )}
                    </div>
                </header>

                {notice && (
                    <p
                        className="flex items-center gap-2 text-sm text-emerald-300"
                        role="status"
                    >
                        <Check className="size-4" />
                        {notice}
                    </p>
                )}
                {error && (
                    <p className="text-sm text-rose-400" role="alert">
                        {error}
                    </p>
                )}

                {cutting && media !== null && (
                    <CutForm
                        recordingId={r.id}
                        now={now}
                        maxClip={maxClip}
                        video={canCut}
                        onDone={(msg) => {
                            setCutting(false);
                            setNotice(msg);
                        }}
                        onError={fail}
                    />
                )}

                <section className="gc-solid space-y-3 rounded-2xl p-4">
                    <h2 className="flex items-center gap-2 font-semibold text-white">
                        <Bookmark className="size-4 text-primary" />
                        {tr('Таймкоди')}
                    </h2>
                    {marks.length === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr(
                                'Міток ще немає. Поставте першу — на поточній секунді плеєра.',
                            )}
                        </p>
                    ) : (
                        <ul className="divide-y divide-white/[0.06]">
                            {marks.map((m) => (
                                <li
                                    key={m.id}
                                    className="flex items-center gap-3 py-2"
                                >
                                    <button
                                        type="button"
                                        onClick={() => seek(m.at)}
                                        className="rounded-md bg-primary/15 px-2 py-1 font-mono text-xs text-primary tabular-nums"
                                    >
                                        {clock(m.at)}
                                    </button>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm text-white">
                                            {m.label}
                                        </span>
                                        <span className="block truncate text-xs text-white/45">
                                            {m.host
                                                ? tr('Ведучий')
                                                : m.user?.name}
                                        </span>
                                    </span>
                                    {m.can_delete && (
                                        <button
                                            type="button"
                                            onClick={() => removeMark(m.id)}
                                            aria-label={tr('Прибрати мітку')}
                                            className="grid size-8 place-items-center rounded-lg text-white/50 hover:bg-white/5"
                                        >
                                            <X className="size-4" />
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                    {canMark && media !== null && (
                        <form
                            onSubmit={addMark}
                            className="flex flex-wrap gap-2"
                        >
                            <span className="inline-flex h-11 items-center rounded-xl bg-white/5 px-3 font-mono text-sm text-white/70 tabular-nums">
                                {clock(now)}
                            </span>
                            <Input
                                value={label}
                                onChange={(e) => setLabel(e.target.value)}
                                maxLength={80}
                                placeholder={tr('Що тут відбувається?')}
                                aria-label={tr('Підпис мітки')}
                                className="h-11 min-w-0 flex-1"
                            />
                            <button
                                type="submit"
                                disabled={label.trim() === ''}
                                className="h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40"
                            >
                                {tr('Поставити мітку')}
                            </button>
                        </form>
                    )}
                </section>
            </div>
        </>
    );
}

function CutForm({
    recordingId,
    now,
    maxClip,
    video,
    onDone,
    onError,
}: {
    recordingId: number;
    now: number;
    maxClip: number;
    video: boolean;
    onDone: (message: string) => void;
    onError: (e: unknown) => void;
}) {
    const [start, setStart] = useState(Math.max(0, Math.floor(now) - 15));
    const [length, setLength] = useState(30);
    const [title, setTitle] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        try {
            const res = await api<{
                moment: number | null;
                link: string;
                message: string;
            }>('POST', `/recordings/${recordingId}/cut`, {
                start,
                end: start + length,
                title: title.trim(),
            });
            if (res.moment === null) {
                await navigator.clipboard
                    ?.writeText(`${window.location.origin}${res.link}`)
                    .catch(() => undefined);
            }
            onDone(res.message);
        } catch (err) {
            onError(err);
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={submit} className="gc-solid space-y-3 rounded-2xl p-4">
            <p className="text-sm text-white/60">
                {video
                    ? tr(
                          'Кліп до {n} секунд з’явиться в Моментах після обробки.',
                          { n: maxClip },
                      )
                    : tr(
                          'Для звукового запису — посилання, що відкриває запис на цій секунді.',
                      )}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
                <label className="gc-solid-2 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm text-white/70">
                    {tr('Початок')}
                    <span className="flex items-center gap-2">
                        <span className="font-mono text-white tabular-nums">
                            {clock(start)}
                        </span>
                        <button
                            type="button"
                            onClick={() => setStart(Math.floor(now))}
                            className="rounded-lg bg-white/10 px-2 py-1 text-xs text-white"
                        >
                            {tr('З плеєра')}
                        </button>
                    </span>
                </label>
                <label
                    className={cn(
                        'gc-solid-2 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm text-white/70',
                        !video && 'opacity-50',
                    )}
                >
                    {tr('Тривалість, с')}
                    <input
                        type="range"
                        min={5}
                        max={maxClip}
                        step={5}
                        value={length}
                        disabled={!video}
                        onChange={(e) => setLength(Number(e.target.value))}
                        className="w-32 accent-[var(--color-primary)]"
                    />
                    <span className="w-8 text-right font-mono text-white tabular-nums">
                        {length}
                    </span>
                </label>
            </div>
            <div className="flex flex-wrap gap-2">
                <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={140}
                    placeholder={tr('Назва моменту')}
                    aria-label={tr('Назва моменту')}
                    className="h-11 min-w-0 flex-1"
                />
                <button
                    type="submit"
                    disabled={busy || title.trim().length < 2}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40"
                >
                    <Scissors className="size-4" />
                    {video ? tr('Вирізати') : tr('Скопіювати посилання')}
                </button>
            </div>
        </form>
    );
}
