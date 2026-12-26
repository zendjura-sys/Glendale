import { Check, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button, Loading, PageHeader, useToast } from '@/components/kit';
import { type Post, PostCard } from '@/components/Post';
import { api } from '@/lib/api';

type Topic = { tag: string; following: boolean; posts: { data: Post[]; next_cursor?: string | null } };

/** Записи з #хештегом і кнопка «Стежити». */
export function TopicPage({ tag }: { tag: string }) {
    const toast = useToast();
    const [data, setData] = useState<Topic | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const path = `/api/v1/site/t/${encodeURIComponent(tag)}`;
    const load = useCallback(
        (cursor?: string) =>
            api<Topic>('GET', path + (cursor ? `?cursor=${encodeURIComponent(cursor)}` : '')).then(
                (d) => setData((x) => (cursor && x ? { ...d, posts: { ...d.posts, data: [...x.posts.data, ...d.posts.data] } } : d)),
                (e: Error) => setError(e.message),
            ),
        [path],
    );
    useEffect(() => void load(), [load]);
    const toggle = async (): Promise<void> => {
        setBusy(true);
        await api<{ following: boolean }>('POST', `${path}/follow`).then(
            (r) => setData((x) => x && { ...x, following: r.following }),
            (e: Error) => toast(e.message, 'error'),
        );
        setBusy(false);
    };
    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title={`#${tag}`}
                subtitle="Записи з цим хештегом"
                actions={
                    data && (
                        <Button tone={data.following ? 'ghost' : 'primary'} disabled={busy} onClick={() => void toggle()}>
                            {data.following ? <Check size={16} /> : <Plus size={16} />}
                            {data.following ? 'Ви стежите' : 'Стежити'}
                        </Button>
                    )
                }
            />
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <div className="mx-auto max-w-[760px] space-y-4">
                    {error ? <p className="py-10 text-center text-sm text-ink/65">{error}</p> : !data && <Loading id="social.TopicPage" like="posts" />}
                    {data?.posts.data.length === 0 && <p className="py-10 text-center text-sm text-ink/65">Тут поки тихо. Напишіть перший запис з #{tag}.</p>}
                    {data?.posts.data.map((p) => (
                        <PostCard key={p.id} post={p} onDeleted={() => setData((x) => x && { ...x, posts: { ...x.posts, data: x.posts.data.filter((y) => y.id !== p.id) } })} />
                    ))}
                    {data?.posts.next_cursor && (
                        <div className="text-center">
                            <Button onClick={() => void load(data.posts.next_cursor ?? undefined)}>Показати ще</Button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
