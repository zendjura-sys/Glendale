import { Mic2 } from 'lucide-react';
import { Head, Link, usePage } from '@inertiajs/react';
import { Play, X } from 'lucide-react';
import {
    mixTitle,
    MixTile,
    StationTile,
    stationTitle,
} from '@/components/am/cards';
import { SongColumns } from '@/components/am/song-list';
import {
    Artwork,
    MixArt,
    SectionHeader,
    Shelf,
    Tile,
} from '@/components/am/ui';
import { UserAvatar } from '@/components/gc/user-avatar';
import { BackToGameCon } from '@/layouts/music-layout';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import {
    forgetResume,
    playFrom,
    playQueue,
    playResume,
    playStation,
    usePlayer,
} from '@/lib/player';
import type {
    LocalTrack,
    MixCard,
    StationCard,
    TrackCard,
    UserCard,
} from '@/types';

type Home = {
    top_picks: (StationCard | MixCard)[];
    recently_played: LocalTrack[];
    made_for_you: MixCard[];
    /** Плейлисти під настрій («Рейд», «Катка», «Чіл»…). */
    moods?: MixCard[];
    replay: { year: number; tracks: LocalTrack[] };
    friends: { user: UserCard; track: LocalTrack; position?: number }[];
    stations: StationCard[];
};

/** Велика картка «Найкраще для вас»: підпис над нею й обкладинка 3:4. */
function TopPick({ item }: { item: StationCard | MixCard }) {
    const station = item.kind === 'station';
    const { title, subtitle } = station
        ? stationTitle(item)
        : mixTitle(item.key);
    const art = (
        <MixArt
            colors={item.colors}
            covers={item.covers}
            label={title}
            note={subtitle}
            className="aspect-[4/5] rounded-[12px]"
        />
    );

    return (
        <div className="min-w-0">
            <p className="am-footnote mb-1.5 text-[var(--am-label2)]">
                {station ? tr('Ваша станція') : tr('Створено для вас')}
            </p>
            {station ? (
                <button
                    type="button"
                    onClick={() => void playStation(item.key)}
                    className="block w-full text-left transition active:scale-[0.98]"
                >
                    {art}
                </button>
            ) : (
                <Link
                    href={item.href}
                    className="block transition active:scale-[0.98]"
                >
                    {art}
                </Link>
            )}
        </div>
    );
}

/** «Продовжити слухати»: де людина зупинилася минулого разу на будь-якому пристрої. */
function ContinueListening() {
    const { resume, current } = usePlayer();
    const track = resume?.queue[resume.index];
    if (!track || current) return null;

    return (
        <section
            aria-label={tr('Продовжити слухати')}
            className="mx-[var(--am-gutter)] mb-6 flex max-w-xl items-center gap-3 rounded-2xl bg-[var(--am-fill)] p-2.5"
        >
            <Artwork
                src={track.cover_url}
                seed={track.key}
                className="size-14 shrink-0 rounded-xl"
            />
            <div className="min-w-0 flex-1">
                <p className="am-footnote text-[var(--am-label2)]">
                    {tr('Продовжити слухати')}
                </p>
                <p className="truncate text-[15px] font-semibold">
                    {track.title}
                </p>
                <p className="am-footnote truncate text-[var(--am-label2)]">
                    {track.artist}
                </p>
            </div>
            <button
                type="button"
                onClick={playResume}
                aria-label={tr('Відтворити')}
                title={tr('Відтворити')}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--am-accent)] text-[#fff]"
            >
                <Play className="ml-0.5 size-5 fill-current" />
            </button>
            <button
                type="button"
                onClick={forgetResume}
                aria-label={tr('Прибрати')}
                title={tr('Прибрати')}
                className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--am-label2)] hover:bg-[var(--am-fill2)]"
            >
                <X className="size-5" />
            </button>
        </section>
    );
}

/** «Доброго ранку, Тоні» — за місцевим часом людини. */
function greeting(name: string): string {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return tr('Доброго ранку, {name}', { name });
    if (hour >= 12 && hour < 18) return tr('Добрий день, {name}', { name });
    if (hour >= 18 && hour < 23) return tr('Добрий вечір, {name}', { name });

    return tr('Доброї ночі, {name}', { name });
}

