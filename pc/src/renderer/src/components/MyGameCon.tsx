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

    if (!state || !value) return <p className="text-xs text-white/40">{message ?? 'Завантаження…'}</p>;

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
                        className={`h-8 rounded-full px-3.5 text-sm font-semibold ${tab === key ? 'bg-[#6b8afd] text-white' : 'text-white/60 hover:text-white'}`}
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
                    <p className="text-xs text-white/50">Для чого тобі GameCon? Обери одне чи кілька — потрібне до них додасться саме.</p>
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
                        <p className="flex items-center gap-1.5 text-xs text-white/50">
                            <Sparkles size={13} className="text-[#8fa5ff]" /> Додано автоматично: {auto.map((m) => state.module_names[m] ?? m).join(', ')}
                        </p>
                    )}
                </>
            )}

            <details className="group rounded-xl bg-white/[0.04] p-3">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold">
                    <Plus size={15} className="text-[#8fa5ff] transition-transform group-open:rotate-45" /> Додаткові функції
                    {value.extra.length > 0 && <span className="rounded-full bg-[#6b8afd]/20 px-2 text-xs text-[#8fa5ff] tabular-nums">{value.extra.length}</span>}
                    <span className="ml-auto text-xs font-normal text-white/40">разом з обраним режимом</span>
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
                                    o.included ? 'cursor-default text-white/35 ring-white/10' : on ? 'bg-[#6b8afd]/20 text-white ring-[#6b8afd]' : 'text-white/70 ring-white/15 hover:text-white'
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
                <button type="button" disabled={!canApply} onClick={() => void apply()} className="h-9 rounded-full bg-[#6b8afd] px-4 text-sm font-semibold text-white disabled:opacity-40">
                    {busy ? 'Зберігаю…' : 'Застосувати'}
                </button>
                {message && <span className="text-xs text-white/50">{message}</span>}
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
            className={`flex items-start gap-2 rounded-xl p-2.5 text-left ring-1 ${on ? 'bg-[#6b8afd]/15 ring-[#6b8afd]' : 'ring-white/5 hover:bg-white/5'}`}
        >
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{title}</span>
                {subtitle && <span className="block text-[11px] leading-snug text-white/45">{subtitle}</span>}
            </span>
            {on && <Check size={15} className="mt-0.5 shrink-0 text-[#8fa5ff]" />}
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
                <Sparkles size={14} className="text-[#8fa5ff]" /> Ще в GameCon
            </h4>
            <div className="space-y-1">
                {items.slice(0, 8).map((item) => (
                    <div key={item.key} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm">{item.name}</span>
                            {item.description && <span className="block truncate text-[11px] text-white/40">{item.description}</span>}
                        </span>
                        <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void add(item.key)}
                            className="h-7 rounded-full px-3 text-xs font-semibold text-[#8fa5ff] hover:bg-[#6b8afd]/15 disabled:opacity-40"
                        >
                            {busy === item.key ? '…' : 'Додати'}
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}
