import { router, useForm } from '@inertiajs/react';
import {
    Bot,
    CalendarClock,
    CalendarDays,
    ClipboardList,
    DatabaseBackup,
    Download,
    FileBarChart,
    ImagePlus,
    LayoutGrid,
    LayoutTemplate,
    Package,
    PiggyBank,
    Target,
    Send,
    Settings as SettingsIcon,
    Server,
    SlidersHorizontal,
    Trash2,
    Trophy,
    Upload,
    UserRound,
    Siren,
} from 'lucide-react';
import {
    FeatureTile,
    SaveBar,
    SettingsAnchor,
    SettingsNav,
} from '@/components/gc/settings-kit';
import { DonationJarForm } from '@/components/gc/donation-jar';
import { OnboardingSettings } from '@/components/families/onboarding-settings';
import { WeeklyGoalsSettings } from '@/components/families/weekly-goals';
import type { WeeklyGoal } from '@/components/families/weekly-goals';
import type { Question, Step } from '@/components/families/onboarding-settings';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FamilyLogo } from '@/components/families/family-logo';
import { FamilyShell } from '@/components/families/family-shell';
import {
    Panel,
    btnGhost,
    btnPrimary,
    textareaClass,
} from '@/components/families/ui';
import { Toggle, selectClass } from '@/components/gc/admin';
import {
    Field,
    FieldError,
    inputClass,
} from '@/components/servers/server-form';
import { uah } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { FamilyShellProps } from '@/types';
import { BotsCard } from '@/components/bots/bots-card';
import { CommunityVerification } from '@/components/gc/community-verification';
import { DeleteZone } from '@/components/gc/delete-zone';
import { PlaceDialog } from '@/components/alerts/alert-place';
import { tr } from '@/lib/i18n';

type Settings = {
    rates: Record<string, number>;
    deposits: Record<string, number | boolean>;
    reports: Record<string, number | boolean>;
    rating: Record<string, number | boolean>;
    discipline: Record<string, number | string>;
    cashout: Record<string, number>;
    digest: Record<string, boolean>;
    sections: Record<string, boolean>;
    shifts: Record<string, number | boolean>;
    newbies: Record<string, number | boolean>;
};

type Props = FamilyShellProps & {
    settings: Settings;
    onboarding: { questions: Question[]; steps: Step[] };
    goals: {
        list: WeeklyGoal[];
        types: Record<string, string>;
        max: number;
    };
    templates: { list: FamilyTemplate[]; shared: boolean };
    jar: { url: string | null; note: string | null };
    can_delete: boolean;
    server: {
        current: number;
        servers: { id: number; name: string }[];
        can_change: boolean;
        next_at: string | null;
    };
    profile: {
        name: string;
        tag: string;
        description: string | null;
        is_recruiting: boolean;
    };
    webhooks: {
        discord: string | null;
        telegram_token: string | null;
        telegram_chat: string | null;
        alerts: { id: string; name: string; path: string } | null;
    };
    digest: {
        text: string;
        members: number;
        total: number;
        last: string | null;
    };
};

const labels: Record<string, Record<string, string>> = {
    rates: {
        bizwar_win: tr('Бізвар — перемога, ₴'),
        bizwar_loss: tr('Бізвар — поразка, ₴'),
        contract_light: tr('Контракт легкий, ₴'),
        contract_medium: tr('Контракт середній, ₴'),
        contract_heavy: tr('Контракт важкий, ₴'),
        investment_cashback: tr('Кешбек з інвестицій, %'),
    },
    deposits: {
        enabled: tr('Депозити увімкнено'),
        daily_rate: tr('Ставка на день, %'),
        weekly_rate: tr('Ставка на тиждень, %'),
        min_amount: tr('Мінімальна сума, ₴'),
        max_days: tr('Максимум днів'),
        max_weeks: tr('Максимум тижнів'),
    },
    reports: {
        deadline_hours: tr('Дедлайн подання, год'),
        contract_daily_limit: tr('Ліміт контрактів на день (кожного рівня)'),
        require_proof: tr('Скріншот обов’язковий'),
        max_proofs: tr('Максимум скріншотів'),
    },
    rating: {
        bizwar: tr('Враховувати бізвари'),
        contracts: tr('Враховувати контракти'),
        investments: tr('Враховувати інвестиції'),
        events: tr('Враховувати події'),
        points_bizwar_win: tr('Бали: перемога'),
        points_bizwar_loss: tr('Бали: поразка'),
        points_contract_light: tr('Бали: легкий контракт'),
        points_contract_medium: tr('Бали: середній контракт'),
        points_contract_heavy: tr('Бали: важкий контракт'),
        points_per_1000: tr('Бали за кожні 1000 ₴ інвестицій'),
        points_event: tr('Бали за подію (типово)'),
    },
    discipline: {
        warn_days: tr('Попередження діє, днів'),
        warn_limit: tr('Ліміт попереджень'),
        escalation: tr('Після ліміту'),
    },
    cashout: { min_amount: tr('Мінімальний вивід, ₴') },
    digest: {
        enabled: tr('Щотижневий звіт (нд 23:59)'),
        chat: tr('Публікувати в чат сім’ї'),
    },
    shifts: {
        self_claim: tr('Учасники самі беруть вільні зміни'),
        week_limit: tr('Ліміт змін на людину за тиждень (0 — без ліміту)'),
        remind: tr('Нагадувати за годину до зміни'),
    },
    newbies: {
        enabled: tr('Авторанг новачків (лише підвищення)'),
        xp: tr('Скільки XP потрібно'),
        days: tr('Мінімум днів у сім’ї'),
        to_rank: tr('До якого рангу підвищувати'),
    },
};

