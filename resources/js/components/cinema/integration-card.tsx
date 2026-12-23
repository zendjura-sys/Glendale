import { formatText } from '@/components/gc/inline-format';
import { router, useForm } from '@inertiajs/react';
import {
    CheckCircle2,
    CircleHelp,
    Clapperboard,
    Database,
    Sparkles,
    ExternalLink,
    Eye,
    EyeOff,
    KeyRound,
    PlugZap,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Pill, Toggle, selectClass } from '@/components/gc/admin';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';

export type IntegrationField = {
    name: string;
    label: string;
    type: 'secret' | 'url' | 'text' | 'select' | 'bool' | 'textarea';
    placeholder: string | null;
    help: string | null;
    /** Довідка за значком (?): що робить поле й які моделі підходять (або просто текст). */
    info?:
        | string
        | {
              text: string;
              models: {
                  provider: string;
                  docs: string;
                  items: { id: string; note: string }[];
              }[];
          }
        | null;
    options: { value: string; label: string }[] | null;
    value: string | boolean | null;
    hint: string | null;
    from_env: boolean;
};

export type CinemaIntegration = {
    key: string;
    label: string;
    group: 'auth' | 'push' | 'voice' | 'players' | 'metadata' | 'ai' | 'media';
    description: string;
    docs: string | null;
    steps: string[];
    configured: boolean;
    stat: string | null;
    fields: IntegrationField[];
};

const tones: Record<string, string> = {
    kodik: 'from-gc-blue to-gc-indigo',
    flixcdn: 'from-gc-purple to-gc-pink',
    tmdb: 'from-[#01b4e4] to-gc-mint',
    shikimori: 'from-[#5b7cfa] to-gc-cyan',
    omdb: 'from-[#f5c518] to-gc-amber',
};

function initialValues(fields: IntegrationField[]) {
    return Object.fromEntries(
        fields.map((f) => [
            f.name,
            f.type === 'secret'
                ? ''
                : f.type === 'bool'
                  ? Boolean(f.value ?? true)
                  : String(f.value ?? f.options?.[0]?.value ?? ''),
        ]),
    ) as Record<string, string | boolean>;
}

