import { useHotkeyLabel } from '@/components/Hotkeys';
import { BellOff, Camera, Clapperboard, Gamepad2, Gauge, Play, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Cover, Input, Loading, PageHeader, Select, useAction, useSite, useToast, when } from '@/components/kit';
import { Avatar } from '@/components/ui';
import type { User } from '@/lib/api';
import { useSettings } from '@/lib/layout';
import { useNav } from '@/lib/nav';
import { ChatOverlayCard } from './ChatOverlayCard';
import type { GameProfile, HudMetric, LibraryItem } from '../../../../preload';

type ServerGame = {
    id: number;
    launcher: string;
    key: string;
    title: string;
    game: { name: string; slug: string; cover: string | null } | null;
    friends_now: User[];
    friends_own: number;
};
type Page = {
    library: { games: ServerGame[]; launchers: Record<string, string>; playing_now: number } | null;
    focus: { state: { since: string; game: string | null } | null; settings: { focus_auto: boolean; focus_phone: boolean; focus_close_calls: boolean }; close_friends: number } | null;
    fps: { title: string; gpu: string | null; avg_fps: number; low_fps: number | null; minutes: number; day: string }[];
    replay: boolean;
    hud: boolean;
    chat_overlay?: boolean;
    report_shots?: boolean;
};

const LAUNCHERS: Record<string, string> = { steam: 'Steam', epic: 'Epic Games', battlenet: 'Battle.net', riot: 'Riot' };
const METRICS: [HudMetric, string][] = [
    ['fps', 'FPS'],
    ['ping', 'Пінг'],
    ['cpu', 'Процесор'],
    ['gpu', 'Відеокарта'],
    ['ram', 'Пам’ять'],
];
const CORNERS: [GameProfile['corner'], string][] = [
    ['tl', 'Угорі ліворуч'],
    ['tr', 'Угорі праворуч'],
    ['bl', 'Унизу ліворуч'],
    ['br', 'Унизу праворуч'],
];
const DEFAULT: GameProfile = { hud: false, corner: 'tr', opacity: 0.85, metrics: ['fps', 'ping', 'cpu', 'gpu'], replay: false, focus: true };

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
    return (
        <label className="flex cursor-pointer items-start gap-3 py-1.5">
            <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-1 accent-gc-accent" />
            <span>
                <span className="block text-sm">{label}</span>
                {hint && <span className="block text-xs text-white/65">{hint}</span>}
            </span>
        </label>
    );
}