/** Розділи, які можна вимкнути: вкладка зникає, сторінка й дії відповідають 404. */
const SECTION_TILES = () =>
    [
        {
            group: 'sections',
            key: 'events',
            icon: CalendarDays,
            label: tr('Події'),
            text: tr('Збори, check-in, альбоми й бали в рейтинг'),
        },
        {
            group: 'shifts',
            key: 'enabled',
            icon: CalendarClock,
            label: tr('Зміни'),
            text: tr('Календар чергувань: хто й коли на складі, у патрулі'),
        },
        {
            group: 'sections',
            key: 'warehouse',
            icon: Package,
            label: tr('Склад'),
            text: tr('Облік предметів, видача й повернення'),
        },
        {
            group: 'sections',
            key: 'rating',
            icon: Trophy,
            label: tr('Рейтинг'),
            text: tr('Таблиця учасників і сезони'),
        },
    ] as const;

const groups: { key: keyof Settings; title: string }[] = [
    { key: 'rates', title: tr('Ставки винагород') },
    { key: 'reports', title: tr('Звіти') },
    { key: 'deposits', title: tr('Депозити') },
    { key: 'rating', title: tr('Рейтинг') },
    { key: 'discipline', title: tr('Дисципліна') },
    { key: 'cashout', title: tr('Виплати') },
    { key: 'digest', title: tr('Тижневий звіт') },
    { key: 'shifts', title: tr('Зміни') },
    { key: 'newbies', title: tr('Новачки й наставники') },
];
const HIDDEN: Record<string, string[]> = { shifts: ['enabled'] };

