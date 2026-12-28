import { formatText } from '@/components/gc/inline-format';
import { Link } from '@inertiajs/react';
import {
    CircleHelp,
    ArrowLeftRight,
    Crown,
    Film,
    Gamepad2,
    Headphones,
    MessageCircleQuestion,
    Mic,
    Pause,
    Play,
    Radio,
    Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { asViewer, useProfilePreview } from '@/lib/profile-preview';
import { PlayerPathCard } from '@/components/profile/player-path';
import type { PathRow } from '@/lib/player-path';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types/social';

type StatusItem = {
    kind: 'live' | 'playing' | 'watching' | 'listening';
    label: string;
    sub: string;
    url?: string | null;
    icon?: string | null;
    action?: { label: string; href: string } | null;
};

type PlayerCardData = {
    id: number;
    season: string;
    rarity: 'common' | 'rare' | 'epic' | 'legend';
    count: number;
    level: number;
    player: UserCard;
};

type TimelineYear = {
    year: number;
    events: {
        kind: string;
        label: string;
        at: string;
        hours?: number | null;
        url?: string | null;
    }[];
};

type SocialData = {
    status: { primary: StatusItem | null; items: StatusItem[] };
    founder: boolean;
    voice: { url: string; seconds: number } | null;
    showcase: string[];
    questions: {
        open: boolean;
        answered: { id: number; body: string; answer: string | null }[];
    } | null;
    path: PathRow[] | null;
    timeline: TimelineYear[] | null;
    cards: PlayerCardData[] | null;
    badge_url: string | null;
};

const cache = new Map<string, Promise<SocialData>>();

/** Дані групи 10 для сторінки людини — один запит на дві частини сторінки. */
function useProfileSocial(username: string) {
    const [data, setData] = useState<SocialData | null>(null);
    const preview = useProfilePreview();
    const url = asViewer(`/u/${username}/social`, preview);
    useEffect(() => {
        let alive = true;
        if (!cache.has(url)) {
            cache.set(
                url,
                api<SocialData>('GET', url).catch((error) => {
                    cache.delete(url);
                    throw error;
                }),
            );
        }
        cache
            .get(url)!
            .then((d) => alive && setData(d))
            .catch(() => undefined);

        return () => {
            alive = false;
            // Змінили приватність і дивимося знову — потрібне свіже.
            if (preview) cache.delete(url);
        };
    }, [url, preview]);

    return data;
}

const KIND_ICON = {
    live: Radio,
    playing: Gamepad2,
    watching: Film,
    listening: Headphones,
} as const;

/** Єдиний рядок статусу: головний — повністю, решта поруч дрібніше. «Граю» показує вже сам профіль. */
function StatusLine({
    items,
    skipPlaying = false,
}: {
    items: StatusItem[];
    skipPlaying?: boolean;
}) {
    const list = items.filter((i) => !(skipPlaying && i.kind === 'playing'));
    if (list.length === 0) return null;

    return (
        <>
            {list.map((item) => {
                const Icon = KIND_ICON[item.kind] ?? CircleHelp;

                return (
                    <span
                        key={item.kind}
                        className={cn(
                            'inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px]',
                            item.kind === 'live'
                                ? 'border-rose-400/30 bg-rose-500/15 text-rose-100'
                                : 'border-white/[0.07] bg-white/[0.04] text-white/80',
                        )}
                    >
                        <Icon className="size-3.5 shrink-0 text-white/50" />
                        <span className="shrink-0 text-white/40">
                            {tr(item.sub)}
                        </span>
                        {item.url ? (
                            <a
                                href={item.url}
                                className="truncate hover:text-white"
                                target={
                                    item.url.startsWith('http')
                                        ? '_blank'
                                        : undefined
                                }
                                rel="noreferrer"
                            >
                                {item.label}
                            </a>
                        ) : (
                            <span className="truncate">{item.label}</span>
                        )}
                        {item.action && (
                            <a
                                href={item.action.href}
                                className="ml-1 shrink-0 rounded-md bg-primary px-1.5 py-0.5 font-medium text-primary-foreground"
                            >
                                {tr(item.action.label)}
                            </a>
                        )}
                    </span>
                );
            })}
        </>
    );
}

function FounderBadge() {
    return (
        <span
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-(--gc-warning)/30 bg-(--gc-warning)/10 px-2.5 text-[11px] font-medium text-(--gc-warning)"
            title={tr('Один із перших 1000 людей GameCon')}
        >
            <Crown className="size-3.5" />
            {tr('Засновник')}
        </span>
    );
}

/** Голосовий статус: 10 секунд, одна кнопка «слухати». */
function VoiceStatusButton({
    voice,
}: {
    voice: { url: string; seconds: number };
}) {
    const audio = useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const toggle = () => {
        if (!audio.current) {
            audio.current = new Audio(voice.url);
            audio.current.onended = () => setPlaying(false);
        }
        if (playing) {
            audio.current.pause();
            setPlaying(false);
        } else {
            void audio.current.play();
            setPlaying(true);
        }
    };

    return (
        <button
            type="button"
            onClick={toggle}
            aria-pressed={playing}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--gc-accent)]/40 bg-primary/15 px-2.5 text-[11px] text-primary-foreground"
        >
            {playing ? (
                <Pause className="size-3.5" />
            ) : (
                <Play className="size-3.5" />
            )}
            <Mic className="size-3.5 text-white/60" />
            {tr('Голосовий статус')} · {voice.seconds}
            {tr('с')}
        </button>
    );
}

