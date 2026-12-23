import { Bookmark } from 'lucide-react';
import { useState } from 'react';
import { Cover, Loading, PageHeader, Tabs, useSite } from '@/components/kit';
import { type Post, PostCard } from '@/components/Post';
import { useNav } from '@/lib/nav';

type Item = { kind: 'post'; post: Post } | { kind: 'movie' | 'game' | 'server'; title: string; href: string; image?: string | null; hint?: string | null };
const KINDS = { all: 'Усе', post: 'Записи', movie: 'Кіно', game: 'Ігри', server: 'Сервери' } as const;

/** «Збережене»: те саме, що на сайті, — записи, фільми, ігри й сервери. */
export function SavedPage() {
    const nav = useNav();
    const [kind, setKind] = useState<keyof typeof KINDS>('all');
    const { data, error } = useSite<{ items: Item[] }>('/saved');
    const items = (data?.items ?? []).filter((i) => kind === 'all' || i.kind === kind);
    return (
        <div className="flex h-full flex-col">
            <PageHeader title="Збережене" subtitle="Записи, фільми, ігри й сервери, до яких хочеться повернутися" />
            <Tabs tabs={(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((id) => ({ id, label: KINDS[id] }))} value={kind} onChange={setKind} />
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <div className="mx-auto max-w-3xl space-y-3">
                    {!data && <Loading error={error} id="social.SavedPage" like="posts" />}
                    {data && items.length === 0 && (
                        <div className="py-16 text-center text-sm text-white/70">
                            <Bookmark size={26} className="mx-auto mb-3" />
                            Тут поки порожньо. Натисніть закладку під записом. Фільми, ігри й сервери із сайту теж з’являться тут.
                        </div>
                    )}
                    {items.map((i) =>
                        i.kind === 'post' ? (
                            <PostCard key={`p${i.post.id}`} post={i.post} />
                        ) : (
                            <button key={i.href} type="button" onClick={() => nav.go(i.href)} className="pc-card flex w-full items-center gap-3.5 p-3 text-left hover:bg-white/[0.11]">
                                <Cover src={i.image} className="h-14 w-14 shrink-0 rounded-xl" fallback={<Bookmark size={18} />} />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate font-semibold">{i.title}</span>
                                    <span className="block truncate text-xs text-white/70">{i.hint ?? KINDS[i.kind]}</span>
                                </span>
                            </button>
                        ),
                    )}
                </div>
            </div>
        </div>
    );
}
