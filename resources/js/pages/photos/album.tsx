import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { Head, InfiniteScroll, Link, router } from '@inertiajs/react';
import { GridSkeleton } from '@/components/gc/skeletons';
import {
    ArrowLeft,
    ImagePlus,
    MessageCircleOff,
    PenLine,
    Play,
    Trash2,
    UploadCloud,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/gc/widget';
import { AlbumDialog, privacyMeta } from '@/components/photos/album-dialog';
import { PhotoTile, photoGridClass } from '@/components/photos/photo-grid';
import { PhotoSignatureButton } from '@/components/photos/photo-signature';
import type { SignatureSettings } from '@/components/photos/photo-signature';
import { usePlugin } from '@/lib/plugins';
import { Slideshow } from '@/components/photos/slideshow';
import { PhotoViewer } from '@/components/photos/photo-viewer';
import { formatDate, plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
    AlbumPrivacy,
    PhotoAlbumDetails,
    PhotoThumb,
    ScrollData,
} from '@/types';
import { tr } from '@/lib/i18n';
import { useRestored } from '@/lib/undo';
import { withUploads } from '@/lib/upload';

type Props = {
    album: PhotoAlbumDetails;
    photos: ScrollData<PhotoThumb>;
    openPhoto: number | null;
    can: { manage: boolean; upload: boolean };
    contributors: { username: string; name: string }[];
    privacyOptions: AlbumPrivacy[];
    limits: { upload: number };
    signature?: SignatureSettings | null;
};

function setPhotoParam(id: number | null) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('photo', String(id));
    else url.searchParams.delete('photo');
    window.history.replaceState(window.history.state, '', url);
}