/** Шапка профілю: рядок статусу, засновник і голосовий статус. */
export function ProfileSocialStrip({ username }: { username: string }) {
    const data = useProfileSocial(username);
    if (!data) return null;

    return (
        <>
            <StatusLine items={data.status.items} skipPlaying />
            {data.founder && <FounderBadge />}
            {data.voice && <VoiceStatusButton voice={data.voice} />}
        </>
    );
}

const RARITY: Record<PlayerCardData['rarity'], string> = {
    common: 'from-slate-500/40 to-slate-800/60 ring-white/10',
    rare: 'from-sky-500/40 to-indigo-900/60 ring-sky-300/30',
    epic: 'from-fuchsia-500/40 to-violet-900/60 ring-fuchsia-300/40',
    legend: 'from-amber-400/50 to-orange-900/60 ring-amber-300/60',
};

const RARITY_LABEL: Record<PlayerCardData['rarity'], string> = {
    common: 'Звичайна',
    rare: 'Рідкісна',
    epic: tr('Епічна'),
    legend: tr('Легендарна'),
};

function PlayerCardTile({
    card,
    onClick,
    selected,
}: {
    card: PlayerCardData;
    onClick?: () => void;
    selected?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={!onClick}
            className={cn(
                'relative flex aspect-[3/4] w-full flex-col items-center justify-end overflow-hidden rounded-xl bg-gradient-to-b p-2 text-center ring-1 transition-transform',
                RARITY[card.rarity],
                onClick && 'hover:-translate-y-0.5',
                selected && 'outline-2 outline-[var(--gc-accent)]',
            )}
        >
            {card.player.avatar_url ? (
                <img
                    src={card.player.avatar_url}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover opacity-70"
                />
            ) : null}
            <span className="absolute top-1.5 left-1.5 rounded bg-black/50 px-1 text-[10px] font-bold text-white tabular-nums">
                {card.level}
            </span>
            {card.count > 1 && (
                <span className="absolute top-1.5 right-1.5 rounded bg-black/50 px-1 text-[10px] text-white tabular-nums">
                    ×{card.count}
                </span>
            )}
            <span className="relative w-full truncate rounded-md bg-black/55 px-1 py-0.5 text-[11px] font-medium text-white">
                {card.player.name}
            </span>
        </button>
    );
}