export default function MusicHome({ home }: { home: Home }) {
    const podcastsOn = usePlugin('podcasts');
    const { auth } = usePage().props;
    const recent = home.recently_played as TrackCard[];

    return (
        <>
            <Head title={tr('Музика')} />
            <BackToGameCon />
            {/* Привітання за часом доби замість сухого «Головна»; аватар із меню — у шапці розділу. */}
            <header className="px-[var(--am-gutter)] pt-3 pb-3 lg:pt-6">
                <h1 className="am-large-title">
                    {greeting(auth.user.first_name || auth.user.name)}
                </h1>
                <p className="am-subhead mt-1 text-[var(--am-label2)]">
                    {tr('Ваша музика, мікси й станції — усе в одному місці')}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                    {podcastsOn && (
                        <Link
                            href="/podcasts"
                            className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--am-fill)] px-4 text-sm font-medium text-[var(--am-accent)] transition hover:bg-[var(--am-fill2)]"
                        >
                            <Mic2 className="size-4" />
                            {tr('Подкасти')}
                        </Link>
                    )}
                </div>
            </header>

            <ContinueListening />

            <SectionHeader title={tr('Найкраще для вас')} />
            <Shelf className="[--am-tile:min(70vw,280px)]">
                {home.top_picks.map((item) => (
                    <TopPick key={item.key} item={item} />
                ))}
            </Shelf>

            {recent.length > 0 ? (
                <>
                    <SectionHeader title={tr('Нещодавно прослухане')} />
                    <Shelf>
                        {recent.map((track, i) => (
                            <Tile
                                key={track.key}
                                onClick={() => playQueue(recent, i)}
                                art={
                                    <div className="relative">
                                        <Artwork
                                            src={track.cover_url}
                                            seed={track.key}
                                        />
                                        <span className="absolute right-2 bottom-2 flex size-8 items-center justify-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur transition group-hover:opacity-100">
                                            <Play className="ml-0.5 size-4 fill-current" />
                                        </span>
                                    </div>
                                }
                                title={track.title}
                                subtitle={track.artist}
                            />
                        ))}
                    </Shelf>
                </>
            ) : (
                <div className="mx-[var(--am-gutter)] mt-6 rounded-2xl bg-[var(--am-bg2)] p-5">
                    <p className="am-headline">{tr('Почни слухати')}</p>
                    <p className="am-subhead mt-1 text-[var(--am-label2)]">
                        {tr(
                            'Тут з’являться нещодавно прослухані треки, а мікси й станції підлаштуються під ваш смак.',
                        )}
                    </p>
                    <Link
                        href="/music/new"
                        className="am-headline mt-3 inline-block text-[var(--am-accent)]"
                    >
                        {tr('Відкрити «Нове»')}
                    </Link>
                </div>
            )}

            {home.made_for_you.length > 0 && (
                <>
                    <SectionHeader
                        title={tr('Створено для вас')}
                        subtitle={tr('Оновлюється щопонеділка')}
                    />
                    <Shelf>
                        {home.made_for_you.map((mix) => (
                            <MixTile key={mix.key} mix={mix} />
                        ))}
                    </Shelf>
                </>
            )}

            {(home.moods ?? []).length > 0 && (
                <>
                    <SectionHeader
                        title={tr('Під настрій')}
                        subtitle={tr(
                            'Збираються з голосів слухачів «Підходить для…»',
                        )}
                    />
                    <Shelf>
                        {home.moods!.map((mix) => (
                            <MixTile key={mix.key} mix={mix} />
                        ))}
                    </Shelf>
                </>
            )}

            {home.replay.tracks.length > 0 && (
                <>
                    <SectionHeader
                        title={tr('Replay {year}', { year: home.replay.year })}
                        href="/music/replay"
                        subtitle={tr('Ваші найчастіші пісні року')}
                    />
                    <SongColumns tracks={home.replay.tracks} />
                </>
            )}

            {home.friends.length > 0 && (
                <>
                    <SectionHeader title={tr('Друзі слухають')} />
                    <Shelf>
                        {home.friends.map(({ user, track, position }) => (
                            <Tile
                                key={user.id}
                                // «Слухати разом»: той самий трек із того місця, де зараз друг.
                                onClick={() =>
                                    void playFrom(
                                        [track],
                                        0,
                                        position ?? 0,
                                        true,
                                        {
                                            label: tr('Разом з {name}', {
                                                name:
                                                    user.first_name ||
                                                    user.name,
                                            }),
                                            href: `/${user.username}`,
                                        },
                                    )
                                }
                                art={
                                    <div className="relative">
                                        <Artwork
                                            src={track.cover_url}
                                            seed={track.key}
                                        />
                                        <span className="absolute -bottom-1.5 -left-1.5 rounded-full ring-2 ring-[var(--am-bg)]">
                                            <UserAvatar
                                                user={user}
                                                size="sm"
                                                showOnline={false}
                                            />
                                        </span>
                                    </div>
                                }
                                title={track.title}
                                subtitle={`${user.first_name || user.name} · ${track.artist}`}
                            />
                        ))}
                    </Shelf>
                </>
            )}

            {home.stations.length > 0 && (
                <>
                    <SectionHeader
                        title={tr('Станції для вас')}
                        href="/music/radio"
                    />
                    <Shelf>
                        {home.stations.map((station) => (
                            <StationTile key={station.key} station={station} />
                        ))}
                    </Shelf>
                </>
            )}
        </>
    );
}
