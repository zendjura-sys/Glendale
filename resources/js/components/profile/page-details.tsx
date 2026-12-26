import type { Dispatch } from 'react';
import type { SetStateAction } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { Link } from '@inertiajs/react';
import { CalendarDays, Cake, Globe, MapPin, ChevronDown } from 'lucide-react';
import { PhoneBadge } from '@/components/phone/phone-badge';
import { formatDate, languageName } from '@/lib/format';
import { cn } from '@/lib/utils';
import { LOCALE, tr } from '@/lib/i18n';
import type { Props } from '@/components/profile/profile-types';

/** «Детальна інформація»: місто, дата, сайт, статистика. */
export function ProfileDetails({
    setDetailsOpen,
    detailsOpen,
    profile,
    reduce,
    friendsSince,
    anniversary,
    anniversaryYears,
}: {
    setDetailsOpen: Dispatch<SetStateAction<boolean>>;
    detailsOpen: boolean;
    profile: Props['profile'];
    reduce: boolean | null;
    friendsSince: string | null;
    anniversary: boolean;
    anniversaryYears: number;
}) {
    return (
        <div className="gc-ph-details">
            <button
                type="button"
                data-preview-ok
                onClick={() => setDetailsOpen((v) => !v)}
                aria-expanded={detailsOpen}
                className="gc-ph-details__row"
            >
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                    {profile.city && (
                        <>
                            <MapPin className="size-3.5 shrink-0 text-sky-400" />
                            <span className="truncate">{profile.city}</span>
                        </>
                    )}
                    {profile.city && profile.birthday && (
                        <span className="text-white/25">•</span>
                    )}
                    {profile.birthday && (
                        <>
                            <Cake className="size-3.5 shrink-0 text-gc-pink" />
                            <span className="truncate">
                                {formatDate(profile.birthday, false)}
                            </span>
                        </>
                    )}
                    {!profile.city && !profile.birthday && (
                        <span>{tr('Детальна інформація')}</span>
                    )}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-white/50">
                    {tr('Докладніше')}
                    <ChevronDown
                        className={cn(
                            'size-3.5 transition-transform',
                            detailsOpen && 'rotate-180',
                        )}
                    />
                </span>
            </button>
            <AnimatePresence initial={false}>
                {detailsOpen && (
                    <motion.div
                        initial={
                            reduce ? { opacity: 0 } : { opacity: 0, height: 0 }
                        }
                        animate={
                            reduce
                                ? { opacity: 1 }
                                : { opacity: 1, height: 'auto' }
                        }
                        exit={
                            reduce ? { opacity: 0 } : { opacity: 0, height: 0 }
                        }
                        className="overflow-hidden"
                    >
                        <div className="grid grid-cols-2 gap-3 pt-1 pb-3 text-[13px] text-[var(--gc-text-2)]">
                            {(profile.gender === 'male' ||
                                profile.gender === 'female') && (
                                <span>
                                    {profile.gender === 'male'
                                        ? tr('Стать: чоловіча')
                                        : tr('Стать: жіноча')}
                                </span>
                            )}
                            {friendsSince && (
                                <span className="col-span-2 inline-flex items-center gap-1.5">
                                    <CalendarDays className="size-3.5" />
                                    {anniversary
                                        ? tr('Річниця дружби · {years}', {
                                              years: anniversaryYears,
                                          })
                                        : tr('Друзі з {date}', {
                                              date: formatDate(
                                                  friendsSince,
                                                  false,
                                              ),
                                          })}
                                </span>
                            )}
                            {profile.phone &&
                                (profile.phone.can_call ? (
                                    <Link
                                        href={`/phone?dial=${encodeURIComponent(profile.phone.number)}`}
                                        title={tr('Набрати номер')}
                                        className="inline-flex items-center rounded-lg transition hover:opacity-80"
                                    >
                                        <PhoneBadge
                                            phone={profile.phone}
                                            size="sm"
                                        />
                                    </Link>
                                ) : (
                                    <PhoneBadge
                                        phone={profile.phone}
                                        size="sm"
                                    />
                                ))}
                            {profile.website && (
                                <a
                                    href={profile.website}
                                    target="_blank"
                                    rel="noreferrer nofollow"
                                    className="inline-flex min-w-0 items-center gap-1.5 hover:text-white"
                                >
                                    <Globe className="size-3.5 shrink-0 text-gc-cyan" />
                                    <span className="truncate">
                                        {profile.website.replace(
                                            /^https?:\/\//,
                                            '',
                                        )}
                                    </span>
                                </a>
                            )}
                            {(profile.languages?.length ?? 0) > 0 && (
                                <div className="col-span-2 flex flex-wrap gap-1.5">
                                    {profile.languages?.map((code) => (
                                        <span
                                            key={code}
                                            className="rounded-lg bg-[var(--gc-l2)] px-2 py-0.5 text-[11px] text-white/70"
                                        >
                                            {languageName(code, LOCALE)}
                                        </span>
                                    ))}
                                </div>
                            )}
                            {profile.joined_at && (
                                <span className="col-span-2 inline-flex items-center gap-1.5 text-white/50">
                                    <CalendarDays className="size-3.5 text-white/40" />
                                    {tr('В GameCon з')}{' '}
                                    {formatDate(profile.joined_at)}
                                </span>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