export default function FamilySettings(props: Props) {
    const { family, settings, profile, webhooks, digest, jar } = props;
    const base = `/f/${family.slug}`;

    return (
        <FamilyShell {...props} title={tr('Налаштування')}>
            <SettingsNav
                items={[
                    { id: 'profile', label: tr('Профіль'), icon: UserRound },
                    { id: 'sections', label: tr('Розділи'), icon: LayoutGrid },
                    {
                        id: 'rules',
                        label: tr('Правила й ставки'),
                        icon: SlidersHorizontal,
                    },
                    {
                        id: 'onboarding',
                        label: tr('Анкета й новачки'),
                        icon: ClipboardList,
                    },
                    { id: 'goals', label: tr('Завдання тижня'), icon: Target },
                    { id: 'jar', label: tr('Банка'), icon: PiggyBank },
                    { id: 'bots', label: tr('Боти й звіт'), icon: Bot },
                    ...(props.can_delete
                        ? [
                              {
                                  id: 'danger',
                                  label: tr('Видалення'),
                                  icon: Trash2,
                              },
                          ]
                        : []),
                ]}
            />
            <SettingsAnchor id="profile">
                <ProfilePanel
                    action={`${base}/settings/profile`}
                    family={family}
                    profile={profile}
                />
                {props.server.can_change && (
                    <ServerPanel
                        action={`${base}/settings/server`}
                        server={props.server}
                    />
                )}
                {props.can.owner && (
                    <TemplatesPanel
                        action={`${base}/settings/template`}
                        templates={props.templates}
                    />
                )}
                {props.can.owner && (
                    <Panel
                        title={tr('Резервна копія')}
                        icon={DatabaseBackup}
                        className="mt-4"
                    >
                        <p className="mb-3 text-sm text-white/55">
                            {tr(
                                'Склад, ранги, налаштування, статут з версіями, вікі, події, склад, майно й журнал банку — одним файлом JSON. Без вебхуків і ключів. Відновлення повертає налаштування й статут і додає те, чого бракує, — учасників і гроші не чіпає.',
                            )}
                        </p>
                        <a
                            href={`${base}/settings/backup`}
                            download
                            className={cn(btnGhost, 'h-10 px-4 text-sm')}
                        >
                            <Download className="size-4" />
                            {tr('Завантажити копію')}
                        </a>
                        <BackupRestore action={`${base}/settings/backup`} />
                    </Panel>
                )}
            </SettingsAnchor>
            <SettingsPanel action={`${base}/settings`} settings={settings} />
            <SettingsAnchor id="onboarding">
                <OnboardingSettings
                    action={`${base}/settings/onboarding`}
                    initial={props.onboarding}
                />
            </SettingsAnchor>
            <SettingsAnchor id="goals">
                <WeeklyGoalsSettings
                    action={`${base}/settings/goals`}
                    initial={props.goals}
                />
            </SettingsAnchor>
            <SettingsAnchor id="jar">
                <DonationJarForm
                    action={`${base}/settings/jar`}
                    initial={jar}
                    hint={tr(
                        'Вставте посилання на банку Monobank — на сторінці сім’ї з’явиться картка «Підтримати» з прогресом збору. Порожнє поле — прибрати картку.',
                    )}
                />
            </SettingsAnchor>
            <CommunityVerification type="family" id={family.id} />
            <div
                id="bots"
                className="grid scroll-mt-40 grid-cols-1 gap-4 lg:grid-cols-2"
            >
                <BotsCard type="family" id={family.id} />
                <WebhooksPanel base={base} webhooks={webhooks} />
                <Panel
                    title={tr('Тижневий звіт')}
                    icon={FileBarChart}
                    actions={
                        <button
                            type="button"
                            disabled={family.status === 'suspended'}
                            onClick={() =>
                                confirm(
                                    tr('Надіслати звіт зараз у всі канали?'),
                                ) &&
                                router.post(
                                    `${base}/settings/digest`,
                                    {},
                                    { preserveScroll: true },
                                )
                            }
                            className={cn(btnGhost, 'h-9')}
                        >
                            <Send className="size-4" /> {tr('Надіслати зараз')}
                        </button>
                    }
                >
                    <p className="mb-2 text-xs text-white/45">
                        {tr('Попередній перегляд:')} {digest.members}{' '}
                        {tr('учасників · разом')} {uah(digest.total)}
                        {digest.last &&
                            tr(' · останній: {last}', { last: digest.last })}
                    </p>
                    <pre className="max-h-80 overflow-auto rounded-2xl bg-black/30 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-white/75">
                        {digest.text}
                    </pre>
                </Panel>
            </div>
            {props.can_delete && (
                <SettingsAnchor id="danger">
                    <DeleteZone
                        title={tr('Видалення сім’ї')}
                        description={tr(
                            'Сім’я зникне для всіх учасників разом зі штабом, банком і складом.',
                        )}
                        slug={family.slug}
                        action={base}
                    />
                </SettingsAnchor>
            )}
        </FamilyShell>
    );
}