/** Бічна колонка профілю: картки, анонімні питання й хронологія — те, що людина поставила у вітрину. */
export function ProfileSocialBlocks({
    username,
    isSelf,
    part,
}: {
    username: string;
    isSelf: boolean;
    /** Заповнені блоки стоять угорі, порожні (їх бачить лише власник) — внизу. */
    part: 'filled' | 'empty';
}) {
    const data = useProfileSocial(username);
    const [ask, setAsk] = useState('');
    const [sending, setSending] = useState(false);
    const [albumOpen, setAlbumOpen] = useState(false);
    const [inboxOpen, setInboxOpen] = useState(false);
    const [yearsOpen, setYearsOpen] = useState(1);
    if (!data) return null;

    // Сім’ї й клани вже є в «Шляху гравця» — вдруге їх не переказуємо.
    const twice = data.path?.length ? ['clan', 'family'] : [];
    const timeline = (data.timeline ?? [])
        .map((year) => ({
            ...year,
            events: year.events.filter((e) => !twice.includes(e.kind)),
        }))
        .filter((year) => year.events.some((e) => e.kind !== 'joined'));

    const send = async () => {
        if (ask.trim().length < 3 || sending) return;
        setSending(true);
        try {
            await api('POST', `/u/${username}/questions`, { body: ask });
            setAsk('');
            toast.success(tr('Питання надіслано анонімно.'));
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setSending(false);
        }
    };

    const questions = data.questions;
    const filled = part === 'filled';
    const showQuestions =
        questions &&
        (questions.open || questions.answered.length > 0
            ? filled
            : isSelf && !filled);

    return (
        <>
            {data.cards !== null &&
            (data.cards.length > 0 ? filled : isSelf && !filled) ? (
                <section className="gc-solid rounded-2xl p-4 ring-1 ring-white/[0.05]">
                    <header className="mb-3 flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-white">
                            {tr('Картки гравців')}
                        </h2>
                        {isSelf && (
                            <button
                                type="button"
                                onClick={() => setAlbumOpen(true)}
                                className="text-xs text-[var(--gc-accent)]"
                            >
                                {tr('Альбом')}
                            </button>
                        )}
                    </header>
                    {data.cards.length > 0 ? (
                        <div className="grid grid-cols-3 gap-2">
                            {data.cards.map((card) => (
                                <PlayerCardTile key={card.id} card={card} />
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs text-white/50">
                            {tr(
                                'Картки друзів і топ-гравців випадають за активність: записи й коментарі.',
                            )}
                        </p>
                    )}
                </section>
            ) : null}

            {showQuestions && (
                <section
                    id="questions"
                    className="gc-solid rounded-2xl p-4 ring-1 ring-white/[0.05]"
                >
                    <header className="mb-3 flex items-center justify-between">
                        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                            <MessageCircleQuestion className="size-4 text-white/50" />
                            {tr('Анонімні питання')}
                        </h2>
                        {isSelf && (
                            <button
                                type="button"
                                onClick={() => setInboxOpen(true)}
                                className="text-xs text-[var(--gc-accent)]"
                            >
                                {tr('Відповісти')}
                            </button>
                        )}
                    </header>
                    {!isSelf && questions.open && (
                        <form
                            className="mb-3 flex gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void send();
                            }}
                        >
                            <input
                                value={ask}
                                onChange={(e) => setAsk(e.target.value)}
                                maxLength={300}
                                placeholder={tr('Спитай анонімно…')}
                                aria-label={tr('Анонімне питання')}
                                className="h-9 min-w-0 flex-1 rounded-lg bg-white/[0.05] px-3 text-sm text-white placeholder:text-white/35"
                            />
                            <button
                                type="submit"
                                disabled={sending || ask.trim().length < 3}
                                className="h-9 shrink-0 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-40"
                            >
                                {tr('Спитати')}
                            </button>
                        </form>
                    )}
                    {questions.answered.length === 0 ? (
                        <p className="text-xs text-white/50">
                            {isSelf && !questions.open
                                ? tr(
                                      'Увімкни питання в налаштуваннях «Моя сторінка».',
                                  )
                                : tr('Ще немає відповідей.')}
                        </p>
                    ) : (
                        <ul className="space-y-2.5">
                            {questions.answered.slice(0, 4).map((q) => (
                                <li key={q.id} className="text-sm">
                                    <p className="text-white/50">
                                        {formatText(q.body)}
                                    </p>
                                    <p className="mt-0.5 text-white">
                                        {formatText(q.answer)}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}

            {data.path && data.path.length > 0 && (
                <PlayerPathCard rows={data.path} />
            )}

            {timeline.length > 0 && (
                <section className="gc-solid rounded-2xl p-4 ring-1 ring-white/[0.05]">
                    <h2 className="mb-3 text-sm font-semibold text-white">
                        {tr('Хронологія')}
                    </h2>
                    <ol className="space-y-4">
                        {timeline.slice(0, yearsOpen).map((year) => (
                            <li key={year.year}>
                                <p className="font-display text-lg font-bold text-white/80 tabular-nums">
                                    {year.year}
                                </p>
                                <ul className="mt-1.5 space-y-1.5 border-l border-white/10 pl-3">
                                    {year.events.slice(0, 8).map((e, i) => (
                                        <li
                                            key={`${e.kind}-${i}`}
                                            className="text-[13px] text-white/75"
                                        >
                                            {e.url ? (
                                                <Link
                                                    href={e.url}
                                                    className="hover:text-white"
                                                >
                                                    {e.label}
                                                </Link>
                                            ) : (
                                                e.label
                                            )}
                                            {e.hours ? (
                                                <span className="ml-1 text-white/40 tabular-nums">
                                                    · {e.hours} {tr('год')}
                                                </span>
                                            ) : null}
                                        </li>
                                    ))}
                                </ul>
                            </li>
                        ))}
                    </ol>
                    {timeline.length > yearsOpen && (
                        <button
                            type="button"
                            onClick={() => setYearsOpen((n) => n + 2)}
                            className="mt-3 text-xs text-[var(--gc-accent)]"
                        >
                            {tr('Раніше')}
                        </button>
                    )}
                </section>
            )}

            {isSelf && (
                <>
                    <PlayerCardsAlbum
                        open={albumOpen}
                        onClose={() => setAlbumOpen(false)}
                    />
                    <QuestionsInbox
                        open={inboxOpen}
                        onClose={() => setInboxOpen(false)}
                    />
                </>
            )}
        </>
    );
}

type Album = {
    season: string;
    quota: {
        earned: number;
        taken: number;
        available: number;
        next_in: number;
    };
    seasons: { season: string; cards: PlayerCardData[] }[];
    total: number;
    trades: {
        id: number;
        from: UserCard;
        give: PlayerCardData;
        want: PlayerCardData;
    }[];
};

/** Альбом карток: нова картка за активність, сезони й обміни. */
function PlayerCardsAlbum({
    open,
    onClose,
}: {
    open: boolean;
    onClose: () => void;
}) {
    const [album, setAlbum] = useState<Album | null>(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (open) {
            api<Album>('GET', '/player-cards').then(setAlbum, () => undefined);
        }
    }, [open]);

    const pull = async () => {
        setBusy(true);
        try {
            const result = await api<{ card: PlayerCardData }>(
                'POST',
                '/player-cards/pull',
            );
            toast.success(
                `${tr(RARITY_LABEL[result.card.rarity])}: ${result.card.player.name}`,
            );
            setAlbum(await api<Album>('GET', '/player-cards'));
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setBusy(false);
        }
    };
    const settle = async (id: number, accept: boolean) => {
        setAlbum(
            await api<Album>('POST', `/player-cards/trades/${id}`, { accept }),
        );
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto sm:max-w-xl">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold text-white">
                        {tr('Альбом карток гравців')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/50">
                        {tr(
                            'Нова картка — за кожні 2 записи чи коментарі, до 3 на день. Купити не можна.',
                        )}
                    </DialogDescription>
                </div>
                {album && (
                    <>
                        <button
                            type="button"
                            onClick={() => void pull()}
                            disabled={busy || album.quota.available < 1}
                            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-medium text-primary-foreground disabled:opacity-40"
                        >
                            <Sparkles className="size-4" />
                            {album.quota.available > 0
                                ? tr('Відкрити картку') +
                                  ` (${album.quota.available})`
                                : album.quota.next_in > 0
                                  ? tr('Ще дій до картки') +
                                    `: ${album.quota.next_in}`
                                  : tr('На сьогодні все — до завтра')}
                        </button>
                        {album.trades.length > 0 && (
                            <div className="space-y-2">
                                <h3 className="text-sm font-semibold text-white">
                                    {tr('Пропозиції обміну')}
                                </h3>
                                {album.trades.map((t) => (
                                    <div
                                        key={t.id}
                                        className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-2"
                                    >
                                        <div className="w-16">
                                            <PlayerCardTile card={t.give} />
                                        </div>
                                        <ArrowLeftRight className="size-4 text-white/40" />
                                        <div className="w-16">
                                            <PlayerCardTile card={t.want} />
                                        </div>
                                        <p className="min-w-0 flex-1 text-xs text-white/60">
                                            {t.from.name}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void settle(t.id, true)
                                            }
                                            className="rounded-lg bg-primary px-2.5 py-1.5 text-xs text-primary-foreground"
                                        >
                                            {tr('Обміняти')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void settle(t.id, false)
                                            }
                                            className="rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-xs text-white/70"
                                        >
                                            {tr('Ні')}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                        {album.seasons.map((s) => (
                            <div key={s.season}>
                                <h3 className="mb-2 text-sm font-semibold text-white/80">
                                    {tr('Сезон')} {s.season}
                                </h3>
                                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                                    {s.cards.map((card) => (
                                        <PlayerCardTile
                                            key={card.id}
                                            card={card}
                                        />
                                    ))}
                                </div>
                            </div>
                        ))}
                        {album.total === 0 && (
                            <p className="text-sm text-white/50">
                                {tr('Альбом поки порожній.')}
                            </p>
                        )}
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** Вхідні анонімні питання: відповісти (піде карткою в стрічку) чи відхилити. */
function QuestionsInbox({
    open,
    onClose,
}: {
    open: boolean;
    onClose: () => void;
}) {
    const [list, setList] = useState<{ id: number; body: string }[]>([]);
    const [answers, setAnswers] = useState<Record<number, string>>({});
    const on = usePlugin('profile_questions');
    useEffect(() => {
        if (open && on) {
            api<{ questions: { id: number; body: string }[] }>(
                'GET',
                '/profile/questions',
            ).then(
                (r) => setList(r.questions),
                () => undefined,
            );
        }
    }, [open, on]);

    const answer = async (id: number) => {
        try {
            await api('POST', `/profile/questions/${id}/answer`, {
                answer: answers[id] ?? '',
            });
            setList((l) => l.filter((q) => q.id !== id));
            toast.success(tr('Відповідь у стрічці'));
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        }
    };
    const reject = async (id: number) => {
        await api('POST', `/profile/questions/${id}/reject`);
        setList((l) => l.filter((q) => q.id !== id));
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto sm:max-w-md">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold text-white">
                        {tr('Анонімні питання')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/50">
                        {tr(
                            'Хто питав, не бачить ніхто. Відповідь з’явиться карткою у вашій стрічці.',
                        )}
                    </DialogDescription>
                </div>
                {list.length === 0 ? (
                    <p className="text-sm text-white/50">
                        {tr('Нових питань немає.')}
                    </p>
                ) : (
                    list.map((q) => (
                        <div
                            key={q.id}
                            className="space-y-2 rounded-xl bg-white/[0.04] p-3"
                        >
                            <p className="text-sm text-white">
                                {formatText(q.body)}
                            </p>
                            <textarea
                                value={answers[q.id] ?? ''}
                                onChange={(e) =>
                                    setAnswers((a) => ({
                                        ...a,
                                        [q.id]: e.target.value,
                                    }))
                                }
                                rows={2}
                                maxLength={1000}
                                aria-label={tr('Відповідь')}
                                placeholder={tr('Відповідь…')}
                                className="w-full rounded-lg bg-white/[0.05] px-3 py-2 text-sm text-white placeholder:text-white/35"
                            />
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => void reject(q.id)}
                                    className="rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs text-white/70"
                                >
                                    {tr('Відхилити')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void answer(q.id)}
                                    disabled={!(answers[q.id] ?? '').trim()}
                                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-40"
                                >
                                    {tr('Відповісти')}
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </DialogContent>
        </Dialog>
    );
}
