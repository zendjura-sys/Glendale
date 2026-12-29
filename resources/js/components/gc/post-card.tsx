import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { QuoteSelection } from '@/components/gc/quote-selection';
import { Link, router, usePage } from '@inertiajs/react';
import {
    Flag,
    Archive,
    ArchiveRestore,
    BookmarkPlus,
    ChevronRight,
    Clock,
    Earth,
    Eye,
    EyeOff,
    Hash,
    History,
    Link2,
    Lock,
    MessageCircle,
    MoreHorizontal,
    Pencil,
    Pin,
    PinOff,
    Quote,
    Share2,
    Trash2,
    UserMinus,
    UserPlus,
    UsersRound,
    Volume2,
    VolumeX,
    ListOrdered,
    ListChecks,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MovieCardEmbed } from '@/components/cinema/movie-card';
import { MusicCard } from '@/components/music/music-card';
import { api, ApiError } from '@/lib/api';
import { compactNumber, languageName, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PostItem } from '@/types';
import { MentionText } from './mention-text';
import { SaveButton } from './save-button';
import { SeriesPicker } from './series-picker';
import { CoauthorInvite, CoauthorPicker } from './coauthor';
import { Comments } from './comments';
import { RoleBadge } from '@/components/communities/role-badge';
import { CommunityAvatar } from './community-avatar';
import { ReactionBar } from './reaction-bar';
import { MediaGrid } from './media-grid';
import { UserAvatar } from './user-avatar';
import { usePlugin } from '@/lib/plugins';
import { speakText } from '@/lib/speak';
import { nameDisplayProps, PlusBadge } from './plus';
import {
    CosmeticBadge,
    cosmeticNameStyle,
} from '@/components/season/cosmetics';
import { AffiliationBadges } from './affiliation-badges';
import { UserRoles, UserTitle } from '@/components/gc/user-title';
import { StaffBadge } from './staff-badge';
import { VerifiedBadge } from './verified-badge';
import {
    TranslateToggle,
    useContentTranslation,
} from '@/components/gc/translate';
import { HiddenPost } from './hidden-post';
import { PostHistoryDialog } from '@/components/gc/post-history';
import { ReportDialog, useCanReport } from '@/components/gc/report-dialog';
import { tr } from '@/lib/i18n';
import { useRestored } from '@/lib/undo';

const visibilityMeta = {
    public: { icon: Earth, label: tr('Усім') },
    friends: { icon: UsersRound, label: tr('Лише друзям') },
    private: { icon: Lock, label: tr('Тільки мені') },
    list: { icon: ListChecks, label: tr('Списку друзів') },
} as const;

const LONG_TEXT = 420;

