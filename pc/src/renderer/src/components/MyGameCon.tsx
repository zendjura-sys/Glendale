import { Skeleton } from '@/components/Skeletons';
import { Check, Plus, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useSettings } from '@/lib/layout';
import { useMe } from '@/lib/me';
import { MODULES } from '@/modules/registry';

type Preset = { id: string; name: string; description: string; icon: string; modules: string[]; features: Record<string, boolean> };
type Goal = { id: string; name: string; description: string; icon: string; modules: string[]; features: string[] };
type Choice = { mode: string; goals: string[]; extra: string[] };
type CatalogItem = { key: string; name: string; description?: string | null };
export type SectionsState = {
    presets: Preset[];
    goals: Goal[];
    choice: Choice;
    depends: Record<string, string[]>;
    module_names: Record<string, string>;
    feature_names: Record<string, string>;
    catalog: CatalogItem[];
};

const CORE = ['profile', 'feed', 'friends'];
const PATH = '/api/v1/site/settings/sections';

function withDeps(modules: string[], depends: Record<string, string[]>): string[] {
    const out = [...modules];
    for (let i = 0; i < out.length; i++) for (const dep of depends[out[i]] ?? []) if (!out.includes(dep)) out.push(dep);
    return out;
}

/** Нові розділи одразу з’являються в доці програми: модулі ПК, що відкрилися завдяки ним. */
function useShowNewModules(): (before: string[] | null, after: string[]) => void {
    const [settings, update] = useSettings();
    return (before, after) => {
        if (!settings) return;
        const fresh = after.filter((s) => !(before ?? []).includes(s));
        const ids = MODULES.filter((m) => m.section && (m.anyOf ?? [m.section]).some((s) => fresh.includes(s))).map((m) => m.id);
        const next = [...new Set([...settings.modules, ...ids])];
        if (next.length !== settings.modules.length) update({ modules: next });
    };
}

/**
 * «Мій GameCon» у програмі для ПК — той самий вибір, що на сайті й у застосунку: готовий режим або свій набір
 * із цілей, плюс додаткові функції поверх. Діє одразу скрізь (сайт, телефон, годинник, ПК).
 */
