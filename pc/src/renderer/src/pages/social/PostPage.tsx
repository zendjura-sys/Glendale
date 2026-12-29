import { Loading, PageHeader } from '@/components/kit';
import { type Post, PostCard } from '@/components/Post';
import { useLive } from '@/lib/api';
import { useNav } from '@/lib/nav';

/** Один запис: сюди ведуть сповіщення про вподобайки, коментарі й згадки. */
export function PostPage({ id }: { id: number }) {
    const nav = useNav();
    const { data, error } = useLive<{ post: Post }>(`/api/v1/posts/${id}`, 120_000);
    return (
        <div className="flex h-full flex-col">
            <PageHeader title="Запис" subtitle={data?.post.author.name} />
            <div className="min-h-0 flex-1 overflow-y-auto p-5 pt-1">
                <div className="mx-auto max-w-3xl">{data ? <PostCard key={data.post.id} post={data.post} onDeleted={nav.back} /> : <Loading error={error} id="social.PostPage" like="posts" />}</div>
            </div>
        </div>
    );
}