export function IntegrationCard({
    integration,
    heading: Heading = 'h3',
}: {
    integration: CinemaIntegration;
    heading?: 'h2' | 'h3';
}) {
    const form = useForm(initialValues(integration.fields));
    const [reveal, setReveal] = useState<Record<string, boolean>>({});
    const Icon =
        integration.group === 'players'
            ? Clapperboard
            : integration.group === 'ai'
              ? Sparkles
              : Database;
    const fromEnv = integration.fields.some((f) => f.from_env);

    const save = () =>
        form.put(`/admin/integrations/cinema/${integration.key}`, {
            preserveScroll: true,
            onSuccess: () =>
                integration.fields
                    .filter((f) => f.type === 'secret')
                    .forEach((f) => form.setData(f.name, '')),
        });

    return (
        <section className="gc-solid @container relative flex min-w-0 flex-col rounded-2xl p-4 text-(--gc-text) sm:p-5">
            <header className="mb-4 flex items-start gap-3">
                <span
                    className={cn(
                        'grid size-11 shrink-0 place-items-center rounded-xl',
                        tones[integration.key]
                            ? [
                                  'bg-gradient-to-br text-white',
                                  tones[integration.key],
                              ]
                            : 'gc-solid-2',
                    )}
                >
                    <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <Heading className="font-display text-base font-bold">
                            {integration.label}
                        </Heading>
                        {integration.configured ? (
                            <Pill tone="green">
                                <CheckCircle2 className="size-3" />{' '}
                                {tr('Підключено')}
                            </Pill>
                        ) : (
                            <Pill tone="gold">{tr('Не налаштовано')}</Pill>
                        )}
                        {fromEnv && <Pill tone="blue">{tr('з .env')}</Pill>}
                    </div>
                    <p className="mt-0.5 text-[13px] leading-snug text-(--gc-text-2)">
                        {formatText(integration.description)}
                    </p>
                </div>
                {integration.docs && (
                    <a
                        href={integration.docs}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 rounded-lg p-2.5 text-(--gc-text-2) transition hover:bg-(--gc-surface-slot) hover:text-(--gc-text)"
                        title={tr('Відкрити сайт сервісу')}
                    >
                        <ExternalLink className="size-4" />
                    </a>
                )}
            </header>

            <div className="grid min-w-0 flex-1 content-start gap-4 @2xl:grid-cols-2">
                {integration.fields.map((f) => {
                    const id = `${integration.key}-${f.name}`;
                    const error = form.errors[f.name];

                    if (f.type === 'bool') {
                        return (
                            <label
                                key={f.name}
                                className="gc-solid-2 flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm text-(--gc-text-2)"
                            >
                                {f.label}
                                <Toggle
                                    checked={Boolean(form.data[f.name])}
                                    onChange={(v) => form.setData(f.name, v)}
                                    label={f.label}
                                />
                            </label>
                        );
                    }

                    return (
                        <div
                            key={f.name}
                            className={cn(
                                'grid min-w-0 content-start gap-1.5',
                                (f.type === 'textarea' ||
                                    f.type === 'secret') &&
                                    'col-span-full',
                            )}
                        >
                            <div className="flex items-center gap-1.5">
                                <Label htmlFor={id} className="text-xs">
                                    {f.label}
                                </Label>
                                {f.info && (
                                    <FieldInfo
                                        label={f.label}
                                        info={f.info}
                                        onPick={(model) =>
                                            form.setData(f.name, model)
                                        }
                                    />
                                )}
                            </div>
                            {f.type === 'select' ? (
                                <select
                                    id={id}
                                    value={String(form.data[f.name])}
                                    onChange={(e) =>
                                        form.setData(f.name, e.target.value)
                                    }
                                    className={selectClass}
                                >
                                    {f.options?.map((o) => (
                                        <option key={o.value} value={o.value}>
                                            {o.label}
                                        </option>
                                    ))}
                                </select>
                            ) : f.type === 'textarea' ? (
                                <textarea
                                    id={id}
                                    value={String(form.data[f.name])}
                                    onChange={(e) =>
                                        form.setData(f.name, e.target.value)
                                    }
                                    placeholder={f.placeholder ?? ''}
                                    rows={4}
                                    spellCheck={false}
                                    className="gc-solid-2 w-full resize-y rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed text-(--gc-text) outline-none placeholder:text-(--gc-text-2) focus-visible:ring-2"
                                />
                            ) : f.type === 'url' ? (
                                <textarea
                                    id={id}
                                    value={String(form.data[f.name])}
                                    onChange={(e) =>
                                        form.setData(
                                            f.name,
                                            e.target.value.replace(/\s+/g, ''),
                                        )
                                    }
                                    placeholder={f.placeholder ?? ''}
                                    rows={2}
                                    inputMode="url"
                                    autoComplete="off"
                                    autoCapitalize="off"
                                    spellCheck={false}
                                    className="gc-solid-2 [field-sizing:content] min-h-[4.25rem] w-full resize-y rounded-xl px-3.5 py-2.5 font-mono text-[13px] leading-relaxed break-all text-(--gc-text) outline-none placeholder:text-(--gc-text-2) focus-visible:ring-2"
                                />
                            ) : (
                                <div className="relative">
                                    <Input
                                        id={id}
                                        type={
                                            f.type === 'secret' &&
                                            !reveal[f.name]
                                                ? 'password'
                                                : 'text'
                                        }
                                        value={String(form.data[f.name])}
                                        onChange={(e) =>
                                            form.setData(
                                                f.name,
                                                f.type === 'text'
                                                    ? e.target.value
                                                    : e.target.value.trim(),
                                            )
                                        }
                                        placeholder={
                                            f.type === 'secret'
                                                ? f.hint
                                                    ? tr('Збережено {hint}', {
                                                          hint: f.hint,
                                                      })
                                                    : tr('Вставте ключ')
                                                : (f.placeholder ?? '')
                                        }
                                        autoComplete={
                                            f.type === 'secret'
                                                ? 'new-password'
                                                : 'off'
                                        }
                                        spellCheck={false}
                                        className={cn(
                                            'font-mono text-[13px]',
                                            f.type === 'secret' && 'pr-11',
                                        )}
                                    />
                                    {f.type === 'secret' && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setReveal((r) => ({
                                                    ...r,
                                                    [f.name]: !r[f.name],
                                                }))
                                            }
                                            className="absolute top-1/2 right-1 -translate-y-1/2 rounded-lg p-2.5 text-(--gc-text-2) hover:text-(--gc-text)"
                                            aria-label={
                                                reveal[f.name]
                                                    ? tr('Сховати')
                                                    : tr('Показати')
                                            }
                                            aria-pressed={!!reveal[f.name]}
                                        >
                                            {reveal[f.name] ? (
                                                <EyeOff className="size-4" />
                                            ) : (
                                                <Eye className="size-4" />
                                            )}
                                        </button>
                                    )}
                                </div>
                            )}
                            {error ? (
                                <p className="text-xs text-rose-300">{error}</p>
                            ) : (
                                (f.help || (f.type === 'secret' && f.hint)) && (
                                    <p className="text-xs text-(--gc-text-2)">
                                        {f.help ??
                                            tr(
                                                'Залиште порожнім, щоб не змінювати.',
                                            )}
                                    </p>
                                )
                            )}
                        </div>
                    );
                })}

                <ol className="col-span-full mt-1 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-(--gc-text-2)">
                    {integration.steps.map((step) => (
                        <li key={step}>{step}</li>
                    ))}
                </ol>
            </div>

            <footer className="relative mt-4 flex flex-wrap items-center gap-2 pt-1">
                <button
                    type="button"
                    onClick={save}
                    disabled={form.processing}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                    <KeyRound className="size-4" /> {tr('Зберегти')}
                </button>
                <button
                    type="button"
                    onClick={() =>
                        router.post(
                            `/admin/integrations/cinema/${integration.key}/test`,
                            {},
                            { preserveScroll: true },
                        )
                    }
                    disabled={!integration.configured}
                    className="gc-solid-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 py-2 text-sm text-(--gc-text-2) transition hover:bg-(--gc-surface-slot) disabled:opacity-40"
                >
                    <PlugZap className="size-4" /> {tr('Перевірити')}
                </button>
                {integration.configured && !fromEnv && (
                    <button
                        type="button"
                        onClick={() =>
                            window.confirm(
                                tr('Видалити налаштування {label}?', {
                                    label: integration.label,
                                }),
                            ) &&
                            router.put(
                                `/admin/integrations/cinema/${integration.key}`,
                                { clear: true },
                                { preserveScroll: true },
                            )
                        }
                        aria-label={tr('Видалити налаштування {label}', {
                            label: integration.label,
                        })}
                        className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-rose-300 transition hover:bg-rose-500/10"
                    >
                        <Trash2 className="size-4" />
                    </button>
                )}
                {integration.stat && (
                    <span className="ml-auto text-xs text-(--gc-text-2)">
                        {integration.stat}
                    </span>
                )}
            </footer>
        </section>
    );
}