function ProfilePanel({
    action,
    family,
    profile,
}: {
    action: string;
    family: FamilyShellProps['family'];
    profile: Props['profile'];
}) {
    const form = useForm({
        name: profile.name,
        tag: profile.tag,
        description: profile.description ?? '',
        is_recruiting: profile.is_recruiting,
        logo: null as File | null,
        cover: null as File | null,
    });
    const logoRef = useRef<HTMLInputElement>(null);
    const coverRef = useRef<HTMLInputElement>(null);

    return (
        <Panel title={tr('Профіль сім’ї')} icon={SettingsIcon}>
            <div className="flex flex-wrap items-start gap-3.5">
                <div className="flex flex-col items-center gap-2">
                    <FamilyLogo
                        family={{
                            ...family,
                            tag: form.data.tag || family.tag,
                            logo_url: form.data.logo
                                ? URL.createObjectURL(form.data.logo)
                                : family.logo_url,
                        }}
                        size="xl"
                    />
                    <button
                        type="button"
                        onClick={() => logoRef.current?.click()}
                        className={cn(btnGhost, 'h-8 text-xs')}
                    >
                        <ImagePlus className="size-3.5" /> {tr('Логотип')}
                    </button>
                    <button
                        type="button"
                        onClick={() => coverRef.current?.click()}
                        className={cn(btnGhost, 'h-8 text-xs')}
                    >
                        <ImagePlus className="size-3.5" />{' '}
                        {form.data.cover
                            ? tr('Обкладинку обрано')
                            : tr('Обкладинка')}
                    </button>
                    <input
                        ref={logoRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                            form.setData('logo', e.target.files?.[0] ?? null)
                        }
                    />
                    <input
                        ref={coverRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                            form.setData('cover', e.target.files?.[0] ?? null)
                        }
                    />
                </div>
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
                    <Field label={tr('Назва')} error={form.errors.name}>
                        <input
                            value={form.data.name}
                            onChange={(e) =>
                                form.setData('name', e.target.value)
                            }
                            className={inputClass}
                        />
                    </Field>
                    <Field label={tr('Тег')} error={form.errors.tag}>
                        <input
                            value={form.data.tag}
                            maxLength={8}
                            onChange={(e) =>
                                form.setData(
                                    'tag',
                                    e.target.value.toUpperCase(),
                                )
                            }
                            className={cn(
                                inputClass,
                                'font-mono font-bold tracking-widest',
                            )}
                        />
                    </Field>
                    <Field
                        label={tr('Опис')}
                        error={form.errors.description}
                        className="sm:col-span-2"
                    >
                        <textarea
                            value={form.data.description}
                            onChange={(e) =>
                                form.setData('description', e.target.value)
                            }
                            rows={3}
                            className={textareaClass}
                        />
                    </Field>
                    <label className="flex items-center gap-3 text-sm text-white/70">
                        <Toggle
                            checked={form.data.is_recruiting}
                            onChange={(v) => form.setData('is_recruiting', v)}
                            label={tr('Набір')}
                        />
                        {tr('Набір відкрито')}
                    </label>
                    <div className="flex justify-end">
                        <button
                            type="button"
                            disabled={form.processing}
                            onClick={() =>
                                form.post(action, {
                                    forceFormData: true,
                                    preserveScroll: true,
                                })
                            }
                            className={btnPrimary}
                        >
                            {tr('Зберегти профіль')}
                        </button>
                    </div>
                    <FieldError
                        message={form.errors.logo ?? form.errors.cover}
                    />
                </div>
            </div>
        </Panel>
    );
}

