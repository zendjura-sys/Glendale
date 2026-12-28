import { BestHours } from '@/components/gc/best-hours';
import { zoned } from '@/lib/event-time';
import { toast } from 'sonner';
import { router, useForm, usePage } from '@inertiajs/react';
import {
    BarChart3,
    CalendarClock,
    Check,
    ChevronDown,
    Earth,
    FilePen,
    Files,
    ImagePlay,
    ImagePlus,
    PlusCircle,
    Clapperboard,
    Gamepad2,
    Server,
    EyeOff,
    Lock,
    Megaphone,
    Music2,
    Laugh,
    Smile,
    UsersRound,
    X,
    SlidersHorizontal,
    Send,
    Swords,
    Briefcase,
    PenLine,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MusicCard } from '@/components/music/music-card';
import { MusicPicker } from '@/components/music/music-picker';
import { musicPayload } from '@/components/music/share-track-dialog';
import { api } from '@/lib/api';
import { fitTextarea } from '@/lib/textarea';
import { cn } from '@/lib/utils';
import type { PostItem, TrackCard, Visibility } from '@/types';
import { CommunityAvatar } from './community-avatar';
import { StickerPicker, stickerEmoji } from './stickers';
import { EmojiPanel } from './emoji-panel';
import { GifPicker } from './gif-picker';
import type { GifItem } from './gif-picker';
import { UserAvatar } from './user-avatar';
import { withUploads } from '@/lib/upload';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

/** Вікна правки знімків вантажимо, лише коли його відкрили. */
const ScreenshotEditor = lazy(() =>
    import('@/components/gc/screenshot-editor').then((module) => ({
        default: module.ScreenshotEditor,
    })),
);
const PhotoEditor = lazy(() =>
    import('./photo-editor').then((module) => ({
        default: module.PhotoEditor,
    })),
);

type FriendList = 'raid' | 'cinema' | 'work';

const visibilityOptions: {
    value: Visibility;
    /** Для «list» — який список друзів бачить запис. */
    audience: FriendList | null;
    label: string;
    icon: typeof Earth;
}[] = [
    { value: 'public', audience: null, label: tr('Усім'), icon: Earth },
    { value: 'friends', audience: null, label: tr('Друзям'), icon: UsersRound },
    { value: 'private', audience: null, label: tr('Тільки мені'), icon: Lock },
    {
        value: 'list',
        audience: 'raid',
        label: tr('Списку «Рейд»'),
        icon: Swords,
    },
    {
        value: 'list',
        audience: 'cinema',
        label: tr('Списку «Кіно»'),
        icon: Clapperboard,
    },
    {
        value: 'list',
        audience: 'work',
        label: tr('Списку «Робота»'),
        icon: Briefcase,
    },
];

type Props = {
    wall?: { username: string; first_name: string } | null;
    community?: {
        id: number;
        slug: string;
        name: string;
        avatar_url: string | null;
        type: 'group' | 'public';
        canPostAsCommunity: boolean;
        tags?: string[];
    } | null;
    className?: string;
};

