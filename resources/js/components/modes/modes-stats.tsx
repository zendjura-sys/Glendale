import { tr } from '@/lib/i18n';

export type ModesStats = {
    total: number;
    chosen: number;
    custom: number;
    with_extra: number;
    modes: Record<string, number>;
    goals: Record<string, number>;
    extra: Record<string, number>;
    misses?: Record<string, number>;
    rules?: number;
    devices?: number;
    suggestions?: {
        mode: string;
        name: string;
        module: string;
        module_name: string;
        users: number;
        share: number;
    }[];
};

/**
 * Адмінка → Режими → «Що обирають»: скільки людей обрали режим, яких, які цілі «Зібрати свій»
 * і які розділи додають поверх. Підказує, які пресети варто змінити.
 */
export function ModesStatsCard({
    stats,
    names,
}: {
    stats: ModesStats;
    names: Record<string, string>;
}) {
    const pct = (n: number, of: number) =>
        of > 0 ? Math.round((n / of) * 100) : 0;
    const label = (key: string) => {
        if (key.startsWith('feature:')) return key.slice(8);

        return names[key] ?? key;
    };

    return (
        <section className="gc-solid mb-4 rounded-2xl p-5">
            <h2 className="text-base font-semibold text-white">
                {tr('Що обирають')}
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Tile
                    label={tr('Обрали режим')}
                    value={stats.chosen}
                    hint={`${pct(stats.chosen, stats.total)}% ${tr('з {n}', { n: stats.total })}`}
                />
                <Tile
                    label={tr('Свій набір')}
                    value={stats.custom}
                    hint={`${pct(stats.custom, stats.chosen)}%`}
                />
                <Tile
                    label={tr('Додають поверх')}
                    value={stats.with_extra}
                    hint={`${pct(stats.with_extra, stats.chosen)}%`}
                />
                <Tile
                    label={tr('Без вибору')}
                    value={stats.total - stats.chosen}
                    hint={tr('типовий режим')}
                />
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
                <Bars
                    title={tr('Режими')}
                    rows={stats.modes}
                    of={stats.chosen}
                    label={(k) =>
                        k === 'custom' ? tr('Зібрати свій') : label(k)
                    }
                />
                <Bars
                    title={tr('Цілі')}
                    rows={stats.goals}
                    of={stats.custom}
                    label={label}
                />
                <Bars
                    title={tr('Розділи поверх режиму')}
                    rows={stats.extra}
                    of={stats.chosen}
                    label={label}
                />
                <Bars
                    title={tr('Впираються в схований розділ')}
                    rows={stats.misses ?? {}}
                    of={stats.total}
                    label={label}
                />
            </div>
            <p className="mt-3 text-xs text-white/45">
                {tr(
                    'Режим за обставинами налаштували: {rules} · свій режим для пристрою: {devices}',
                    { rules: stats.rules ?? 0, devices: stats.devices ?? 0 },
                )}
            </p>
            {(stats.suggestions ?? []).length > 0 && (
                <div className="mt-4">
                    <h3 className="mb-2 text-xs font-semibold text-white/60">
                        {tr('Варто перекроїти пресети')}
                    </h3>
                    <ul className="space-y-1.5 text-sm text-white/80">
                        {stats.suggestions!.map((s) => (
                            <li
                                key={`${s.mode}-${s.module}`}
                                className="rounded-xl bg-white/[0.04] px-3 py-2"
                            >
                                {tr(
                                    '«{module}» у режимі «{mode}»: додають собі {share}% ({n})',
                                    {
                                        module: s.module_name,
                                        mode: s.name,
                                        share: s.share,
                                        n: s.users,
                                    },
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}

function Tile({
    label,
    value,
    hint,
}: {
    label: string;
    value: number;
    hint: string;
}) {
    return (
        <div className="rounded-xl bg-white/[0.04] p-3">
            <div className="text-xs text-white/50">{label}</div>
            <div className="text-xl font-bold text-white tabular-nums">
                {value}
            </div>
            <div className="text-[11px] text-white/40 tabular-nums">{hint}</div>
        </div>
    );
}

function Bars({
    title,
    rows,
    of,
    label,
}: {
    title: string;
    rows: Record<string, number>;
    of: number;
    label: (key: string) => string;
}) {
    const entries = Object.entries(rows).slice(0, 8);

    return (
        <div>
            <h3 className="mb-2 text-xs font-semibold text-white/60">
                {title}
            </h3>
            {entries.length === 0 ? (
                <p className="text-xs text-white/35">{tr('Поки нікого')}</p>
            ) : (
                <ul className="space-y-1.5">
                    {entries.map(([key, n]) => {
                        const share = of > 0 ? (n / of) * 100 : 0;

                        return (
                            <li key={key}>
                                <div className="flex justify-between text-xs text-white/75">
                                    <span className="truncate">
                                        {label(key)}
                                    </span>
                                    <span className="tabular-nums">{n}</span>
                                </div>
                                <div className="mt-0.5 h-1.5 rounded-full bg-white/[0.06]">
                                    <div
                                        className="h-full rounded-full bg-primary"
                                        style={{
                                            width: `${Math.max(2, share)}%`,
                                        }}
                                    />
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
