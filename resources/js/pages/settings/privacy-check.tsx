import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    AppWindow,
    Eye,
    FileText,
    KeyRound,
    Lightbulb,
    MapPin,
    MapPinned,
    MessageCircle,
    MonitorSmartphone,
    Music2,
    Phone,
    PhoneCall,
    Radio,
    Search,
    UsersRound,
    Baby,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { SettingsCard } from '@/layouts/settings/layout';
import { CloseFriends } from '@/components/settings/profile-look';
import { PlayingSettingsCard } from '@/components/gc/playing';
import { useFeature, usePlugin } from '@/lib/plugins';
import type { UserCard } from '@/types';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Control = {
    type: 'switch' | 'choice';
    field: string;
    label: string;
    value: boolean | string;
    options?: { value: string; label: string }[];
};
type Card = {
    key: string;
    title: string;
    state: string;
    tip: string | null;
    controls: Control[];
    link: { href: string; label: string } | null;
};
type State = {
    tips: number;
    groups: { key: string; title: string; cards: Card[] }[];
};

const ICONS: Record<string, LucideIcon> = {
    profile: Eye,
    posts: FileText,
    city: MapPin,
    nearby: MapPinned,
    search: Search,
    listening: Music2,
    online: Radio,
    messages: MessageCircle,
    calls: PhoneCall,
    groups: UsersRound,
    phone: Phone,
    second_factor: KeyRound,
    sessions: MonitorSmartphone,
    apps: AppWindow,
    parental: Baby,
};

function Choice({
    control,
    disabled,
    onChange,
}: {
    control: Control;
    disabled: boolean;
    onChange: (value: string) => void;
}) {
    const name = useId();

    return (
        <fieldset disabled={disabled} className="w-full sm:w-auto">
            <legend className="sr-only">{control.label}</legend>
            <div className="gc-solid-2 flex rounded-xl p-1 text-sm">
                {(control.options ?? []).map((option) => (
                    <label
                        key={option.value}
                        className={cn(
                            'flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-lg px-3 text-center font-medium whitespace-nowrap transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-sky-500',
                            control.value === option.value
                                ? 'gc-on'
                                : 'text-white/70 hover:text-white',
                        )}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={option.value}
                            checked={control.value === option.value}
                            onChange={() => onChange(option.value)}
                            className="sr-only"
                        />
                        {option.label}
                    </label>
                ))}
            </div>
        </fieldset>
    );
}

/**
 * Налаштування → Приватність: що про людину бачать інші, одним списком. Перемикачі пишуть у ті самі
 * налаштування, що й інші сторінки; порада є лише там, де справді варто щось змінити.
 */
export default function PrivacyCheck({
    friends,
    closeFriends,
    ...initial
}: State & { friends: UserCard[]; closeFriends: number[] }) {
    const playingOn = useFeature('playing');
    const previewOn = usePlugin('profile_preview');
    const { auth } = usePage().props;
    const [state, setState] = useState<State>(initial);
    const [saving, setSaving] = useState<string | null>(null);
    const save = (field: string, value: boolean | string) => {
        setSaving(field);
        api<State>('PUT', '/settings/privacy-check', { [field]: value })
            .then((next) => {
                setState(next);
                toast.success(tr('Збережено.'));
                // Спільні дані сторінки (позначка «невидимий», «що слухаю») теж мають оновитися.
                router.reload({ only: ['auth'] });
            })
            .catch((e: { message?: string }) =>
                toast.error(e.message ?? tr('Не вдалося зберегти.')),
            )
            .finally(() => setSaving(null));
    };

    return (
        <>
            <Head title={tr('Перевірка приватності')} />
            <div className="space-y-6">
                <header className="px-1">
                    <h2 className="text-xl font-semibold text-white">
                        {tr('Перевірка приватності')}
                    </h2>
                    <p
                        aria-live="polite"
                        className="mt-1 text-sm leading-relaxed text-white/65"
                    >
                        {state.tips === 0
                            ? tr(
                                  'Тут видно, що про вас бачать інші. Зараз радити нічого, усе гаразд.',
                              )
                            : tr(
                                  'Тут видно, що про вас бачать інші. Порад зараз: {n}.',
                                  { n: state.tips },
                              )}
                    </p>
                    {previewOn && auth.user && (
                        <Link
                            href={`/${auth.user.username}?as=guest`}
                            className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-(--gc-l2) px-4 text-sm font-medium text-(--gc-text) hover:bg-(--gc-l3)"
                        >
                            <Eye aria-hidden className="size-4" />
                            {tr('Як мене бачать')}
                        </Link>
                    )}
                </header>

                {state.groups.map((group) => (
                    <SettingsCard key={group.key} title={group.title} list>
                        {group.cards.map((card) => {
                            const Icon = ICONS[card.key] ?? Eye;

                            return (
                                <div
                                    key={card.key}
                                    className="gc-row flex gap-3.5 py-4"
                                >
                                    <Icon
                                        aria-hidden
                                        className="mt-0.5 size-[18px] shrink-0 text-white/55"
                                    />
                                    <div className="min-w-0 flex-1">
                                        <h3 className="text-[15px] font-medium text-white">
                                            {card.title}
                                        </h3>
                                        <p className="mt-0.5 text-sm leading-relaxed break-words text-white/65">
                                            {card.state}
                                        </p>
                                        {card.tip && (
                                            <p className="mt-2.5 flex items-start gap-2 rounded-xl bg-sky-500/10 p-3 text-sm leading-relaxed text-white/85">
                                                <Lightbulb
                                                    aria-hidden
                                                    className="mt-0.5 size-4 shrink-0 text-sky-500"
                                                />
                                                {card.tip}
                                            </p>
                                        )}
                                        {card.controls.map((control) =>
                                            control.type === 'switch' ? (
                                                <label
                                                    key={control.field}
                                                    className="mt-1.5 flex min-h-11 cursor-pointer items-center justify-between gap-4 text-sm text-white"
                                                >
                                                    {control.label}
                                                    <input
                                                        type="checkbox"
                                                        checked={
                                                            control.value ===
                                                            true
                                                        }
                                                        disabled={
                                                            saving !== null
                                                        }
                                                        onChange={(e) =>
                                                            save(
                                                                control.field,
                                                                e.target
                                                                    .checked,
                                                            )
                                                        }
                                                        className="gc-switch shrink-0"
                                                    />
                                                </label>
                                            ) : (
                                                <div
                                                    key={control.field}
                                                    className="mt-3 flex"
                                                >
                                                    <Choice
                                                        control={control}
                                                        disabled={
                                                            saving !== null
                                                        }
                                                        onChange={(value) =>
                                                            save(
                                                                control.field,
                                                                value,
                                                            )
                                                        }
                                                    />
                                                </div>
                                            ),
                                        )}
                                        {card.link && (
                                            <Link
                                                href={card.link.href}
                                                className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-sky-400 hover:underline"
                                            >
                                                {card.link.label}
                                            </Link>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </SettingsCard>
                ))}
                <CloseFriends friends={friends} closeFriends={closeFriends} />
                {playingOn && <PlayingSettingsCard />}
            </div>
        </>
    );
}