export function PostComposer({
    wall = null,
    community = null,
    className,
}: Props) {
    const { auth, site, modules } = usePage().props;
    const scheduleOn = usePlugin('scheduled_posts');
    const memesOn = usePlugin('meme_maker');
    // Поступ великих файлів, що йдуть частинами (null — нічого не вантажиться).
    const [sending, setSending] = useState<number | null>(null);
    const [focused, setFocused] = useState(false);
    const [picking, setPicking] = useState(false);
    const [track, setTrack] = useState<TrackCard | null>(null);
    const [card, setCard] = useState<NonNullable<PostItem['card']> | null>(
        null,
    );
    const [cardQuery, setCardQuery] = useState('');
    const [cardHits, setCardHits] = useState<NonNullable<PostItem['card']>[]>(
        [],
    );
    const [pickingCard, setPickingCard] = useState(false);
    const [publishAt, setPublishAt] = useState('');
    const [scheduling, setScheduling] = useState(false);
    const [pickingSticker, setPickingSticker] = useState(false);
    const gifOn = usePlugin('gif_search');
    const coversOn = usePlugin('stream_covers');
    const [covering, setCovering] = useState(false);
    const photoEditorOn = usePlugin('photo_editor');
    const markupOn = usePlugin('screenshot_editor');
    const [marking, setMarking] = useState<number | null>(null);
    const openPollsOn = usePlugin('open_polls');
    const pollImagesOn = usePlugin('poll_images');
    const authorSubsOn = usePlugin('author_subscriptions');
    const [editing, setEditing] = useState<number | null>(null);
    const [gif, setGif] = useState<GifItem | null>(null);
    const [pickingGif, setPickingGif] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);
    const textRef = useRef<HTMLTextAreaElement>(null);
    const [emojiOpen, setEmojiOpen] = useState(false);
    const [attachOpen, setAttachOpen] = useState(false);
    // Яку картку шукаємо: «Кіно», «Гра / Конфіг» чи «Сервер GTA».
    const [cardKind, setCardKind] = useState<'movie' | 'game' | 'server'>(
        'game',
    );
    const insertEmoji = (emoji: string) => {
        const el = textRef.current;
        const body = form.data.body;
        const start = el?.selectionStart ?? body.length;
        const end = el?.selectionEnd ?? body.length;
        form.setData('body', body.slice(0, start) + emoji + body.slice(end));
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(start + emoji.length, start + emoji.length);
        });
    };
    const storageKey = `gc-composer:${community?.slug ?? wall?.username ?? 'feed'}`;
    const restored = useRef(false);
    const form = useForm<{
        body: string;
        visibility: Visibility;
        audience: FriendList | null;
        wall: string | null;
        community: string | null;
        as_community: boolean;
        images: File[];
        carousel_poster: File | null;
        poll: {
            question: string;
            options: string[];
            images?: Record<number, File | null>;
            anonymous?: boolean;
        } | null;
        spoiler: boolean;
        subscribers_only: boolean;
        sticker: string | null;
        tag: string;
    }>({
        tag: '',
        body: '',
        spoiler: false,
        subscribers_only: false,
        sticker: null,
        visibility: 'public',
        audience: null,
        wall: wall?.username ?? null,
        community: community?.slug ?? null,
        as_community:
            community?.type === 'public' ||
            (community?.canPostAsCommunity ?? false),
        images: [],
        carousel_poster: null,
        poll: null,
    });
    const asCommunity = !!community && form.data.as_community;

    const previews = useMemo(
        () => form.data.images.map((file) => URL.createObjectURL(file)),
        [form.data.images],
    );
    useEffect(
        () => () => previews.forEach((url) => URL.revokeObjectURL(url)),
        [previews],
    );
    // Кнопка «+» живого дока: /feed#compose або подія gc:compose — фокус на полі допису.
    useEffect(() => {
        if (wall || community) return;
        const go = () => {
            setFocused(true);
            requestAnimationFrame(() => {
                textRef.current?.scrollIntoView({ block: 'center' });
                textRef.current?.focus();
            });
        };
        if (window.location.hash === '#compose') go();
        window.addEventListener('gc:compose', go);
        return () => window.removeEventListener('gc:compose', go);
    }, [wall, community]);
    useEffect(() => {
        if (restored.current) return;
        restored.current = true;
        const saved = window.localStorage.getItem(storageKey);
        if (saved) {
            form.setData('body', saved);
            setFocused(true);
        }
    }, [form, storageKey]);
    useEffect(() => {
        const timer = window.setTimeout(() => {
            if (form.data.body.trim()) {
                window.localStorage.setItem(storageKey, form.data.body);
            } else {
                window.localStorage.removeItem(storageKey);
            }
        }, 300);

        return () => window.clearTimeout(timer);
    }, [form.data.body, storageKey]);

    const expanded =
        focused ||
        form.data.body.length > 0 ||
        form.data.images.length > 0 ||
        track !== null ||
        card !== null ||
        form.data.poll !== null ||
        form.data.sticker !== null;
    const pollReady =
        form.data.poll !== null &&
        form.data.poll.question.trim().length > 0 &&
        form.data.poll.options.filter((option) => option.trim()).length >= 2;
    const canSubmit =
        (form.data.body.trim().length > 0 ||
            form.data.images.length > 0 ||
            track !== null ||
            card !== null ||
            gif !== null ||
            pollReady ||
            form.data.sticker !== null) &&
        !form.processing &&
        sending === null;

    const addFiles = (files: FileList | null) => {
        if (!files) return;
        // Фото й відео разом — до ліміту сайту (альбом-карусель у стрічці).
        const images = Array.from(files).filter(
            (file) =>
                file.type.startsWith('image/') ||
                file.type.startsWith('video/'),
        );
        form.setData(
            'images',
            [...form.data.images, ...images].slice(0, site.max_attachments),
        );
    };

    const submit = async (asDraft = false) => {
        if (!canSubmit) return;

        // Великі фото й відео — частинами: обрив інтернету не починає все спочатку.
        let media: Record<string, unknown>;
        setSending(0);
        try {
            media = await withUploads({ images: form.data.images }, setSending);
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося завантажити.'),
            );

            return;
        } finally {
            setSending(null);
        }

        form.transform((data) => {
            // Порожні варіанти відкидаємо разом із їхніми картинками — номери мають збігатися.
            const filled = (data.poll?.options ?? [])
                .map((option, index) => ({
                    label: option.trim(),
                    image: data.poll?.images?.[index] ?? null,
                }))
                .filter((option) => option.label);
            const options = filled.map((option) => option.label);
            const pictures = Object.fromEntries(
                filled.flatMap((option, index) =>
                    option.image ? [[index, option.image]] : [],
                ),
            );

            return {
                ...data,
                ...(media as { images: File[] }),
                draft: asDraft ? 1 : 0,
                ...(!asDraft && publishAt
                    ? { publish_at: zoned(publishAt) }
                    : {}),
                poll:
                    data.poll &&
                    data.poll.question.trim() &&
                    options.length >= 2
                        ? {
                              question: data.poll.question.trim(),
                              options,
                              ...(Object.keys(pictures).length > 0
                                  ? { images: pictures }
                                  : {}),
                              anonymous: data.poll.anonymous === false ? 0 : 1,
                          }
                        : undefined,
                ...(track ? { music: musicPayload(track) } : {}),
                ...(card ? { card: { kind: card.kind, id: card.id } } : {}),
                ...(gif ? { gif: { url: gif.url, title: gif.title } } : {}),
                ...(data.sticker ? { sticker: data.sticker } : {}),
            };
        });
        form.post('/posts', {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                form.reset(
                    'body',
                    'images',
                    'carousel_poster',
                    'poll',
                    'spoiler',
                    'subscribers_only',
                    'sticker',
                    'tag',
                );
                setPickingSticker(false);
                setTrack(null);
                setCard(null);
                setGif(null);
                setPickingGif(false);
                setPickingCard(false);
                setFocused(false);
                setPublishAt('');
                setScheduling(false);
                window.localStorage.removeItem(storageKey);
            },
        });
    };

    // Стрічка вкладень під полем: фото, GIF, стікер, музика, кіно, гра/конфіг, сервер, опитування.
    const openCard = (kind: 'movie' | 'game' | 'server') => {
        setCardKind(kind);
        setCardQuery('');
        setCardHits([]);
        setCard(null);
        setPickingCard(true);
    };
    // ШІ-обкладинка: заголовок — перший рядок допису, гра — з картки гри, якщо додана.
    const makeCover = () => {
        const title = form.data.body.split('\n')[0]?.trim().slice(0, 120) ?? '';
        if (title === '') {
            window.alert(
                tr(
                    'Напишіть заголовок у першому рядку — він буде на обкладинці.',
                ),
            );
            return;
        }
        setCovering(true);
        api<{ url: string }>('POST', '/covers', {
            target: 'post',
            title,
            game: card?.kind === 'game' ? card.title : undefined,
        })
            .then(async (r) => {
                const blob = await (await fetch(r.url)).blob();
                form.setData(
                    'images',
                    [
                        new File([blob], 'cover.png', { type: 'image/png' }),
                        ...form.data.images,
                    ].slice(0, site.max_attachments),
                );
            })
            .catch(() =>
                window.alert(
                    tr('Не вдалося намалювати обкладинку. Спробуйте ще раз.'),
                ),
            )
            .finally(() => setCovering(false));
    };
    const attachments: {
        key: string;
        label: string;
        icon: typeof Earth;
        tone: string;
        active?: boolean;
        onSelect: () => void;
    }[] = [
        {
            key: 'photo',
            label: tr('Фото'),
            icon: ImagePlus,
            tone: 'text-sky-400',
            active: form.data.images.length > 0,
            onSelect: () => fileRef.current?.click(),
        },
        ...(coversOn
            ? [
                  {
                      key: 'cover',
                      label: covering ? tr('Малюємо…') : tr('ШІ-обкладинка'),
                      icon: ImagePlus,
                      tone: 'text-violet-400',
                      onSelect: () => {
                          if (!covering) makeCover();
                      },
                  },
              ]
            : []),
        ...(gifOn
            ? [
                  {
                      key: 'gif',
                      label: 'GIF',
                      icon: ImagePlay,
                      tone: 'text-emerald-400',
                      active: gif !== null,
                      onSelect: () => setPickingGif(true),
                  },
              ]
            : []),
        {
            key: 'sticker',
            label: tr('Стікер'),
            icon: Smile,
            tone: 'text-amber-400',
            active: Boolean(form.data.sticker),
            onSelect: () => setPickingSticker(true),
        },
        ...(modules.includes('music')
            ? [
                  {
                      key: 'music',
                      label: tr('Музика'),
                      icon: Music2,
                      tone: 'text-cyan-400',
                      active: track !== null,
                      onSelect: () => setPicking(true),
                  },
              ]
            : []),
        ...(modules.includes('cinema')
            ? [
                  {
                      key: 'movie',
                      label: tr('Кіно'),
                      icon: Clapperboard,
                      tone: 'text-sky-400',
                      active: card?.kind === 'movie',
                      onSelect: () => openCard('movie'),
                  },
              ]
            : []),
        ...(modules.includes('games')
            ? [
                  {
                      key: 'game',
                      label: tr('Гра / Конфіг'),
                      icon: Gamepad2,
                      tone: 'text-emerald-400',
                      active:
                          card?.kind === 'game' || card?.kind === 'game_event',
                      onSelect: () => openCard('game'),
                  },
              ]
            : []),
        ...(modules.includes('servers')
            ? [
                  {
                      key: 'server',
                      label: tr('Сервер GTA'),
                      icon: Server,
                      tone: 'text-amber-400',
                      active:
                          card?.kind === 'server' ||
                          card?.kind === 'server_event',
                      onSelect: () => openCard('server'),
                  },
              ]
            : []),
        {
            key: 'poll',
            label: tr('Опитування'),
            icon: BarChart3,
            tone: 'text-cyan-400',
            active: form.data.poll !== null,
            onSelect: () =>
                form.setData(
                    'poll',
                    form.data.poll ? null : { question: '', options: ['', ''] },
                ),
        },
        ...(memesOn && !community
            ? [
                  {
                      key: 'meme',
                      label: tr('Мем'),
                      icon: Laugh,
                      tone: 'text-amber-400',
                      onSelect: () => router.visit('/memes/new'),
                  },
              ]
            : []),
    ];

    const currentVisibility =
        visibilityOptions.find(
            (option) =>
                option.value === form.data.visibility &&
                option.audience === form.data.audience,
        ) ?? visibilityOptions[0];

    const placeholder = community
        ? asCommunity
            ? tr('Новина від імені «{name}»…', { name: community.name })
            : tr('Напишіть щось у спільноті…')
        : wall
          ? tr('Напишіть щось {first_name}…', { first_name: wall.first_name })
          : tr('Що нового, {first_name}?', {
                first_name: auth.user.first_name,
            });

    return (
        <section
            data-compact={expanded ? undefined : true}
            className={cn(
                'gc-composer gc-solid relative overflow-clip rounded-2xl p-4 transition sm:p-5',
                expanded && 'ring-primary/25',
                className,
            )}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
                event.preventDefault();
                addFiles(event.dataTransfer.files);
            }}
        >
            <div className="gc-composer-main relative flex items-start gap-3">
                {asCommunity && community ? (
                    <CommunityAvatar community={community} size="md" />
                ) : (
                    <UserAvatar user={auth.user} size="md" showOnline={false} />
                )}
                <div className="min-w-0 flex-1">
                    {/* Поле вводу: смайлик ліворуч (панель емодзі), плюс праворуч (стрічка вкладень). */}
                    <div className="gc-solid-2 flex items-start gap-0.5 rounded-2xl px-1">
                        <button
                            type="button"
                            onClick={() => {
                                setEmojiOpen((v) => !v);
                                setFocused(true);
                            }}
                            aria-expanded={emojiOpen}
                            title={tr('Емодзі')}
                            aria-label={tr('Емодзі')}
                            className={cn(
                                'mt-1 flex size-9 shrink-0 items-center justify-center rounded-xl transition hover:bg-[var(--gc-l3)]',
                                emojiOpen ? 'text-sky-400' : 'text-white/60',
                            )}
                        >
                            <Smile className="size-5" />
                        </button>
                        <textarea
                            ref={textRef}
                            value={form.data.body}
                            onChange={(event) => {
                                form.setData('body', event.target.value);
                                fitTextarea(event.target, 420);
                            }}
                            onFocus={() => setFocused(true)}
                            onKeyDown={(event) => {
                                if (
                                    event.key === 'Enter' &&
                                    (event.metaKey || event.ctrlKey)
                                )
                                    void submit();
                            }}
                            rows={expanded ? 3 : 1}
                            placeholder={placeholder}
                            className="[field-sizing:content] max-h-[420px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-relaxed text-white placeholder:text-white/40 focus:outline-none"
                        />
                        <button
                            type="button"
                            onClick={() => {
                                setAttachOpen((v) => !v);
                                setFocused(true);
                            }}
                            aria-expanded={attachOpen}
                            title={tr('Додати до запису')}
                            aria-label={tr('Додати до запису')}
                            className={cn(
                                'mt-1 flex size-9 shrink-0 items-center justify-center rounded-xl transition hover:bg-[var(--gc-l3)]',
                                attachOpen ? 'text-sky-400' : 'text-white/60',
                            )}
                        >
                            <PlusCircle
                                className={cn(
                                    'size-5 transition-transform',
                                    attachOpen && 'rotate-45',
                                )}
                            />
                        </button>
                    </div>
                    {emojiOpen && <EmojiPanel onPick={insertEmoji} />}
                    {attachOpen && (
                        <div className="mt-2 scrollbar-none flex gap-2 overflow-x-auto pb-1">
                            {attachments.map((item) => (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={item.onSelect}
                                    aria-pressed={item.active || undefined}
                                    className={cn(
                                        'flex h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-[13px] font-medium transition',
                                        item.active
                                            ? 'bg-[var(--gc-active)] text-sky-400'
                                            : 'gc-solid-2 text-white/85 hover:bg-[var(--gc-l3)]',
                                    )}
                                >
                                    <item.icon
                                        className={cn('size-4', item.tone)}
                                    />
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    )}
                    {(attachOpen || form.data.carousel_poster) && (
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-white/70">
                            {form.data.carousel_poster?.name ??
                                tr('Картинка для каруселі, 1320 × 600')}
                            <input
                                key={form.data.carousel_poster?.name ?? 'empty'}
                                type="file"
                                className="sr-only"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={(event) =>
                                    form.setData(
                                        'carousel_poster',
                                        event.target.files?.[0] ?? null,
                                    )
                                }
                            />
                        </label>
                    )}
                    {form.data.carousel_poster && (
                        <button
                            type="button"
                            className="px-2"
                            aria-label={tr('Прибрати постер')}
                            onClick={() =>
                                form.setData('carousel_poster', null)
                            }
                        >
                            ×
                        </button>
                    )}
                    {form.errors.carousel_poster && (
                        <p className="text-sm text-red-400">
                            {form.errors.carousel_poster}
                        </p>
                    )}
                    {form.errors.body && (
                        <p className="mt-1 text-xs text-red-400">
                            {form.errors.body}
                        </p>
                    )}
                    {Object.entries(form.errors)
                        .filter(([key]) => key.startsWith('images'))
                        .slice(0, 1)
                        .map(([key, message]) => (
                            <p key={key} className="mt-1 text-xs text-red-400">
                                {message}
                            </p>
                        ))}
                </div>
                {!expanded && (
                    <button
                        type="button"
                        onClick={() => setFocused(true)}
                        className="btn-glow mt-0.5 hidden h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold sm:inline-flex"
                    >
                        <Send className="size-4" />
                        <span className="sr-only sm:not-sr-only">
                            {tr('Опублікувати')}
                        </span>
                    </button>
                )}
            </div>

            {previews.length > 0 && (
                <div className="relative mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {previews.map((url, index) => (
                        <div
                            key={url}
                            className="group relative aspect-square animate-rise overflow-hidden rounded-xl bg-white/5"
                        >
                            {form.data.images[index]?.type.startsWith(
                                'video/',
                            ) ? (
                                <video
                                    src={url}
                                    muted
                                    playsInline
                                    preload="metadata"
                                    className="size-full object-cover"
                                />
                            ) : (
                                <img
                                    loading="lazy"
                                    decoding="async"
                                    src={url}
                                    alt=""
                                    className="size-full object-cover"
                                />
                            )}
                            {photoEditorOn &&
                                !form.data.images[index]?.type.startsWith(
                                    'video/',
                                ) && (
                                    <button
                                        type="button"
                                        onClick={() => setEditing(index)}
                                        className="absolute top-1.5 left-1.5 rounded-full bg-zinc-900 p-1 text-white opacity-0 transition group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                                        aria-label={tr('Редагувати фото')}
                                    >
                                        <SlidersHorizontal className="size-3.5" />
                                    </button>
                                )}
                            {markupOn &&
                                form.data.images[index]?.type.startsWith(
                                    'image/',
                                ) &&
                                form.data.images[index]?.type !==
                                    'image/gif' && (
                                    <button
                                        type="button"
                                        onClick={() => setMarking(index)}
                                        className="absolute bottom-1.5 left-1.5 rounded-full bg-zinc-900 p-1 text-white opacity-0 transition group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                                        aria-label={tr(
                                            'Розмити ніки, стрілки, текст',
                                        )}
                                    >
                                        <PenLine className="size-3.5" />
                                    </button>
                                )}
                            <button
                                type="button"
                                onClick={() =>
                                    form.setData(
                                        'images',
                                        form.data.images.filter(
                                            (_, i) => i !== index,
                                        ),
                                    )
                                }
                                className="absolute top-1.5 right-1.5 rounded-full bg-zinc-900 p-1 text-white opacity-0 transition group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                                aria-label={tr('Прибрати фото')}
                            >
                                <X className="size-3.5" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {track && (
                <div className="relative mt-3 flex items-center gap-2">
                    <MusicCard track={track} compact className="flex-1" />
                    <button
                        type="button"
                        onClick={() => setTrack(null)}
                        className="flex size-8 shrink-0 items-center justify-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
                        aria-label={tr('Прибрати трек')}
                    >
                        <X className="size-4" />
                    </button>
                </div>
            )}
            {Object.entries(form.errors)
                .filter(([key]) => key.startsWith('music'))
                .slice(0, 1)
                .map(([key, message]) => (
                    <p key={key} className="mt-1 text-xs text-red-400">
                        {message}
                    </p>
                ))}

            {card && (
                <div className="gc-solid-2 relative mt-3 flex items-center gap-3 rounded-2xl p-3">
                    <span className="min-w-0 flex-1">
                        <span className="block text-xs text-white/40">
                            {tr(card.hint)}
                        </span>
                        <span className="block truncate text-sm font-medium text-white">
                            {card.title}
                        </span>
                    </span>
                    <button
                        type="button"
                        onClick={() => setCard(null)}
                        aria-label={tr('Прибрати картку')}
                    >
                        <X className="size-4 text-white/50" />
                    </button>
                </div>
            )}
            {pickingCard && !card && (
                <div className="gc-solid-2 relative mt-3 space-y-2 rounded-2xl p-3">
                    <input
                        value={cardQuery}
                        onChange={(event) => {
                            const value = event.target.value;
                            setCardQuery(value);
                            if (value.trim().length < 2) {
                                setCardHits([]);
                                return;
                            }
                            window.setTimeout(() => {
                                void api<{
                                    cards: NonNullable<PostItem['card']>[];
                                }>(
                                    'GET',
                                    `/cards/search?q=${encodeURIComponent(value.trim())}&kind=${cardKind}`,
                                ).then((response) =>
                                    setCardHits(response.cards),
                                );
                            }, 200);
                        }}
                        autoFocus
                        placeholder={
                            cardKind === 'movie'
                                ? tr('Назва фільму чи серіалу')
                                : cardKind === 'server'
                                  ? tr('Назва сервера')
                                  : tr('Гра, конфіг або подія')
                        }
                        className="w-full bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
                    />
                    {cardHits.map((hit) => (
                        <button
                            key={`${hit.kind}-${hit.id}`}
                            type="button"
                            onClick={() => {
                                setCard(hit);
                                setPickingCard(false);
                            }}
                            className="block w-full rounded-xl px-2 py-1.5 text-left text-sm text-white hover:bg-[var(--gc-l3)]"
                        >
                            <span className="text-xs text-white/40">
                                {tr(hit.hint)}
                            </span>
                            <span className="block truncate">{hit.title}</span>
                        </button>
                    ))}
                </div>
            )}

            {form.data.poll && (
                <div className="gc-solid-2 relative mt-3 space-y-2 rounded-2xl p-3">
                    <input
                        value={form.data.poll.question}
                        onChange={(event) =>
                            form.setData('poll', {
                                ...form.data.poll!,
                                question: event.target.value,
                            })
                        }
                        placeholder={tr('Питання опитування')}
                        className="w-full bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
                    />
                    {form.data.poll.options.map((option, index) => (
                        <div key={index} className="flex items-center gap-2">
                            <input
                                value={option}
                                onChange={(event) => {
                                    const options = [
                                        ...form.data.poll!.options,
                                    ];
                                    options[index] = event.target.value;
                                    form.setData('poll', {
                                        ...form.data.poll!,
                                        options,
                                    });
                                }}
                                placeholder={tr('Варіант {n}', {
                                    n: index + 1,
                                })}
                                className="gc-solid w-full min-w-0 flex-1 rounded-xl px-3 py-2 text-sm text-white shadow-none! placeholder:text-white/35 focus:outline-none"
                            />
                            {pollImagesOn && (
                                <PollPicture
                                    file={
                                        form.data.poll!.images?.[index] ?? null
                                    }
                                    n={index + 1}
                                    onChange={(file) =>
                                        form.setData('poll', {
                                            ...form.data.poll!,
                                            images: {
                                                ...form.data.poll!.images,
                                                [index]: file,
                                            },
                                        })
                                    }
                                />
                            )}
                        </div>
                    ))}
                    {form.data.poll.options.length < 4 && (
                        <button
                            type="button"
                            onClick={() =>
                                form.setData('poll', {
                                    ...form.data.poll!,
                                    options: [...form.data.poll!.options, ''],
                                })
                            }
                            className="text-xs font-medium text-sky-400"
                        >
                            {tr('Ще варіант')}
                        </button>
                    )}
                    {openPollsOn && (
                        <label className="flex cursor-pointer items-center justify-between gap-3 pt-1 text-xs text-white/60">
                            <span>
                                {form.data.poll.anonymous === false
                                    ? tr('Відкрите: видно, хто як голосував')
                                    : tr('Анонімне: голоси ніхто не бачить')}
                            </span>
                            <input
                                type="checkbox"
                                role="switch"
                                checked={form.data.poll.anonymous !== false}
                                onChange={(event) =>
                                    form.setData('poll', {
                                        ...form.data.poll!,
                                        anonymous: event.target.checked,
                                    })
                                }
                                className="gc-switch gc-switch--compact"
                                aria-label={tr('Анонімне опитування')}
                            />
                        </label>
                    )}
                </div>
            )}

            {marking !== null && form.data.images[marking] && (
                <Suspense fallback={null}>
                    <ScreenshotEditor
                        file={form.data.images[marking]}
                        onClose={() => setMarking(null)}
                        onDone={(edited) => {
                            form.setData(
                                'images',
                                form.data.images.map((f, i) =>
                                    i === marking ? edited : f,
                                ),
                            );
                            setMarking(null);
                        }}
                    />
                </Suspense>
            )}
            {editing !== null && form.data.images[editing] && (
                <Suspense fallback={null}>
                    <PhotoEditor
                        file={form.data.images[editing]}
                        onClose={() => setEditing(null)}
                        onDone={(edited) => {
                            form.setData(
                                'images',
                                form.data.images.map((f, i) =>
                                    i === editing ? edited : f,
                                ),
                            );
                            setEditing(null);
                        }}
                    />
                </Suspense>
            )}
            {pickingGif && (
                <GifPicker
                    onPick={(picked) => {
                        setGif(picked);
                        setPickingGif(false);
                    }}
                    onClose={() => setPickingGif(false)}
                />
            )}
            {gif && (
                <div className="relative mt-3 w-fit max-w-full">
                    <img
                        src={gif.url}
                        alt={gif.title}
                        className="max-h-56 rounded-xl"
                    />
                    <button
                        type="button"
                        onClick={() => setGif(null)}
                        aria-label={tr('Прибрати GIF')}
                        className="absolute top-1.5 right-1.5 rounded-full bg-zinc-900 p-1 text-white"
                    >
                        <X className="size-3.5" />
                    </button>
                </div>
            )}

            {pickingSticker && (
                <div className="mt-3">
                    <StickerPicker
                        value={form.data.sticker}
                        onChange={(key) => form.setData('sticker', key)}
                    />
                </div>
            )}
            {form.data.sticker && (
                <div className="mt-3 text-5xl leading-none">
                    {stickerEmoji(form.data.sticker)}
                </div>
            )}

            {(sending !== null || form.progress) && (
                <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/5">
                    <div
                        className="h-full bg-sky-500 transition-all"
                        style={{
                            width: `${sending ?? form.progress?.percentage ?? 0}%`,
                        }}
                    />
                </div>
            )}

            {(form.data.spoiler ||
                scheduling ||
                form.data.subscribers_only) && (
                <div
                    className={cn(
                        'relative mt-3 flex flex-wrap items-center gap-1.5',
                        !expanded && 'sm:pl-14',
                    )}
                >
                    {form.data.spoiler && (
                        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.07] pr-1 pl-3 text-xs text-white/80">
                            <EyeOff className="size-3.5" />
                            {tr('Спойлер')}
                            <button
                                type="button"
                                onClick={() => form.setData('spoiler', false)}
                                aria-label={tr('Прибрати')}
                                className="flex size-6 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
                            >
                                <X className="size-3.5" />
                            </button>
                        </span>
                    )}
                    {form.data.subscribers_only && (
                        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--gc-active)] pr-1 pl-3 text-xs text-white/85">
                            <Lock className="size-3.5 text-sky-400" />
                            {tr('Лише для платних підписників')}
                            <button
                                type="button"
                                onClick={() =>
                                    form.setData('subscribers_only', false)
                                }
                                aria-label={tr('Прибрати')}
                                className="flex size-6 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
                            >
                                <X className="size-3.5" />
                            </button>
                        </span>
                    )}
                    {scheduling && (
                        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--gc-active)] pr-1 pl-3 text-xs text-white/85">
                            <CalendarClock className="size-3.5 text-sky-400" />
                            <input
                                type="datetime-local"
                                value={publishAt}
                                onChange={(event) =>
                                    setPublishAt(event.target.value)
                                }
                                aria-label={tr('Час публікації')}
                                className="w-[10.5rem] min-w-0 bg-transparent text-xs text-white/85 [color-scheme:dark] focus:outline-none"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    setScheduling(false);
                                    setPublishAt('');
                                }}
                                aria-label={tr('Без розкладу')}
                                className="flex size-6 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
                            >
                                <X className="size-3.5" />
                            </button>
                        </span>
                    )}
                    {scheduling && (
                        <BestHours
                            value={publishAt}
                            onPick={setPublishAt}
                            className="w-full"
                        />
                    )}
                </div>
            )}

            {community &&
                ((community.type === 'group' && community.canPostAsCommunity) ||
                    (community.tags?.length ?? 0) > 0) && (
                    <div
                        className={cn(
                            'relative mt-3 flex flex-wrap items-center gap-1.5',
                            !expanded && 'sm:pl-14',
                        )}
                    >
                        {community.type === 'group' &&
                            community.canPostAsCommunity && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        form.setData(
                                            'as_community',
                                            !form.data.as_community,
                                        )
                                    }
                                    className={cn(
                                        'inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-medium transition',
                                        form.data.as_community
                                            ? 'bg-[var(--gc-active)] text-white'
                                            : 'text-white/50 hover:bg-[var(--gc-l3)] hover:text-white',
                                    )}
                                >
                                    <Megaphone className="size-4 text-gc-violet-300" />
                                    {tr('Від імені спільноти')}
                                </button>
                            )}
                        {(community.tags?.length ?? 0) > 0 && (
                            <select
                                value={form.data.tag}
                                onChange={(event) =>
                                    form.setData('tag', event.target.value)
                                }
                                aria-label={tr('Мітка запису')}
                                className="gc-solid-2 h-9 max-w-36 rounded-xl px-2 text-xs text-white/70"
                            >
                                <option value="">{tr('Без мітки')}</option>
                                {(community.tags ?? []).map((tag) => (
                                    <option key={tag} value={tag}>
                                        #{tag}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>
                )}

            {/* Одна лінія: фото й «＋» (на телефоні вкладення в меню, ширше — значками), праворуч — кому видно і «Пост». */}
            <div
                className={cn(
                    'relative mt-3 flex flex-wrap items-center gap-1',
                    !expanded && 'sm:pl-14',
                )}
            >
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    multiple
                    hidden
                    onChange={(event) => addFiles(event.target.files)}
                />
                {/* Параметри запису: спойлер, лише підписникам, розклад, чернетки — компактно значками. */}
                <div className="flex items-center gap-0.5">
                    {(
                        [
                            {
                                key: 'spoiler',
                                label: tr('Спойлер'),
                                icon: EyeOff,
                                active: form.data.spoiler,
                                onSelect: () =>
                                    form.setData('spoiler', !form.data.spoiler),
                            },
                            ...(authorSubsOn && !wall && !community
                                ? [
                                      {
                                          key: 'subscribers',
                                          label: tr('Підписникам'),
                                          icon: Lock,
                                          active: form.data.subscribers_only,
                                          onSelect: () =>
                                              form.setData(
                                                  'subscribers_only',
                                                  !form.data.subscribers_only,
                                              ),
                                      },
                                  ]
                                : []),
                            ...(scheduleOn
                                ? [
                                      {
                                          key: 'schedule',
                                          label: tr('Розклад'),
                                          icon: CalendarClock,
                                          active: scheduling,
                                          onSelect: () => setScheduling(true),
                                      },
                                  ]
                                : []),
                            {
                                key: 'draft',
                                label: tr('Чернетка'),
                                icon: FilePen,
                                disabled: !canSubmit,
                                onSelect: () => void submit(true),
                            },
                            {
                                key: 'drafts',
                                label: tr('Мої чернетки'),
                                icon: Files,
                                onSelect: () => router.visit('/posts/drafts'),
                            },
                        ] as {
                            key: string;
                            label: string;
                            icon: typeof Earth;
                            active?: boolean;
                            disabled?: boolean;
                            onSelect: () => void;
                        }[]
                    ).map((opt) => (
                        <button
                            key={opt.key}
                            type="button"
                            title={opt.label}
                            aria-label={opt.label}
                            aria-pressed={opt.active || undefined}
                            disabled={opt.disabled}
                            onClick={opt.onSelect}
                            className={cn(
                                'inline-flex size-9 shrink-0 items-center justify-center rounded-xl transition hover:bg-[var(--gc-l3)] disabled:opacity-40',
                                opt.active
                                    ? 'bg-[var(--gc-active)] text-sky-400'
                                    : 'text-white/60',
                            )}
                        >
                            <opt.icon className="size-[18px]" />
                        </button>
                    ))}
                </div>

                <div className="ml-auto flex shrink-0 items-center gap-1">
                    {!wall && !community && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    title={tr('Кому видно')}
                                    className="inline-flex h-10 items-center gap-1 rounded-xl px-2.5 text-white/70 transition hover:bg-[var(--gc-l3)] hover:text-white"
                                >
                                    <currentVisibility.icon className="size-4" />
                                    <span className="hidden text-xs sm:inline">
                                        {currentVisibility.label}
                                    </span>
                                    <ChevronDown className="size-3.5 text-white/40" />
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                align="end"
                                sideOffset={8}
                                className="arctic-menu w-52 p-2"
                            >
                                {visibilityOptions.map((option) => (
                                    <DropdownMenuItem
                                        key={`${option.value}:${option.audience ?? ''}`}
                                        onSelect={() =>
                                            form.setData((data) => ({
                                                ...data,
                                                visibility: option.value,
                                                audience: option.audience,
                                            }))
                                        }
                                        className="arctic-row h-11 gap-3 rounded-2xl px-3.5 text-sm"
                                    >
                                        <option.icon className="size-4" />
                                        <span className="flex-1">
                                            {option.label}
                                        </span>
                                        {option === currentVisibility && (
                                            <Check className="size-4 text-sky-400" />
                                        )}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                    <button
                        type="button"
                        onClick={() => void submit(false)}
                        disabled={!canSubmit}
                        aria-label={
                            scheduling && publishAt
                                ? tr('Запланувати')
                                : tr('Опублікувати')
                        }
                        className="btn-glow inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:pointer-events-none disabled:opacity-40 sm:px-5"
                    >
                        {scheduling && publishAt ? (
                            <CalendarClock className="size-4" />
                        ) : (
                            <Send className="size-4" />
                        )}
                        <span>
                            {scheduling && publishAt
                                ? tr('Запланувати')
                                : tr('Опублікувати')}
                        </span>
                    </button>
                </div>
            </div>

            {modules.includes('music') && (
                <MusicPicker
                    open={picking}
                    onOpenChange={setPicking}
                    onPick={(picked) => {
                        setTrack(picked);
                        setFocused(true);
                    }}
                />
            )}
        </section>
    );
}

/** Картинка варіанта опитування: вибрати, побачити, прибрати. */
function PollPicture({
    file,
    n,
    onChange,
}: {
    file: File | null;
    n: number;
    onChange: (file: File | null) => void;
}) {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        const next = file ? URL.createObjectURL(file) : null;
        setUrl(next);

        return () => {
            if (next) URL.revokeObjectURL(next);
        };
    }, [file]);

    if (file) {
        return (
            <button
                type="button"
                onClick={() => onChange(null)}
                aria-label={tr('Прибрати картинку варіанта {n}', { n })}
                title={tr('Прибрати картинку')}
                className="relative size-10 shrink-0 overflow-hidden rounded-xl"
            >
                {url && (
                    <img src={url} alt="" className="size-full object-cover" />
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
                    <X className="size-4" />
                </span>
            </button>
        );
    }

    return (
        <label
            title={tr('Додати картинку')}
            className="gc-solid flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white/60 shadow-none! transition focus-within:ring-2 focus-within:ring-primary hover:text-white"
        >
            <ImagePlus className="size-[18px]" />
            <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label={tr('Додати картинку до варіанта {n}', { n })}
                className="sr-only"
                onChange={(e) => onChange(e.target.files?.[0] ?? null)}
            />
        </label>
    );
}