function SettingsPanel({
    action,
    settings,
}: {
    action: string;
    settings: Settings;
}) {
    const form = useForm<Settings>(settings);

    const set = (
        group: keyof Settings,
        key: string,
        value: number | string | boolean,
    ) => form.setData(group, { ...form.data[group], [key]: value } as never);

    const error = (group: string, key: string) =>
        (form.errors as Record<string, string>)[`${group}.${key}`];

    const save = () => form.put(action, { preserveScroll: true });

    return (
        <>
            <SettingsAnchor id="sections">
                <Panel title={tr('Розділи сім’ї')} icon={LayoutGrid}>
                    <p className="mb-3 text-xs text-white/45">
                        {tr(
                            'Вимкнений розділ зникає з меню сім’ї для всіх, а його сторінки й дії стають недоступні. Дані не видаляються — увімкніть, і все повернеться.',
                        )}
                    </p>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-4">
                        {SECTION_TILES().map((t) => (
                            <FeatureTile
                                key={`${t.group}.${t.key}`}
                                icon={t.icon}
                                label={t.label}
                                text={t.text}
                                on={Boolean(form.data[t.group][t.key])}
                                onChange={(v) => set(t.group, t.key, v)}
                            />
                        ))}
                    </div>
                </Panel>
            </SettingsAnchor>
            <SettingsAnchor id="rules">
                <Panel
                    title={tr('Правила й ставки')}
                    icon={SlidersHorizontal}
                    actions={
                        <button
                            type="button"
                            disabled={form.processing || !form.isDirty}
                            onClick={save}
                            className={btnPrimary}
                        >
                            {tr('Зберегти')}
                        </button>
                    }
                >
                    <p className="mb-4 text-xs text-white/45">
                        {tr(
                            'Кожна зміна записується в журнал аудиту (було → стало). Нові ставки діють для звітів, схвалених після збереження.',
                        )}
                    </p>
                    <div className="grid grid-cols-1 gap-4 min-[1920px]:grid-cols-4 min-[2400px]:grid-cols-5 md:grid-cols-2 xl:grid-cols-3">
                        {groups.map((g) => (
                            <SettingsGroup key={g.key} title={g.title}>
                                {Object.entries(form.data[g.key])
                                    .filter(
                                        ([key]) =>
                                            !HIDDEN[g.key]?.includes(key),
                                    )
                                    .map(([key, value]) => {
                                        const label =
                                            labels[g.key]?.[key] ?? key;
                                        if (typeof value === 'boolean') {
                                            return (
                                                <label
                                                    key={key}
                                                    className="flex items-center justify-between gap-3 text-sm text-white/70"
                                                >
                                                    {label}
                                                    <Toggle
                                                        checked={value}
                                                        onChange={(v) =>
                                                            set(g.key, key, v)
                                                        }
                                                        label={label}
                                                    />
                                                </label>
                                            );
                                        }
                                        if (key === 'escalation') {
                                            return (
                                                <Field key={key} label={label}>
                                                    <select
                                                        value={String(value)}
                                                        onChange={(e) =>
                                                            set(
                                                                g.key,
                                                                key,
                                                                e.target.value,
                                                            )
                                                        }
                                                        className={cn(
                                                            selectClass,
                                                            'h-10 w-full',
                                                        )}
                                                    >
                                                        <option value="demote">
                                                            {tr('Знизити ранг')}
                                                        </option>
                                                        <option value="kick">
                                                            {tr('Виключити')}
                                                        </option>
                                                    </select>
                                                </Field>
                                            );
                                        }

                                        return (
                                            <Field
                                                key={key}
                                                label={label}
                                                error={error(g.key, key)}
                                            >
                                                <input
                                                    type="number"
                                                    step="any"
                                                    min={0}
                                                    value={String(value)}
                                                    onChange={(e) =>
                                                        set(
                                                            g.key,
                                                            key,
                                                            e.target.value ===
                                                                ''
                                                                ? ''
                                                                : Number(
                                                                      e.target
                                                                          .value,
                                                                  ),
                                                        )
                                                    }
                                                    className={cn(
                                                        inputClass,
                                                        'h-10',
                                                    )}
                                                />
                                            </Field>
                                        );
                                    })}
                            </SettingsGroup>
                        ))}
                    </div>
                </Panel>
            </SettingsAnchor>
            <SaveBar
                dirty={form.isDirty}
                processing={form.processing}
                onSave={save}
                onReset={() => form.reset()}
            />
        </>
    );
}

function SettingsGroup({
    title,
    children,
}: {
    title: string;
    children: ReactNode;
}) {
    return (
        <div className="gc-solid-2 space-y-3 rounded-2xl p-4">
            <div className="text-sm font-semibold text-white">{title}</div>
            {children}
        </div>
    );
}

