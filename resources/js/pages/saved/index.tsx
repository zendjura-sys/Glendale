import { thumb } from '@/lib/thumb';
import { Head, Link, usePage } from '@inertiajs/react';
import { Bookmark } from 'lucide-react';
import { PostCard } from '@/components/gc/post-card';
import { EmptyState } from '@/components/gc/widget';
import type { PostItem } from '@/types';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { listWords } from '@/lib/modes';

type Card = {
    kind: 'movie' | 'game' | 'server';
    title: string;
    hint: string;
    href: string;
    image: string | null;
};

type Item = { kind: 'post'; post: PostItem } | Card;

export default function Saved({ items }: { items: Item[] }) {
    const { modules } = usePage().props;
    const laterOn = usePlugin('read_later');
    return (
        <>
            <Head title={tr('Збережене')} />
            <div className="mx-auto max-w-[640px] space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                    <h1 className="font-display text-xl font-semibold text-white sm:text-2xl">
                        {tr('Збережене')}
                    </h1>
                    <div className="flex shrink-0 items-center gap-4">
                        {laterOn && (
                            <Link
                                href="/later"
                                className="text-sm text-white/55 hover:text-white"
                            >
                                {tr('Прочитати пізніше')}
                            </Link>
                        )}
                        <Link
                            href="/archive"
                            className="text-sm text-white/55 hover:text-white"
                        >
                            {tr('Архів')}
                        </Link>
                    </div>
                </div>
                {items.length === 0 ? (
                    <EmptyState
                        icon={Bookmark}
                        title={tr('Тут з’являться {what}', {
                            what: listWords([
                                tr('записи'),
                                modules.includes('cinema') && tr('фільми'),
                                modules.includes('games') && tr('ігри'),
                                modules.includes('servers') && tr('сервери'),
                            ]),
                        })}
                        link={{ href: '/feed', label: tr('До стрічки') }}
                    />
                ) : (
                    items.map((item, index) =>
                        item.kind === 'post' ? (
                            <PostCard
                                key={`post-${item.post.id}`}
                                post={item.post}
                            />
                        ) : (
                            <Link
                                key={`${item.kind}-${item.href}-${index}`}
                                href={item.href}
                                className="gc-solid flex items-center gap-3 rounded-2xl p-3"
                            >
                                {item.image ? (
                                    <img
                                        loading="lazy"
                                        decoding="async"
                                        src={thumb(item.image, 640)}
                                        alt=""
                                        className="size-14 rounded-xl object-cover"
                                    />
                                ) : (
                                    <span className="flex size-14 items-center justify-center rounded-xl bg-white/10 text-xs font-semibold text-white/60 uppercase">
                                        {item.hint.slice(0, 2)}
                                    </span>
                                )}
                                <span className="min-w-0">
                                    <span className="block truncate font-medium text-white">
                                        {item.title}
                                    </span>
                                    <span className="block text-xs text-white/45">
                                        {tr(item.hint)}
                                    </span>
                                </span>
                            </Link>
                        ),
                    )
                )}
            </div>
        </>
    );
}
