import { useForm } from '@inertiajs/react';
import { Palette } from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';
import { loadNameFont, PlusBadge, plusNameProps } from '@/components/gc/plus';
import { UserAvatar } from '@/components/gc/user-avatar';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { PlusMark } from '@/types';
import type { Style, Props } from '@/components/plus/plus-types';
import { primary } from '@/components/plus/buttons';

function Swatch({
    colors,
    active,
    onClick,
    label,
    round = false,
}: {
    colors: string[];
    active: boolean;
    onClick: () => void;
    label: string;
    round?: boolean;
}) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                'size-9 shrink-0 border-2 transition',
                round ? 'rounded-full' : 'rounded-xl',
                active
                    ? 'border-white'
                    : 'border-transparent hover:border-white/40',
            )}
            style={{
                backgroundImage: colors.length
                    ? `linear-gradient(135deg, ${colors.length === 1 ? `${colors[0]}, ${colors[0]}` : colors.join(', ')})`
                    : 'conic-gradient(#22d3ee, #6366f1, #f472b6, #f59e0b, #22d3ee)',
            }}
        />
    );
}

export function StyleEditor({
    style,
    options,
    preview,
}: {
    style: Style;
    options: Props['options'];
    preview: { name: string; avatar_url: string | null; id: number };
}) {
    const form = useForm<Style>({
        name: style.name ?? '',
        frame: style.frame ?? '',
        accent: style.accent ?? '',
        fx: style.fx ?? '',
        header: style.header ?? '',
        motion: style.motion ?? '',
        theme: style.theme ?? '',
        font: style.font ?? '',
        color: style.color ?? '',
    });
    const mark = {
        name: form.data.color
            ? [form.data.color]
            : form.data.name
              ? (options.names[form.data.name] ?? null)
              : null,
        font: form.data.font ? (options.fonts?.[form.data.font] ?? null) : null,
        frame: form.data.frame
            ? (options.frames[form.data.frame] ?? null)
            : null,
        fx: (form.data.fx || null) as PlusMark['fx'],
        motion: (form.data.motion || null) as PlusMark['motion'],
    };
    const nameProps = plusNameProps(mark);
    const accentColors = (form.data.theme &&
        options.themes?.[form.data.theme]) ||
        (form.data.accent && options.accents[form.data.accent]) || [
            '#6366f1',
            '#a855f7',
            '#22d3ee',
        ];
    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.put('/plus/style', { preserveScroll: true });
    };

    return (
        <form
            onSubmit={submit}
            className="gc-solid space-y-4 rounded-2xl p-3.5"
        >
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Palette className="size-5 text-indigo-300" />
                {tr('Оформлення')}
            </h2>
            <div className="gc-solid-2 flex items-center gap-3 rounded-2xl p-3">
                <UserAvatar user={{ ...preview, plus: mark }} size="lg" />
                <span className="flex items-center gap-1.5 font-semibold text-white">
                    <span
                        className={nameProps.className}
                        style={nameProps.style}
                    >
                        {preview.name}
                    </span>
                    <PlusBadge />
                </span>
            </div>
            <div>
                <p className="mb-2 text-sm text-white/60">{tr('Колір ніку')}</p>
                <div className="flex flex-wrap gap-2">
                    <Swatch
                        colors={['#ffffff']}
                        active={!form.data.name}
                        onClick={() => form.setData('name', '')}
                        label={tr('Стандартний')}
                    />
                    {Object.entries(options.names).map(([key, colors]) => (
                        <Swatch
                            key={key}
                            colors={colors}
                            active={form.data.name === key}
                            onClick={() => form.setData('name', key)}
                            label={key}
                        />
                    ))}
                </div>
            </div>
            <div>
                <p className="mb-2 text-sm text-white/60">
                    {tr('Рамка аватара')}
                </p>
                <div className="flex flex-wrap gap-2">
                    <Swatch
                        colors={['#ffffff22']}
                        active={!form.data.frame}
                        onClick={() => form.setData('frame', '')}
                        label={tr('Без рамки')}
                        round
                    />
                    {Object.entries(options.frames).map(([key, colors]) => (
                        <Swatch
                            key={key}
                            colors={colors}
                            active={form.data.frame === key}
                            onClick={() => form.setData('frame', key)}
                            label={key === 'season' ? tr('Сезонна') : key}
                            round
                        />
                    ))}
                </div>
            </div>
            {form.data.frame && (options.motions ?? []).length > 0 && (
                <EffectPicker
                    label={tr('Рух рамки')}
                    value={form.data.motion ?? ''}
                    options={options.motions ?? []}
                    names={FRAME_MOTION()}
                    onChange={(value) => form.setData('motion', value)}
                />
            )}
            {options.fonts && (
                <div>
                    <p className="mb-2 text-xs font-semibold text-[var(--gc-text-2)]">
                        {tr('Шрифт ніку')}
                    </p>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                        {['', ...Object.keys(options.fonts)].map((key) => {
                            const family = key ? options.fonts?.[key] : null;
                            if (family) loadNameFont(family);

                            return (
                                <button
                                    key={key || 'none'}
                                    type="button"
                                    aria-pressed={
                                        (form.data.font ?? '') === key
                                    }
                                    title={family ?? tr('Звичайний')}
                                    onClick={() => form.setData('font', key)}
                                    className={cn(
                                        'gc-solid-2 grid h-14 place-items-center rounded-xl text-2xl transition',
                                        (form.data.font ?? '') === key &&
                                            'ring-2 ring-[var(--gc-accent)]',
                                    )}
                                    style={
                                        family
                                            ? { fontFamily: `'${family}'` }
                                            : undefined
                                    }
                                >
                                    Gg
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            <label className="flex items-center gap-3 text-xs font-semibold text-[var(--gc-text-2)]">
                {tr('Свій колір ніку')}
                <input
                    type="color"
                    value={form.data.color || '#6b8afd'}
                    onChange={(e) => form.setData('color', e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded-lg border-0 bg-transparent"
                />
                {form.data.color && (
                    <button
                        type="button"
                        className="text-[var(--gc-text-2)] underline"
                        onClick={() => form.setData('color', '')}
                    >
                        {tr('Скинути')}
                    </button>
                )}
            </label>
            <EffectPicker
                label={tr('Анімація ніку')}
                value={form.data.fx ?? ''}
                options={options.effects}
                names={NAME_FX()}
                onChange={(value) => form.setData('fx', value)}
            />
            {options.themes && (
                <EffectPicker
                    label={tr('Ексклюзивна тема профілю')}
                    value={form.data.theme ?? ''}
                    options={Object.keys(options.themes)}
                    names={PROFILE_THEMES()}
                    onChange={(value) => form.setData('theme', value)}
                    preview={(key) => {
                        const colors = options.themes?.[key];

                        return (
                            <span
                                className={cn(
                                    'relative block h-12 w-full overflow-hidden rounded-lg',
                                    !colors && 'gc-solid-2',
                                )}
                                style={
                                    colors
                                        ? {
                                              backgroundImage: `radial-gradient(circle at 20% 20%, ${colors[0]} 0%, transparent 55%), radial-gradient(circle at 80% 30%, ${colors[1]} 0%, transparent 55%), radial-gradient(circle at 50% 100%, ${colors[2]} 0%, transparent 60%)`,
                                          }
                                        : undefined
                                }
                            >
                                {colors && (
                                    <span
                                        className={`profile-pattern profile-pattern-${THEME_PATTERN[key] ?? 'grid'}`}
                                    />
                                )}
                            </span>
                        );
                    }}
                />
            )}
            {!form.data.theme && (
                <AccentPicker
                    value={form.data.accent ?? ''}
                    accents={options.accents}
                    onChange={(value) => form.setData('accent', value)}
                    label={tr('Кольори сторінки профілю')}
                />
            )}
            <EffectPicker
                label={tr('Ефект шапки профілю')}
                value={form.data.header ?? ''}
                options={options.headers}
                names={HEADER_FX()}
                onChange={(value) => form.setData('header', value)}
                preview={(key) => (
                    <span className="gc-solid-2 relative block h-9 w-full overflow-hidden rounded-lg">
                        {key === 'aurora' && (
                            <span
                                className="profile-aurora absolute inset-x-0 bottom-0 h-2/3 [mask-image:linear-gradient(to_top,black,transparent)] opacity-60"
                                style={{
                                    backgroundImage: `linear-gradient(90deg, ${accentColors.join(', ')}, ${accentColors[0]})`,
                                }}
                            />
                        )}
                        {key === 'rim' && (
                            <span
                                className="profile-rim"
                                style={{
                                    backgroundImage: `linear-gradient(120deg, ${accentColors.join(', ')}, ${accentColors[0]})`,
                                }}
                            />
                        )}
                    </span>
                )}
            />
            <button
                type="submit"
                className={primary}
                disabled={form.processing}
            >
                {tr('Зберегти')}
            </button>
        </form>
    );
}

const NAME_FX = (): Record<string, string> => ({
    '': tr('Без анімації'),
    flow: tr('Перелив'),
    shine: tr('Відблиск'),
    neon: tr('Неон'),
    rainbow: tr('Веселка'),
});

const FRAME_MOTION = (): Record<string, string> => ({
    '': tr('Статична'),
    spin: tr('Перелив по колу'),
    pulse: tr('Дихання світла'),
    glint: tr('Відблиск'),
});

const PROFILE_THEMES = (): Record<string, string> => ({
    '': tr('Без теми'),
    glacier: tr('Льодовик'),
    midnight: tr('Північ'),
    sakura: tr('Сакура'),
    toxic: tr('Токсик'),
    ember: tr('Жар'),
    gold: tr('Золото'),
});

/** Візерунок теми (як у config/plus.php) — для прев’ю. */
const THEME_PATTERN: Record<string, string> = {
    glacier: 'grid',
    midnight: 'stars',
    sakura: 'waves',
    toxic: 'hex',
    ember: 'waves',
    gold: 'stars',
};

const HEADER_FX = (): Record<string, string> => ({
    '': tr('Без ефекту'),
    aurora: tr('Сяйво обкладинки'),
    rim: tr('Жива рамка'),
});

/** Вибір ефекту: «без ефекту» + варіанти з сервера (із прев’ю, якщо є). */
function EffectPicker({
    label,
    value,
    options,
    names,
    onChange,
    preview,
}: {
    label: string;
    value: string;
    options: string[];
    names: Record<string, string>;
    onChange: (value: string) => void;
    preview?: (key: string) => ReactNode;
}) {
    return (
        <div>
            <p className="mb-2 text-sm text-white/60">{label}</p>
            <div className="grid grid-cols-3 gap-2">
                {['', ...options].map((key) => (
                    <button
                        key={key || 'none'}
                        type="button"
                        aria-pressed={value === key}
                        onClick={() => onChange(key)}
                        className={cn(
                            'flex flex-col items-stretch gap-2 rounded-2xl p-2.5 text-xs font-medium transition',
                            value === key
                                ? 'border-indigo-400/60 bg-indigo-500/10'
                                : 'text-white/65 hover:border-white/25',
                        )}
                    >
                        {preview?.(key)}
                        {names[key] ?? key}
                    </button>
                ))}
            </div>
        </div>
    );
}

export function AccentPicker({
    value,
    accents,
    onChange,
    label,
}: {
    value: string;
    accents: Record<string, string[]>;
    onChange: (value: string) => void;
    label: string;
}) {
    return (
        <div>
            <p className="mb-2 text-sm text-white/60">{label}</p>
            <div className="flex flex-wrap gap-2">
                <Swatch
                    colors={['#ffffff22']}
                    active={!value}
                    onClick={() => onChange('')}
                    label={tr('Стандартні')}
                />
                {Object.entries(accents).map(([key, colors]) => (
                    <Swatch
                        key={key}
                        colors={colors.slice(0, 3)}
                        active={value === key}
                        onClick={() => onChange(key)}
                        label={key}
                    />
                ))}
            </div>
        </div>
    );
}