/** Значок (?) біля поля: вікно з поясненням і переліком моделей; натискання на модель підставляє її в поле. */
function FieldInfo({
    label,
    info,
    onPick,
}: {
    label: string;
    info: NonNullable<IntegrationField['info']>;
    onPick: (model: string) => void;
}) {
    // Поле може мати лише текст пояснення (без переліку моделей).
    const text = typeof info === 'string' ? info : info.text;
    const models = typeof info === 'string' ? [] : (info.models ?? []);
    const [open, setOpen] = useState(false);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label={tr('Що це за поле?')}
                className="-m-2 rounded-full p-2.5 text-white/40 transition hover:text-white"
            >
                <CircleHelp className="size-3.5" />
            </button>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
                <DialogTitle>{label}</DialogTitle>
                <DialogDescription className="text-sm text-white/70">
                    {text}
                </DialogDescription>
                <div className="grid gap-3">
                    {models.map((group) => (
                        <section key={group.provider}>
                            <div className="mb-1 flex items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold text-white">
                                    {group.provider}
                                </h3>
                                <a
                                    href={group.docs}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                >
                                    {tr('Усі моделі')}
                                    <ExternalLink className="size-3" />
                                </a>
                            </div>
                            <ul className="grid gap-1">
                                {group.items.map((item) =>
                                    item.id === '—' ? (
                                        <li
                                            key={item.note}
                                            className="px-2 text-xs text-white/50"
                                        >
                                            {formatText(item.note)}
                                        </li>
                                    ) : (
                                        <li key={item.id}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onPick(item.id);
                                                    setOpen(false);
                                                }}
                                                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/[0.06]"
                                            >
                                                <code className="min-w-0 truncate font-mono text-[13px] text-white">
                                                    {item.id}
                                                </code>
                                                <span className="ml-auto shrink-0 text-xs text-white/45">
                                                    {formatText(item.note)}
                                                </span>
                                            </button>
                                        </li>
                                    ),
                                )}
                            </ul>
                        </section>
                    ))}
                </div>
                <p className="text-xs text-white/40">
                    {tr(
                        'Натисніть на модель, щоб підставити її в поле, потім «Зберегти». Перелік моделей у провайдерів змінюється — актуальний за посиланням «Усі моделі».',
                    )}
                </p>
            </DialogContent>
        </Dialog>
    );
}
