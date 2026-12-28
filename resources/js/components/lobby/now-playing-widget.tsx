import { thumb } from '@/lib/thumb';
import { Play, Music, Pause, SkipBack, SkipForward } from 'lucide-react';
import { next, prev, toggle, usePlayer } from '@/lib/player';
import { tr } from '@/lib/i18n';

/** Живий віджет «Зараз грає»: обкладинка, перемотка й керування, не заходячи в «Музику». */
export function NowPlayingWidget() {
    const player = usePlayer();
    const track = player.current;
    if (!track) return null;
    const pct =
        player.duration > 0
            ? Math.min(100, (player.position / player.duration) * 100)
            : 0;

    return (
        <section className="gc-player-widget" aria-label={tr('Зараз грає')}>
            {track.cover_url ? (
                <img
                    src={thumb(track.cover_url, 640)}
                    alt=""
                    className="size-16 shrink-0 rounded-md object-cover"
                />
            ) : (
                <span className="flex size-16 shrink-0 items-center justify-center rounded-md bg-[var(--gc-l3)]">
                    <Music className="size-6 text-[var(--gc-text-2)]" />
                </span>
            )}
            <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">
                    {track.title}
                </p>
                <p className="truncate text-sm text-[var(--gc-text-2)]">
                    {track.artist}
                </p>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--gc-l3)]">
                    <div
                        className="h-full rounded-full bg-[var(--gc-accent)]"
                        style={{ width: `${pct}%` }}
                    />
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
                <button
                    type="button"
                    onClick={prev}
                    aria-label={tr('Попередній трек')}
                    className="gc-widget-tool"
                >
                    <SkipBack className="size-4" />
                </button>
                <button
                    type="button"
                    onClick={toggle}
                    aria-label={player.playing ? tr('Пауза') : tr('Грати')}
                    className="gc-player-widget__play"
                >
                    {player.playing ? (
                        <Pause className="size-5" />
                    ) : (
                        <Play className="size-5" />
                    )}
                </button>
                <button
                    type="button"
                    onClick={next}
                    aria-label={tr('Наступний трек')}
                    className="gc-widget-tool"
                >
                    <SkipForward className="size-4" />
                </button>
            </div>
        </section>
    );
}