function WebhooksPanel({
    base,
    webhooks,
}: {
    base: string;
    webhooks: Props['webhooks'];
}) {
    const form = useForm({
        discord: '',
        telegram_token: '',
        telegram_chat: webhooks.telegram_chat ?? '',
    });

    const [placeOpen, setPlaceOpen] = useState(false);
    const clear = (target: 'discord' | 'telegram' | 'alerts') =>
        router.put(
            `${base}/settings/webhooks`,
            { clear: target },
            { preserveScroll: true },
        );

    return (
        <Panel
            title={tr('Боти Discord і Telegram')}
            icon={Bot}
            actions={
                <button
                    type="button"
                    onClick={() =>
                        router.post(
                            `${base}/settings/webhooks/test`,
                            {},
                            { preserveScroll: true },
                        )
                    }
                    className={cn(btnGhost, 'h-9')}
                >
                    {tr('Тест')}
                </button>
            }
        >
            <p className="mb-3 text-xs text-white/45">
                {tr(
                    'Сюди надходитимуть тижневі звіти, схвалення великих виплат і анонси подій.',
                )}
            </p>
            <div className="space-y-3">
                <Field
                    label={tr('Вебхук Discord')}
                    hint={
                        webhooks.discord
                            ? tr('Підключено: {discord}', {
                                  discord: webhooks.discord,
                              })
                            : tr('Налаштування каналу → Інтеграції → Вебхуки')
                    }
                    error={form.errors.discord}
                >
                    <div className="flex gap-2">
                        <input
                            value={form.data.discord}
                            onChange={(e) =>
                                form.setData('discord', e.target.value)
                            }
                            placeholder="https://discord.com/api/webhooks/…"
                            className={inputClass}
                        />
                        {webhooks.discord && (
                            <button
                                type="button"
                                onClick={() => clear('discord')}
                                className={btnGhost}
                            >
                                {tr('Вимкнути')}
                            </button>
                        )}
                    </div>
                </Field>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_160px]">
                    <Field
                        label={tr('Токен Telegram-бота')}
                        hint={
                            webhooks.telegram_token
                                ? tr('Підключено: {telegram_token}', {
                                      telegram_token: webhooks.telegram_token,
                                  })
                                : tr('Створіть бота в @BotFather')
                        }
                        error={form.errors.telegram_token}
                    >
                        <input
                            value={form.data.telegram_token}
                            onChange={(e) =>
                                form.setData('telegram_token', e.target.value)
                            }
                            placeholder="123456789:AA…"
                            className={cn(inputClass, 'font-mono')}
                        />
                    </Field>
                    <Field label="Chat ID" error={form.errors.telegram_chat}>
                        <input
                            value={form.data.telegram_chat}
                            onChange={(e) =>
                                form.setData('telegram_chat', e.target.value)
                            }
                            placeholder="-1001234567890"
                            className={cn(inputClass, 'font-mono')}
                        />
                    </Field>
                </div>
                <Field
                    label={tr('Тривоги в боті')}
                    hint={
                        webhooks.alerts
                            ? webhooks.alerts.path
                            : tr(
                                  'Бот напише про початок і відбій тривоги в обраному місці.',
                              )
                    }
                >
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setPlaceOpen(true)}
                            className={cn(
                                inputClass,
                                'flex items-center gap-2 text-left',
                            )}
                        >
                            <Siren className="size-4 shrink-0 text-white/45" />
                            <span className="truncate">
                                {webhooks.alerts?.name ?? tr('Оберіть місце')}
                            </span>
                        </button>
                        {webhooks.alerts && (
                            <button
                                type="button"
                                onClick={() => clear('alerts')}
                                className={btnGhost}
                            >
                                {tr('Вимкнути')}
                            </button>
                        )}
                    </div>
                </Field>
                <PlaceDialog
                    open={placeOpen}
                    onClose={() => setPlaceOpen(false)}
                    onPick={(id) => {
                        setPlaceOpen(false);
                        router.put(
                            `${base}/settings/webhooks`,
                            { alerts: id },
                            { preserveScroll: true },
                        );
                    }}
                />
                <div className="flex justify-end gap-2">
                    {webhooks.telegram_token && (
                        <button
                            type="button"
                            onClick={() => clear('telegram')}
                            className={btnGhost}
                        >
                            {tr('Вимкнути Telegram')}
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={form.processing}
                        onClick={() =>
                            form.put(`${base}/settings/webhooks`, {
                                preserveScroll: true,
                                onSuccess: () =>
                                    form.reset('discord', 'telegram_token'),
                            })
                        }
                        className={btnPrimary}
                    >
                        {tr('Зберегти')}
                    </button>
                </div>
            </div>
        </Panel>
    );
}

/** Сервер сім’ї: засновник обирає новий; зміна — не частіше разу на тиждень. */
function ServerPanel({
    action,
    server,
}: {
    action: string;
    server: Props['server'];
}) {
    const form = useForm({ server_id: server.current });
    const changed = form.data.server_id !== server.current;

    return (
        <Panel title={tr('Сервер сім’ї')} icon={Server} className="mt-4">
            <p className="mb-3 text-sm text-white/55">
                {tr(
                    'Перенесіть сім’ю на інший сервер. Тег має бути вільним на новому сервері; змінювати сервер можна раз на тиждень.',
                )}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
                <select
                    value={form.data.server_id}
                    onChange={(e) =>
                        form.setData('server_id', Number(e.target.value))
                    }
                    className={cn(selectClass, 'h-11 flex-1')}
                    aria-label={tr('Сервер')}
                >
                    {server.servers.map((s) => (
                        <option key={s.id} value={s.id}>
                            {s.name}
                        </option>
                    ))}
                </select>
                <button
                    type="button"
                    disabled={!changed || form.processing}
                    onClick={() =>
                        confirm(tr('Перенести сім’ю на інший сервер?')) &&
                        form.put(action, { preserveScroll: true })
                    }
                    className={cn(btnPrimary, 'h-11 disabled:opacity-50')}
                >
                    {tr('Змінити сервер')}
                </button>
            </div>
            <FieldError message={form.errors.server_id} />
            {server.next_at && (
                <p className="mt-2 text-xs text-white/45">
                    {tr('Наступна зміна — {date}', {
                        date: new Date(server.next_at).toLocaleString(),
                    })}
                </p>
            )}
        </Panel>
    );
}

