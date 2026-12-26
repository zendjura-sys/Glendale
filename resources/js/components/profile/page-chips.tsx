import type { Compatibility } from '@/components/games/compatibility-chip';
import type { TieredBadge } from '@/components/profile/tiered-badges';
import type { TogetherPerson } from '@/components/profile/watched-together';
import { formatText } from '@/components/gc/inline-format';
import { Deferred, Link } from '@inertiajs/react';
import { ErrorBoundary } from '@/components/gc/error-boundary';
import { ProfileSocialStrip } from '@/components/profile/profile-social';
import { BadgeStrip } from '@/components/profile/tiered-badges';
import { CompatibilityChip } from '@/components/games/compatibility-chip';
import { ShieldCheck, Coins, Link2 } from 'lucide-react';
import { CosmeticBadge } from '@/components/season/cosmetics';
import { WatchedTogether } from '@/components/profile/watched-together';
import { JoinGameButton, PlayingBadge } from '@/components/gc/playing';
import { AffiliationBadges } from '@/components/gc/affiliation-badges';
import { UserRoles, UserTitle } from '@/components/gc/user-title';
import { tr } from '@/lib/i18n';
import type { Props } from '@/components/profile/profile-types';

/** Під ім’ям: ролі, значки, акаунти, «зараз грає» й нотатка. */
export function ProfileChips({
    profile,
    roleBadge,
    questPoints,
    safeTieredBadges,
    isSelf,
    safeLinkedAccounts,
    ready,
    playingOn,
    guest,
    safeTogether,
    togetherOff,
    compatibility,
}: {
    profile: Props['profile'];
    roleBadge: string | null;
    questPoints: number | null;
    safeTieredBadges: TieredBadge[];
    isSelf: boolean;
    safeLinkedAccounts: { kind: string; label: string; href: string | null }[];
    ready: {
        game: { name: string; slug: string } | null;
        until: string;
    } | null;
    playingOn: boolean;
    guest: boolean;
    safeTogether: TogetherPerson[];
    togetherOff: boolean;
    compatibility: Compatibility | null;
}) {
    return (
        <div className="gc-ph-chips">
            <div className="flex flex-wrap items-center gap-1.5">
                <CosmeticBadge
                    cosmetics={profile.cosmetics}
                    className="!h-7 !w-7"
                />
                <span className="inline-flex h-7 shrink-0 items-center">
                    <AffiliationBadges badges={profile.badges} size={24} />
                </span>
                {!roleBadge && profile.title && (
                    <UserTitle
                        user={{ title: profile.title }}
                        className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
                    />
                )}
                <UserRoles
                    roles={profile.roles}
                    className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
                />
                {roleBadge && (
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-gold/30 bg-gold/10 px-2.5 text-[11px] font-medium text-gold">
                        <ShieldCheck className="size-3" /> {roleBadge}
                    </span>
                )}
                <Deferred data="questPoints" fallback={<span hidden />}>
                    {questPoints !== null && questPoints > 0 ? (
                        <span
                            title={tr('Очки за виконані завдання')}
                            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-amber-400/10 px-2.5 text-[11px] font-medium text-amber-300 tabular-nums"
                        >
                            <Coins className="size-3.5" />
                            {tr('{n} очок', {
                                n: questPoints.toLocaleString('uk-UA'),
                            })}
                        </span>
                    ) : null}
                </Deferred>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
                <ErrorBoundary fallback={null}>
                    <Deferred data="tieredBadges" fallback={<span hidden />}>
                        <span className="contents [&_*]:!h-7 [&_a]:shrink-0 [&_button]:shrink-0">
                            <BadgeStrip
                                badges={safeTieredBadges}
                                isSelf={isSelf}
                            />
                        </span>
                    </Deferred>
                </ErrorBoundary>
                {safeLinkedAccounts.map((a) =>
                    a.href ? (
                        <a
                            key={a.kind}
                            href={a.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--gc-l2)] px-2.5 text-[11px] text-white/75 transition hover:text-white"
                        >
                            <Link2 className="size-3.5" />
                            {a.label}
                        </a>
                    ) : null,
                )}
                {profile.looking_for_group && (
                    <span className="inline-flex h-7 shrink-0 items-center rounded-lg bg-[var(--gc-l2)] px-2.5 text-[11px] font-medium text-white">
                        {tr('Шукаю групу')}
                    </span>
                )}
                {ready && (
                    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-emerald-400/10 px-2.5 text-[11px] font-semibold text-emerald-300">
                        <span className="size-1.5 rounded-full bg-emerald-400" />
                        {ready.game
                            ? tr('Готовий грати в {game}', {
                                  game: ready.game.name,
                              })
                            : tr('Готовий грати зараз')}
                    </span>
                )}
                {profile.pin && (
                    <Link
                        href={profile.pin.href}
                        className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--gc-l2)] px-2.5 text-[11px] text-white/80"
                    >
                        <span className="text-white/40">
                            {tr(profile.pin.hint)}
                        </span>
                        {profile.pin.title}
                    </Link>
                )}
                {profile.playing && playingOn && (
                    <PlayingBadge
                        playing={profile.playing}
                        className="h-7 min-w-0 py-0"
                    />
                )}
                {profile.playing && playingOn && !isSelf && (
                    <JoinGameButton playing={profile.playing} className="h-7" />
                )}
                {!guest && (
                    <ErrorBoundary fallback={null}>
                        <ProfileSocialStrip username={profile.username} />
                    </ErrorBoundary>
                )}
            </div>
            <ErrorBoundary fallback={null}>
                <Deferred data="together" fallback={<span hidden />}>
                    <WatchedTogether
                        key={profile.id}
                        people={safeTogether}
                        isSelf={isSelf}
                        hiddenForOthers={togetherOff}
                    />
                </Deferred>
            </ErrorBoundary>
            <ErrorBoundary fallback={null}>
                <Deferred data="compatibility" fallback={<span hidden />}>
                    {compatibility && compatibility.score > 0 ? (
                        <CompatibilityChip data={compatibility} />
                    ) : null}
                </Deferred>
            </ErrorBoundary>
            {profile.alias && (
                <p className="text-xs text-white/45">{profile.name}</p>
            )}
            {profile.note && (
                <p className="text-xs text-white/60">
                    {formatText(profile.note)}
                </p>
            )}
        </div>
    );
}
