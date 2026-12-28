import { EyeOff, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { PostItem } from '@/types';

type Choice = {
    scope: 'author' | 'topic' | 'game';
    value: string;
    label: string;
};

/** Теми із запису: перші три хештеги, що не є іграми. */
function topicsOf(post: PostItem): string[] {
    const games = new Set((post.games ?? []).map((g) => g.tag.toLowerCase()));
    const found = (post.body ?? '').match(
        /#[\p{L}\p{N}][\p{L}\p{N}_-]{1,39}/gu,
    );

    return [...new Set((found ?? []).map((t) => t.slice(1).toLowerCase()))]
        .filter((t) => !games.has(t))
        .slice(0, 3);
}

/** Запис, який щойно прибрали: повернути або показувати менше такого. */
export function HiddenPost({
    post,
    onRestore,
}: {
    post: PostItem;
    onRestore: () => void;
}) {
    const [done, setDone] = useState<string[]>([]);
    const choices: Choice[] = [
        { scope: 'author', value: '', label: post.author.name },
        ...(post.games ?? []).slice(0, 2).map((g) => ({
            scope: 'game' as const,
            value: g.slug,
            label: g.name,
        })),
        ...topicsOf(post).map((t) => ({
            scope: 'topic' as const,
            value: t,
            label: `#${t}`,
        })),
    ];

    const less = async (choice: Choice) => {
        try {
            await api('POST', `/posts/${post.id}/hide`, {
                scope: choice.scope,
                value: choice.value,
            });
            setDone((list) => [...list, choice.label]);
        } catch {
            toast.error(tr('Не вдалося. Спробуйте ще раз.'));
        }
    };

    const restore = async () => {
        try {
            await api('DELETE', `/posts/${post.id}/hide`);
            onRestore();
        } catch {
            toast.error(tr('Не вдалося. Спробуйте ще раз.'));
        }
    };

    return (
        <section
            aria-live="polite"
            className="gc-post space-y-3 p-4 text-sm sm:p-5"
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-white/70">
                    <EyeOff className="size-4 shrink-0" />
                    {tr('Запис прибрано зі стрічки')}
                </p>
                <button
                    type="button"
                    onClick={() => void restore()}
                    className="inline-flex min-h-9 items-center gap-1.5 font-medium text-sky-400 hover:text-white"
                >
                    <Undo2 className="size-4" /> {tr('Повернути')}
                </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-white/50">
                    {tr('Показувати менше:')}
                </span>
                {choices.map((choice) => (
                    <button
                        key={choice.scope + choice.value}
                        type="button"
                        disabled={done.includes(choice.label)}
                        onClick={() => void less(choice)}
                        className="gc-solid-2 min-h-9 rounded-control px-3 text-[13px] text-white/80 disabled:opacity-60"
                    >
                        {choice.label}
                        {done.includes(choice.label) && ` · ${tr('Готово')}`}
                    </button>
                ))}
            </div>
        </section>
    );
}
