import { formatText } from '@/components/gc/inline-format';

import { router, useForm } from '@inertiajs/react';
import { Newspaper, Pin, Trash2 } from 'lucide-react';

import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

import { tr } from '@/lib/i18n';

import { Card, area, btn, input } from '@/components/clans/page/shared';
import type { Props } from '@/components/clans/page/shared';

export function NewsTab({
    base,
    news,
    canPost,
}: {
    base: string;
    news: Props['news'];
    canPost: boolean;
}) {
    const form = useForm({ title: '', body: '', is_pinned: false });

    return (
        <>
            {canPost && (
                <Card title={tr('Нова новина')} icon={Newspaper}>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            form.post(`${base}/news`, {
                                preserveScroll: true,
                                onSuccess: () => form.reset(),
                            });
                        }}
                        className="space-y-2"
                    >
                        <input
                            value={form.data.title}
                            maxLength={120}
                            onChange={(e) =>
                                form.setData('title', e.target.value)
                            }
                            placeholder={tr('Заголовок')}
                            className={input}
                        />
                        <textarea
                            value={form.data.body}
                            rows={4}
                            maxLength={5000}
                            onChange={(e) =>
                                form.setData('body', e.target.value)
                            }
                            placeholder={tr('Текст новини')}
                            className={area}
                        />
                        <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-2 text-sm text-white/70">
                                <input
                                    type="checkbox"
                                    checked={form.data.is_pinned}
                                    onChange={(e) =>
                                        form.setData(
                                            'is_pinned',
                                            e.target.checked,
                                        )
                                    }
                                />{' '}
                                {tr('Закріпити')}
                            </label>
                            <button
                                type="submit"
                                disabled={form.processing}
                                className={cn(btn, 'ml-auto')}
                            >
                                {tr('Опублікувати')}
                            </button>
                        </div>
                    </form>
                </Card>
            )}
            {news.length === 0 && (
                <p className="text-center text-sm text-white/45">
                    {tr('Новин ще немає.')}
                </p>
            )}
            {news.map((n) => (
                <article key={n.id} className="gc-solid rounded-2xl p-4">
                    <div className="mb-1 flex items-center gap-2">
                        {n.is_pinned && (
                            <Pin className="size-4 text-amber-300" />
                        )}
                        <h3 className="flex-1 font-semibold text-white">
                            {n.title}
                        </h3>
                        {(n.mine || canPost) && (
                            <button
                                type="button"
                                onClick={() =>
                                    confirm(tr('Видалити новину?')) &&
                                    router.delete(`${base}/news/${n.id}`, {
                                        preserveScroll: true,
                                    })
                                }
                                className="text-white/40 hover:text-red-400"
                                aria-label={tr('Видалити')}
                            >
                                <Trash2 className="size-4" />
                            </button>
                        )}
                    </div>
                    <p className="text-sm whitespace-pre-line text-white/75">
                        {formatText(n.body)}
                    </p>
                    <p className="mt-2 text-xs text-white/40">
                        {n.user?.name} · {timeAgo(n.created_at)}
                    </p>
                </article>
            ))}
        </>
    );
}
