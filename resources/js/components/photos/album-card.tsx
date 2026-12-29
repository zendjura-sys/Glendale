import { thumb } from '@/lib/thumb';
import { Link } from '@inertiajs/react';
import { Images } from 'lucide-react';
import { plural } from '@/lib/format';
import type { PhotoAlbumCard } from '@/types';
import { privacyMeta } from './album-dialog';

export function AlbumCard({ album }: { album: PhotoAlbumCard }) {
    const Privacy = privacyMeta[album.privacy].icon;

    return (
        <Link
            href={`/albums/${album.id}`}
            data-on-dark
            className="group gc-solid-2 relative block aspect-[4/3] overflow-hidden rounded-2xl transition duration-300 hover:-translate-y-0.5 hover:ring-gc-lilac-500/40"
        >
            {album.cover_url ? (
                <img
                    src={thumb(album.cover_url, 640)}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-105"
                />
            ) : (
                <span className="absolute inset-0 flex items-center justify-center">
                    <Images className="size-10 text-white/25" />
                </span>
            )}
            <span className="scrim scrim-dark absolute inset-0" />
            {album.privacy !== 'public' && (
                <span className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full bg-black/40 backdrop-blur">
                    <Privacy className="size-3.5 text-white/80" />
                </span>
            )}
            <span className="absolute inset-x-0 bottom-0 p-4">
                <span className="block truncate font-display text-[15px] font-semibold text-white">
                    {album.title}
                </span>
                <span className="mt-0.5 block text-xs text-white/55">
                    {album.photos_count}{' '}
                    {plural(album.photos_count, [
                        'фотографія',
                        'фотографії',
                        'фотографій',
                    ])}
                </span>
            </span>
        </Link>
    );
}
