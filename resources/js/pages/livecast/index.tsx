import { thumb } from '@/lib/thumb';
import { PackPlus } from '@/components/billing/pack-plus';
import type { Pack } from '@/components/billing/pack-plus';
import { Head, Link } from '@inertiajs/react';
import {
    BriefcaseBusiness,
    Clapperboard,
    Smartphone,
    Users,
    Video,
} from 'lucide-react';
import { useState } from 'react';
import { UserAvatar } from '@/components/gc/user-avatar';
import {
    ScheduleSection,
    type ScheduleItem,
} from '@/components/livecast/livecast-extras';
import {
    LiveTabs,
    RecordingsList,
} from '@/components/recordings/recordings-list';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import type { UserCard } from '@/types';

export type LiveCastDonation = {
    provider: string;
    name: string;
    url: string;
};

export type LiveCastCard = {
    id: number;
    title: string;
    category: string | null;
    donations: LiveCastDonation[];
    status: string;
    started_at: string | null;
    viewers: number;
    peak_viewers: number;
    /** Лайки стріму. */
    likes?: number;
    host: UserCard | null;
    /** Ведучий увімкнув «Записувати ефір». */
    recording?: boolean;
    /** ШІ-обкладинка ефіру. */
    cover?: string | null;
    /** Спільний ефір: співведучі, що транслюють разом із ведучим. */
    cohosts?: UserCard[];
    /** Рестрім із ПК-студії: де ще йде ефір. */
    restream?: { key: string; name: string }[];
};

type Props = {
    live: LiveCastCard[];
    pulse: { live: number; viewers: number };
    go_live_on_app?: boolean;
    upcoming?: ScheduleItem[];
    studio_plus?: Pack | null;
};

/** LiveCast на сайті — каталог для перегляду. Вихід в ефір лише в застосунку. */
export default function LiveCastIndex({
    live,
    pulse,
    upcoming,
    studio_plus,
}: Props) {
    const recordingsOn = usePlugin('broadcast_recordings');
    const mediaKitOn = usePlugin('media_kit');
    const [tab, setTab] = useState<'live' | 'recordings' | 'plus'>(() =>
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('tab') === 'plus'
            ? 'plus'
            : 'live',
    );

    return (
        <>
            <Head title="LiveCast" />
            <div className="mx-auto w-full max-w-4xl space-y-4 px-1 py-2 pb-28">
                <header className="flex flex-wrap items-end gap-3">
                    <h1 className="flex items-center gap-2 font-display text-3xl font-bold text-white">
                        <Video className="size-7 text-rose-400" />
                        LiveCast
                    </h1>
                    <span className="pb-1 text-sm text-white/55">
                        {tr('{n} в ефірі · {v} дивляться', {
                            n: pulse.live,
                            v: pulse.viewers,
                        })}
                    </span>
                    <div className="ml-auto flex items-center gap-2">
                        {mediaKitOn && (
                            <Link
                                href="/media-kit"
                                className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-white/80 hover:text-white"
                            >
                                <BriefcaseBusiness className="size-4" />
                                {tr('Медіакит')}
                            </Link>
                        )}
                        {(recordingsOn || studio_plus) && (
                            <LiveTabs
                                value={tab}
                                onChange={setTab}
                                recordings={recordingsOn}
                                plus={studio_plus ? tr('Студія+') : undefined}
                            />
                        )}
                    </div>
                </header>

                {tab === 'plus' && studio_plus ? (
                    <PackPlus
                        pack={studio_plus}
                        icon={<Clapperboard className="size-5" />}
                    />
                ) : tab === 'recordings' ? (
                    <RecordingsList kind="livecast" />
                ) : (
                    <>
                        <div className="gc-solid flex gap-3 rounded-2xl p-4 text-sm text-white/70">
                            <Smartphone className="mt-0.5 size-5 shrink-0 text-rose-300" />
                            <div className="min-w-0 space-y-1">
                                <p className="font-semibold text-white">
                                    {tr('Дивіться тут · стрімте в застосунку')}
                                </p>
                                <p>
                                    {tr(
                                        'На сайті — перегляд, чат, подарунки й донат-лінки. Вихід в ефір (камера чи екран) — у застосунку GameCon.',
                                    )}
                                </p>
                            </div>
                        </div>

                        <section className="space-y-2">
                            <h2 className="text-sm font-semibold text-white/70">
                                {tr('Зараз в ефірі')}
                            </h2>
                            {live.length === 0 ? (
                                <div className="gc-solid rounded-2xl p-8 text-center text-white/60">
                                    {tr(
                                        'Ніхто ще не стрімить у LiveCast. Відкрийте застосунок GameCon, щоб почати ефір.',
                                    )}
                                </div>
                            ) : (
                                <div className="grid gap-3 sm:grid-cols-2">
                                    {live.map((b) => (
                                        <Link
                                            key={b.id}
                                            href={`/livecast/${b.id}`}
                                            className="gc-solid flex gap-3 rounded-2xl p-3 transition hover:bg-white/[0.04]"
                                        >
                                            {b.cover ? (
                                                <img
                                                    src={thumb(b.cover, 640)}
                                                    alt=""
                                                    className="aspect-video w-28 shrink-0 rounded-xl object-cover"
                                                />
                                            ) : b.host ? (
                                                <UserAvatar
                                                    user={b.host}
                                                    size="md"
                                                />
                                            ) : (
                                                <div className="size-11 shrink-0 rounded-full bg-white/10" />
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="rounded-md bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                                        LIVE
                                                    </span>
                                                    {b.recording && (
                                                        <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                                                            REC
                                                        </span>
                                                    )}
                                                    <span className="inline-flex items-center gap-1 text-xs text-white/50">
                                                        <Users className="size-3.5" />
                                                        {b.viewers}
                                                    </span>
                                                </div>
                                                <p className="mt-1 truncate font-semibold text-white">
                                                    {b.title}
                                                </p>
                                                <p className="truncate text-xs text-white/45">
                                                    {[
                                                        b.host?.name,
                                                        ...(
                                                            b.cohosts ?? []
                                                        ).map((u) => u.name),
                                                    ]
                                                        .filter(Boolean)
                                                        .join(' × ')}
                                                    {b.category
                                                        ? ` · ${b.category}`
                                                        : ''}
                                                </p>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </section>

                        <ScheduleSection upcoming={upcoming ?? []} />
                    </>
                )}
            </div>
        </>
    );
}