export function PostCard({
    post,
    expanded = false,
}: {
    post: PostItem;
    expanded?: boolean;
}) {
    const [reaction, setReaction] = useState<string | null>(
        post.reaction ?? (post.liked ? 'like' : null),
    );
    const [likes, setLikes] = useState(post.likes_count);
    const [commentsCount, setCommentsCount] = useState(post.comments_count);
    const [showComments, setShowComments] = useState(
        expanded || post.comments.length > 0,
    );
    const [focusComment, setFocusComment] = useState(false);
    const [quote, setQuote] = useState<{ text: string } | null>(null);
    const [fullText, setFullText] = useState(expanded);
    const [deleted, setDeleted] = useState(false);
    useRestored('post', (id) => id === post.id && setDeleted(false));
    const [poll, setPoll] = useState(post.poll ?? null);
    const laterOn = usePlugin('read_later');
    const listenOn = usePlugin('listen_posts');
    const [spoilerOpen, setSpoilerOpen] = useState(false);
    const canReport = useCanReport(post.author.id);
    const [reporting, setReporting] = useState(false);
    const hideSpoilers = usePage().props.auth.user?.hide_spoilers === true;
    const [editing, setEditing] = useState(false);
    const [editBody, setEditBody] = useState(post.body ?? '');
    const [quoting, setQuoting] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [seriesOpen, setSeriesOpen] = useState(false);
    const [coauthorOpen, setCoauthorOpen] = useState(false);
    // Співавтор змінюється просто в картці: сторінку не перезавантажуємо.
    const [together, setTogether] = useState<PostItem | null>(null);
    const { coauthor, coauthor_invite: invite } = together ?? post;
    const canInvite = (together ?? post).can.invite_coauthor;
    const myId = usePage().props.auth.user?.id;
    const [quoteBody, setQuoteBody] = useState('');

    const visibility = visibilityMeta[post.visibility] ?? visibilityMeta.public;
    const Visibility = visibility.icon;
    const audienceLabel =
        post.audience === 'raid'
            ? tr('Списку «Рейд»')
            : post.audience === 'cinema'
              ? tr('Списку «Кіно»')
              : post.audience === 'work'
                ? tr('Списку «Робота»')
                : visibility.label;
    const publisherHref = post.publisher?.href ?? `/${post.author.username}`;
    const translation = useContentTranslation('post', post.id);
    const { locale } = usePage().props;
    const body = translation.text ?? post.body ?? '';
    const isLong = body.length > LONG_TEXT;

    // Гаряча клавіша L (components/gc/hotkeys.tsx): вподобати вибраний запис.
    const articleRef = useRef<HTMLElement>(null);
    const likeRef = useRef<() => void>(() => undefined);
    useEffect(() => {
        const el = articleRef.current;
        const like = () => likeRef.current();
        el?.addEventListener('gc:like', like);

        return () => el?.removeEventListener('gc:like', like);
    }, []);

    const pickReaction = async (next: string) => {
        const previous = reaction;
        const removing = previous === next;
        setReaction(removing ? null : next);
        setLikes(
            (value) => value + (previous === null ? 1 : removing ? -1 : 0),
        );

        try {
            const response = await api<{
                reaction: string | null;
                likes_count: number;
            }>('POST', `/posts/${post.id}/like`, { reaction: next });
            setReaction(response.reaction);
            setLikes(response.likes_count);
        } catch {
            setReaction(previous);
            setLikes(post.likes_count);
        }
    };
    likeRef.current = () => void pickReaction(reaction ?? 'like');

    const copyLink = async () => {
        await navigator.clipboard?.writeText(
            `${window.location.origin}/posts/${post.id}`,
        );
        toast.success(tr('Посилання скопійовано.'));
    };

    // «Не цікаво»: запис згортається одразу, а поруч — чого ще показувати менше.
    const [hidden, setHidden] = useState(false);
    const hide = async () => {
        setHidden(true);
        try {
            await api('POST', `/posts/${post.id}/hide`, { scope: 'post' });
        } catch (error) {
            setHidden(false);
            toast.error(
                error instanceof ApiError
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        }
    };

    const leave = async () => {
        try {
            await api('DELETE', `/posts/${post.id}/coauthor`);
            setTogether({
                ...post,
                coauthor: undefined,
                coauthor_invite: undefined,
                can: {
                    ...post.can,
                    invite_coauthor: post.author.id === myId,
                },
            });
            toast.success(
                post.author.id === myId
                    ? tr('Співавтора прибрано.')
                    : tr('Ви більше не співавтор цього запису.'),
            );
        } catch (error) {
            toast.error(
                error instanceof ApiError
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        }
    };

    if (deleted) {
        return null;
    }
    if (hidden) {
        return <HiddenPost post={post} onRestore={() => setHidden(false)} />;
    }

    return (
        <article
            ref={articleRef}
            className="gc-post animate-rise p-4 data-[hotkey-focus]:rounded-2xl data-[hotkey-focus]:ring-1 data-[hotkey-focus]:ring-primary/40 sm:p-5"
        >
            {post.followed_topic && (
                <Link
                    href={`/t/${encodeURIComponent(post.followed_topic)}`}
                    className="mb-4 flex w-fit items-center gap-1.5 text-xs text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                >
                    <Hash className="size-3.5" />
                    {tr('Ви стежите за #{tag}', { tag: post.followed_topic })}
                </Link>
            )}
            <header className="flex items-start gap-3">
                <Link href={publisherHref} className="shrink-0">
                    {post.publisher ? (
                        <CommunityAvatar community={post.publisher} size="md" />
                    ) : (
                        <UserAvatar user={post.author} size="md" />
                    )}
                </Link>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 text-[15px] leading-tight">
                        <Link
                            href={publisherHref}
                            className="flex min-h-6 max-w-full min-w-0 flex-wrap items-center gap-1 font-semibold text-white hover:underline"
                        >
                            {post.publisher ? (
                                post.publisher.name
                            ) : (
                                <span
                                    {...nameDisplayProps(
                                        post.author.plus,
                                        cosmeticNameStyle(
                                            post.author.cosmetics,
                                        ),
                                    )}
                                >
                                    {post.author.name}
                                </span>
                            )}
                            {(post.publisher ?? post.author).is_verified && (
                                <VerifiedBadge />
                            )}
                            {!post.publisher && (
                                <StaffBadge role={post.author.staff} />
                            )}
                            {!post.publisher && (
                                <UserTitle user={post.author} />
                            )}
                            {!post.publisher && (
                                <UserRoles
                                    roles={post.author.roles}
                                    limit={1}
                                />
                            )}
                            {!post.publisher && post.author.plus && (
                                <PlusBadge />
                            )}
                            {!post.publisher && (
                                <CosmeticBadge
                                    cosmetics={post.author.cosmetics}
                                    className="size-4"
                                />
                            )}
                        </Link>
                        {post.badge && (
                            <RoleBadge
                                title={post.badge.title}
                                color={post.badge.color}
                            />
                        )}
                        {!post.publisher && (
                            <AffiliationBadges badges={post.author.badges} />
                        )}
                        {coauthor && !post.publisher && (
                            <>
                                <span className="text-(--gc-text-2)">
                                    {tr('і')}
                                </span>
                                <Link
                                    href={`/${coauthor.username}`}
                                    className="flex min-h-6 max-w-full min-w-0 items-center gap-1 font-semibold text-white hover:underline"
                                >
                                    {coauthor.name}
                                    {coauthor.is_verified && <VerifiedBadge />}
                                </Link>
                            </>
                        )}
                        {post.wall && (
                            <>
                                <ChevronRight className="size-3.5 text-white/30" />
                                <Link
                                    href={post.wall.href}
                                    className="font-semibold text-white/80 hover:underline"
                                >
                                    {post.wall.name}
                                </Link>
                            </>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-white/45">
                        <Link
                            href={`/posts/${post.id}`}
                            className="inline-flex min-h-6 items-center gap-1 hover:text-white/80"
                        >
                            {timeAgo(post.created_at)}
                            {post.edited_at && <span>· {tr('змінено')}</span>}
                        </Link>
                        <span>·</span>
                        <Visibility
                            className="size-3.5"
                            role="img"
                            aria-label={audienceLabel}
                        >
                            <title>{audienceLabel}</title>
                        </Visibility>
                        {post.tag && (
                            <Link
                                href={post.tag.href}
                                className="gc-solid-2 ml-1 inline-flex items-center gap-1 rounded-control px-2 py-0.5 text-xs font-medium text-white/70 hover:text-white"
                            >
                                <Hash className="size-3" />
                                {post.tag.name}
                            </Link>
                        )}
                        {post.pending && (
                            <span className="ml-1 inline-flex items-center gap-1 rounded-chip bg-gc-amber/15 px-2 py-0.5 text-xs font-medium text-gc-amber">
                                <Clock className="size-3" />{' '}
                                {tr('На перевірці')}
                            </span>
                        )}
                        {post.is_pinned && (
                            <span className="ml-1 inline-flex items-center gap-1 rounded-chip bg-gc-blue/15 px-2 py-0.5 text-xs font-medium text-(--gc-accent)">
                                <Pin className="size-3" /> {tr('Закріплено')}
                            </span>
                        )}
                        {post.series && (
                            <Link
                                href={`/series/${post.series.id}`}
                                className="ml-1 inline-flex max-w-full items-center gap-1 rounded-chip bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-400 hover:text-white"
                            >
                                <ListOrdered className="size-3 shrink-0" />
                                <span className="truncate">
                                    {tr(
                                        '{title} · частина {position} з {count}',
                                        {
                                            title: post.series.title,
                                            position: String(
                                                post.series.position,
                                            ),
                                            count: String(post.series.count),
                                        },
                                    )}
                                </span>
                            </Link>
                        )}
                    </div>
                </div>

                <DropdownMenu>
                    <DropdownMenuTrigger
                        data-post-menu
                        aria-label={tr('Дії з записом')}
                        className="rounded-full p-1.5 text-white/40 transition outline-none hover:bg-[var(--gc-l3)] hover:text-white"
                    >
                        <MoreHorizontal className="size-5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        className="glass-strong w-60 rounded-2xl p-1.5 text-white"
                    >
                        <DropdownMenuItem
                            className="rounded-lg focus:bg-white/[0.06]"
                            onSelect={copyLink}
                        >
                            <Link2 /> {tr('Копіювати посилання')}
                        </DropdownMenuItem>
                        {listenOn && body.trim() !== '' && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() => {
                                    if (speakText(body) === 'unsupported') {
                                        toast.error(
                                            tr(
                                                'Цей браузер не вміє озвучувати текст.',
                                            ),
                                        );
                                    }
                                }}
                            >
                                <Volume2 /> {tr('Слухати')}
                            </DropdownMenuItem>
                        )}
                        {laterOn && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={async () => {
                                    const result = await api<{
                                        later: boolean;
                                    }>('POST', `/posts/${post.id}/later`);
                                    toast.success(
                                        result.later
                                            ? tr(
                                                  'Додано до «Прочитати пізніше»',
                                              )
                                            : tr(
                                                  'Прибрано зі списку «Прочитати пізніше»',
                                              ),
                                    );
                                }}
                            >
                                <BookmarkPlus /> {tr('Прочитати пізніше')}
                            </DropdownMenuItem>
                        )}
                        {post.can.edit && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() => setEditing(true)}
                            >
                                <Pencil /> {tr('Редагувати')}
                            </DropdownMenuItem>
                        )}
                        {post.can.history && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() => setHistoryOpen(true)}
                            >
                                <History /> {tr('Історія правок')}
                            </DropdownMenuItem>
                        )}
                        {post.can.share && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() =>
                                    router.post(
                                        `/posts/${post.id}/share`,
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                <Share2 /> {tr('Поділитися на стіні')}
                            </DropdownMenuItem>
                        )}
                        {post.can.quote && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() => setQuoting(true)}
                            >
                                <Quote /> {tr('Цитувати')}
                            </DropdownMenuItem>
                        )}
                        {post.can.hide && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() => void hide()}
                            >
                                <EyeOff /> {tr('Не цікаво')}
                            </DropdownMenuItem>
                        )}
                        {post.can.mute && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() =>
                                    router.post(
                                        `/posts/${post.id}/mute`,
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                {post.muted ? <Volume2 /> : <VolumeX />}{' '}
                                {post.muted
                                    ? tr('Зняти заглушку')
                                    : tr('Заглушити')}
                            </DropdownMenuItem>
                        )}
                        {canInvite && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() => setCoauthorOpen(true)}
                            >
                                <UserPlus /> {tr('Покликати співавтора')}
                            </DropdownMenuItem>
                        )}
                        {coauthor &&
                            (coauthor.id === myId ||
                                post.author.id === myId) && (
                                <DropdownMenuItem
                                    className="rounded-lg focus:bg-white/[0.06]"
                                    onSelect={() => void leave()}
                                >
                                    <UserMinus />{' '}
                                    {coauthor.id === myId
                                        ? tr('Вийти зі співавторів')
                                        : tr('Прибрати співавтора')}
                                </DropdownMenuItem>
                            )}
                        {post.can.series && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() => setSeriesOpen(true)}
                            >
                                <ListOrdered />{' '}
                                {post.series
                                    ? tr('Змінити серію')
                                    : tr('Додати в серію')}
                            </DropdownMenuItem>
                        )}
                        {post.can.archive && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() =>
                                    router.post(
                                        `/posts/${post.id}/archive`,
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                {post.archived ? (
                                    <ArchiveRestore />
                                ) : (
                                    <Archive />
                                )}{' '}
                                {post.archived
                                    ? tr('Повернути на стіну')
                                    : tr('В архів')}
                            </DropdownMenuItem>
                        )}
                        {post.can.pin && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() =>
                                    router.post(
                                        `/posts/${post.id}/pin`,
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                {post.is_pinned ? <PinOff /> : <Pin />}{' '}
                                {post.is_pinned
                                    ? tr('Відкріпити')
                                    : tr('Закріпити')}
                            </DropdownMenuItem>
                        )}
                        {canReport && (
                            <DropdownMenuItem
                                className="rounded-lg focus:bg-white/[0.06]"
                                onSelect={() => setReporting(true)}
                            >
                                <Flag /> {tr('Поскаржитися')}
                            </DropdownMenuItem>
                        )}
                        {post.can.delete && (
                            <>
                                <DropdownMenuSeparator className="bg-white/5" />
                                <DropdownMenuItem
                                    className="rounded-lg text-red-400 focus:bg-red-500/10 focus:text-red-400"
                                    onSelect={() =>
                                        router.delete(`/posts/${post.id}`, {
                                            preserveScroll: true,
                                            onSuccess: () => setDeleted(true),
                                        })
                                    }
                                >
                                    <Trash2 className="text-red-400" />{' '}
                                    {tr('Видалити запис')}
                                </DropdownMenuItem>
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            </header>

            {historyOpen && (
                <PostHistoryDialog
                    postId={post.id}
                    onClose={() => setHistoryOpen(false)}
                />
            )}
            {canReport && (
                <ReportDialog
                    target={{ type: 'post', id: post.id }}
                    open={reporting}
                    onOpenChange={setReporting}
                />
            )}
            {invite && (
                <CoauthorInvite
                    post={post}
                    invite={invite}
                    onChange={setTogether}
                />
            )}
            {coauthorOpen && (
                <CoauthorPicker
                    postId={post.id}
                    onDone={(next) => {
                        if (next) setTogether(next);
                        setCoauthorOpen(false);
                    }}
                />
            )}
            {seriesOpen && (
                <SeriesPicker
                    postId={post.id}
                    current={post.series?.id ?? null}
                    onDone={() => setSeriesOpen(false)}
                />
            )}

            {quoting && (
                <form
                    className="mt-3 space-y-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!quoteBody.trim()) return;
                        router.post(
                            `/posts/${post.id}/quote`,
                            { body: quoteBody },
                            {
                                preserveScroll: true,
                                onSuccess: () => {
                                    setQuoting(false);
                                    setQuoteBody('');
                                },
                            },
                        );
                    }}
                >
                    <textarea
                        value={quoteBody}
                        onChange={(event) => setQuoteBody(event.target.value)}
                        rows={3}
                        placeholder={tr('Ваш коментар до цитати…')}
                        className="gc-solid-2 w-full resize-none rounded-2xl px-3 py-2 text-sm text-white placeholder:text-white/35 focus:outline-none"
                    />
                    <div className="flex gap-2">
                        <button
                            type="submit"
                            className="h-9 rounded-xl bg-white px-3 text-sm font-medium text-black"
                        >
                            {tr('Опублікувати')}
                        </button>
                        <button
                            type="button"
                            className="h-9 rounded-xl px-3 text-sm text-white/60"
                            onClick={() => {
                                setQuoting(false);
                                setQuoteBody('');
                            }}
                        >
                            {tr('Скасувати')}
                        </button>
                    </div>
                </form>
            )}

            {post.locked && (
                <Link
                    href={`/${post.author.username}`}
                    className="gc-solid-2 mt-3 flex items-center gap-3.5 rounded-2xl p-4 transition hover:bg-[var(--gc-l3)]"
                >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gc-indigo/20">
                        <Lock className="size-5 text-sky-400" />
                    </span>
                    <span className="min-w-0">
                        <span className="block text-sm font-semibold text-white">
                            {tr('Запис для підписників')}
                        </span>
                        <span className="block text-sm text-white/55">
                            {tr('Підтримайте {name}, щоб відкрити', {
                                name: post.author.name,
                            })}
                        </span>
                    </span>
                </Link>
            )}
            {post.subscribers_only && !post.locked && (
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-gc-indigo/15 px-2.5 py-0.5 text-xs text-sky-400">
                    <Lock className="size-3" />
                    {tr('Для підписників')}
                </span>
            )}

            {editing ? (
                <form
                    className="mt-3 space-y-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        router.patch(
                            `/posts/${post.id}`,
                            { body: editBody },
                            {
                                preserveScroll: true,
                                onSuccess: () => setEditing(false),
                            },
                        );
                    }}
                >
                    <textarea
                        aria-label={tr('Текст запису')}
                        value={editBody}
                        onChange={(event) => setEditBody(event.target.value)}
                        rows={4}
                        className="input-glass w-full rounded-xl px-3 py-2 text-sm text-white"
                    />
                    <div className="flex gap-2">
                        <button
                            type="submit"
                            className="btn-glow h-9 rounded-xl px-3 text-sm font-semibold"
                        >
                            {tr('Зберегти')}
                        </button>
                        <button
                            type="button"
                            className="h-9 rounded-xl px-3 text-sm text-white/60"
                            onClick={() => {
                                setEditBody(post.body ?? '');
                                setEditing(false);
                            }}
                        >
                            {tr('Скасувати')}
                        </button>
                    </div>
                </form>
            ) : body && post.spoiler && !spoilerOpen ? (
                <button
                    type="button"
                    onClick={() => {
                        if (!hideSpoilers) {
                            setSpoilerOpen(true);
                        }
                    }}
                    className="mt-3.5 rounded-xl bg-white/10 px-3 py-2 text-sm text-white/70"
                >
                    {hideSpoilers
                        ? tr('Спойлери приховано в налаштуваннях')
                        : tr('Спойлер')}
                </button>
            ) : (
                body && (
                    <QuoteSelection
                        enabled={post.can.comment && post.comments_enabled}
                        onQuote={(text) => {
                            setQuote({ text });
                            setShowComments(true);
                        }}
                    >
                        <div className="mt-3.5 text-[15px] leading-relaxed break-words whitespace-pre-line text-white/90">
                            {isLong && !fullText ? (
                                <MentionText
                                    text={`${body.slice(0, LONG_TEXT).trimEnd()}…`}
                                    games={post.games}
                                />
                            ) : (
                                <MentionText text={body} games={post.games} />
                            )}
                            {isLong && !fullText && (
                                <button
                                    type="button"
                                    onClick={() => setFullText(true)}
                                    className="ml-1 font-medium text-sky-400 hover:text-white"
                                >
                                    {tr('Показати повністю')}
                                </button>
                            )}
                            {(!post.lang || post.lang !== locale) && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-white/40">
                                    {post.lang && translation.enabled && (
                                        <span>
                                            {tr('Оригінал: {language}', {
                                                language: languageName(
                                                    post.lang,
                                                    locale,
                                                ),
                                            })}
                                        </span>
                                    )}
                                    <TranslateToggle state={translation} />
                                </div>
                            )}
                        </div>
                    </QuoteSelection>
                )
            )}

            {post.sticker && (
                <div className="mt-3 text-5xl leading-none" aria-hidden>
                    {post.sticker}
                </div>
            )}

            {post.quoted && (
                <Link
                    href={`/posts/${post.quoted.id}`}
                    className="gc-solid-2 mt-3.5 block rounded-2xl px-3 py-2.5"
                >
                    <span className="text-xs text-white/40">
                        {tr('Цитата')}
                    </span>
                    <span className="mt-0.5 block text-sm font-medium text-white">
                        {post.quoted.name}
                    </span>
                    {post.quoted.body && (
                        <span className="mt-1 line-clamp-3 text-sm text-white/70">
                            {formatText(post.quoted.body)}
                        </span>
                    )}
                </Link>
            )}

            {post.shared && (
                <Link
                    href={post.shared.post_href ?? post.shared.href}
                    className="gc-solid-2 mt-3.5 block rounded-2xl px-3 py-2.5"
                >
                    <span className="flex items-center gap-1 text-xs text-white/40">
                        {post.shared.community ? (
                            <>
                                <UsersRound className="size-3.5" />
                                {tr('Із спільноти «{name}»', {
                                    name: post.shared.community.name,
                                })}
                            </>
                        ) : (
                            tr('Запис')
                        )}
                    </span>
                    <span className="mt-0.5 block text-sm font-medium text-white">
                        {post.shared.name}
                    </span>
                    {post.shared.body &&
                        post.shared.body !== (post.body ?? '') && (
                            <span className="mt-1 line-clamp-3 text-sm text-white/70">
                                {formatText(post.shared.body)}
                            </span>
                        )}
                </Link>
            )}

            {post.attachments.length > 0 && (
                <div className="mt-3.5">
                    <MediaGrid items={post.attachments} />
                </div>
            )}

            {post.music && <MusicCard track={post.music} className="mt-3.5" />}

            {post.movie && (
                <MovieCardEmbed movie={post.movie} className="mt-3.5" />
            )}

            {post.card?.kind === 'gif' && (
                <img
                    src={post.card.image ?? post.card.href}
                    alt={post.card.title}
                    loading="lazy"
                    className="mt-3.5 max-h-[420px] max-w-full rounded-2xl"
                />
            )}
            {post.card?.kind === 'match' && (
                <a
                    href={post.card.href || undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="gc-solid-2 mt-3.5 flex items-center gap-3 overflow-hidden rounded-2xl p-3"
                >
                    <span
                        className={
                            post.card.match?.win
                                ? 'flex size-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-sm font-bold text-emerald-300'
                                : 'flex size-12 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-sm font-bold text-rose-300'
                        }
                    >
                        {post.card.game === 'dota' ? 'D2' : 'CS2'}
                    </span>
                    <span className="min-w-0">
                        <span className="block text-xs text-white/40">
                            {tr(post.card.hint)}
                        </span>
                        <span className="block truncate text-sm font-medium text-white">
                            {post.card.title}
                        </span>
                        {post.card.match && (
                            <span className="block text-xs text-white/50 tabular-nums">
                                K/D {post.card.match.kd}
                            </span>
                        )}
                    </span>
                </a>
            )}
            {post.card &&
                post.card.kind !== 'gif' &&
                post.card.kind !== 'match' && (
                    <Link
                        href={post.card.href}
                        className="gc-solid-2 mt-3.5 flex items-center gap-3 overflow-hidden rounded-2xl p-3"
                    >
                        {post.card.image && (
                            <img
                                loading="lazy"
                                decoding="async"
                                src={thumb(post.card.image, 640)}
                                alt=""
                                className="size-14 rounded-xl object-cover"
                            />
                        )}
                        <span className="min-w-0">
                            <span className="block text-xs text-white/40">
                                {tr(post.card.hint)}
                            </span>
                            <span className="block truncate text-sm font-medium text-white">
                                {post.card.title}
                            </span>
                        </span>
                    </Link>
                )}

            {poll && (
                <div className="gc-solid-2 mt-3.5 space-y-2 rounded-2xl p-3">
                    <p className="text-sm font-medium text-white">
                        {poll.question}
                    </p>
                    {poll.options.map((option) => {
                        const share =
                            poll.total > 0
                                ? Math.round((option.votes / poll.total) * 100)
                                : 0;
                        const chosen = poll.voted === option.id;

                        return (
                            <button
                                key={option.id}
                                type="button"
                                onClick={async () => {
                                    const next = await api<
                                        NonNullable<PostItem['poll']>
                                    >('POST', `/posts/${post.id}/poll`, {
                                        option_id: option.id,
                                    });
                                    setPoll(next);
                                }}
                                className={cn(
                                    'relative w-full overflow-hidden rounded-xl px-3 py-2 text-left text-sm',
                                    chosen
                                        ? 'text-white'
                                        : 'text-white/80 hover:border-white/20',
                                )}
                            >
                                <span
                                    className="absolute inset-y-0 left-0 bg-gc-indigo/25"
                                    style={{
                                        width: `${poll.voted ? share : 0}%`,
                                    }}
                                />
                                <span className="relative flex items-center justify-between gap-3">
                                    <span className="flex min-w-0 items-center gap-3">
                                        {option.image && (
                                            <img
                                                src={thumb(option.image, 640)}
                                                alt=""
                                                loading="lazy"
                                                className="size-16 shrink-0 rounded-lg object-cover"
                                            />
                                        )}
                                        <span className="min-w-0 break-words">
                                            {option.label}
                                        </span>
                                    </span>
                                    <span className="flex items-center gap-2">
                                        {(option.voters?.length ?? 0) > 0 && (
                                            <span className="flex -space-x-1.5">
                                                {option.voters?.map((voter) => (
                                                    <UserAvatar
                                                        key={voter.id}
                                                        user={voter}
                                                        size="xs"
                                                        showOnline={false}
                                                        className="size-5 ring-2 ring-black/30"
                                                    />
                                                ))}
                                            </span>
                                        )}
                                        {poll.voted !== null && (
                                            <span className="text-xs text-white/50 tabular-nums">
                                                {share}%
                                            </span>
                                        )}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                    <p className="text-xs text-white/40">
                        {tr('{total} голосів', { total: poll.total })}
                        {' · '}
                        {poll.anonymous === false
                            ? tr('відкрите опитування')
                            : tr('анонімне')}
                    </p>
                </div>
            )}

            {post.link && (
                <a
                    href={post.link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="gc-solid-2 mt-3.5 flex overflow-hidden rounded-2xl"
                >
                    {post.link.thumbnail && (
                        <img
                            loading="lazy"
                            decoding="async"
                            src={post.link.thumbnail}
                            alt={post.link.title}
                            className="h-24 w-40 shrink-0 object-cover"
                        />
                    )}
                    <span className="min-w-0 p-3">
                        <span className="block text-xs text-white/40">
                            {post.link.site ??
                                (post.link.url.includes('youtu')
                                    ? 'YouTube'
                                    : '')}
                            {post.link.author ? ` · ${post.link.author}` : ''}
                        </span>
                        <span className="mt-1 line-clamp-2 text-sm font-medium text-white">
                            {post.link.title}
                        </span>
                    </span>
                </a>
            )}

            <footer className="mt-4 flex flex-wrap items-center gap-2">
                <ReactionBar
                    url={`/posts/${post.id}/reactions`}
                    reaction={reaction}
                    count={likes}
                    onPick={pickReaction}
                />
                <button
                    type="button"
                    onClick={() => {
                        setShowComments(true);
                        setFocusComment(true);
                    }}
                    className={cn(
                        'gc-vk-pill',
                        !post.comments_enabled &&
                            'pointer-events-none opacity-40',
                    )}
                    aria-label={
                        commentsCount > 0
                            ? tr('Коментарі: {n}', {
                                  n: compactNumber(commentsCount),
                              })
                            : tr('Коментарі')
                    }
                >
                    <MessageCircle className="size-[18px]" />
                    {commentsCount > 0 && (
                        <span className="tabular-nums">
                            {compactNumber(commentsCount)}
                        </span>
                    )}
                </button>
                <SaveButton
                    kind="post"
                    id={post.id}
                    saved={post.saved ?? false}
                    compact
                />
                <button
                    type="button"
                    onClick={copyLink}
                    className="gc-vk-pill"
                    aria-label={tr('Поділитися')}
                >
                    <Link2 className="size-[18px]" />
                </button>
                {post.views_count > 0 && (
                    <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-white/35">
                        <Eye className="size-4" />{' '}
                        {compactNumber(post.views_count)}
                    </span>
                )}
            </footer>

            {showComments && (
                <div className="mt-3">
                    <Comments
                        endpoint={`/posts/${post.id}/comments`}
                        initial={post.comments}
                        total={commentsCount}
                        canComment={post.can.comment}
                        onCountChange={setCommentsCount}
                        autoFocus={focusComment}
                        quote={quote}
                        slowMode={post.slow_mode ?? null}
                        slowModeEndpoint={
                            post.can.slow_mode
                                ? `/posts/${post.id}/slow-mode`
                                : null
                        }
                    />
                </div>
            )}
        </article>
    );
}
