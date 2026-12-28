import { router, useForm } from '@inertiajs/react';
import { Megaphone, Trash2 } from 'lucide-react';
import { formatText } from '@/components/gc/inline-format';
import { FieldError } from '@/components/servers/server-form';
import { Button } from '@/components/ui/button';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';

export type ServerNewsItem = {
    id: number;
    title: string | null;
    body: string;
    name: string;
    official: boolean;
    created_at: string;
};

const field =
    'input-glass w-full rounded-control px-3 py-2 text-sm text-white placeholder:text-white/40';

/** Новини сервера: у партнера офіційні, із заголовком; прибрати може власник або персонал. */
export function ServerNews({
    slug,
    items,
    partner,
    canPost,
    canModerate,
}: {
    slug: string;
    items: ServerNewsItem[];
    partner: boolean;
    canPost: boolean;
    canModerate: boolean;
}) {
    const form = useForm({ title: '', body: '' });

    return (
        <div className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                <Megaphone className="size-5 text-sky-400" />
                {partner
                    ? tr('Офіційні новини сервера')
                    : tr('Новини власника')}
            </h2>
            {items.length === 0 && (
                <p className="text-sm text-white/50">{tr('Новин ще немає.')}</p>
            )}
            {items.map((item) => (
                <article key={item.id} className="gc-solid-2 rounded-2xl p-3.5">
                    <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                            {item.title && (
                                <h3 className="font-semibold break-words text-white">
                                    {item.title}
                                </h3>
                            )}
                            <p className="text-xs text-white/50">
                                {item.official
                                    ? tr('Адміністрація сервера')
                                    : item.name}{' '}
                                · {timeAgo(item.created_at)}
                            </p>
                        </div>
                        {canModerate && (
                            <button
                                type="button"
                                aria-label={tr('Видалити новину')}
                                onClick={() => {
                                    if (window.confirm(tr('Видалити новину?')))
                                        router.delete(
                                            `/servers/${slug}/news/${item.id}`,
                                            { preserveScroll: true },
                                        );
                                }}
                                className="flex size-9 shrink-0 items-center justify-center rounded-xl text-white/45 transition hover:bg-white/10 hover:text-red-400"
                            >
                                <Trash2 className="size-4" />
                            </button>
                        )}
                    </div>
                    <p className="mt-1.5 text-sm break-words whitespace-pre-wrap text-white/80">
                        {formatText(item.body)}
                    </p>
                </article>
            ))}
            {canPost && (
                <form
                    className="space-y-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(`/servers/${slug}/news`, {
                            preserveScroll: true,
                            onSuccess: () => form.reset(),
                        });
                    }}
                >
                    {partner && (
                        <input
                            value={form.data.title}
                            onChange={(e) =>
                                form.setData('title', e.target.value)
                            }
                            maxLength={120}
                            aria-label={tr('Заголовок новини')}
                            placeholder={tr('Заголовок новини')}
                            className={field}
                        />
                    )}
                    <textarea
                        value={form.data.body}
                        onChange={(e) => form.setData('body', e.target.value)}
                        required
                        maxLength={partner ? 2000 : 1000}
                        rows={3}
                        aria-label={tr('Новина для сторінки сервера')}
                        placeholder={tr('Новина для сторінки сервера')}
                        className={field}
                    />
                    <FieldError
                        message={form.errors.title ?? form.errors.body}
                    />
                    <Button
                        disabled={form.processing || !form.data.body.trim()}
                    >
                        {tr('Опублікувати')}
                    </Button>
                </form>
            )}
        </div>
    );
}