export default function PhotoAlbum({
    album,
    photos,
    openPhoto,
    can,
    contributors,
    privacyOptions,
    limits,
    signature,
}: Props) {
    const [editing, setEditing] = useState(false);
    const [openId, setOpenId] = useState<number | null>(openPhoto);
    const [hidden, setHidden] = useState<number[]>([]);
    useRestored('photo', (id) =>
        setHidden((list) => list.filter((n) => n !== id)),
    );
    const slideshowOn = usePlugin('photo_slideshow');
    const [showing, setShowing] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [progress, setProgress] = useState<number | null>(null);
    const [friendName, setFriendName] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const Privacy = privacyMeta[album.privacy].icon;

    useEffect(() => setPhotoParam(openId), [openId]);

    const upload = async (list: FileList | File[]) => {
        const files = Array.from(list).filter((file) =>
            file.type.startsWith('image/'),
        );
        if (files.length === 0) return;
        if (files.length > limits.upload) {
            toast.error(
                tr('За раз можна завантажити до {upload} фото.', {
                    upload: limits.upload,
                }),
            );

            return;
        }

        setProgress(0);
        let ready: Awaited<ReturnType<typeof withUploads>>;
        try {
            ready = await withUploads({ photos: files }, setProgress);
        } catch (error) {
            setProgress(null);
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося завантажити фото.'),
            );

            return;
        }
        router.post(
            `/albums/${album.id}/photos`,
            ready as Record<string, File[]>,
            {
                forceFormData: true,
                preserveScroll: true,
                onProgress: (event) => setProgress(event?.percentage ?? null),
                onError: (errors) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            tr('Не вдалося завантажити фото.'),
                    ),
                onFinish: () => setProgress(null),
            },
        );
    };

    const destroy = () => {
        if (
            !window.confirm(
                tr('Видалити альбом «{title}» разом з усіма фото?', {
                    title: album.title,
                }),
            )
        )
            return;
        router.delete(`/albums/${album.id}`);
    };

    const preview = photos.data.find((photo) => photo.id === openId);

    return (
        <>
            <Head title={album.title} />
            <div
                className="space-y-3.5"
                onDragOver={(event) => {
                    if (!can.upload) return;
                    event.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={(event) => {
                    if (event.currentTarget === event.target)
                        setDragging(false);
                }}
                onDrop={(event) => {
                    if (!can.upload) return;
                    event.preventDefault();
                    setDragging(false);
                    void upload(event.dataTransfer.files);
                }}
            >
                <section className="gc-solid relative overflow-hidden rounded-2xl">
                    {album.cover_url && (
                        <img
                            loading="lazy"
                            decoding="async"
                            src={thumb(album.cover_url, 640)}
                            alt=""
                            className="absolute inset-0 size-full scale-110 object-cover opacity-25 blur-2xl"
                        />
                    )}
                    <div className="pointer-events-none absolute -top-28 -right-10 size-80 rounded-full bg-gc-purple/20 blur-3xl" />
                    <div className="relative flex flex-wrap items-end gap-4 p-5 sm:p-6">
                        <div className="min-w-0 flex-1">
                            <Link
                                href={album.owner.photos_href}
                                className="inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-white"
                            >
                                <ArrowLeft className="size-3.5" />
                                {tr('Фотографії')} {album.owner.name}
                            </Link>
                            <h1 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl sm:text-3xl">
                                {album.title}
                            </h1>
                            {album.description && (
                                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed whitespace-pre-line text-white/60">
                                    {formatText(album.description)}
                                </p>
                            )}
                            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-white/55">
                                <span className="gc-solid-2 rounded-chip px-3 py-1">
                                    {album.photos_count}{' '}
                                    {plural(album.photos_count, [
                                        'фотографія',
                                        'фотографії',
                                        'фотографій',
                                    ])}
                                </span>
                                <span className="gc-solid-2 inline-flex items-center gap-1.5 rounded-chip px-3 py-1">
                                    <Privacy className="size-3.5" />
                                    {privacyMeta[album.privacy].text}
                                </span>
                                {!album.comments_enabled && (
                                    <span className="gc-solid-2 inline-flex items-center gap-1.5 rounded-chip px-3 py-1">
                                        <MessageCircleOff className="size-3.5" />
                                        {tr('Коментарі вимкнено')}
                                    </span>
                                )}
                                <span className="px-1">
                                    {tr('Оновлено')}{' '}
                                    {formatDate(album.updated_at, false)}
                                </span>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {slideshowOn && photos.data.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setShowing(true)}
                                    className="gc-solid-2 inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
                                >
                                    <Play className="size-4" />
                                    {tr('Показ')}
                                </button>
                            )}
                            {can.manage && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setEditing(true)}
                                        className="gc-solid-2 inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
                                    >
                                        <PenLine className="size-4" />
                                        <span className="sr-only sm:not-sr-only">
                                            {tr('Редагувати')}
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={destroy}
                                        className="gc-solid-2 inline-flex size-11 items-center justify-center rounded-xl text-white/60 transition hover:bg-red-500/15 hover:text-red-400"
                                        aria-label={tr('Видалити альбом')}
                                    >
                                        <Trash2 className="size-4" />
                                    </button>
                                </>
                            )}
                            {can.upload && signature && (
                                <PhotoSignatureButton
                                    value={signature}
                                    sample={
                                        album.cover_url &&
                                        thumb(album.cover_url, 640)
                                    }
                                />
                            )}
                            {can.upload && (
                                <button
                                    type="button"
                                    onClick={() => input.current?.click()}
                                    disabled={progress !== null}
                                    className="btn-glow inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold disabled:opacity-60"
                                >
                                    <ImagePlus className="size-4" />{' '}
                                    {tr('Додати фото')}
                                </button>
                            )}
                        </div>
                    </div>
                    {progress !== null && (
                        <div className="relative h-1 bg-white/5">
                            <div
                                className="h-full bg-sky-500 transition-[width]"
                                style={{ width: `${progress}%` }}
                            />
                        </div>
                    )}
                </section>

                <input
                    ref={input}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(event) => {
                        if (event.target.files) void upload(event.target.files);
                        event.target.value = '';
                    }}
                />

                {album.owner.type === 'user' &&
                    (can.manage || contributors.length > 0) && (
                        <section className="gc-solid rounded-2xl p-4">
                            <h2 className="text-sm font-semibold text-white">
                                {tr('Спільний альбом')}
                            </h2>
                            <div className="mt-2 flex flex-wrap gap-2">
                                {contributors.map((person) => (
                                    <span
                                        key={person.username}
                                        className="gc-solid-2 inline-flex items-center gap-2 rounded-chip px-3 py-1 text-sm text-white"
                                    >
                                        <Link href={`/${person.username}`}>
                                            {person.name}
                                        </Link>
                                        {can.manage && (
                                            <button
                                                type="button"
                                                className="text-white/40 hover:text-white"
                                                onClick={() =>
                                                    router.delete(
                                                        `/albums/${album.id}/contributors/${person.username}`,
                                                        {
                                                            preserveScroll: true,
                                                        },
                                                    )
                                                }
                                                aria-label={tr('Прибрати')}
                                            >
                                                ×
                                            </button>
                                        )}
                                    </span>
                                ))}
                            </div>
                            {can.manage && (
                                <form
                                    className="mt-3 flex gap-2"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        if (!friendName.trim()) return;
                                        router.post(
                                            `/albums/${album.id}/contributors`,
                                            { username: friendName.trim() },
                                            {
                                                preserveScroll: true,
                                                onSuccess: () =>
                                                    setFriendName(''),
                                            },
                                        );
                                    }}
                                >
                                    <input
                                        value={friendName}
                                        onChange={(event) =>
                                            setFriendName(event.target.value)
                                        }
                                        placeholder={tr(
                                            'Ім’я користувача друга',
                                        )}
                                        className="input-glass h-10 flex-1 rounded-xl px-3 text-sm text-white placeholder:text-white/30 focus:outline-none"
                                    />
                                    <button
                                        type="submit"
                                        className="h-10 rounded-xl bg-white px-3 text-sm font-medium text-black"
                                    >
                                        {tr('Додати')}
                                    </button>
                                </form>
                            )}
                        </section>
                    )}

                {photos.data.length === 0 ? (
                    can.upload ? (
                        <button
                            type="button"
                            onClick={() => input.current?.click()}
                            className={cn(
                                'gc-solid flex w-full flex-col items-center rounded-2xl border-2 px-6 py-16 text-center transition',
                                dragging
                                    ? 'bg-gc-indigo/10'
                                    : 'hover:border-white/25',
                            )}
                        >
                            <UploadCloud className="size-12 text-sky-400" />
                            <span className="mt-4 font-display text-lg font-semibold text-white">
                                {tr('Перетягніть фото сюди')}
                            </span>
                            <span className="mt-1 text-sm text-white/50">
                                {tr('або натисніть, щоб обрати — до')}{' '}
                                {limits.upload} {tr('файлів за раз')}
                            </span>
                        </button>
                    ) : (
                        <EmptyState
                            icon={ImagePlus}
                            title={tr('Альбом поки порожній')}
                        />
                    )
                ) : (
                    <section className="gc-solid rounded-2xl p-3 sm:p-4">
                        <InfiniteScroll
                            data="photos"
                            loading={<GridSkeleton shape="square" count={4} />}
                            preserveUrl
                            className={photoGridClass}
                        >
                            {photos.data
                                .filter((photo) => !hidden.includes(photo.id))
                                .map((photo) => (
                                    <PhotoTile
                                        key={photo.id}
                                        photo={photo}
                                        onOpen={(item) => setOpenId(item.id)}
                                    />
                                ))}
                        </InfiniteScroll>
                    </section>
                )}
            </div>

            {dragging && can.upload && (
                <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#05061a]/70 backdrop-blur-sm">
                    <div className="flex flex-col items-center rounded-2xl border-2 bg-gc-indigo/10 px-16 py-12 text-center">
                        <UploadCloud className="size-14 animate-bounce text-sky-400" />
                        <p className="mt-4 font-display text-xl font-semibold text-white">
                            {tr('Відпустіть, щоб завантажити в «')}
                            {album.title}»
                        </p>
                    </div>
                </div>
            )}

            {can.manage && (
                <AlbumDialog
                    open={editing}
                    onOpenChange={setEditing}
                    album={album}
                    community={album.owner.community?.slug}
                    privacyOptions={privacyOptions}
                />
            )}

            {showing && (
                <Slideshow
                    albumId={album.id}
                    onClose={() => setShowing(false)}
                />
            )}

            <PhotoViewer
                photoId={openId}
                previewUrl={preview?.url}
                onClose={() => setOpenId(null)}
                onNavigate={setOpenId}
                onDeleted={(id) => {
                    setHidden((list) => [...list, id]);
                    router.reload({ only: ['album'] });
                }}
                onCover={() => router.reload({ only: ['album'] })}
            />
        </>
    );
}
