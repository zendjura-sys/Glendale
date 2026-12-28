import { useHotkeyLabel } from '@/components/Hotkeys';
import { BellOff, Camera, Clapperboard, ExternalLink, FolderSearch, Gamepad2, Gauge, Pencil, Play, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { type DragEvent, useEffect, useMemo, useState } from 'react';
import { Button, Card, Cover, Input, Loading, Modal, PageHeader, Select, useAction, useSite, useToast, when } from '@/components/kit';
import { Avatar } from '@/components/ui';
import type { User } from '@/lib/api';
import { useSettings } from '@/lib/layout';
import { useNav } from '@/lib/nav';
import { ChatOverlayCard } from './ChatOverlayCard';
import type { GameProfile, HudMetric, LibraryItem, OwnGameDraft } from '../../../../preload';
import { FindGamesDialog } from './FindGamesDialog';
import { OwnGameDialog, type OwnGameEdit } from './OwnGameDialog';

type ServerGame = {
    id: number;
    launcher: string;
    key: string;
    title: string;
    game: { name: string; slug: string; cover: string | null } | null;
    friends_now: User[];
    friends_own: number;
    minutes?: number;
};
type Page = {
    library: { games: ServerGame[]; launchers: Record<string, string>; playing_now: number } | null;
    focus: { state: { since: string; game: string | null } | null; settings: { focus_auto: boolean; focus_phone: boolean; focus_close_calls: boolean }; close_friends: number } | null;
    fps: { title: string; gpu: string | null; avg_fps: number; low_fps: number | null; minutes: number; day: string }[];
    replay: boolean;
    hud: boolean;
    chat_overlay?: boolean;
    report_shots?: boolean;
    remote?: boolean;
};

const LAUNCHERS: Record<string, string> = {
    steam: 'Steam',
    epic: 'Epic Games',
    battlenet: 'Battle.net',
    riot: 'Riot',
    ubisoft: 'Ubisoft Connect',
    ea: 'EA app',
    gog: 'GOG',
    rockstar: 'Rockstar Games',
    xbox: 'Xbox',
    lutris: 'Lutris',
    apps: 'Програми системи',
    custom: 'Своя гра',
};
/** На Linux ігри Epic і GOG запускає Heroic. */
const HEROIC = /^Linux/.test(navigator.platform);
/** «45 хв» або «12 год»; менше хвилини — нічого. */
const playTime = (minutes = 0): string => (minutes < 1 ? '' : minutes < 60 ? `${minutes} хв у грі` : `${Math.floor(minutes / 60)} год у грі`);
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
                {hint && <span className="block text-xs text-ink/65">{hint}</span>}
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
    const [edit, setEdit] = useState<OwnGameEdit | null>(null);
    const [noClient, setNoClient] = useState<string | null>(null);
    const [dragging, setDragging] = useState(false);
    const [finding, setFinding] = useState(false);
    const [question, setQuestion] = useState<OwnGameDraft | null>(null);

    const scan = async (): Promise<void> => {
        setLocal(await window.gamecon.games.scan());
        // Сервер отримав свіжий список — підтягнути друзів у грі.
        setTimeout(() => void page.reload(), 1500);
    };
    const add = (res: OwnGameDraft | { error: string } | null): void => {
        if (!res) return;
        if ('error' in res) return toast(res.error, 'error');
        setEdit({ draft: res, title: res.title, file: res.file, cover: null });
    };
    const drop = (e: DragEvent): void => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file && !edit) void window.gamecon.games.drop(file).then(add);
    };
    const launch = async (g: { launcher: string; key: string }): Promise<void> => {
        const res = await window.gamecon.games.launch(`${g.launcher}:${g.key}`);
        if (res.ok) return;
        if (res.reason === 'client') setNoClient(g.launcher);
        else toast(res.reason === 'missing' ? 'Файлу гри немає на місці. Її видалили або перенесли.' : 'Не вдалося запустити гру. Спробуйте відкрити її так, як зазвичай.', 'error');
    };
    const answer = (isGame: boolean): void => {
        setQuestion(null);
        void window.gamecon.games.answer(isGame);
    };
    const removeOwn = async (key: string, title: string): Promise<void> => {
        if (!window.confirm(`Прибрати «${title}» зі списку? Сама гра лишиться на комп’ютері.`)) return;
        await window.gamecon.games.remove(key);
        await scan();
    };
    useEffect(() => {
        void window.gamecon.games.scan().then(setLocal);
        void window.gamecon.games.question().then(setQuestion);
    }, []);

    // Локальний список (з диска) + дані сервера (каталог, друзі) за лаунчером і ключем.
    const games = useMemo(() => {
        const server = new Map((page.data?.library?.games ?? []).map((g) => [`${g.launcher}:${g.key}`, g]));
        const base = (local ?? []).map((g) => ({ ...g, server: server.get(`${g.launcher}:${g.key}`) ?? null }));
        // Поки шукаємо на диску — показуємо те, що знає сервер. Далі лише ігри цього комп’ютера.
        const list = local ? base : (page.data?.library?.games ?? []).map((g) => ({ launcher: g.launcher, key: g.key, title: g.title, minutes: g.minutes, server: g }) as LibraryItem & { server: ServerGame });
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
        <div
            className="min-h-full space-y-4 p-6"
            onDragOver={(e) => {
                if (!e.dataTransfer.types.includes('Files')) return;
                e.preventDefault();
                setDragging(true);
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
            onDrop={drop}
        >
            {dragging && !edit && <div className="pointer-events-none absolute inset-3 z-40 grid place-items-center rounded-2xl bg-gc-pop/90 text-base font-semibold ring-2 ring-gc-accent">Відпустіть, щоб додати гру</div>}
            {edit && (
                <OwnGameDialog
                    edit={edit}
                    onClose={() => setEdit(null)}
                    onSaved={() => {
                        if (question && edit.draft?.token === question.token) answer(true);
                        setEdit(null);
                        void scan();
                    }}
                />
            )}
            {finding && (
                <FindGamesDialog
                    onClose={() => setFinding(false)}
                    onAdded={() => {
                        setFinding(false);
                        void scan();
                    }}
                />
            )}
            {noClient && (
                <Modal title={`Немає ${HEROIC && ['epic', 'gog'].includes(noClient) ? 'Heroic' : (LAUNCHERS[noClient] ?? 'лаунчера')}`} onClose={() => setNoClient(null)}>
                    <p className="text-sm text-ink/80">Ця гра запускається лише через свій лаунчер, а на комп’ютері його не знайшли. Встановіть його й увійдіть, тоді «Грати» запрацює.</p>
                    <div className="mt-4 flex justify-end gap-2">
                        <Button onClick={() => setNoClient(null)}>Закрити</Button>
                        <Button
                            tone="primary"
                            onClick={() => {
                                void window.gamecon.games.clientSite(noClient);
                                setNoClient(null);
                            }}
                        >
                            <ExternalLink size={14} /> Відкрити сайт
                        </Button>
                    </div>
                </Modal>
            )}
            <PageHeader
                title="Мої ігри"
                subtitle="Ігри з лаунчерів і свої одним списком"
                actions={
                    <div className="flex gap-2">
                        {page.data.report_shots && (
                            <Button small onClick={() => nav.go('/pc/report')}>
                                <Camera size={14} /> Чернетка звіту
                            </Button>
                        )}
                        <Button small tone="primary" onClick={() => void window.gamecon.games.pick().then(add)}>
                            <Plus size={14} /> Додати гру
                        </Button>
                        <Button small onClick={() => setFinding(true)}>
                            <FolderSearch size={14} /> Знайти ігри
                        </Button>
                        <Button small onClick={() => void scan()}>
                            <RefreshCw size={14} /> Оновити список
                        </Button>
                    </div>
                }
            />
            {question && (
                <section className="flex flex-wrap items-center gap-3 rounded-2xl bg-ink/[0.06] p-4">
                    <Cover src={question.icon} className="size-11 shrink-0 rounded-xl" fallback={<Gamepad2 size={18} className="text-ink/65" />} />
                    <p className="min-w-0 flex-1 text-sm">
                        Схоже, ви граєте в <b className="font-semibold">{question.title}</b>. Додати до ваших ігор?
                    </p>
                    <Button small tone="primary" onClick={() => setEdit({ draft: question, title: question.title, file: question.file, cover: null })}>
                        <Plus size={14} /> Додати
                    </Button>
                    <Button small onClick={() => answer(false)}>
                        Не додавати
                    </Button>
                </section>
            )}
            <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
                <Card
                    title={`Ігри${games.length ? ` · ${games.length}` : ''}`}
                    actions={
                        <div className="flex gap-2">
                            <div className="relative">
                                <Search size={14} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-ink/65" />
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
                        <p className="py-8 text-center text-sm text-ink/65">Ігор не знайшли. Встановіть гру в будь-якому лаунчері й натисніть «Оновити список» знайдіть ігри в теці або перетягніть сюди файл своєї гри.</p>
                    ) : (
                        <ul className="divide-y divide-ink/5">
                            {games.map((g) => (
                                <li key={`${g.launcher}:${g.key}`} className="flex items-center gap-3 py-2.5">
                                    <Cover src={g.server?.game?.cover ?? g.cover} className="size-11 shrink-0 rounded-xl" fallback={<Gamepad2 size={18} className="text-ink/65" />} />
                                    <div className="min-w-0 flex-1">
                                        <button
                                            type="button"
                                            disabled={!g.server?.game}
                                            onClick={() => g.server?.game && nav.go(`/games/${g.server.game.slug}`)}
                                            className="block max-w-full truncate text-left font-medium enabled:hover:underline"
                                        >
                                            {g.server?.game?.name ?? g.title}
                                        </button>
                                        <p className="truncate text-xs text-ink/65">
                                            {LAUNCHERS[g.launcher] ?? g.launcher}
                                            {g.missing ? ' · файлу немає на місці' : playTime(g.minutes) && ` · ${playTime(g.minutes)}`}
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
                                    {g.launcher === 'custom' && g.file && (
                                        <>
                                            <Button small title={`Змінити ${g.title}`} onClick={() => setEdit({ id: g.key, title: g.title, file: g.file!, cover: g.cover ?? null })}>
                                                <Pencil size={13} />
                                            </Button>
                                            <Button small title={`Прибрати ${g.title}`} onClick={() => void removeOwn(g.key, g.title)}>
                                                <Trash2 size={13} />
                                            </Button>
                                        </>
                                    )}
                                    <Button small tone="primary" disabled={g.missing} onClick={() => void launch(g)}>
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
                            {page.data.hud && <p className="mt-2 text-xs text-ink/65">{hudKey && `Показники в куті гри: ${hudKey}. `}FPS показує Intel PresentMon (якщо встановлено), відеокарту — драйвер NVIDIA.</p>}
                        </Card>
                    )}

                    {settings && page.data.remote && (
                        <Card title="Запуск із телефона">
                            <Toggle
                                on={settings.remoteLaunch}
                                onChange={(v) => update({ remoteLaunch: v })}
                                label="Дозволити запуск із телефона"
                                hint="У застосунку біля ігор з’явиться «Запустити на ПК». Працює лише з вашого акаунта й лише для ігор із цього списку, поки GameCon відкрито на комп’ютері."
                            />
                        </Card>
                    )}

                    {settings && page.data.chat_overlay && <ChatOverlayCard value={settings.chat} onChange={(chat) => update({ chat })} />}

                    {settings && (
                        <Card title="Профілі ігор">
                            <p className="mb-2 text-xs text-ink/65">Що вмикати, коли починається гра. «Усі ігри» — типовий профіль; для окремої гри можна змінити.</p>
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
                                <label className="flex items-center gap-2 text-xs text-ink/70">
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
                                        className={`rounded-full px-3 py-1 text-xs ring-1 ${profile.metrics.includes(m) ? 'bg-gc-accent/15 text-gc-accent ring-gc-accent/40' : 'text-ink/70 ring-ink/10'}`}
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
                                            {r.low_fps ? <span className="text-ink/65"> / {r.low_fps}</span> : null} FPS
                                        </span>
                                        <span className="w-20 text-right text-xs text-ink/65">{r.day}</span>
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
