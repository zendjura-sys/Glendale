import { router, useForm } from '@inertiajs/react';
import {
    Bookmark,
    BookmarkPlus,
    Briefcase,
    Coins,
    FilePen,
    ImagePlus,
    Swords,
    User,
    UserPlus,
    X,
    MoreHorizontal,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { FieldError, inputClass } from '@/components/servers/server-form';
import { toMinor, uah } from '@/lib/money';
import { cn } from '@/lib/utils';
import type {
    ReportConfig,
    ReportDraft,
    ReportTemplate,
    ReportType,
    RosterEntry,
} from '@/types';
import { btnGhost, btnPrimary, kyivDate, textareaClass } from './ui';
import { FamilyAiHelper } from './ai-helper';
import { DictateButton } from './dictate-button';
import { tr } from '@/lib/i18n';

type Tier = 'light' | 'medium' | 'heavy';

type Form = {
    type: ReportType;
    for: 'self' | 'friend';
    beneficiary_id: number | '';
    event_date: string;
    wins: number;
    losses: number;
    hours: number[];
    tier: Tier;
    count: number;
    amount: string;
    description: string;
    proofs: File[];
    draft_id: number | null;
};

const typeIcons: Record<ReportType, LucideIcon> = {
    bizwar: Swords,
    contract: Briefcase,
    investment: Coins,
    other: MoreHorizontal,
};

const dayOptions = (min: string, today: string) => {
    const days: string[] = [];
    const cursor = new Date(`${today}T12:00:00Z`);
    const floor = new Date(`${min}T12:00:00Z`);
    while (cursor >= floor && days.length < 7) {
        days.push(cursor.toISOString().slice(0, 10));
        cursor.setUTCDate(cursor.getUTCDate() - 1);
    }

    return days;
};

export function ReportForm({
    action,
    config,
    usage,
    roster,
    meId,
    allowed,
    onDone,
    draft,
    draftsOn = false,
}: {
    action: string;
    config: ReportConfig;
    usage: Record<string, Record<Tier, number>>;
    roster: RosterEntry[];
    meId: number;
    allowed: ReportType[];
    onDone?: () => void;
    /** Продовжуємо чернетку: її поля й кадри вже у формі (передавайте key, щоб форма оновилась). */
    draft?: ReportDraft;
    draftsOn?: boolean;
}) {
    const saved = draft?.data;
    const form = useForm<Form>({
        type:
            draft && allowed.includes(draft.type)
                ? draft.type
                : (allowed[0] ?? 'other'),
        for: saved?.for ?? 'self',
        beneficiary_id: saved?.beneficiary_id
            ? Number(saved.beneficiary_id)
            : '',
        event_date: draft && !draft.expired ? draft.event_date : config.today,
        wins: Number(saved?.wins ?? 0),
        losses: Number(saved?.losses ?? 0),
        hours: (saved?.hours ?? []).map(Number),
        tier: saved?.tier ?? 'light',
        count: Number(saved?.count ?? 1),
        amount: saved?.amount != null ? String(saved.amount) : '',
        description: draft?.description ?? '',
        proofs: [],
        draft_id: draft?.id ?? null,
    });
    const { data, setData, errors } = form;
    const shots = draft?.shots ?? [];
    const fileRef = useRef<HTMLInputElement>(null);
    const [previews, setPreviews] = useState<string[]>([]);

    useEffect(() => {
        const urls = data.proofs.map((f) => URL.createObjectURL(f));
        setPreviews(urls);

        return () => urls.forEach((u) => URL.revokeObjectURL(u));
    }, [data.proofs]);

    const days = dayOptions(config.min_date, config.today);
    const used =
        data.for === 'self' ? (usage[data.event_date]?.[data.tier] ?? 0) : null;
    const left =
        used === null ? null : Math.max(0, config.contract_limit - used);

    const reward = useMemo(() => {
        const r = config.rates;
        switch (data.type) {
            case 'bizwar':
                return toMinor(
                    data.wins * (r.bizwar_win ?? 0) +
                        data.losses * (r.bizwar_loss ?? 0),
                );
            case 'contract':
                return toMinor(data.count * (r[`contract_${data.tier}`] ?? 0));
            case 'investment':
                return Math.floor(
                    (toMinor(data.amount || 0) *
                        Math.round((r.investment_cashback ?? 0) * 100)) /
                        10000,
                );
            default:
                return null;
        }
    }, [data, config.rates]);

    const toggleHour = (h: number) =>
        setData(
            'hours',
            data.hours.includes(h)
                ? data.hours.filter((x) => x !== h)
                : [...data.hours, h].sort((a, b) => a - b),
        );

    const room = config.max_proofs - shots.length;
    const addFiles = (files: FileList | null) => {
        const images = Array.from(files ?? []).filter((f) =>
            ['image/png', 'image/jpeg', 'image/webp'].includes(f.type),
        );
        if (images.length === 0) return;
        setData((d) => ({
            ...d,
            proofs: [...d.proofs, ...images].slice(0, room),
        }));
    };
    const rootRef = useRef<HTMLDivElement>(null);
    const [over, setOver] = useState(false);
    const onPaste = useEffectEvent((event: ClipboardEvent) => {
        const root = rootRef.current;
        const files = event.clipboardData?.files;
        // Форма буває схована (телефон) або під вікном: скриншот бере лише та, що видна зверху.
        const top = [...document.querySelectorAll('[role="dialog"]')].at(-1);
        if (!root?.offsetParent || !files?.length) return;
        if (top && !top.contains(root)) return;
        event.preventDefault();
        addFiles(files);
    });
    useEffect(() => {
        document.addEventListener('paste', onPaste);

        return () => document.removeEventListener('paste', onPaste);
    }, []);

    const submit = () =>
        form.post(action, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                form.reset(
                    'wins',
                    'losses',
                    'hours',
                    'count',
                    'amount',
                    'description',
                    'proofs',
                );
                onDone?.();
            },
        });

    const saveDraft = () =>
        form.post(draft ? `${action}/drafts/${draft.id}` : `${action}/drafts`, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onDone?.();
            },
        });

    const friends = roster.filter((m) => m.id !== meId);
    const templates = config.templates ?? [];
    const [naming, setNaming] = useState<string | null>(null);

    // Шаблон заповнює форму; дата й докази лишаються поточні.
    const apply = (t: ReportTemplate) => {
        form.setData((d) => ({
            ...d,
            type: allowed.includes(t.type) ? t.type : d.type,
            for: t.for ?? d.for,
            beneficiary_id: t.beneficiary_id ?? d.beneficiary_id,
            wins: t.wins ?? 0,
            losses: t.losses ?? 0,
            hours: t.hours ?? [],
            tier: t.tier ?? d.tier,
            count: t.count ?? 1,
            amount: t.amount !== undefined ? String(t.amount) : '',
            description: t.description ?? '',
        }));
    };

    const saveTemplate = () => {
        const name = (naming ?? '').trim();
        if (!name) return;
        router.post(
            `${action}/templates`,
            {
                name,
                type: data.type,
                for: data.for,
                beneficiary_id: data.beneficiary_id || null,
                wins: data.type === 'bizwar' ? data.wins : null,
                losses: data.type === 'bizwar' ? data.losses : null,
                hours: data.type === 'bizwar' ? data.hours : null,
                tier: data.type === 'contract' ? data.tier : null,
                count: data.type === 'contract' ? data.count : null,
                amount:
                    data.type === 'investment' && data.amount
                        ? data.amount
                        : null,
                description: data.description || null,
            },
            { preserveScroll: true, onSuccess: () => setNaming(null) },
        );
    };

    return (
        <div ref={rootRef} className="space-y-4">
            {templates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs text-white/45">
                        {tr('Шаблони:')}
                    </span>
                    {templates.map((t, i) => (
                        <span
                            key={`${t.name}-${i}`}
                            className="gc-solid-2 inline-flex items-center rounded-full text-sm"
                        >
                            <button
                                type="button"
                                onClick={() => apply(t)}
                                className="inline-flex items-center gap-1.5 py-1.5 pr-1 pl-3 text-white/80 hover:text-white"
                            >
                                <Bookmark className="size-3.5" />
                                {t.name}
                            </button>
                            <button
                                type="button"
                                aria-label={tr('Видалити шаблон {name}', {
                                    name: t.name,
                                })}
                                onClick={() =>
                                    router.delete(`${action}/templates/${i}`, {
                                        preserveScroll: true,
                                    })
                                }
                                className="py-1.5 pr-2.5 pl-1 text-white/35 hover:text-rose-400"
                            >
                                <X className="size-3.5" />
                            </button>
                        </span>
                    ))}
                </div>
            )}
            <FamilyAiHelper<{
                type: ReportType;
                tier: Tier | null;
                count: number;
                event_date: string;
                note: string;
            }>
                url={`/f/${action.split('/')[2] ?? ''}/ai/report`}
                field="text"
                label={tr('Опишіть словами — помічник заповнить звіт')}
                placeholder={tr('Напр.: вчора зробили 3 середні контракти')}
                button={tr('Заповнити')}
                onResult={(r) => {
                    if (allowed.includes(r.type)) form.setData('type', r.type);
                    if (r.tier) form.setData('tier', r.tier);
                    form.setData('count', r.count);
                    if (days.includes(r.event_date)) {
                        form.setData('event_date', r.event_date);
                    }
                    if (r.note) form.setData('description', r.note);
                }}
            />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(Object.keys(config.types) as ReportType[]).map((type) => {
                    const Icon = typeIcons[type];
                    const enabled = allowed.includes(type);

                    return (
                        <button
                            key={type}
                            type="button"
                            disabled={!enabled}
                            title={
                                enabled
                                    ? undefined
                                    : tr(
                                          'Ваш ранг не може подавати цей тип звіту',
                                      )
                            }
                            onClick={() => setData('type', type)}
                            className={cn(
                                'flex h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-30',
                                data.type === type
                                    ? 'bg-[var(--gc-own)] text-[var(--gc-accent)]'
                                    : 'gc-solid-2 text-white/60 hover:text-white',
                            )}
                        >
                            <Icon className="size-4" />
                            {config.types[type]}
                        </button>
                    );
                })}
            </div>
            <FieldError message={errors.type} />

            <div>
                <div className="gc-solid-2 grid grid-cols-2 gap-1 rounded-2xl p-1">
                    {(
                        [
                            ['self', tr('За себе'), User],
                            ['friend', tr('За друга'), UserPlus],
                        ] as const
                    ).map(([value, label, Icon]) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() => setData('for', value)}
                            className={cn(
                                'flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-medium transition',
                                data.for === value
                                    ? 'bg-[var(--gc-text)] text-[var(--gc-l1)]'
                                    : 'text-white/50 hover:text-white',
                            )}
                        >
                            <Icon className="size-4" /> {label}
                        </button>
                    ))}
                </div>
                {data.for === 'friend' && (
                    <div className="mt-2">
                        <select
                            aria-label={tr('Кому допомогли')}
                            value={data.beneficiary_id}
                            onChange={(e) =>
                                setData(
                                    'beneficiary_id',
                                    e.target.value
                                        ? Number(e.target.value)
                                        : '',
                                )
                            }
                            className={cn(inputClass, '[color-scheme:dark]')}
                        >
                            <option value="">{tr('Оберіть учасника…')}</option>
                            {friends.map((m) => (
                                <option key={m.id} value={m.id}>
                                    {m.display} {tr('· ранг')} {m.rank}
                                </option>
                            ))}
                        </select>
                        <p className="mt-1 text-xs text-white/40">
                            {tr(
                                'Винагорода піде на рахунок друга, а ви будете вказані як автор звіту.',
                            )}
                        </p>
                        <FieldError message={errors.beneficiary_id} />
                    </div>
                )}
            </div>

            <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-white/60">
                        {tr('Дата події')}
                    </span>
                    <span className="text-white/35">
                        {tr('Звіт приймається')} {config.deadline_hours}{' '}
                        {tr('год')}
                    </span>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {days.map((d, i) => (
                        <button
                            key={d}
                            type="button"
                            onClick={() => setData('event_date', d)}
                            className={cn(
                                'h-10 shrink-0 rounded-xl px-3.5 text-sm font-medium transition',
                                data.event_date === d
                                    ? 'bg-[var(--gc-accent-strong)] text-[#fff]'
                                    : 'gc-solid-2 text-white/60 hover:text-white',
                            )}
                        >
                            {i === 0
                                ? tr('Сьогодні')
                                : i === 1
                                  ? tr('Вчора')
                                  : kyivDate(d)}
                        </button>
                    ))}
                </div>
                <FieldError message={errors.event_date} />
            </div>

            {data.type === 'bizwar' && (
                <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                        <Stepper
                            label={tr('Перемоги')}
                            value={data.wins}
                            onChange={(v) => setData('wins', v)}
                            tone="text-emerald-400"
                            hint={uah(toMinor(config.rates.bizwar_win ?? 0))}
                        />
                        <Stepper
                            label={tr('Поразки')}
                            value={data.losses}
                            onChange={(v) => setData('losses', v)}
                            tone="text-red-400"
                            hint={uah(toMinor(config.rates.bizwar_loss ?? 0))}
                        />
                    </div>
                    <FieldError message={errors.wins} />
                    <div>
                        <div className="mb-1.5 text-xs font-medium text-white/60">
                            {tr('Години бізварів')}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {config.hours.map((h) => (
                                <button
                                    key={h}
                                    type="button"
                                    onClick={() => toggleHour(h)}
                                    className={cn(
                                        'h-9 w-14 rounded-lg text-sm tabular-nums transition',
                                        data.hours.includes(h)
                                            ? 'bg-[var(--gc-own)] font-semibold text-[var(--gc-accent)]'
                                            : 'gc-solid-2 text-white/55 hover:text-white',
                                    )}
                                >
                                    {h}:00
                                </button>
                            ))}
                        </div>
                        <FieldError message={errors.hours} />
                    </div>
                </div>
            )}

            {data.type === 'contract' && (
                <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2">
                        {(Object.keys(config.tiers) as Tier[]).map((tier) => (
                            <button
                                key={tier}
                                type="button"
                                onClick={() => setData('tier', tier)}
                                className={cn(
                                    'rounded-2xl px-2 py-2.5 text-center transition',
                                    data.tier === tier
                                        ? 'bg-[var(--gc-own)] text-white'
                                        : 'gc-solid-2 text-white/55 hover:text-white',
                                )}
                            >
                                <div className="text-sm font-semibold">
                                    {config.tiers[tier]}
                                </div>
                                <div className="text-xs text-white/45">
                                    {uah(
                                        toMinor(
                                            config.rates[`contract_${tier}`] ??
                                                0,
                                        ),
                                    )}
                                </div>
                            </button>
                        ))}
                    </div>
                    <Stepper
                        label={tr('Кількість')}
                        value={data.count}
                        min={1}
                        max={left ?? config.contract_limit}
                        onChange={(v) => setData('count', v)}
                        hint={
                            left === null
                                ? tr('Ліміт {contract_limit} на день', {
                                      contract_limit: config.contract_limit,
                                  })
                                : tr(
                                      'Сьогодні використано {used}/{contract_limit}',
                                      {
                                          used,
                                          contract_limit: config.contract_limit,
                                      },
                                  )
                        }
                    />
                    {left === 0 && (
                        <p className="text-xs text-red-400">
                            {tr(
                                'Ліміт контрактів цього рівня на обрану дату вичерпано.',
                            )}
                        </p>
                    )}
                    <FieldError message={errors.count ?? errors.tier} />
                </div>
            )}

            {data.type === 'investment' && (
                <div>
                    <div className="mb-1.5 text-xs font-medium text-white/60">
                        {tr('Сума інвестиції в скарбницю, ₴')}
                    </div>
                    <input
                        inputMode="decimal"
                        value={data.amount}
                        onChange={(e) => setData('amount', e.target.value)}
                        placeholder="50 000"
                        className={cn(inputClass, 'text-lg font-semibold')}
                    />
                    <FieldError message={errors.amount} />
                </div>
            )}

            <div className="relative">
                <textarea
                    value={data.description}
                    onChange={(e) => setData('description', e.target.value)}
                    rows={data.type === 'other' ? 3 : 2}
                    placeholder={
                        data.type === 'other'
                            ? tr(
                                  'Що саме зроблено? Офіцер визначить винагороду.',
                              )
                            : tr('Коментар (необов’язково)')
                    }
                    className={cn(textareaClass, 'pr-12')}
                />
                <DictateButton
                    className="absolute top-2 right-2"
                    onText={(t) =>
                        setData(
                            'description',
                            data.description
                                ? `${data.description.trimEnd()} ${t}`
                                : t,
                        )
                    }
                />
                <FieldError message={errors.description} />
            </div>

            <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-white/60">
                        {tr('Скриншоти-докази')}
                        {config.require_proof && (
                            <span className="text-red-400"> *</span>
                        )}
                    </span>
                    <span className="text-white/35">
                        {shots.length + data.proofs.length}/{config.max_proofs}
                    </span>
                </div>
                {data.proofs.length < room && (
                    <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setOver(true);
                        }}
                        onDragLeave={() => setOver(false)}
                        onDrop={(e) => {
                            e.preventDefault();
                            setOver(false);
                            addFiles(e.dataTransfer.files);
                        }}
                        className={cn(
                            'flex w-full items-center gap-3 rounded-2xl p-3 text-left transition',
                            over
                                ? 'bg-[var(--gc-own)]'
                                : 'bg-[var(--gc-l2)] hover:bg-[var(--gc-l3)]',
                        )}
                    >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--gc-l3)] text-[var(--gc-accent)]">
                            <ImagePlus className="size-5" />
                        </span>
                        <span className="min-w-0">
                            <span className="block text-sm font-semibold text-white">
                                {tr('Додати скриншоти')}
                            </span>
                            <span className="hidden text-xs text-white/60 [@media(hover:hover)]:block">
                                {tr('Перетягніть сюди або вставте: Ctrl+V')}
                            </span>
                        </span>
                    </button>
                )}
                <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
                    {shots.map((shot) => (
                        <div
                            key={shot.id}
                            className="relative size-20 overflow-hidden rounded-xl"
                        >
                            <a href={shot.url} target="_blank" rel="noreferrer">
                                <img
                                    loading="lazy"
                                    decoding="async"
                                    src={shot.url}
                                    alt={tr('Кадр із чернетки')}
                                    className="size-full object-cover"
                                />
                            </a>
                            <button
                                type="button"
                                onClick={() =>
                                    router.delete(shot.url, {
                                        preserveScroll: true,
                                        preserveState: true,
                                    })
                                }
                                className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/70 text-white"
                                aria-label={tr('Прибрати')}
                            >
                                <X className="size-3.5" />
                            </button>
                        </div>
                    ))}
                    {previews.map((src, i) => (
                        <div
                            key={src}
                            className="relative size-20 overflow-hidden rounded-xl"
                        >
                            <img
                                loading="lazy"
                                decoding="async"
                                src={src}
                                alt=""
                                className="size-full object-cover"
                            />
                            <button
                                type="button"
                                onClick={() =>
                                    setData(
                                        'proofs',
                                        data.proofs.filter((_, j) => j !== i),
                                    )
                                }
                                className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/70 text-white"
                                aria-label={tr('Прибрати')}
                            >
                                <X className="size-3.5" />
                            </button>
                        </div>
                    ))}
                </div>
                <input
                    ref={fileRef}
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                        addFiles(e.target.files);
                        e.target.value = '';
                    }}
                />
                <FieldError
                    message={
                        errors.proofs ??
                        Object.entries(errors).find(([k]) =>
                            k.startsWith('proofs.'),
                        )?.[1]
                    }
                />
            </div>

            <FieldError message={(errors as Record<string, string>).draft} />
            <div className="gc-solid-2 flex flex-wrap items-center gap-3 rounded-2xl p-3">
                <div className="min-w-0 flex-1">
                    <div className="text-xs text-white/40">
                        {tr('Очікувана винагорода')}
                    </div>
                    <div className="font-display text-xl font-bold text-emerald-400">
                        {reward === null ? tr('визначить офіцер') : uah(reward)}
                    </div>
                </div>
                {naming === null ? (
                    <button
                        type="button"
                        onClick={() => setNaming('')}
                        title={tr('Зберегти як шаблон')}
                        aria-label={tr('Зберегти як шаблон')}
                        className="gc-solid-2 inline-flex size-12 items-center justify-center rounded-2xl text-white/60 hover:text-white"
                    >
                        <BookmarkPlus className="size-5" />
                    </button>
                ) : (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveTemplate();
                        }}
                        className="flex items-center gap-1.5"
                    >
                        <input
                            autoFocus
                            value={naming}
                            maxLength={40}
                            onChange={(e) => setNaming(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') setNaming(null);
                            }}
                            placeholder={tr('Назва шаблону')}
                            aria-label={tr('Назва шаблону')}
                            className={cn(inputClass, 'h-12 w-40')}
                        />
                        <button
                            type="submit"
                            disabled={!naming.trim()}
                            className={cn(btnPrimary, 'h-12 px-4')}
                        >
                            {tr('Зберегти')}
                        </button>
                    </form>
                )}
                {draftsOn && (
                    <button
                        type="button"
                        onClick={saveDraft}
                        disabled={form.processing}
                        className={cn(btnGhost, 'h-12 px-4 sm:h-12')}
                    >
                        <FilePen className="size-4" />
                        {tr('Зберегти чернетку')}
                    </button>
                )}
                <button
                    type="button"
                    onClick={submit}
                    disabled={
                        form.processing ||
                        (data.type === 'contract' && left === 0) ||
                        (data.for === 'friend' && !data.beneficiary_id)
                    }
                    className={cn(btnPrimary, 'h-12 px-6')}
                >
                    {form.processing ? tr('Надсилаємо…') : tr('Надіслати звіт')}
                </button>
            </div>
        </div>
    );
}

function Stepper({
    label,
    value,
    onChange,
    min = 0,
    max = 40,
    hint,
    tone = 'text-white',
}: {
    label: string;
    value: number;
    onChange: (v: number) => void;
    min?: number;
    max?: number;
    hint?: string;
    tone?: string;
}) {
    const set = (v: number) => onChange(Math.max(min, Math.min(max, v)));

    return (
        <div className="gc-solid-2 rounded-2xl p-2.5">
            <div className="flex items-center justify-between px-1 text-xs">
                <span className="font-medium text-white/60">{label}</span>
                {hint && <span className="text-white/35">{hint}</span>}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => set(value - 1)}
                    className="size-10 rounded-xl bg-[var(--gc-l3)] text-lg text-white/80 hover:text-white"
                >
                    −
                </button>
                <div
                    className={cn(
                        'flex-1 text-center font-display text-2xl font-bold tabular-nums',
                        tone,
                    )}
                >
                    {value}
                </div>
                <button
                    type="button"
                    onClick={() => set(value + 1)}
                    className="size-10 rounded-xl bg-[var(--gc-l3)] text-lg text-white/80 hover:text-white"
                >
                    +
                </button>
            </div>
        </div>
    );
}
