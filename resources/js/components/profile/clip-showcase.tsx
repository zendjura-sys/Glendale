import {
    ArrowDown,
    ArrowUp,
    Clapperboard,
    ExternalLink,
    GripVertical,
    Lock,
    Pencil,
    Play,
    Plus,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { btnGhost, btnPrimary, Modal } from '@/components/families/ui';
import { api, ApiError } from '@/lib/api';
import { useDataSaver } from '@/lib/data-saver';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type ShowcaseClip = {
    id: number;
    title: string;
    provider: string;
    provider_label: string;
    url: string;
    player: string | null;
    video: string | null;
    thumbnail: string | null;
    duration: number | null;
    likes: number;
    game: { slug: string; name: string } | null;
    visibility: 'all' | 'friends' | 'me' | null;
};

type Editor = { max: number; pinned: number[]; clips: ShowcaseClip[] };

const clock = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Кліп вітрини: обкладинка, а відео чи плеєр з’являється лише після натискання. */
function Clip({ clip }: { clip: ShowcaseClip }) {
    const saver = useDataSaver();
    const [playing, setPlaying] = useState(false);
    // В економії трафіку й обкладинка чекає на дозвіл.
    const [cover, setCover] = useState(false);
    const showCover = clip.thumbnail && (!saver || cover);

    return (
        <li className="w-[78%] shrink-0 snap-start sm:w-auto">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-[var(--gc-l2)]">
                {playing && clip.video ? (
                    <video
                        src={clip.video}
                        controls
                        autoPlay
                        playsInline
                        className="absolute inset-0 size-full bg-black object-contain"
                    />
                ) : playing && clip.player ? (
                    <iframe
                        src={clip.player}
                        title={clip.title}
                        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                        allowFullScreen
                        className="absolute inset-0 size-full"
                    />
                ) : (
                    <button
                        type="button"
                        aria-label={tr('Дивитися «{title}»', {
                            title: clip.title,
                        })}
                        onClick={() =>
                            clip.video || clip.player
                                ? setPlaying(true)
                                : window.open(clip.url, '_blank', 'noopener')
                        }
                        className="absolute inset-0 grid size-full place-items-center"
                    >
                        {showCover && (
                            <img
                                src={clip.thumbnail ?? ''}
                                alt=""
                                loading="lazy"
                                className="absolute inset-0 size-full object-cover"
                            />
                        )}
                        <span className="relative grid size-12 place-items-center rounded-full bg-black/60 text-[#fff]">
                            {clip.video || clip.player ? (
                                <Play className="ml-0.5 size-5 fill-current" />
                            ) : (
                                <ExternalLink className="size-5" />
                            )}
                        </span>
                        {clip.duration ? (
                            <span className="absolute right-2 bottom-2 rounded-lg bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-[#fff] tabular-nums">
                                {clock(clip.duration)}
                            </span>
                        ) : null}
                    </button>
                )}
            </div>
            <p className="mt-2 line-clamp-1 text-sm font-semibold text-white">
                {clip.title}
            </p>
            <p className="flex items-center gap-1.5 truncate text-xs text-white/55">
                {clip.visibility && clip.visibility !== 'all' && (
                    <span className="inline-flex items-center gap-1">
                        <Lock className="size-3" />
                        {clip.visibility === 'friends'
                            ? tr('Лише друзі')
                            : tr('Лише я')}
                    </span>
                )}
                <span className="truncate">
                    {clip.game?.name ?? clip.provider_label}
                </span>
                {saver && clip.thumbnail && !cover && !playing && (
                    <button
                        type="button"
                        onClick={() => setCover(true)}
                        className="shrink-0 text-sky-400 hover:underline"
                    >
                        {tr('Показати обкладинку')}
                    </button>
                )}
            </p>
        </li>
    );
}

/** Вибір і порядок: перетягування мишею або кнопки вгору й вниз (клавіатура, дотик). */
function ClipEditor({
    data,
    onClose,
    onSaved,
}: {
    data: Editor;
    onClose: () => void;
    onSaved: (clips: ShowcaseClip[]) => void;
}) {
    const [ids, setIds] = useState(data.pinned);
    const [dragged, setDragged] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [said, setSaid] = useState('');
    const byId = new Map(data.clips.map((c) => [c.id, c]));
    const pinned = ids.flatMap((id) => byId.get(id) ?? []);
    const rest = data.clips.filter((c) => !ids.includes(c.id));
    const full = ids.length >= data.max;

    const move = (from: number, to: number) => {
        if (to < 0 || to >= ids.length || from === to) return;
        const next = [...ids];
        const [id] = next.splice(from, 1);
        next.splice(to, 0, id);
        setIds(next);
        setSaid(
            tr('«{title}»: місце {n} з {all}', {
                title: byId.get(id)?.title ?? '',
                n: to + 1,
                all: next.length,
            }),
        );
    };
    const save = () => {
        setBusy(true);
        api<Editor>('PUT', '/profile/clips', { ids })
            .then((next) => {
                const saved = new Map(next.clips.map((c) => [c.id, c]));
                onSaved(next.pinned.flatMap((id) => saved.get(id) ?? []));
                toast.success(tr('Вітрину збережено.'));
                onClose();
            })
            .catch((e: unknown) =>
                toast.error(
                    e instanceof ApiError
                        ? e.message
                        : tr('Не вдалося зберегти. Спробуйте ще раз.'),
                ),
            )
            .finally(() => setBusy(false));
    };
    const iconBtn =
        'grid size-10 shrink-0 place-items-center rounded-xl text-white/65 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-30';

    return (
        <Modal
            open
            onClose={onClose}
            title={tr('Вітрина кліпів')}
            description={tr(
                'До {n} кліпів. Перетягніть або посуньте кнопками. Кліп побачать лише ті, кому він відкритий.',
                { n: data.max },
            )}
            footer={
                <>
                    <button
                        type="button"
                        className={btnGhost}
                        onClick={onClose}
                    >
                        {tr('Скасувати')}
                    </button>
                    <button
                        type="button"
                        className={btnPrimary}
                        disabled={busy}
                        onClick={save}
                    >
                        {tr('Зберегти')}
                    </button>
                </>
            }
        >
            <p className="sr-only" aria-live="polite">
                {said}
            </p>
            {pinned.length > 0 && (
                <ol className="space-y-1.5">
                    {pinned.map((clip, i) => (
                        <li
                            key={clip.id}
                            draggable
                            onDragStart={() => setDragged(i)}
                            onDragEnd={() => setDragged(null)}
                            onDragOver={(e) => {
                                e.preventDefault();
                                if (dragged !== null && dragged !== i) {
                                    move(dragged, i);
                                    setDragged(i);
                                }
                            }}
                            onDrop={(e) => e.preventDefault()}
                            className={cn(
                                'flex items-center gap-1 rounded-xl bg-white/[0.06] py-1 pr-1 pl-2',
                                dragged === i && 'opacity-50',
                            )}
                        >
                            <GripVertical
                                aria-hidden
                                className="hidden size-4 shrink-0 cursor-grab text-white/40 sm:block"
                            />
                            <span className="min-w-0 flex-1 truncate px-1 text-sm text-white">
                                {clip.title}
                            </span>
                            <button
                                type="button"
                                className={iconBtn}
                                disabled={i === 0}
                                onClick={() => move(i, i - 1)}
                                aria-label={tr('Вище: {title}', {
                                    title: clip.title,
                                })}
                            >
                                <ArrowUp className="size-4" />
                            </button>
                            <button
                                type="button"
                                className={iconBtn}
                                disabled={i === pinned.length - 1}
                                onClick={() => move(i, i + 1)}
                                aria-label={tr('Нижче: {title}', {
                                    title: clip.title,
                                })}
                            >
                                <ArrowDown className="size-4" />
                            </button>
                            <button
                                type="button"
                                className={iconBtn}
                                onClick={() =>
                                    setIds(ids.filter((id) => id !== clip.id))
                                }
                                aria-label={tr('Прибрати: {title}', {
                                    title: clip.title,
                                })}
                            >
                                <X className="size-4" />
                            </button>
                        </li>
                    ))}
                </ol>
            )}
            {rest.length > 0 ? (
                <div>
                    <h3 className="mb-1.5 text-sm font-semibold text-white">
                        {full
                            ? tr(
                                  'Вітрина повна. Приберіть кліп, щоб додати інший',
                              )
                            : tr('Ваші кліпи')}
                    </h3>
                    <ul className="space-y-1">
                        {rest.map((clip) => (
                            <li key={clip.id}>
                                <button
                                    type="button"
                                    disabled={full}
                                    onClick={() => setIds([...ids, clip.id])}
                                    className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-left text-sm text-white/80 transition hover:bg-white/[0.06] disabled:opacity-40"
                                >
                                    <Plus className="size-4 shrink-0 text-sky-400" />
                                    <span className="min-w-0 flex-1 truncate">
                                        {clip.title}
                                    </span>
                                    <span className="shrink-0 text-xs text-white/50">
                                        {clip.provider_label}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : (
                pinned.length === 0 && (
                    <p className="text-sm text-white/65">
                        {tr(
                            'У вас ще немає кліпів. Додайте перший у розділі «Моменти».',
                        )}
                    </p>
                )
            )}
        </Modal>
    );
}

/** Вітрина улюблених кліпів у профілі. Гостю порожня не показується, власник бачить запрошення. */
export function ClipShowcase({
    clips: initial,
    isSelf,
}: {
    clips: ShowcaseClip[];
    isSelf: boolean;
}) {
    const [clips, setClips] = useState(initial);
    const [editor, setEditor] = useState<Editor | null>(null);
    const [opening, setOpening] = useState(false);

    if (clips.length === 0 && !isSelf) return null;

    const open = () => {
        setOpening(true);
        api<Editor>('GET', '/profile/clips')
            .then(setEditor)
            .catch(() =>
                toast.error(tr('Щось пішло не так. Спробуйте ще раз.')),
            )
            .finally(() => setOpening(false));
    };

    return (
        <section
            aria-label={tr('Улюблені кліпи')}
            className="gc-solid mt-4 rounded-[20px] p-5"
        >
            <div className="flex items-center gap-2">
                <Clapperboard aria-hidden className="size-5 text-white/55" />
                <h2 className="min-w-0 flex-1 text-[15.5px] font-bold text-white">
                    {tr('Улюблені кліпи')}
                </h2>
                {isSelf && (
                    <button
                        type="button"
                        className={btnGhost}
                        disabled={opening}
                        onClick={open}
                    >
                        <Pencil className="size-4" />
                        {clips.length > 0 ? tr('Змінити') : tr('Вибрати')}
                    </button>
                )}
            </div>
            {clips.length > 0 ? (
                <ul className="mt-3 flex snap-x gap-3 overflow-x-auto sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
                    {clips.map((clip) => (
                        <Clip key={clip.id} clip={clip} />
                    ))}
                </ul>
            ) : (
                <p className="mt-2 text-sm text-white/60">
                    {tr(
                        'Закріпіть до 6 своїх кліпів, щоб їх бачили першими. Порожню вітрину видно лише вам.',
                    )}
                </p>
            )}
            {editor && (
                <ClipEditor
                    data={editor}
                    onClose={() => setEditor(null)}
                    onSaved={setClips}
                />
            )}
        </section>
    );
}