/** Відновлення з файлу: лише додає й повертає налаштування — людей, баланси й банк файл не змінює. */
function BackupRestore({ action }: { action: string }) {
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const pick = (file: File | undefined) => {
        if (!file) return;
        if (
            !window.confirm(
                tr(
                    'Відновити з копії? Повернуться ранги, права, налаштування й статут, а вікі, склад і заплановані події, яких зараз немає, додадуться. Учасників, баланси й банк копія не змінює.',
                ),
            )
        )
            return;
        setBusy(true);
        router.post(
            action,
            { backup: file },
            {
                forceFormData: true,
                preserveScroll: true,
                onFinish: () => setBusy(false),
            },
        );
    };

    return (
        <>
            <input
                ref={input}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                    pick(e.target.files?.[0]);
                    e.target.value = '';
                }}
            />
            <button
                type="button"
                disabled={busy}
                onClick={() => input.current?.click()}
                className={cn(btnGhost, 'ml-2 h-10 px-4 text-sm')}
            >
                <Upload className="size-4" />
                {busy ? tr('Відновлюємо…') : tr('Відновити з копії')}
            </button>
        </>
    );
}

type FamilyTemplate = {
    key: string;
    name: string;
    note: string;
    source: 'builtin' | 'server';
    ranks: string[];
};

/** Шаблони: готовий стиль або налаштування сім’ї свого сервера одним кліком; поділитися своїм. */
function TemplatesPanel({
    action,
    templates,
}: {
    action: string;
    templates: { list: FamilyTemplate[]; shared: boolean };
}) {
    const [busy, setBusy] = useState<string | null>(null);
    const apply = (t: FamilyTemplate) => {
        if (
            !window.confirm(
                tr(
                    'Застосувати шаблон «{name}»? Зміняться назви рангів, ставки звітів, тижневі цілі й статут (старий статут лишиться в історії версій). Склад і гроші не змінюються.',
                    { name: t.name },
                ),
            )
        )
            return;
        setBusy(t.key);
        router.post(
            action,
            { key: t.key },
            { preserveScroll: true, onFinish: () => setBusy(null) },
        );
    };

    return (
        <Panel
            title={tr('Шаблони сімей')}
            icon={LayoutTemplate}
            className="mt-4"
        >
            <p className="mb-3 text-sm text-white/55">
                {tr(
                    'Ранги, ставки, цілі й статут одним кліком — готовий стиль або налаштування сім’ї вашого сервера.',
                )}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
                {templates.list.map((t) => (
                    <button
                        key={t.key}
                        type="button"
                        disabled={busy !== null}
                        onClick={() => apply(t)}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-[var(--accent)]/50 hover:bg-white/[0.06] disabled:opacity-60"
                    >
                        <span className="flex items-center gap-2 text-sm font-semibold text-white">
                            {t.name}
                            {t.source === 'server' && (
                                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/60">
                                    {tr('ваш сервер')}
                                </span>
                            )}
                        </span>
                        <span className="mt-1 block text-xs text-white/50">
                            {t.note}
                        </span>
                        <span className="mt-2 block truncate text-[11px] text-white/40">
                            {t.ranks.slice(0, 5).join(' · ')} …
                        </span>
                    </button>
                ))}
            </div>
            <label className="mt-4 flex items-center gap-3 text-sm text-white/70">
                <Toggle
                    checked={templates.shared}
                    onChange={(v) =>
                        router.post(
                            `${action}/share`,
                            { share: v },
                            { preserveScroll: true },
                        )
                    }
                    label={tr('Поділитися шаблоном')}
                />
                {tr(
                    'Показувати наші ранги, ставки й статут сім’ям нашого сервера як шаблон',
                )}
            </label>
        </Panel>
    );
}
