import { useForm } from '@inertiajs/react';
import {
    BellRing,
    CalendarClock,
    Hand,
    Headphones,
    LayoutGrid,
    Mic,
    SlidersHorizontal,
    CalendarDays,
    Check,
    Coins,
    Crown,
    MessageCircle,
    Newspaper,
    ScrollText,
    Settings,
    Trophy,
} from 'lucide-react';

import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

import {
    FeatureTile,
    SaveBar,
    SettingsAnchor,
    SettingsNav,
} from '@/components/gc/settings-kit';
import type { LucideIcon } from 'lucide-react';
import { tr } from '@/lib/i18n';

import { FamilyAiHelper } from '@/components/families/ai-helper';

import { Card, area, btn, input } from '@/components/clans/page/shared';
import type { Props } from '@/components/clans/page/shared';

/** Іконки розділів клану в налаштуваннях. */
const FEATURE_ICONS: Record<string, LucideIcon> = {
    news: Newspaper,
    events: CalendarDays,
    treasury: Coins,
    voice: Mic,
    chat: MessageCircle,
    rating: Trophy,
    rules: ScrollText,
    shifts: CalendarClock,
};

export function SettingsTab({
    base,
    clan,
    features,
    joinModes,
    settings,
    permissions,
    logs,
    isOwner,
    myRank,
}: {
    base: string;
    clan: Props['clan'];
    features: Props['features'];
    joinModes: Record<string, string>;
    settings: NonNullable<Props['settings']>;
    permissions: Props['permissions'];
    logs: Props['logs'];
    isOwner: boolean;
    myRank: number;
}) {
    const form = useForm({
        ...settings,
        description: settings.description ?? '',
        rules: settings.rules ?? '',
        questions: [0, 1, 2].map((index) => settings.questions?.[index] ?? ''),
        features: clan.features,
        rank_titles: [1, 2, 3, 4, 5].map((r) => clan.rank_titles[r] ?? ''),
        permissions: permissions?.matrix ?? {},
        settings: { ...clan.options } as Record<string, boolean | number>,
        logo: null as File | null,
    });
    const opt = (key: string, value: boolean | number) =>
        form.setData('settings', { ...form.data.settings, [key]: value });
    const save = () =>
        form.post(`${base}/settings`, {
            preserveScroll: true,
            forceFormData: true,
        });
    const toggleFeature = (key: string) =>
        form.setData(
            'features',
            form.data.features.includes(key)
                ? form.data.features.filter((f) => f !== key)
                : [...form.data.features, key],
        );
    const togglePerm = (perm: string, rank: number) => {
        const current = form.data.permissions[perm] ?? [];
        form.setData('permissions', {
            ...form.data.permissions,
            [perm]: current.includes(rank)
                ? current.filter((r) => r !== rank)
                : [...current, rank],
        });
    };

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                save();
            }}
            className="space-y-4"
        >
            <SettingsNav
                items={[
                    { id: 'clan-main', label: tr('Основне'), icon: Settings },
                    {
                        id: 'clan-sections',
                        label: tr('Розділи'),
                        icon: LayoutGrid,
                    },
                    {
                        id: 'clan-functions',
                        label: tr('Функції'),
                        icon: SlidersHorizontal,
                    },
                    {
                        id: 'clan-ranks',
                        label: tr('Ранги й права'),
                        icon: Crown,
                    },
                    ...(logs.length > 0
                        ? [
                              {
                                  id: 'clan-log',
                                  label: tr('Журнал'),
                                  icon: ScrollText,
                              },
                          ]
                        : []),
                ]}
            />
            <SettingsAnchor id="clan-main">
                <Card title={tr('Основне')} icon={Settings}>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px_160px]">
                        <input
                            value={form.data.name}
                            maxLength={60}
                            onChange={(e) =>
                                form.setData('name', e.target.value)
                            }
                            className={input}
                            aria-label={tr('Назва')}
                        />
                        <input
                            value={form.data.tag}
                            maxLength={6}
                            onChange={(e) =>
                                form.setData(
                                    'tag',
                                    e.target.value.toUpperCase(),
                                )
                            }
                            className={input}
                            aria-label={tr('Тег')}
                        />
                        <input
                            value={form.data.currency}
                            maxLength={24}
                            onChange={(e) =>
                                form.setData('currency', e.target.value)
                            }
                            className={input}
                            aria-label={tr('Валюта внесків')}
                            placeholder={tr('Валюта внесків')}
                        />
                    </div>
                    <textarea
                        value={form.data.description}
                        rows={3}
                        maxLength={1000}
                        onChange={(e) =>
                            form.setData('description', e.target.value)
                        }
                        placeholder={tr('Опис')}
                        className={cn(area, 'mt-2')}
                    />
                    <div className="mt-2">
                        <FamilyAiHelper<{ text: string }>
                            url={`/clans/${clan.slug}/ai/rules`}
                            field="brief"
                            multiline
                            label={tr('Статут від помічника')}
                            placeholder={tr(
                                'Що важливо: вступ, події, внески, поведінка… Помічник врахує опис і ранги.',
                            )}
                            button={tr('Написати')}
                            onResult={(r) => form.setData('rules', r.text)}
                        />
                    </div>
                    <textarea
                        value={form.data.rules}
                        rows={4}
                        maxLength={10000}
                        onChange={(e) => form.setData('rules', e.target.value)}
                        placeholder={tr('Статут (розділ «Статут»)')}
                        className={cn(area, 'mt-2')}
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        {Object.entries(joinModes).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => form.setData('join_mode', key)}
                                className={cn(
                                    'rounded-xl px-3 py-1.5 text-sm',
                                    form.data.join_mode === key
                                        ? 'bg-sky-500 text-white'
                                        : 'gc-solid-2 text-white/65',
                                )}
                            >
                                {label}
                            </button>
                        ))}
                        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-sm text-white/70">
                            {tr('Логотип')}
                            <input
                                type="file"
                                accept="image/*"
                                className="text-xs"
                                onChange={(e) =>
                                    form.setData(
                                        'logo',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                            />
                        </label>
                    </div>
                    <div className="mt-3 space-y-2">
                        <p className="text-xs text-white/45">
                            {tr('Питання в заявці')}
                        </p>
                        {[0, 1, 2].map((index) => (
                            <input
                                key={index}
                                value={form.data.questions[index] ?? ''}
                                maxLength={80}
                                onChange={(e) => {
                                    const next = [...form.data.questions];
                                    next[index] = e.target.value;
                                    form.setData('questions', next);
                                }}
                                placeholder={tr('Питання {n}', {
                                    n: index + 1,
                                })}
                                className={input}
                                aria-label={tr('Питання {n}', { n: index + 1 })}
                            />
                        ))}
                    </div>
                </Card>
            </SettingsAnchor>

            <SettingsAnchor id="clan-sections">
                <Card title={tr('Розділи')} icon={LayoutGrid}>
                    <p className="mb-3 text-xs text-white/45">
                        {tr(
                            'Вимкнений розділ зникає з вкладок для всіх учасників. Дані зберігаються — увімкніть, і все повернеться.',
                        )}
                    </p>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {Object.entries(features).map(([key, f]) => (
                            <FeatureTile
                                key={key}
                                icon={FEATURE_ICONS[key] ?? LayoutGrid}
                                label={f.label}
                                text={f.text}
                                on={form.data.features.includes(key)}
                                onChange={() => toggleFeature(key)}
                            />
                        ))}
                    </div>
                </Card>
            </SettingsAnchor>

            <SettingsAnchor id="clan-functions">
                <Card title={tr('Функції')} icon={SlidersHorizontal}>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        <FeatureTile
                            icon={Crown}
                            label={tr('Гравець місяця')}
                            text={tr(
                                'Учасники голосують, переможця оголошуємо 1-го числа',
                            )}
                            on={form.data.settings.mvp !== false}
                            onChange={(v) => opt('mvp', v)}
                        />
                        <FeatureTile
                            icon={Trophy}
                            label={tr('Турнірна сітка')}
                            text={tr('Жива сітка на 4 команди в заходах клану')}
                            on={form.data.settings.bracket !== false}
                            onChange={(v) => opt('bracket', v)}
                        />
                        <FeatureTile
                            icon={BellRing}
                            label={tr('Нагадування неактивним')}
                            text={tr(
                                'Кнопка «Нагадати» біля тих, хто не заходив 2 тижні',
                            )}
                            on={form.data.settings.nudge !== false}
                            onChange={(v) => opt('nudge', v)}
                        />
                        <FeatureTile
                            icon={Headphones}
                            label={tr('Слухати разом')}
                            text={tr(
                                'Спільна музична кімната на сторінці клану',
                            )}
                            on={form.data.settings.listen !== false}
                            onChange={(v) => opt('listen', v)}
                        />
                    </div>
                    {form.data.features.includes('shifts') && (
                        <div className="mt-4 space-y-2">
                            <p className="text-xs font-semibold text-white/55">
                                {tr('Зміни')}
                            </p>
                            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                <FeatureTile
                                    icon={Hand}
                                    label={tr('Самі беруть вільні зміни')}
                                    text={tr(
                                        'Вимкніть, щоб зміни призначало лише керівництво',
                                    )}
                                    on={
                                        form.data.settings.shifts_self_claim !==
                                        false
                                    }
                                    onChange={(v) =>
                                        opt('shifts_self_claim', v)
                                    }
                                />
                                <FeatureTile
                                    icon={BellRing}
                                    label={tr('Нагадування про зміну')}
                                    text={tr('Сповіщення за годину до початку')}
                                    on={
                                        form.data.settings.shifts_remind !==
                                        false
                                    }
                                    onChange={(v) => opt('shifts_remind', v)}
                                />
                            </div>
                            <label className="gc-solid-2 flex items-center justify-between gap-3 rounded-2xl p-3 text-sm text-white/70">
                                {tr(
                                    'Ліміт змін на людину за тиждень (0 — без ліміту)',
                                )}
                                <input
                                    type="number"
                                    min={0}
                                    max={21}
                                    value={Number(
                                        form.data.settings.shifts_week_limit ??
                                            0,
                                    )}
                                    onChange={(e) =>
                                        opt(
                                            'shifts_week_limit',
                                            Math.max(
                                                0,
                                                Math.min(
                                                    21,
                                                    Number(e.target.value) || 0,
                                                ),
                                            ),
                                        )
                                    }
                                    className={cn(
                                        input,
                                        'h-9 w-20 text-center',
                                    )}
                                />
                            </label>
                        </div>
                    )}
                </Card>
            </SettingsAnchor>

            <SettingsAnchor id="clan-ranks">
                <Card title={tr('Ранги й права')} icon={Crown}>
                    <div className="mb-3">
                        <FamilyAiHelper<{ ranks: Record<string, string> }>
                            url={`/clans/${clan.slug}/ai/ranks`}
                            field="style"
                            label={tr('Назви рангів у вашому стилі')}
                            placeholder={tr(
                                'Напр.: лицарський орден, космічний флот, піратська команда',
                            )}
                            button={tr('Придумати')}
                            onResult={(r) =>
                                form.setData(
                                    'rank_titles',
                                    form.data.rank_titles.map(
                                        (t, i) => r.ranks[String(i + 1)] ?? t,
                                    ),
                                )
                            }
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                        {form.data.rank_titles.map((t, i) => (
                            <label key={i}>
                                <span className="mb-1 block text-xs text-white/45">
                                    {tr('Ранг')} {i + 1}
                                </span>
                                <input
                                    value={t}
                                    maxLength={24}
                                    onChange={(e) =>
                                        form.setData(
                                            'rank_titles',
                                            form.data.rank_titles.map((x, j) =>
                                                j === i ? e.target.value : x,
                                            ),
                                        )
                                    }
                                    className={cn(input, 'h-9 text-xs')}
                                />
                            </label>
                        ))}
                    </div>
                    {permissions && (
                        <div className="mt-4 overflow-x-auto">
                            <table className="w-full min-w-[480px] text-xs">
                                <thead>
                                    <tr className="text-white/40">
                                        <th className="py-2 text-left font-medium">
                                            {tr('Право')}
                                        </th>
                                        {[1, 2, 3, 4].map((r) => (
                                            <th
                                                key={r}
                                                className="w-9 py-2 font-medium"
                                            >
                                                {r}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {Object.entries(permissions.labels).map(
                                        ([perm, label]) => (
                                            <tr key={perm} className=" ">
                                                <td className="py-2 pr-2 text-white/70">
                                                    {label}
                                                </td>
                                                {[1, 2, 3, 4].map((r) => {
                                                    const on = (
                                                        form.data.permissions[
                                                            perm
                                                        ] ?? []
                                                    ).includes(r);
                                                    const locked =
                                                        !isOwner && r >= myRank;

                                                    return (
                                                        <td
                                                            key={r}
                                                            className="text-center"
                                                        >
                                                            <button
                                                                type="button"
                                                                disabled={
                                                                    locked
                                                                }
                                                                onClick={() =>
                                                                    togglePerm(
                                                                        perm,
                                                                        r,
                                                                    )
                                                                }
                                                                className={cn(
                                                                    'size-6 rounded-md disabled:opacity-30',
                                                                    on
                                                                        ? 'bg-sky-500 text-white'
                                                                        : 'gc-solid-2',
                                                                )}
                                                                aria-label={tr(
                                                                    '{label}: ранг {r}',
                                                                    {
                                                                        label,
                                                                        r,
                                                                    },
                                                                )}
                                                            >
                                                                {on && (
                                                                    <Check className="mx-auto size-3.5" />
                                                                )}
                                                            </button>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ),
                                    )}
                                </tbody>
                            </table>
                            <p className="mt-2 text-xs text-white/40">
                                {tr(
                                    'Ранг 5 (лідер) і засновник мають усі права.',
                                )}
                            </p>
                        </div>
                    )}
                </Card>
            </SettingsAnchor>

            <button
                type="submit"
                disabled={form.processing}
                className={cn(btn, 'w-full')}
            >
                {tr('Зберегти налаштування')}
            </button>
            <SaveBar
                dirty={form.isDirty}
                processing={form.processing}
                onSave={save}
                onReset={() => form.reset()}
            />

            {logs.length > 0 && (
                <SettingsAnchor id="clan-log">
                    <Card title={tr('Журнал дій')} icon={ScrollText}>
                        {logs.map((l) => (
                            <p
                                key={l.id}
                                className="py-1 text-xs text-white/60"
                            >
                                <span className="text-white/40">
                                    {timeAgo(l.created_at)}
                                </span>{' '}
                                · {l.actor ?? tr('Система')}: {l.text}
                            </p>
                        ))}
                    </Card>
                </SettingsAnchor>
            )}
        </form>
    );
}
