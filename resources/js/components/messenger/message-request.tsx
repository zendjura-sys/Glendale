import { router } from '@inertiajs/react';
import { Ban, Check, Trash2 } from 'lucide-react';
import type { MouseEvent } from 'react';
import { toast } from 'sonner';
import { useState } from 'react';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

/** Запит на листування: рішення над полем вводу. Відповісти — те саме, що прийняти. */
export function MessageRequestBar({
    conversationId,
    name,
}: {
    conversationId: number;
    name: string;
}) {
    const [busy, setBusy] = useState(false);
    const act = (method: 'POST' | 'DELETE', path: string, done: string) => {
        setBusy(true);
        void api(method, `/messages/${conversationId}/request${path}`)
            .then(() => {
                toast(done);
                if (method === 'POST' && path === '') router.reload();
                else
                    router.visit(
                        window.location.pathname.startsWith('/hub')
                            ? '/hub'
                            : '/messages',
                    );
            })
            .catch((e) => toast.error((e as Error).message))
            .finally(() => setBusy(false));
    };

    return (
        <section
            aria-label={tr('Запит на листування')}
            className="mx-3 mb-2 rounded-2xl bg-[var(--gc-l3)] p-3 sm:mx-4"
        >
            <p className="text-sm text-white/80">
                {tr(
                    '{name} хоче написати вам. Поки ви не відповісте й не приймете, людина не дізнається, що ви це бачили.',
                    { name },
                )}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => act('POST', '', tr('Запит прийнято'))}
                    className="btn-glow inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold disabled:opacity-60"
                >
                    <Check className="size-4" />
                    {tr('Прийняти')}
                </button>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => act('DELETE', '', tr('Запит видалено'))}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-white/[0.08] px-4 text-sm font-medium text-white hover:bg-white/15 disabled:opacity-60"
                >
                    <Trash2 className="size-4" />
                    {tr('Видалити')}
                </button>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                        act('POST', '/block', tr('Людину заблоковано'))
                    }
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-medium text-red-400 hover:bg-white/[0.08] disabled:opacity-60"
                >
                    <Ban className="size-4" />
                    {tr('Заблокувати')}
                </button>
            </div>
        </section>
    );
}

/** Поки запит не прийнято, посилання, картки й файли в повідомленнях не відкриваються. */
export function holdLinks(event: MouseEvent) {
    if (!(event.target as Element).closest('a[href], [data-file]')) return;
    event.preventDefault();
    event.stopPropagation();
    toast(tr('Прийміть запит, щоб відкривати посилання й файли.'));
}