/** «Мої ігри»: усі ігри з лаунчерів в одному списку, запуск звідси, хто з друзів зараз у грі; повтор, показники, профілі, «Не турбувати». */
export function PcPage() {
    const page = useSite<Page>('/pc');
    const replayKey = useHotkeyLabel('replay');
    const hudKey = useHotkeyLabel('hud');
    const nav = useNav();
    const toast = useToast();
    const { run } = useAction();
    const [settings, update] = useSettings();
    const [local, setLocal] = useState<LibraryItem[] | null>(null);
    const [q, setQ] = useState('');
    const [launcher, setLauncher] = useState('');
    const [profileKey, setProfileKey] = useState('*');

    const scan = async (): Promise<void> => {
        setLocal(await window.gamecon.games.scan());
        // Сервер отримав свіжий список — підтягнути друзів у грі.
        setTimeout(() => void page.reload(), 1500);
    };
    useEffect(() => {
        void window.gamecon.games.scan().then(setLocal);
    }, []);

    // Локальний список (з диска) + дані сервера (каталог, друзі) за лаунчером і ключем.
    const games = useMemo(() => {
        const server = new Map((page.data?.library?.games ?? []).map((g) => [`${g.launcher}:${g.key}`, g]));
        const base = (local ?? []).map((g) => ({ ...g, server: server.get(`${g.launcher}:${g.key}`) ?? null }));
        // Немає локальних (не Windows / ще сканує) — показуємо те, що знає сервер.
        const list = base.length ? base : (page.data?.library?.games ?? []).map((g) => ({ launcher: g.launcher as LibraryItem['launcher'], key: g.key, title: g.title, server: g }));
        const needle = q.trim().toLowerCase();
        return list
            .filter((g) => (!launcher || g.launcher === launcher) && (!needle || g.title.toLowerCase().includes(needle)))
            .sort((a, b) => (b.server?.friends_now.length ?? 0) - (a.server?.friends_now.length ?? 0) || a.title.localeCompare(b.title));
    }, [local, page.data, q, launcher]);

    if (!page.data) return <Loading id="pc.PcPage" like="headerForm" error={page.error} />;
    const { focus, fps } = page.data;
    const profiles = settings?.profiles ?? {};
    const profile: GameProfile = { ...DEFAULT, ...(profiles['*'] ?? {}), ...(profileKey !== '*' ? (profiles[profileKey] ?? {}) : {}) };
    const setProfile = (patch: Partial<GameProfile>): void => update({ profiles: { ...profiles, [profileKey]: { ...(profiles[profileKey] ?? {}), ...patch } } });

    return (
        <div className="space-y-4 p-6">
            <PageHeader
                title="Мої ігри"
                subtitle="Steam, Epic, Battle.net і Riot — одним списком. Запуск звідси, друзі в грі, повтор 30 секунд і показники в куті гри."
                actions={
                    <div className="flex gap-2">
                        {page.data.report_shots && (
                            <Button small onClick={() => nav.go('/pc/report')}>
                                <Camera size={14} /> Чернетка звіту
                            </Button>
                        )}
                        <Button small onClick={() => void scan()}>
                            <RefreshCw size={14} /> Оновити список
                        </Button>
                    </div>
                }
            />
            <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
                <Card
                    title={`Ігри${games.length ? ` · ${games.length}` : ''}`}
                    actions={
                        <div className="flex gap-2">
                            <div className="relative">
                                <Search size={14} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-white/65" />
                                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук" className="!h-8 !w-44 !py-1 !pl-8" />
                            </div>
                            <Select value={launcher} onChange={(e) => setLauncher(e.target.value)} className="!h-8 !w-36 !py-1">
                                <option value="">Усі лаунчери</option>
                                {Object.entries(LAUNCHERS).map(([k, v]) => (
                                    <option key={k} value={k}>
                                        {v}
                                    </option>
                                ))}
                            </Select>
                        </div>
                    }
                >
                    {local === null && !page.data.library?.games.length ? (
                        <Loading id="pc.PcPage.actions" like="actions" />
                    ) : games.length === 0 ? (
                        <p className="py-8 text-center text-sm text-white/65">Ігор не знайшли. Встановіть гру в Steam, Epic, Battle.net чи Riot — і натисніть «Оновити список».</p>
                    ) : (
                        <ul className="divide-y divide-white/5">
                            {games.map((g) => (
                                <li key={`${g.launcher}:${g.key}`} className="flex items-center gap-3 py-2.5">
                                    <Cover src={g.server?.game?.cover} className="size-11 shrink-0 rounded-xl" fallback={<Gamepad2 size={18} className="text-white/65" />} />
                                    <div className="min-w-0 flex-1">
                                        <button
                                            type="button"
                                            disabled={!g.server?.game}
                                            onClick={() => g.server?.game && nav.go(`/games/${g.server.game.slug}`)}
                                            className="block max-w-full truncate text-left font-medium enabled:hover:underline"
                                        >
                                            {g.server?.game?.name ?? g.title}
                                        </button>
                                        <p className="truncate text-xs text-white/65">
                                            {LAUNCHERS[g.launcher] ?? g.launcher}
                                            {g.server && g.server.friends_own > 0 ? ` · є в ${g.server.friends_own} друзів` : ''}
                                        </p>
                                    </div>
                                    {!!g.server?.friends_now.length && (
                                        <div className="flex items-center gap-1.5" title={g.server.friends_now.map((f) => f.name).join(', ')}>
                                            <div className="flex -space-x-2">
                                                {g.server.friends_now.slice(0, 3).map((f) => (
                                                    <Avatar key={f.id} user={f} size={24} />
                                                ))}
                                            </div>
                                            <span className="text-xs text-emerald-300">грають</span>
                                        </div>
                                    )}
                                    <Button
                                        small
                                        tone="primary"
                                        onClick={() =>
                                            void window.gamecon.games.launch(g).then((ok) => {
                                                if (!ok) toast('Не вдалося запустити: відкрийте гру через її лаунчер.', 'error');
                                            })
                                        }
                                    >
                                        <Play size={13} /> Грати
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>

                <div className="space-y-4">
                    {settings && (
                        <Card title="Повтор і показники">
                            {page.data.replay && (
                                <>
                                    <p className="mb-1 flex items-center gap-2 text-sm font-medium">
                                        <Clapperboard size={15} /> Повтор останніх 30 секунд{replayKey && ` (${replayKey})`}
                                    </p>
                                    <Select value={settings.replay} onChange={(e) => update({ replay: e.target.value as 'off' | 'game' | 'always' })} className="mb-3">
                                        <option value="off">Вимкнено (або лише в іграх з профілю нижче)</option>
                                        <option value="game">Тримати буфер, поки йде гра</option>
                                        <option value="always">Завжди тримати буфер</option>
                                    </Select>
                                </>
                            )}
                            <Toggle
                                on={settings.lite}
                                onChange={(v) => update({ lite: v })}
                                label="Легкий режим під час гри"
                                hint="Сховане вікно GameCon закривається, перевірка повідомлень — рідше. Менше пам’яті й процесора для гри."
                            />
                            {page.data.hud && <p className="mt-2 text-xs text-white/65">{hudKey && `Показники в куті гри: ${hudKey}. `}FPS показує Intel PresentMon (якщо встановлено), відеокарту — драйвер NVIDIA.</p>}
                        </Card>
                    )}

                    {settings && page.data.chat_overlay && <ChatOverlayCard value={settings.chat} onChange={(chat) => update({ chat })} />}

                    {settings && (
                        <Card title="Профілі ігор">
                            <p className="mb-2 text-xs text-white/65">Що вмикати, коли починається гра. «Усі ігри» — типовий профіль; для окремої гри можна змінити.</p>
                            <div className="mb-3 flex gap-2">
                                <Select value={profileKey} onChange={(e) => setProfileKey(e.target.value)}>
                                    <option value="*">Усі ігри</option>
                                    {[...new Set([...Object.keys(profiles).filter((k) => k !== '*'), ...games.map((g) => g.server?.game?.name ?? g.title)])].map((k) => (
                                        <option key={k} value={k}>
                                            {k}
                                        </option>
                                    ))}
                                </Select>
                                {profileKey !== '*' && profiles[profileKey] && (
                                    <Button
                                        small
                                        tone="danger"
                                        onClick={() => {
                                            const { [profileKey]: _, ...rest } = profiles;
                                            update({ profiles: rest });
                                        }}
                                    >
                                        <Trash2 size={13} />
                                    </Button>
                                )}
                            </div>
                            <Toggle on={profile.hud} onChange={(v) => setProfile({ hud: v })} label="Показники в куті гри" />
                            {page.data.replay && <Toggle on={profile.replay} onChange={(v) => setProfile({ replay: v })} label="Буфер повтору 30 секунд" />}
                            {focus && <Toggle on={profile.focus} onChange={(v) => setProfile({ focus: v })} label="«Не турбувати» на час гри" />}
                            <div className="mt-2 grid grid-cols-2 gap-2">
                                <Select value={profile.corner} onChange={(e) => setProfile({ corner: e.target.value as GameProfile['corner'] })}>
                                    {CORNERS.map(([v, l]) => (
                                        <option key={v} value={v}>
                                            {l}
                                        </option>
                                    ))}
                                </Select>
                                <label className="flex items-center gap-2 text-xs text-white/70">
                                    Прозорість
                                    <input type="range" min={30} max={100} value={Math.round(profile.opacity * 100)} onChange={(e) => setProfile({ opacity: Number(e.target.value) / 100 })} className="flex-1 accent-gc-accent" />
                                </label>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {METRICS.map(([m, label]) => (
                                    <button
                                        key={m}
                                        type="button"
                                        onClick={() => setProfile({ metrics: profile.metrics.includes(m) ? profile.metrics.filter((x) => x !== m) : [...profile.metrics, m] })}
                                        className={`rounded-full px-3 py-1 text-xs ring-1 ${profile.metrics.includes(m) ? 'bg-gc-accent/15 text-gc-accent ring-gc-accent/40' : 'text-white/70 ring-white/10'}`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </Card>
                    )}

                    {focus && (
                        <Card title={<span className="flex items-center gap-2"><BellOff size={15} /> «Не турбувати» в грі</span>}>
                            {focus.state && <p className="mb-2 rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-200">Зараз ви в грі{focus.state.game ? `: ${focus.state.game}` : ''} · з {when(focus.state.since)}</p>}
                            <Toggle
                                on={focus.settings.focus_auto}
                                onChange={(v) => void run('PUT', '/pc/focus/settings', { focus_auto: v }, 'Збережено.', page.reload)}
                                label="Вмикати в повноекранній грі"
                                hint="Сповіщення чекають, після гри — зведення пропущеного."
                            />
                            <Toggle
                                on={focus.settings.focus_phone}
                                onChange={(v) => void run('PUT', '/pc/focus/settings', { focus_phone: v }, 'Збережено.', page.reload)}
                                label="Телефон теж мовчить"
                            />
                            <Toggle
                                on={focus.settings.focus_close_calls}
                                onChange={(v) => void run('PUT', '/pc/focus/settings', { focus_close_calls: v }, 'Збережено.', page.reload)}
                                label="Близькі проходять"
                                hint={`Дзвінки й повідомлення від близьких друзів — одразу (${focus.close_friends} у списку).`}
                            />
                        </Card>
                    )}

                    {fps.length > 0 && (
                        <Card title={<span className="flex items-center gap-2"><Gauge size={15} /> Мій FPS</span>}>
                            <ul className="space-y-1.5 text-sm">
                                {fps.map((r) => (
                                    <li key={`${r.title}-${r.day}`} className="flex gap-2">
                                        <span className="min-w-0 flex-1 truncate">{r.title}</span>
                                        <span className="tabular-nums">
                                            {r.avg_fps}
                                            {r.low_fps ? <span className="text-white/65"> / {r.low_fps}</span> : null} FPS
                                        </span>
                                        <span className="w-20 text-right text-xs text-white/65">{r.day}</span>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    )}
                </div>
            </div>
        </div>
    );
}
