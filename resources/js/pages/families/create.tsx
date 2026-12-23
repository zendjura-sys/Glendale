import { formatText } from '@/components/gc/inline-format';
import { Head, Link, useForm } from '@inertiajs/react';
import { ArrowLeft, Crown, ImagePlus } from 'lucide-react';
import { useRef, useState } from 'react';
import { FamilyLogo } from '@/components/families/family-logo';
import { btnPrimary, textareaClass } from '@/components/families/ui';
import {
    OptionCard,
    StepActions,
    Stepper,
    StepTitle,
} from '@/components/gc/steps';
import { ServerIcon } from '@/components/servers/server-icon';
import { Field, inputClass } from '@/components/servers/server-form';
import { cn } from '@/lib/utils';
import type { ServerOption } from '@/types';
import { tr } from '@/lib/i18n';

type Template = {
    key: string;
    name: string;
    note: string;
    source: 'builtin' | 'server';
    ranks: string[];
};
type Props = {
    servers: ServerOption[];
    server: string | null;
    templates: { builtin: Template[]; servers: Record<number, Template[]> };
};

export default function CreateFamily({ servers, server, templates }: Props) {
    const preset = servers.find((s) => s.slug === server);
    const form = useForm({
        server_id: preset?.id ?? servers[0]?.id ?? 0,
        name: '',
        tag: '',
        description: '',
        rp_nickname: '',
        static_id: '',
        logo: null as File | null,
        template: '',
    });
    const { data, setData, errors } = form;
    const fileRef = useRef<HTMLInputElement>(null);
    const [logo, setLogo] = useState<string | null>(null);

    // Готовий шаблон (ранги, ставки, статут) — вбудований або сім’ї вашого сервера.
    const choices = [
        ...templates.builtin,
        ...(templates.servers[data.server_id] ?? []),
    ];
    const [step, setStep] = useState(0);
    // Помилка сервера повертає на крок, де стоїть її поле.
    const submit = () =>
        form.post('/families', {
            forceFormData: true,
            onError: (e) =>
                setStep(
                    e.server_id
                        ? 0
                        : e.name || e.tag || e.description || e.logo
                          ? 1
                          : 2,
                ),
        });

    return (
        <>
            <Head title={tr('Нова сім’я')} />
            <div className="mx-auto max-w-3xl space-y-4">
                <Link
                    href="/families"
                    className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white"
                >
                    <ArrowLeft className="size-4" /> {tr('До сімей')}
                </Link>
                <section className="gc-solid rounded-2xl p-3.5 sm:p-7">
                    <div className="flex items-center gap-3">
                        <span
                            className="gc-bullet text-[1.9rem]"
                            data-line="club"
                            aria-hidden
                        >
                            <Crown className="size-6" />
                        </span>
                        <div>
                            <h1 className="font-display text-xl font-bold text-white sm:text-2xl">
                                {tr('Створення сім’ї')}
                            </h1>
                            <p className="text-sm text-white/50">
                                {tr(
                                    'Ви станете лідером (ранг 10). Одразу після створення отримаєте посилання-запрошення для складу.',
                                )}
                            </p>
                        </div>
                    </div>

                    <div className="mt-7">
                        <Stepper
                            steps={[tr('Сервер'), tr('Сім’я'), tr('Персонаж')]}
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
                                    title={tr('Де граєте')}
                                    note={tr('Сім’я діє на одному сервері.')}
                                />
                                <div>
                                    <div className="grid max-h-[26rem] grid-cols-1 gap-3 overflow-y-auto p-0.5 sm:grid-cols-2">
                                        {servers.map((s) => (
                                            <OptionCard
                                                key={s.id}
                                                selected={
                                                    data.server_id === s.id
                                                }
                                                onSelect={() =>
                                                    setData('server_id', s.id)
                                                }
                                            >
                                                <span className="flex items-center gap-3">
                                                    <ServerIcon
                                                        name={s.name}
                                                        icon={s.icon}
                                                        className="size-10 rounded-xl text-xs"
                                                    />
                                                    <span className="min-w-0">
                                                        <span className="block truncate text-sm font-semibold text-(--gc-text)">
                                                            {s.name}
                                                        </span>
                                                        <span className="block text-xs text-(--gc-text-2)">
                                                            {s.platform ===
                                                            'mobile'
                                                                ? tr(
                                                                      'Мобільний',
                                                                  )
                                                                : tr('ПК')}
                                                        </span>
                                                    </span>
                                                </span>
                                            </OptionCard>
                                        ))}
                                    </div>
                                    {errors.server_id && (
                                        <p className="mt-1 text-xs text-red-400">
                                            {errors.server_id}
                                        </p>
                                    )}
                                    <p className="mt-1.5 text-xs text-white/35">
                                        {tr('Немає вашого сервера?')}{' '}
                                        <Link
                                            href="/servers"
                                            className="text-[var(--gc-accent)] hover:underline"
                                        >
                                            {tr('Запропонуйте його в каталозі')}
                                        </Link>
                                        .
                                    </p>
                                </div>
                            </>
                        )}
                        {step === 1 && (
                            <>
                                <StepTitle
                                    step={step}
                                    title={tr('Про сім’ю')}
                                    note={tr(
                                        'Логотип і опис можна змінити будь-коли.',
                                    )}
                                />
                                <div className="flex flex-wrap items-start gap-3.5">
                                    <button
                                        type="button"
                                        onClick={() => fileRef.current?.click()}
                                        aria-label={tr('Вибрати логотип')}
                                        className="group relative"
                                    >
                                        <FamilyLogo
                                            family={{
                                                tag: data.tag || 'TAG',
                                                logo_url: logo,
                                            }}
                                            size="xl"
                                        />
                                        <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/50 opacity-0 transition group-hover:opacity-100">
                                            <ImagePlus className="size-6 text-white" />
                                        </span>
                                    </button>
                                    <input
                                        ref={fileRef}
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        className="hidden"
                                        onChange={(e) => {
                                            const file =
                                                e.target.files?.[0] ?? null;
                                            setData('logo', file);
                                            setLogo(
                                                file
                                                    ? URL.createObjectURL(file)
                                                    : null,
                                            );
                                        }}
                                    />
                                    <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-[1fr_140px]">
                                        <Field
                                            label={tr('Назва сім’ї')}
                                            error={errors.name}
                                        >
                                            <input
                                                value={data.name}
                                                onChange={(e) =>
                                                    setData(
                                                        'name',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Scaletta Family"
                                                className={inputClass}
                                            />
                                        </Field>
                                        <Field
                                            label={tr('Тег')}
                                            error={errors.tag}
                                        >
                                            <input
                                                value={data.tag}
                                                onChange={(e) =>
                                                    setData(
                                                        'tag',
                                                        e.target.value.toUpperCase(),
                                                    )
                                                }
                                                maxLength={8}
                                                placeholder="SCL"
                                                className={cn(
                                                    inputClass,
                                                    'font-mono font-bold tracking-widest',
                                                )}
                                            />
                                        </Field>
                                        <Field
                                            label={tr('Опис')}
                                            error={errors.description}
                                            className="sm:col-span-2"
                                        >
                                            <textarea
                                                value={data.description}
                                                onChange={(e) =>
                                                    setData(
                                                        'description',
                                                        e.target.value,
                                                    )
                                                }
                                                rows={3}
                                                placeholder={tr(
                                                    'Хто ви, чим займаєтесь, кого шукаєте',
                                                )}
                                                className={textareaClass}
                                            />
                                        </Field>
                                    </div>
                                </div>
                            </>
                        )}
                        {step === 2 && (
                            <>
                                <StepTitle
                                    step={step}
                                    title={tr('Ваш персонаж')}
                                    note={tr(
                                        'Так вас побачать у складі, чаті й звітах.',
                                    )}
                                />
                                <div>
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_160px]">
                                        <Field
                                            label={tr('RP-нікнейм')}
                                            hint={tr('Ім’я_Прізвище латиницею')}
                                            error={errors.rp_nickname}
                                        >
                                            <input
                                                value={data.rp_nickname}
                                                onChange={(e) =>
                                                    setData(
                                                        'rp_nickname',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Marco_Scaletta"
                                                className={cn(
                                                    inputClass,
                                                    'font-mono',
                                                )}
                                            />
                                        </Field>
                                        <Field
                                            label="Static ID"
                                            error={errors.static_id}
                                        >
                                            <input
                                                value={data.static_id}
                                                onChange={(e) =>
                                                    setData(
                                                        'static_id',
                                                        e.target.value.replace(
                                                            /\D/g,
                                                            '',
                                                        ),
                                                    )
                                                }
                                                inputMode="numeric"
                                                placeholder="12345"
                                                className={cn(
                                                    inputClass,
                                                    'font-mono',
                                                )}
                                            />
                                        </Field>
                                    </div>
                                    {data.rp_nickname && data.static_id && (
                                        <div className="mt-3 text-xs text-white/45">
                                            {tr('У чаті й звітах:')}{' '}
                                            <span className="font-mono text-white">
                                                {data.rp_nickname} [
                                                {data.static_id}]
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <div className="mt-8">
                                    <div className="mb-3 font-semibold text-(--gc-text)">
                                        {tr('Шаблон рангів і правил')}
                                    </div>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        {[
                                            {
                                                key: '',
                                                name: tr('Без шаблону'),
                                                note: tr(
                                                    'Налаштую ранги й правила сам',
                                                ),
                                                source: 'builtin' as const,
                                                ranks: [],
                                            },
                                            ...choices,
                                        ].map((t) => (
                                            <OptionCard
                                                key={t.key || 'none'}
                                                selected={
                                                    data.template === t.key
                                                }
                                                onSelect={() =>
                                                    setData('template', t.key)
                                                }
                                            >
                                                <span className="block text-sm font-semibold text-(--gc-text)">
                                                    {t.name}
                                                </span>
                                                <span className="mt-1 block text-xs text-(--gc-text-2)">
                                                    {formatText(t.note)}
                                                </span>
                                                {t.ranks.length > 0 && (
                                                    <span className="mt-2 block truncate text-xs text-(--gc-text-2)">
                                                        {t.ranks
                                                            .slice(0, 4)
                                                            .join(' · ')}
                                                        {t.ranks.length > 4
                                                            ? ' …'
                                                            : ''}
                                                    </span>
                                                )}
                                            </OptionCard>
                                        ))}
                                    </div>
                                    {errors.template && (
                                        <p className="mt-1 text-xs text-red-400">
                                            {errors.template}
                                        </p>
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
                                    servers.length === 0 ||
                                    (step === 1 &&
                                        (!data.name.trim() || !data.tag.trim()))
                                }
                                className={btnPrimary}
                            >
                                {step < 2
                                    ? tr('Далі')
                                    : form.processing
                                      ? tr('Створюємо…')
                                      : tr('Створити сім’ю')}
                            </button>
                        </StepActions>
                    </form>
                </section>
            </div>
        </>
    );
}
