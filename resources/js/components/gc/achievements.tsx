import {
    Award,
    BadgeCheck,
    Cake,
    CalendarCheck,
    CalendarDays,
    Camera,
    CirclePlay,
    Clapperboard,
    Crown,
    Gamepad2,
    Ghost,
    Heart,
    House,
    Lock,
    Music,
    Newspaper,
    PartyPopper,
    PenLine,
    Rocket,
    Target,
    Trophy,
    UserPlus,
    Megaphone,
    Moon,
    Vote,
    Star,
    Swords,
    UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';

export type Badge = {
    key: string;
    title: string;
    text: string;
    icon: string;
    earned: boolean;
    progress: number;
    target: number;
    /** У скількох відсотків активних людей є бейдж (null — ще не пораховано). */
    rarity?: number | null;
    /** Секретне: умову видно лише після відкриття. */
    secret?: boolean;
};

/** Бейдж вважаємо рідкісним, якщо він є менш ніж у 10% людей. */
const RARE = 10;

function rarityLabel(rarity: number): string {
    return tr('є у {p}% людей', {
        p: rarity < 1 ? '<1' : String(Math.round(rarity)),
    });
}

export type AchievementsData = {
    level: number;
    title: string;
    xp: number;
    level_xp: number;
    next_xp: number;
    earned: number;
    total: number;
    badges: Badge[];
};

export const BADGE_ICONS: Record<string, LucideIcon> = {
    'pen-line': PenLine,
    newspaper: Newspaper,
    'users-round': UsersRound,
    'party-popper': PartyPopper,
    heart: Heart,
    star: Star,
    'calendar-check': CalendarCheck,
    cake: Cake,
    house: House,
    crown: Crown,
    'calendar-days': CalendarDays,
    swords: Swords,
    music: Music,
    camera: Camera,
    'circle-play': CirclePlay,
    clapperboard: Clapperboard,
    'badge-check': BadgeCheck,
    rocket: Rocket,
    vote: Vote,
    target: Target,
    'user-plus': UserPlus,
    megaphone: Megaphone,
    trophy: Trophy,
    'gamepad-2': Gamepad2,
    moon: Moon,
    ghost: Ghost,
    lock: Lock,
};

/** Рівень (досвід до наступного) і бейджі за активність у профілі. */
export function AchievementsCard({
    data,
    isSelf,
}: {
    data: AchievementsData | null | undefined;
    isSelf: boolean;
}) {
    const [all, setAll] = useState(false);
    const badges = Array.isArray(data?.badges) ? data.badges : [];
    if (!data) return null;
    const span = Math.max(1, (data.next_xp ?? 1) - (data.level_xp ?? 0));
    const percent = Math.min(
        100,
        (((data.xp ?? 0) - (data.level_xp ?? 0)) / span) * 100,
    );
    const shown = all ? badges : badges.filter((b) => b.earned);

    return (
        <section className="gc-solid rounded-2xl p-3 sm:p-3.5">
            <div className="flex items-center gap-3">
                <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-sky-700 text-[#fff]">
                    <span className="text-[11px] leading-none font-semibold uppercase">
                        {tr('рів.')}
                    </span>
                    <span className="text-lg leading-tight font-bold">
                        {data.level}
                    </span>
                </span>
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-white">
                        <Award className="size-4 text-amber-300" /> {data.title}
                    </p>
                    <div
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
                        role="progressbar"
                        aria-label={tr('Досвід до наступного рівня')}
                        aria-valuenow={Math.round(percent)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                    >
                        <div
                            className="h-full rounded-full bg-sky-500 transition-[width] duration-500"
                            style={{ width: `${percent}%` }}
                        />
                    </div>
                    <p className="mt-1 text-xs text-white/45">
                        {data.xp} / {data.next_xp} {tr('досвіду до рівня')}{' '}
                        {data.level + 1}
                    </p>
                </div>
            </div>

            <div className="mt-4 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white/80">
                    {tr('Досягнення')}{' '}
                    <span className="text-white/40">
                        {data.earned}/{data.total}
                    </span>
                </h3>
                <button
                    type="button"
                    onClick={() => setAll(!all)}
                    className="text-xs text-sky-400 hover:text-white"
                >
                    {all ? tr('Лише отримані') : tr('Усі')}
                </button>
            </div>
            {shown.length === 0 ? (
                <p className="mt-2 text-sm text-white/45">
                    {isSelf
                        ? tr(
                              'Перші бейджі — за запис, друзів і вступ до сім’ї.',
                          )
                        : tr('Бейджів поки немає.')}
                </p>
            ) : (
                <div className="mt-2 grid grid-cols-4 gap-2">
                    {shown.map((b) => {
                        const Icon = BADGE_ICONS[b.icon] ?? Award;

                        return (
                            <div
                                key={b.key}
                                title={`${b.title} — ${b.text}${b.earned || b.secret ? '' : ` (${b.progress}/${b.target})`}${b.rarity != null ? ` · ${rarityLabel(b.rarity)}` : ''}`}
                                className="flex flex-col items-center gap-1 text-center"
                            >
                                <span
                                    className={cn(
                                        'relative flex size-11 items-center justify-center rounded-2xl',
                                        b.earned
                                            ? 'bg-amber-300/15 text-amber-200'
                                            : 'gc-solid-2 text-white/25',
                                    )}
                                >
                                    <Icon className="size-5" />
                                    {!b.earned && (
                                        <Lock className="absolute -right-1 -bottom-1 size-3.5 text-white/40" />
                                    )}
                                </span>
                                <span
                                    className={cn(
                                        'line-clamp-2 text-[10.5px] leading-tight',
                                        b.earned
                                            ? 'text-white/75'
                                            : 'text-white/35',
                                    )}
                                >
                                    {b.title}
                                </span>
                                {b.earned &&
                                    b.rarity != null &&
                                    b.rarity < RARE && (
                                        <span className="text-[9.5px] leading-none text-amber-100 tabular-nums">
                                            {rarityLabel(b.rarity)}
                                        </span>
                                    )}
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