export function MyGameCon() {
    const { sections, reload } = useMe();
    const showNew = useShowNewModules();
    const [state, setState] = useState<SectionsState | null>(null);
    const [value, setValue] = useState<Choice | null>(null);
    const [tab, setTab] = useState<'presets' | 'custom'>('presets');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);

    useEffect(() => {
        void api<SectionsState>('GET', PATH).then(
            (s) => {
                setState(s);
                setValue(s.choice);
                setTab(s.choice.mode === 'custom' ? 'custom' : 'presets');
            },
            (e: Error) => setMessage(e.message),
        );
    }, []);

    const base = useMemo(() => {
        if (!state || !value) return { modules: [] as string[], features: [] as string[] };
        if (value.mode === 'custom') {
            const picked = state.goals.filter((g) => value.goals.includes(g.id));
            return {
                modules: withDeps(
                    picked.flatMap((g) => g.modules),
                    state.depends,
                ),
                features: picked.flatMap((g) => g.features),
            };
        }
        const preset = state.presets.find((p) => p.id === value.mode);
        return {
            modules: preset?.modules ?? [],
            features: Object.entries(preset?.features ?? {})
                .filter(([, on]) => on)
                .map(([k]) => k),
        };
    }, [state, value]);

    if (!state || !value) return message ? <p data-no-skeleton className="text-xs text-white/65">{message}</p> : <Skeleton id="settings.MyGameCon" like="panels" />;

    const direct = state.goals.filter((g) => value.goals.includes(g.id)).flatMap((g) => g.modules);
    const auto = value.mode === 'custom' ? base.modules.filter((m) => !direct.includes(m)) : [];
    const dirty = JSON.stringify(value) !== JSON.stringify(state.choice);
    const canApply = dirty && !busy && (value.mode !== 'custom' || value.goals.length > 0);
    const options = [
        ...Object.entries(state.module_names)
            .filter(([k]) => !CORE.includes(k))
            .map(([key, label]) => ({ key, label, included: base.modules.includes(key) })),
        ...Object.entries(state.feature_names).map(([k, label]) => ({ key: `feature:${k}`, label, included: base.features.includes(k) })),
    ];
    const toggle = (list: string[], key: string): string[] => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

    const apply = async (): Promise<void> => {
        setBusy(true);
        setMessage(null);
        try {
            const before = sections;
            const fresh = await api<SectionsState>('PUT', PATH, value);
            setState(fresh);
            setValue(fresh.choice);
            await reload();
            const me = await api<{ user: { modules?: string[] } }>('GET', '/api/v1/me');
            showNew(before, me.user.modules ?? []);
            window.gamecon.sync.emit('sections');
            setMessage('Збережено — діє на сайті, в телефоні й тут.');
        } catch (e) {
            setMessage((e as Error).message);
        }
        setBusy(false);
    };

    return (
        <div className="space-y-3">
            <div role="tablist" className="inline-flex rounded-full bg-white/[0.06] p-1">
                {(
                    [
                        ['presets', 'Готові режими'],
                        ['custom', 'Зібрати свій'],
                    ] as const
                ).map(([key, label]) => (
                    <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={tab === key}
                        onClick={() => {
                            setTab(key);
                            if (key === 'custom' && value.goals.length > 0) setValue({ ...value, mode: 'custom' });
                        }}
                        className={`h-8 rounded-full px-3.5 text-sm font-semibold ${tab === key ? 'bg-gc-action text-white' : 'text-white/70 hover:text-white'}`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {tab === 'presets' ? (
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Режим">
                    {state.presets.map((p) => (
                        <Option key={p.id} on={value.mode === p.id} title={p.name} subtitle={p.description} onClick={() => setValue({ ...value, mode: p.id })} />
                    ))}
                </div>
            ) : (
                <>
                    <p className="text-xs text-white/65">Для чого вам GameCon? Оберіть одне чи кілька — потрібне до них додасться саме.</p>
                    <div className="grid grid-cols-2 gap-1.5">
                        {state.goals.map((g) => (
                            <Option
                                key={g.id}
                                on={value.goals.includes(g.id)}
                                title={g.name}
                                subtitle={g.description}
                                onClick={() => setValue({ ...value, mode: 'custom', goals: toggle(value.goals, g.id) })}
                            />
                        ))}
                    </div>
                    {auto.length > 0 && (
                        <p className="flex items-center gap-1.5 text-xs text-white/65">
                            <Sparkles size={13} className="text-gc-accent" /> Додано автоматично: {auto.map((m) => state.module_names[m] ?? m).join(', ')}
                        </p>
                    )}
                </>
            )}

            <details className="group rounded-xl bg-white/[0.04] p-3">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold">
                    <Plus size={15} className="text-gc-accent transition-transform group-open:rotate-45" /> Додаткові функції
                    {value.extra.length > 0 && <span className="rounded-full bg-gc-accent/20 px-2 text-xs text-gc-accent tabular-nums">{value.extra.length}</span>}
                    <span className="ml-auto text-xs font-normal text-white/65">разом з обраним режимом</span>
                </summary>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {options.map((o) => {
                        const on = o.included || value.extra.includes(o.key);
                        return (
                            <button
                                key={o.key}
                                type="button"
                                aria-pressed={on}
                                disabled={o.included}
                                title={o.included ? 'Уже є в обраному режимі' : undefined}
                                onClick={() => setValue({ ...value, extra: toggle(value.extra, o.key) })}
                                className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs ring-1 ${
                                    o.included ? 'cursor-default text-white/65 ring-white/10' : on ? 'bg-gc-accent/20 text-white ring-gc-accent' : 'text-white/70 ring-white/15 hover:text-white'
                                }`}
                            >
                                {on && <Check size={12} />}
                                {o.label}
                            </button>
                        );
                    })}
                </div>
            </details>

            <div className="flex items-center gap-3">
                <button type="button" disabled={!canApply} onClick={() => void apply()} className="h-9 rounded-full bg-gc-action px-4 text-sm font-semibold text-white disabled:opacity-40">
                    {busy ? 'Зберігаю…' : 'Застосувати'}
                </button>
                {message && <span className="text-xs text-white/65">{message}</span>}
            </div>
        </div>
    );
}

function Option({ on, title, subtitle, onClick }: { on: boolean; title: string; subtitle?: string; onClick: () => void }) {
    return (
        <button
            type="button"
            aria-pressed={on}
            onClick={onClick}
            className={`flex items-start gap-2 rounded-xl p-2.5 text-left ring-1 ${on ? 'bg-gc-accent/15 ring-gc-accent' : 'ring-white/5 hover:bg-white/5'}`}
        >
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{title}</span>
                {subtitle && <span className="block text-[11px] leading-snug text-white/65">{subtitle}</span>}
            </span>
            {on && <Check size={15} className="mt-0.5 shrink-0 text-gc-accent" />}
        </button>
    );
}

/** «Ще в GameCon»: розділи, сховані режимом, — «Додати» вмикає розділ поверх режиму й одразу ставить його в док. */
export function MoreInGameCon({ compact = false }: { compact?: boolean }) {
    const { sections, reload } = useMe();
    const showNew = useShowNewModules();
    const [items, setItems] = useState<CatalogItem[] | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    useEffect(() => {
        void api<SectionsState>('GET', PATH).then(
            (s) => setItems(s.catalog),
            () => setItems([]),
        );
    }, [sections]);

    if (!items || items.length === 0) return null;

    const add = async (key: string): Promise<void> => {
        setBusy(key);
        try {
            const before = sections;
            const fresh = await api<SectionsState>('POST', `${PATH}/add`, { key });
            setItems(fresh.catalog);
            await reload();
            const me = await api<{ user: { modules?: string[] } }>('GET', '/api/v1/me');
            showNew(before, me.user.modules ?? []);
            window.gamecon.sync.emit('sections');
        } catch {
            // залишаємо як було — кнопка знову доступна
        }
        setBusy(null);
    };

    return (
        <div className={compact ? '' : 'rounded-xl bg-white/[0.04] p-3'}>
            <h4 className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
                <Sparkles size={14} className="text-gc-accent" /> Ще в GameCon
            </h4>
            <div className="space-y-1">
                {items.slice(0, 8).map((item) => (
                    <div key={item.key} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm">{item.name}</span>
                            {item.description && <span className="block truncate text-[11px] text-white/65">{item.description}</span>}
                        </span>
                        <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void add(item.key)}
                            className="h-7 rounded-full px-3 text-xs font-semibold text-gc-accent hover:bg-gc-accent/15 disabled:opacity-40"
                        >
                            {busy === item.key ? '…' : 'Додати'}
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ───────── Група 1: перемикач режиму й режим за обставинами ─────────

export type ModeSwitch = {
    current: string;
    source: 'manual' | 'rule' | 'device' | 'choice';
    until: string | null;
    modes: { id: string; name: string; icon: string; modules: number; look: { theme: string; motion: boolean }; gain: string[]; lose: string[] }[];
};

const hm = (iso: string): string => new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });

export function modeSourceLabel(s: ModeSwitch): string | null {
    if (s.source === 'manual' && s.until) return `Перемкнуто вручну до ${hm(s.until)}`;
    if (s.source === 'rule') return 'Діє правило «Режим за обставинами»';
    if (s.source === 'device') return 'Свій режим цього пристрою';
    return null;
}

/** Перемикач режиму одним жестом: під кожним режимом — які розділи з’являться й зникнуть. */
export function ModeSwitchPanel({ onDone }: { onDone?: () => void }): React.JSX.Element | null {
    const { me, reload } = useMe();
    const [busy, setBusy] = useState(false);
    const s = (me as { mode_switch?: ModeSwitch } | null)?.mode_switch;
    if (!s) return null;
    const run = async (method: 'POST' | 'DELETE', mode?: string): Promise<void> => {
        setBusy(true);
        await api(method, `${PATH}/switch`, mode ? { mode } : undefined).catch(() => undefined);
        await reload();
        window.gamecon.sync.emit('sections', true);
        setBusy(false);
        onDone?.();
    };
    const source = modeSourceLabel(s);
    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold">Режим</h3>
                {source && <span className="truncate text-xs text-white/65">{source}</span>}
                {s.source === 'manual' && (
                    <button type="button" disabled={busy} onClick={() => void run('DELETE')} className="ml-auto text-xs text-gc-accent hover:underline">
                        За правилами
                    </button>
                )}
            </div>
            {s.modes.map((m) => {
                const active = m.id === s.current;
                const change = [m.gain.length ? `+ ${m.gain.join(', ')}` : '', m.lose.length ? `− ${m.lose.join(', ')}` : ''].filter(Boolean);
                const extra = [m.look.theme === 'dark' ? 'темна тема' : m.look.theme === 'light' ? 'світла тема' : '', m.look.motion ? '' : 'без анімацій'].filter(Boolean);
                return (
                    <button
                        key={m.id}
                        type="button"
                        disabled={busy}
                        aria-pressed={active}
                        onClick={() => (active ? onDone?.() : void run('POST', m.id))}
                        className={`flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left ring-1 ${active ? 'bg-gc-accent/15 ring-gc-accent/40' : 'ring-white/5 hover:bg-white/5'}`}
                    >
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium">{m.name}</span>
                            <span className="block text-[11px] text-white/65">
                                {[active ? `Зараз · розділів: ${m.modules}` : change.length ? change.join(' · ') : 'Ті самі розділи', ...extra].join(' · ')}
                            </span>
                        </span>
                        {active && <Check size={15} className="mt-0.5 text-gc-accent" />}
                    </button>
                );
            })}
        </div>
    );
}

type Rule = { id?: string; when: 'game' | 'time'; mode: string; days: number[]; from: string; to: string };
type ContextState = SectionsState & {
    rules: Rule[];
    device_modes: Record<string, string>;
    devices: Record<string, string>;
    hint: { mode: string; name: string; covers: string[] } | null;
    look: { on: boolean };
};
const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

/** Режим за обставинами (у грі / в години), свій режим для пристрою, підказка, вигляд режиму, поділитися. */
export function ModeContext(): React.JSX.Element | null {
    const { reload } = useMe();
    const [state, setState] = useState<ContextState | null>(null);
    const [rules, setRules] = useState<Rule[]>([]);
    const [note, setNote] = useState<string | null>(null);
    const take = (s: ContextState): void => {
        setState(s);
        setRules(s.rules);
    };
    useEffect(() => {
        void api<ContextState>('GET', PATH).then(take, () => undefined);
    }, []);
    if (!state) return null;
    const send = async (method: 'PUT' | 'POST', path: string, body: unknown): Promise<void> => {
        const s = await api<ContextState>(method, `${PATH}${path}`, body).catch(() => null);
        if (s) take(s);
        await reload();
        window.gamecon.sync.emit('sections', true);
    };
    const modes = [...state.presets.map((p) => ({ id: p.id, name: p.name })), ...(state.choice.mode === 'custom' ? [{ id: 'custom', name: 'Мій GameCon' }] : [])];
    const pick = (id: string): string => (modes.some((m) => m.id === id) ? id : (modes[0]?.id ?? ''));
    const dirty = JSON.stringify(rules) !== JSON.stringify(state.rules);
    const select = 'rounded-lg bg-white/5 px-2 py-1 text-xs ring-1 ring-white/10 outline-none';
    const set = (i: number, patch: Partial<Rule>): void => setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));

    return (
        <div className="space-y-3 text-sm">
            {state.hint && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-400/10 p-3 ring-1 ring-amber-400/30">
                    <Sparkles size={15} className="mt-0.5 text-amber-300" />
                    <div className="min-w-0 flex-1">
                        <p className="font-medium">Схоже, вам більше підійде режим «{state.hint.name}»</p>
                        <p className="text-xs text-white/65">У ньому вже є: {state.hint.covers.join(', ')}</p>
                        <div className="mt-1.5 flex gap-3 text-xs">
                            <button type="button" className="text-gc-accent hover:underline" onClick={() => void send('POST', '/switch', { mode: state.hint!.mode })}>
                                Перейти на «{state.hint.name}»
                            </button>
                            <button type="button" className="text-white/65 hover:text-white" onClick={() => void send('POST', '/hint/dismiss', {})}>
                                Не зараз
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <div>
                <h3 className="text-sm font-semibold">Режим за обставинами</h3>
                <p className="text-xs text-white/65">Перше правило, що підходить, вмикає свій режим. «У грі» — коли програма бачить гру. Вручну з доку — на 3 години.</p>
            </div>
            {rules.map((r, i) => (
                <div key={i} className="flex flex-wrap items-center gap-1.5 rounded-xl p-2 ring-1 ring-white/5">
                    <select className={select} value={r.when} onChange={(e) => set(i, { when: e.target.value as Rule['when'] })}>
                        <option value="game">Коли я в грі</option>
                        <option value="time">У години</option>
                    </select>
                    {r.when === 'time' && (
                        <>
                            <input type="time" className={select} value={r.from} onChange={(e) => set(i, { from: e.target.value })} aria-label="З" />
                            <input type="time" className={select} value={r.to} onChange={(e) => set(i, { to: e.target.value })} aria-label="До" />
                            {DAYS.map((d, k) => {
                                const on = r.days.includes(k + 1);
                                return (
                                    <button
                                        key={d}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => set(i, { days: on ? r.days.filter((x) => x !== k + 1) : [...r.days, k + 1].sort() })}
                                        className={`h-6 w-6 rounded-md text-[11px] ${on ? 'bg-gc-accent/25 text-white' : 'bg-white/5 text-white/65'}`}
                                    >
                                        {d}
                                    </button>
                                );
                            })}
                        </>
                    )}
                    <span className="text-white/65">→</span>
                    <select className={select} value={pick(r.mode)} onChange={(e) => set(i, { mode: e.target.value })}>
                        {modes.map((m) => (
                            <option key={m.id} value={m.id}>
                                {m.name}
                            </option>
                        ))}
                    </select>
                    <button type="button" aria-label="Прибрати правило" className="ml-auto text-xs text-white/65 hover:text-white" onClick={() => setRules(rules.filter((_, j) => j !== i))}>
                        Прибрати
                    </button>
                </div>
            ))}
            <div className="flex flex-wrap gap-2 text-xs">
                {rules.length < 6 && (
                    <>
                        <button type="button" className="flex items-center gap-1 text-gc-accent" onClick={() => setRules([...rules, { when: 'game', mode: pick('gamer'), days: [1, 2, 3, 4, 5, 6, 7], from: '09:00', to: '18:00' }])}>
                            <Plus size={13} /> У грі
                        </button>
                        <button type="button" className="flex items-center gap-1 text-gc-accent" onClick={() => setRules([...rules, { when: 'time', mode: pick('minimal'), days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00' }])}>
                            <Plus size={13} /> У години
                        </button>
                    </>
                )}
                {dirty && (
                    <button type="button" className="ml-auto rounded-lg bg-gc-accent/20 px-3 py-1 font-semibold ring-1 ring-gc-accent/40" onClick={() => void send('PUT', '/rules', { rules })}>
                        Зберегти правила
                    </button>
                )}
            </div>
            <div>
                <h3 className="text-sm font-semibold">Свій режим для пристрою</h3>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {Object.entries(state.devices).map(([key, name]) => (
                        <label key={key} className="flex flex-col gap-1 rounded-xl p-2 text-xs ring-1 ring-white/5">
                            {name}
                            <select className={select} value={state.device_modes[key] ?? ''} onChange={(e) => void send('PUT', '/devices', { ...state.device_modes, [key]: e.target.value || null })}>
                                <option value="">Як усюди</option>
                                {modes.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {m.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ))}
                </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" checked={state.look.on} onChange={(e) => void send('PUT', '/look', { on: e.target.checked })} />
                Тема й анімації — частина режиму («Мінімал» без анімацій)
            </label>
            <button
                type="button"
                className="text-xs text-gc-accent hover:underline"
                onClick={() =>
                    void api<{ url: string }>('GET', `${PATH}/share`).then((r) => {
                        void navigator.clipboard.writeText(r.url);
                        setNote('Посилання скопійовано');
                        window.setTimeout(() => setNote(null), 2000);
                    })
                }
            >
                {note ?? 'Поділитися режимом посиланням'}
            </button>
        </div>
    );
}
