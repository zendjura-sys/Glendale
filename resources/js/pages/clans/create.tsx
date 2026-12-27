import { thumb } from '@/lib/thumb';
import { Head, Link, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    Check,
    Gamepad2,
    ImagePlus,
    Loader2,
    Search,
    Swords,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    OptionCard,
    StepActions,
    Stepper,
    StepTitle,
} from '@/components/gc/steps';
import { Field } from '@/components/servers/server-form';
import { askLater } from '@/lib/ask-later';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { GameCard } from '@/types';
import { tr } from '@/lib/i18n';

type Feature = { label: string; text: string };

type Props = {
    types: Record<'clan' | 'guild', string>;
    features: Record<string, Feature>;
    default_features: string[];
    join_modes: Record<string, string>;
    game: GameCard | null;
};

const input =
    'input-glass h-11 w-full rounded-xl px-3.5 text-sm text-white placeholder:text-white/30 focus:outline-none';

/** Вибір гри з каталогу з пошуком. */
function GamePicker({
    value,
    onChange,
}: {
    value: GameCard | null;
    onChange: (game: GameCard) => void;
}) {
    const [q, setQ] = useState('');
    const [results, setResults] = useState<GameCard[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const show = (games: GameCard[]) => {
            setResults(games);
            setLoading(false);
        };
        setLoading(true);

        return askLater(
            250,
            () =>
                api<{ games: GameCard[] }>(
                    'GET',
                    `/games/search?q=${encodeURIComponent(q)}`,
                ),
            (d) => show(d.games),
            () => show([]),
        );
    }, [q]);

    return (
        <div>
            <label className="input-glass flex h-11 items-center gap-2 rounded-xl px-3">
                {loading ? (
                    <Loader2 className="size-4 animate-spin text-white/40" />
                ) : (
                    <Search className="size-4 text-white/35" />
                )}
                <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={tr('Знайти гру: CS2, PUBG Mobile, Dota 2…')}
                    className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none"
                />
            </label>
            <div className="mt-2 grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {results.map((g) => (
                    <button
                        key={g.id}
                        type="button"
                        onClick={() => onChange(g)}
                        className={cn(
                            'flex items-center gap-2.5 rounded-xl p-2 text-left transition',
                            value?.id === g.id
                                ? 'bg-(--gc-l3) ring-2 ring-(--gc-accent)'
                                : 'gc-solid-2 hover:bg-[var(--gc-l3)]',
                        )}
                    >
                        <span className="size-10 shrink-0 overflow-hidden rounded-lg bg-white/10">
                            {g.cover ? (
                                <img
                                    loading="lazy"
                                    decoding="async"
                                    src={thumb(g.cover, 160)}
                                    alt=""
                                    className="size-full object-cover"
                                />
                            ) : (
                                <Gamepad2 className="m-2.5 size-5 text-white/50" />
                            )}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-white">
                                {g.name}
                            </span>
                            <span className="block truncate text-xs text-white/45">
                                {g.platforms
                                    .map((p) => p.label)
                                    .slice(0, 3)
                                    .join(' · ')}
                            </span>
                        </span>
                        {value?.id === g.id && (
                            <Check className="size-4 text-sky-400" />
                        )}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Створення клану або гільдії: тип (префікс у назві), гра, розділи на вибір. */
export default function ClanCreate({
    types,
    features,
    default_features,
    join_modes,
    game: preset,
}: Props) {
    const [game, setGame] = useState<GameCard | null>(preset);
    const form = useForm<{
        type: 'clan' | 'guild';
        name: string;
        tag: string;
        game_id: number | null;
        description: string;
        features: string[];
        join_mode: string;
        logo: File | null;
    }>({
        type: 'clan',
        name: '',
        tag: '',
        game_id: preset?.id ?? null,
        description: '',
        features: default_features,
        join_mode: 'request',
        logo: null,
    });
    const { data, setData, errors } = form;
    const [step, setStep] = useState(0);
    // Помилка сервера повертає на крок, де стоїть її поле.
    const submit = () =>
        form.post('/clans', {
            forceFormData: true,
            onError: (e) =>
                setStep(
                    e.type || e.game_id
                        ? 0
                        : e.name || e.tag || e.description || e.logo
                          ? 1
                          : 2,
                ),
        });

    const toggle = (key: string) =>
        setData(
            'features',
            data.features.includes(key)
                ? data.features.filter((f) => f !== key)
                : [...data.features, key],
        );

    return (
        <>
            <Head title={tr('Новий клан')} />
            <div className="mx-auto max-w-3xl space-y-4">
                <Link
                    href="/clans"
                    className="inline-flex min-h-10 items-center gap-1.5 text-sm text-(--gc-text-2) hover:text-(--gc-text)"
                >
                    <ArrowLeft className="size-4" /> {tr('До кланів')}
                </Link>
                <section className="gc-solid rounded-2xl p-4 sm:p-7">
                    <h1 className="flex items-center gap-3 text-xl font-bold text-(--gc-text) sm:text-2xl">
                        <span
                            className="gc-bullet text-[1.4rem]"
                            data-line="club"
                            aria-hidden
                        >
                            <Swords className="size-5" />
                        </span>
                        {tr('Новий клан або гільдія')}
                    </h1>
                    <div className="mt-7">
                        <Stepper
                            steps={[
                                tr('Гра'),
                                tr('Назва й опис'),
                                tr('Розділи'),
                            ]}
                            current={step}
                            onGo={setStep}
                        />
                    </div>
                    <form
                        className="mt-8"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (step < 2) {
                                setStep(step + 1);
                            } else {
                                submit();
                            }
                        }}
                    >
                        {step === 0 && (
                            <>
                                <StepTitle
                                    step={step}
                                    title={tr('Хто ви й у що граєте')}
                                />
                                <div className="grid gap-3 sm:grid-cols-2">
                                    {(
                                        Object.keys(types) as (
                                            | 'clan'
                                            | 'guild'
                                        )[]
                                    ).map((t) => (
                                        <OptionCard
                                            key={t}
                                            selected={data.type === t}
                                            onSelect={() => setData('type', t)}
                                        >
                                            <span className="block font-semibold text-(--gc-text)">
                                                {types[t]}
                                            </span>
                                            <span className="mt-1 block text-xs text-(--gc-text-2)">
                                                {tr('Назва: [')}
                                                {types[t]}]{' '}
                                                {data.name || tr('Назва')}
                                            </span>
                                        </OptionCard>
                                    ))}
                                </div>
                                <h3 className="mt-8 mb-3 font-semibold text-(--gc-text)">
                                    {game
                                        ? tr('Гра: {name}', { name: game.name })
                                        : tr('Гра')}
                                </h3>
                                <GamePicker
                                    value={game}
                                    onChange={(g) => {
                                        setGame(g);
                                        setData('game_id', g.id);
                                    }}
                                />
                                {errors.game_id && (
                                    <p className="mt-1 text-xs text-red-400">
                                        {errors.game_id}
                                    </p>
                                )}
                            </>
                        )}
                        {step === 1 && (
                            <div className="space-y-4">
                                <StepTitle
                                    step={step}
                                    title={tr('Назва й опис')}
                                    note={tr(
                                        'Тег стоятиме біля назви в рейтингах і чатах.',
                                    )}
                                />
                                <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
                                    <Field
                                        label={tr('Назва')}
                                        error={errors.name}
                                    >
                                        <input
                                            value={data.name}
                                            maxLength={60}
                                            onChange={(e) =>
                                                setData('name', e.target.value)
                                            }
                                            className={input}
                                        />
                                    </Field>
                                    <Field label={tr('Тег')} error={errors.tag}>
                                        <input
                                            value={data.tag}
                                            maxLength={6}
                                            onChange={(e) =>
                                                setData(
                                                    'tag',
                                                    e.target.value.toUpperCase(),
                                                )
                                            }
                                            className={cn(input, 'uppercase')}
                                        />
                                    </Field>
                                    <Field
                                        label={tr('Опис')}
                                        error={errors.description}
                                        className="sm:col-span-2"
                                    >
                                        <textarea
                                            value={data.description}
                                            maxLength={1000}
                                            rows={4}
                                            onChange={(e) =>
                                                setData(
                                                    'description',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder={tr(
                                                'Про клан: чим займаєтесь, кого шукаєте',
                                            )}
                                            className="input-glass w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none"
                                        />
                                    </Field>
                                </div>
                                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-white/70">
                                    <ImagePlus className="size-4" />{' '}
                                    {data.logo
                                        ? data.logo.name
                                        : tr('Логотип (необов’язково)')}
                                    <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) =>
                                            setData(
                                                'logo',
                                                e.target.files?.[0] ?? null,
                                            )
                                        }
                                    />
                                </label>
                            </div>
                        )}
                        {step === 2 && (
                            <>
                                <StepTitle
                                    step={step}
                                    title={
                                        data.type === 'guild'
                                            ? tr('Що буде в гільдії')
                                            : tr('Що буде в клані')
                                    }
                                    note={tr(
                                        'Розділи можна змінити пізніше в налаштуваннях клану. Склад, заявки, ранги й права є завжди.',
                                    )}
                                />
                                <div className="grid gap-3 sm:grid-cols-2">
                                    {Object.entries(features).map(
                                        ([key, f]) => (
                                            <OptionCard
                                                key={key}
                                                multiple
                                                selected={data.features.includes(
                                                    key,
                                                )}
                                                onSelect={() => toggle(key)}
                                            >
                                                <span className="block text-sm font-semibold text-(--gc-text)">
                                                    {f.label}
                                                </span>
                                                <span className="mt-1 block text-xs text-(--gc-text-2)">
                                                    {f.text}
                                                </span>
                                            </OptionCard>
                                        ),
                                    )}
                                </div>
                                <h3 className="mt-8 mb-3 font-semibold text-(--gc-text)">
                                    {tr('Як вступати')}
                                </h3>
                                <div className="grid gap-3 sm:grid-cols-3">
                                    {Object.entries(join_modes).map(
                                        ([key, label]) => (
                                            <OptionCard
                                                key={key}
                                                selected={
                                                    data.join_mode === key
                                                }
                                                onSelect={() =>
                                                    setData('join_mode', key)
                                                }
                                            >
                                                <span className="text-sm font-semibold text-(--gc-text)">
                                                    {label}
                                                </span>
                                            </OptionCard>
                                        ),
                                    )}
                                </div>
                            </>
                        )}
                        <StepActions
                            step={step}
                            total={3}
                            onBack={() => setStep(step - 1)}
                        >
                            <button
                                type="submit"
                                disabled={
                                    form.processing ||
                                    (step === 0 && !data.game_id) ||
                                    (step === 1 && !data.name.trim())
                                }
                                className="btn-glow inline-flex items-center justify-center gap-2 px-6 text-sm font-semibold"
                            >
                                {form.processing && (
                                    <Loader2 className="size-4 animate-spin" />
                                )}
                                {step < 2
                                    ? tr('Далі')
                                    : `${tr('Створити')} ${types[data.type].toLowerCase()}`}
                            </button>
                        </StepActions>
                    </form>
                </section>
            </div>
        </>
    );
}
