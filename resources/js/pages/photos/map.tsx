import { thumb } from '@/lib/thumb';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Lock, MapPinned } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState } from '@/components/gc/widget';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Place = {
    lat: number;
    lng: number;
    count: number;
    from: string | null;
    to: string | null;
    cover: string;
    photos: { id: number; url: string; taken_at: string | null }[];
};

/** Карта спогадів: фото за місцем і датою зйомки (EXIF). Бачить лише автор. */
export default function PhotosMap({ places }: { places: Place[] }) {
    const [active, setActive] = useState(0);
    // Проста рівнокутна проєкція в межах ваших місць — без сторонніх карт і трекерів.
    const box = useMemo(() => {
        const lats = places.map((p) => p.lat);
        const lngs = places.map((p) => p.lng);
        const pad = 0.5;

        return {
            minLat: Math.min(...lats) - pad,
            maxLat: Math.max(...lats) + pad,
            minLng: Math.min(...lngs) - pad,
            maxLng: Math.max(...lngs) + pad,
        };
    }, [places]);
    const place = places[active];

    return (
        <>
            <Head title={tr('Карта спогадів')} />
            <div className="mx-auto max-w-4xl space-y-3.5">
                <section className="gc-solid rounded-2xl p-4">
                    <Link
                        href="/photos"
                        className="inline-flex items-center gap-1.5 text-xs text-white/45 hover:text-white"
                    >
                        <ArrowLeft className="size-3.5" /> {tr('До фото')}
                    </Link>
                    <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-white">
                        <MapPinned className="size-6 text-primary" />
                        {tr('Карта спогадів')}
                    </h1>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-white/55">
                        <Lock className="size-3.5" />
                        {tr(
                            'Лише для вас: місце й дата беруться з фото, які ви завантажили.',
                        )}
                    </p>
                </section>
                {places.length === 0 ? (
                    <EmptyState
                        icon={MapPinned}
                        title={tr('Поки немає фото з місцем')}
                        text={tr(
                            'Завантажте фото з телефона, де увімкнено геомітки в камері, — і вони з’являться тут.',
                        )}
                        link={{ href: '/photos', label: tr('До фото') }}
                    />
                ) : (
                    <>
                        <svg
                            viewBox="0 0 100 60"
                            className="gc-solid w-full rounded-2xl"
                            role="img"
                            aria-label={tr('Місця ваших фото')}
                        >
                            {places.map((p, i) => {
                                const x =
                                    5 +
                                    ((p.lng - box.minLng) /
                                        (box.maxLng - box.minLng || 1)) *
                                        90;
                                const y =
                                    5 +
                                    ((box.maxLat - p.lat) /
                                        (box.maxLat - box.minLat || 1)) *
                                        50;

                                return (
                                    <circle
                                        key={`${p.lat},${p.lng}`}
                                        cx={x}
                                        cy={y}
                                        r={Math.min(
                                            4,
                                            1.2 + Math.log2(p.count),
                                        )}
                                        className={cn(
                                            'cursor-pointer transition',
                                            i === active
                                                ? 'fill-primary'
                                                : 'fill-white/40 hover:fill-white/70',
                                        )}
                                        onClick={() => setActive(i)}
                                    >
                                        <title>
                                            {tr('{n} фото', { n: p.count })}
                                        </title>
                                    </circle>
                                );
                            })}
                        </svg>
                        {place && (
                            <section className="gc-solid rounded-2xl p-4">
                                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                                    <h2 className="font-semibold text-white">
                                        {place.from && place.to
                                            ? place.from === place.to
                                                ? formatDate(place.from)
                                                : `${formatDate(place.from)} — ${formatDate(place.to)}`
                                            : tr('Без дати')}
                                    </h2>
                                    <a
                                        href={`https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=12/${place.lat}/${place.lng}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-sm text-primary hover:underline"
                                    >
                                        {tr('Відкрити на карті')}
                                    </a>
                                </div>
                                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                                    {place.photos.map((ph) => (
                                        <Link
                                            key={ph.id}
                                            href={`/photos?photo=${ph.id}`}
                                            aria-label={tr('Відкрити фото')}
                                        >
                                            <img
                                                src={ph.url}
                                                alt=""
                                                className="aspect-square w-full rounded-xl object-cover"
                                            />
                                        </Link>
                                    ))}
                                </div>
                            </section>
                        )}
                        <ul className="grid gap-2 sm:grid-cols-2">
                            {places.map((p, i) => (
                                <li key={`${p.lat},${p.lng}`}>
                                    <button
                                        type="button"
                                        onClick={() => setActive(i)}
                                        className={cn(
                                            'gc-solid flex w-full items-center gap-3 rounded-2xl p-2 text-left',
                                            i === active &&
                                                'ring-2 ring-primary',
                                        )}
                                    >
                                        <img
                                            src={thumb(p.cover, 640)}
                                            alt=""
                                            className="size-14 rounded-xl object-cover"
                                        />
                                        <span className="text-sm text-white/80">
                                            {tr('{n} фото', { n: p.count })}
                                            {p.to
                                                ? ` · ${formatDate(p.to)}`
                                                : ''}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>
        </>
    );
}
