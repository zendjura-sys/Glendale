import { useEffect, useRef, useState } from 'react';
import { BookMarked, Copy, Crown, Film, Headphones, Layers, Mic, Pause, Play, Radio, Sparkles, Square, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';

/**
 * Група 10 «Профіль і соціальне» у ПК-програмі — ті самі шляхи мосту, що на сайті й у застосунку:
 * рядок статусу, голосовий статус, картки гравців, анонімні питання, вітрина, значок, спільні добірки.
 */

export type StatusItem = { kind: 'live' | 'playing' | 'watching' | 'listening'; sub: string; label: string; action?: { label: string; href: string } | null };
export type PlayerCard = { id: number; rarity: 'common' | 'rare' | 'epic' | 'legend'; level: number; count?: number; season?: string; player: { name: string; username?: string; avatar_url?: string | null } };
type Social = {
    status: { primary: StatusItem | null; items: StatusItem[] };
    founder: boolean;
    voice: { url: string; seconds: number } | null;
    cards: PlayerCard[] | null;
    questions: { open: boolean; answered: { id: number; body: string; answer: string }[] } | null;
};

const KIND_ICON = { live: Radio, playing: Sparkles, watching: Film, listening: Headphones } as const;

export const RARITY: Record<PlayerCard['rarity'], { label: string; ring: string }> = {
    common: { label: 'Звичайна', ring: 'from-slate-500/60 to-slate-800' },
    rare: { label: 'Рідкісна', ring: 'from-sky-500/70 to-indigo-900' },
    epic: { label: 'Епічна', ring: 'from-fuchsia-500/70 to-violet-900' },
    legend: { label: 'Легендарна', ring: 'from-amber-400/80 to-orange-900' },
};

export function StatusChip({ item, onOpen }: { item: StatusItem; onOpen?: (href: string) => void }) {
    const Icon = KIND_ICON[item.kind] ?? Sparkles;
    return (
        <span className={`inline-flex max-w-full items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs ring-1 ${item.kind === 'live' ? 'bg-rose-500/15 ring-rose-400/30' : 'bg-white/[0.05] ring-white/10'}`}>
            <Icon size={13} className="shrink-0 text-white/55" />
            <span className="shrink-0 text-white/45">{item.sub}</span>
            <span className="truncate text-white/90">{item.label}</span>
            {item.action && onOpen && (
                <button type="button" onClick={() => onOpen(item.action!.href)} className="no-drag ml-1 shrink-0 rounded-md bg-indigo-500/80 px-1.5 py-0.5 text-[11px] font-semibold hover:bg-indigo-500">
                    {item.action.label}
                </button>
            )}
        </span>
    );
}

export function VoiceChip({ url, seconds }: { url: string; seconds: number }) {
    const ref = useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const toggle = (): void => {
        if (!ref.current) {
            ref.current = new Audio(url);
            ref.current.onended = () => setPlaying(false);
        }
        if (playing) {
            ref.current.pause();
            setPlaying(false);
        } else {
            ref.current.currentTime = 0;
            void ref.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
        }
    };
    useEffect(() => () => ref.current?.pause(), []);
    return (
        <button type="button" onClick={toggle} aria-label="Голосовий статус" className="no-drag inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/15 px-2.5 py-1 text-xs ring-1 ring-indigo-400/30 hover:bg-indigo-500/25">
            {playing ? <Pause size={13} /> : <Play size={13} />}
            <Mic size={13} className="text-white/55" />
            Голосовий статус · {seconds} с
        </button>
    );
}

export function CardTile({ card }: { card: PlayerCard }) {
    const r = RARITY[card.rarity] ?? RARITY.common;
    return (
        <div title={`${r.label} · ${card.player.name}`} className={`relative aspect-[3/4] overflow-hidden rounded-xl bg-gradient-to-b ${r.ring} ring-1 ring-white/10`}>
            {card.player.avatar_url && <img src={card.player.avatar_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" />}
            <span className="absolute top-1 left-1 rounded bg-black/50 px-1 text-[10px] font-bold">{card.level}</span>
            {(card.count ?? 1) > 1 && <span className="absolute top-1 right-1 rounded bg-black/50 px-1 text-[10px] font-bold">×{card.count}</span>}
            <span className="absolute inset-x-1 bottom-1 truncate rounded bg-black/55 px-1 py-0.5 text-center text-[10px] font-semibold">{card.player.name}</span>
        </div>
    );
}

/** Рядок статусу, голос, картки й питання на «Моя сторінка». */
export function ProfileSocialSummary({ username, onOpen }: { username: string; onOpen: (href: string) => void }) {
    const [data, setData] = useState<Social | null>(null);
    const [inbox, setInbox] = useState<{ id: number; body: string }[]>([]);
    const [answers, setAnswers] = useState<Record<number, string>>({});
    const [quota, setQuota] = useState<number>(0);
    useEffect(() => {
        api<Social>('GET', `/api/v1/site/u/${username}/social`)
            .then(setData)
            .catch(() => setData(null));
        api<{ questions: { id: number; body: string }[] }>('GET', '/api/v1/site/profile/questions')
            .then((r) => setInbox(r.questions))
            .catch(() => setInbox([]));
        api<{ quota: { available: number } }>('GET', '/api/v1/site/player-cards')
            .then((r) => setQuota(r.quota.available))
            .catch(() => setQuota(0));
    }, [username]);
    if (!data) return null;
    const pull = async (): Promise<void> => {
        try {
            const r = await api<{ card: PlayerCard }>('POST', '/api/v1/site/player-cards/pull', {});
            setQuota((q) => Math.max(0, q - 1));
            setData((d) => (d ? { ...d, cards: [r.card, ...(d.cards ?? [])].slice(0, 6) } : d));
        } catch {
            setQuota(0);
        }
    };
    const answer = async (id: number): Promise<void> => {
        await api('POST', `/api/v1/site/profile/questions/${id}/answer`, { answer: answers[id] ?? '' }).catch(() => null);
        setInbox((l) => l.filter((q) => q.id !== id));
    };
    return (
        <div className="mb-3 space-y-3 px-1">
            {(data.status.items.length > 0 || data.founder || data.voice) && (
                <div className="flex flex-wrap gap-1.5">
                    {data.status.items.map((i) => (
                        <StatusChip key={i.kind} item={i} onOpen={onOpen} />
                    ))}
                    {data.founder && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400/15 px-2.5 py-1 text-xs text-amber-200 ring-1 ring-amber-300/30">
                            <Crown size={13} /> Засновник
                        </span>
                    )}
                    {data.voice && <VoiceChip url={data.voice.url} seconds={data.voice.seconds} />}
                </div>
            )}
            {data.cards && (
                <div>
                    <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-white/60">
                        <Layers size={13} /> <span className="flex-1">Картки гравців</span>
                        {quota > 0 && (
                            <button type="button" onClick={() => void pull()} className="no-drag rounded-md bg-indigo-500/80 px-2 py-0.5 text-[11px] font-semibold text-white">
                                Відкрити картку ({quota})
                            </button>
                        )}
                    </div>
                    {data.cards.length === 0 ? (
                        <p className="text-xs text-white/40">Картки друзів і топ-гравців випадають за активність: записи й коментарі.</p>
                    ) : (
                        <div className="grid grid-cols-6 gap-1.5">
                            {data.cards.slice(0, 6).map((c) => (
                                <CardTile key={c.id} card={c} />
                            ))}
                        </div>
                    )}
                </div>
            )}
            {inbox.length > 0 && (
                <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-white/60">Анонімні питання · {inbox.length}</div>
                    {inbox.slice(0, 3).map((q) => (
                        <div key={q.id} className="rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/5">
                            <p className="mb-1.5 text-[13px]">{q.body}</p>
                            <div className="flex gap-1.5">
                                <input
                                    value={answers[q.id] ?? ''}
                                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                                    placeholder="Відповідь піде карткою у стрічку"
                                    aria-label="Відповідь"
                                    className="no-drag min-w-0 flex-1 rounded-lg bg-white/5 px-2 py-1 text-xs ring-1 ring-white/10 outline-none"
                                />
                                <button type="button" onClick={() => void answer(q.id)} className="no-drag rounded-lg bg-indigo-500/80 px-2 text-xs font-semibold">
                                    Відповісти
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

type SettingsData = {
    voice: { url: string; seconds: number } | null;
    maxVoice: number;
    showWatching: boolean;
    showListening: boolean;
    questionsOpen: boolean;
    showcase: { blocks: string[]; privacy: Record<string, string>; available: string[]; min: number; max: number } | null;
    badge: { image: string; url: string; level: number; season: number | null; founder: boolean } | null;
    styles: string[];
};

const BLOCKS: Record<string, string> = {
    status: 'Рядок статусу',
    voice: 'Голосовий статус',
    cards: 'Картки гравців',
    timeline: 'Хронологія',
    questions: 'Анонімні питання',
    setup: 'Мій сетап',
    ids: 'Ігрові ID',
    collections: 'Спільні добірки',
};
const WHO: Record<string, string> = { everyone: 'Усі', friends: 'Друзі', close: 'Близькі' };

/** Налаштування «Статус і вітрина» — той самий набір, що на сайті й у застосунку. */
export function SocialSettings() {
    const [data, setData] = useState<SettingsData | null>(null);
    const [recording, setRecording] = useState(false);
    const [saved, setSaved] = useState('');
    const rec = useRef<MediaRecorder | null>(null);
    useEffect(() => {
        api<SettingsData>('GET', '/api/v1/site/settings/social')
            .then(setData)
            .catch(() => setData(null));
    }, []);
    if (!data) return null;

    const pref = (key: 'show_watching' | 'show_listening' | 'questions_open', field: 'showWatching' | 'showListening' | 'questionsOpen', value: boolean): void => {
        setData({ ...data, [field]: value });
        api('PATCH', '/api/v1/site/settings/social', { [key]: value }).catch(() => setData((d) => (d ? { ...d, [field]: !value } : d)));
    };

    const record = async (): Promise<void> => {
        if (recording) return rec.current?.stop();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
        if (!stream) return;
        const chunks: Blob[] = [];
        const started = Date.now();
        const r = new MediaRecorder(stream);
        rec.current = r;
        r.ondataavailable = (e) => chunks.push(e.data);
        r.onstop = async () => {
            stream.getTracks().forEach((t) => t.stop());
            setRecording(false);
            const seconds = Math.max(1, Math.min(10, Math.round((Date.now() - started) / 1000)));
            const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
            const voice = await api<{ url: string; seconds: number }>('POST', '/api/v1/site/profile/voice-status', {
                fields: { seconds },
                files: [{ field: 'audio', data: new Uint8Array(await blob.arrayBuffer()), type: blob.type, name: 'voice.webm' }],
            }).catch(() => null);
            if (voice) setData((d) => (d ? { ...d, voice } : d));
        };
        r.start();
        setRecording(true);
        window.setTimeout(() => r.state === 'recording' && r.stop(), (data.maxVoice || 10) * 1000);
    };

    const showcase = data.showcase;
    const setBlocks = (blocks: string[], privacy = showcase!.privacy): void => setData({ ...data, showcase: { ...showcase!, blocks, privacy } });
    const saveShowcase = (): void => {
        api('PUT', '/api/v1/site/profile/showcase', { blocks: showcase!.blocks, privacy: showcase!.privacy })
            .then(() => setSaved('Вітрину збережено'))
            .catch((e: Error) => setSaved(e.message));
    };
    const copy = (text: string): void => void navigator.clipboard.writeText(text).then(() => setSaved('Скопійовано'));

    const toggles = [
        ['show_watching', 'showWatching', 'Показувати «дивлюся» (у друзів — «Дивитися разом»)', data.showWatching],
        ['show_listening', 'showListening', 'Показувати «слухаю» (GameCon і Spotify)', data.showListening],
        ['questions_open', 'questionsOpen', 'Приймати анонімні питання (спершу перевіряє ШІ)', data.questionsOpen],
    ] as const;

    return (
        <div className="space-y-3">
            <div className="flex items-center gap-2.5 rounded-xl px-3 py-2 ring-1 ring-white/5">
                <Mic size={15} className="text-white/60" />
                <span className="min-w-0 flex-1 text-sm">
                    Голосовий статус
                    <span className="block text-xs text-white/40">{data.voice ? `${data.voice.seconds} с · замість тексту у профілі` : 'До 10 секунд голосом.'}</span>
                </span>
                {data.voice && !recording && <VoiceChip url={data.voice.url} seconds={data.voice.seconds} />}
                {data.voice && !recording && (
                    <button
                        type="button"
                        aria-label="Видалити"
                        onClick={() => void api('DELETE', '/api/v1/site/profile/voice-status').then(() => setData({ ...data, voice: null }))}
                        className="grid h-7 w-7 place-items-center rounded-lg text-white/50 hover:bg-white/10"
                    >
                        <Trash2 size={14} />
                    </button>
                )}
                <button type="button" onClick={() => void record()} className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${recording ? 'bg-rose-500/80' : 'bg-indigo-500/80'}`}>
                    {recording ? <Square size={12} /> : <Mic size={12} />}
                    {recording ? 'Стоп' : data.voice ? 'Перезаписати' : 'Записати'}
                </button>
            </div>
            <div className="space-y-1">
                {toggles.map(([key, field, label, value]) => (
                    <label key={key} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-1.5 hover:bg-white/5">
                        <input type="checkbox" checked={value} onChange={(e) => pref(key, field, e.target.checked)} className="accent-[#6b8afd]" />
                        <span className="text-sm">{label}</span>
                    </label>
                ))}
            </div>
            {showcase && (
                <div>
                    <p className="mb-1.5 px-3 text-xs text-white/40">
                        Вітрина: від {showcase.min} до {showcase.max} блоків, для кожного — хто бачить.
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                        {showcase.available.map((key) => {
                            const on = showcase.blocks.includes(key);
                            return (
                                <div key={key} className="flex items-center gap-2 rounded-xl px-3 py-1.5 ring-1 ring-white/5">
                                    <input
                                        type="checkbox"
                                        aria-label={BLOCKS[key] ?? key}
                                        checked={on}
                                        disabled={!on && showcase.blocks.length >= showcase.max}
                                        onChange={() => setBlocks(on ? showcase.blocks.filter((b) => b !== key) : [...showcase.blocks, key])}
                                        className="accent-[#6b8afd]"
                                    />
                                    <span className="min-w-0 flex-1 truncate text-sm">{BLOCKS[key] ?? key}</span>
                                    {on && (
                                        <select
                                            aria-label="Хто бачить"
                                            value={showcase.privacy[key] ?? 'everyone'}
                                            onChange={(e) => setBlocks(showcase.blocks, { ...showcase.privacy, [key]: e.target.value })}
                                            className="rounded-md bg-white/5 px-1 py-0.5 text-xs ring-1 ring-white/10"
                                        >
                                            {Object.entries(WHO).map(([v, l]) => (
                                                <option key={v} value={v}>
                                                    {l}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    <button
                        type="button"
                        disabled={showcase.blocks.length < showcase.min}
                        onClick={saveShowcase}
                        className="mt-2 rounded-lg bg-indigo-500/80 px-3 py-1 text-xs font-semibold disabled:opacity-40"
                    >
                        Зберегти вітрину
                    </button>
                </div>
            )}
            {data.badge && (
                <div className="rounded-xl px-3 py-2 ring-1 ring-white/5">
                    <div className="mb-1 text-sm">Значок для Discord і Steam</div>
                    <p className="mb-2 text-xs text-white/40">
                        Рівень {data.badge.level}
                        {data.badge.season ? ` · сезон ${data.badge.season}` : ''}
                        {data.badge.founder ? ' · засновник' : ''}. Посилання оновлюється саме.
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => copy(data.badge!.image)} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs ring-1 ring-white/15 hover:bg-white/5">
                            <Copy size={12} /> Посилання на значок
                        </button>
                        <button type="button" onClick={() => copy(`[![GameCon](${data.badge!.image})](${data.badge!.url})`)} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs ring-1 ring-white/15 hover:bg-white/5">
                            <Copy size={12} /> Для Steam (Markdown)
                        </button>
                    </div>
                </div>
            )}
            {saved && <p className="px-3 text-xs text-white/50">{saved}</p>}
        </div>
    );
}

type Collection = { id: number; title: string; items: { id: number; kind: string; title: string; url: string | null; topic: string | null }[] };

/** Спільні добірки паті, клану чи сім’ї — компактний список (лише учасникам). */
export function SharedCollectionsMini({ scope, id, onOpen }: { scope: 'party' | 'clan' | 'family'; id: number; onOpen: (href: string) => void }) {
    const [list, setList] = useState<Collection[] | null>(null);
    useEffect(() => {
        api<{ collections: Collection[] }>('GET', `/api/v1/site/shared-collections/${scope}/${id}`)
            .then((r) => setList(r.collections))
            .catch(() => setList(null));
    }, [scope, id]);
    if (!list || list.length === 0) return null;
    return (
        <div className="rounded-xl bg-white/[0.04] px-3 py-2.5 ring-1 ring-white/5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-white/60">
                <BookMarked size={13} /> Спільні добірки
            </div>
            {list.slice(0, 3).map((c) => (
                <div key={c.id} className="mb-1">
                    <div className="text-sm">{c.title}</div>
                    {c.items.slice(0, 3).map((i) => (
                        <button key={i.id} type="button" onClick={() => i.url && onOpen(i.url)} className="no-drag block w-full truncate text-left text-xs text-white/55 hover:text-white">
                            {i.topic ? `${i.topic} · ` : ''}
                            {i.title}
                        </button>
                    ))}
                </div>
            ))}
        </div>
    );
}
