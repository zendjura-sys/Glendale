import { router, useForm } from '@inertiajs/react';
import { Check, Handshake } from 'lucide-react';
import { useState } from 'react';
import { ServerVerifiedBadge } from '@/components/servers/server-verified';
import { FieldError } from '@/components/servers/server-form';
import { Button } from '@/components/ui/button';
import { formatText } from '@/components/gc/inline-format';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type PartnershipData = {
    is_owner: boolean;
    verified: boolean;
    active: boolean;
    since: string | null;
    application: {
        status: 'pending' | 'active' | 'rejected' | 'revoked' | 'withdrawn';
        message: string;
        review_note: string | null;
        created_at: string;
        reviewed_at: string | null;
    } | null;
};

/** Знак партнера GameCon. Окремий від позначки «Реклама»: за нього не платять. */
export function ServerPartnerBadge({ className }: { className?: string }) {
    return (
        <span
            title={tr(
                'Партнер GameCon: адміністрація сервера сама додає новини й події. Партнерство безкоштовне, це не реклама.',
            )}
            className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-chip bg-sky-400/10 px-2 py-0.5 text-xs font-semibold text-sky-400',
                className,
            )}
        >
            <Handshake className="size-3.5" />
            {tr('Партнер')}
        </span>
    );
}

/** Кабінет власника → «Партнерство»: умови, заявка, рішення й вихід. */
export function ServerPartnershipPanel({
    slug,
    data,
}: {
    slug: string;
    data: PartnershipData;
}) {
    const [busy, setBusy] = useState(false);
    const form = useForm({ message: '' });
    const app = data.application;
    const pending = app?.status === 'pending';
    const leave = () => {
        if (
            !window.confirm(
                data.active
                    ? tr('Вийти з партнерства? Знак зникне одразу.')
                    : tr('Відкликати заявку?'),
            )
        )
            return;
        setBusy(true);
        router.delete(`/servers/${slug}/partnership`, {
            preserveScroll: true,
            onFinish: () => setBusy(false),
        });
    };

    return (
        <section className="gc-solid space-y-4 rounded-[20px] p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                    <Handshake className="size-5 text-sky-400" />
                    {tr('Партнерство з GameCon')}
                </h2>
                {data.active && <ServerPartnerBadge />}
            </div>
            <ul className="space-y-1.5 text-sm text-white/75">
                {[
                    tr('Знак партнера в каталозі й на сторінці сервера'),
                    tr('Офіційні новини із заголовком'),
                    tr('Події від імені адміністрації сервера'),
                    tr('Блок «Сім’ї цього сервера» вище на сторінці'),
                ].map((line) => (
                    <li key={line} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                        {line}
                    </li>
                ))}
            </ul>
            <p className="gc-solid-2 rounded-xl p-3 text-sm text-white/60">
                {tr(
                    'Партнерство безкоштовне. Воно не піднімає сервер у каталозі: для цього є просування з позначкою «Реклама».',
                )}
            </p>

            {app && !data.active && (
                <div className="gc-solid-2 space-y-1 rounded-xl p-3 text-sm">
                    <p className="font-semibold text-white">
                        {app.status === 'pending' && tr('Заявка на розгляді')}
                        {app.status === 'active' &&
                            tr('Знак схований: сервер зараз не підтверджено')}
                        {app.status === 'rejected' && tr('Заявку відхилено')}
                        {app.status === 'revoked' &&
                            tr('Партнерство завершено')}
                        {app.status === 'withdrawn' && tr('Ви вийшли самі')}
                        <span className="ml-2 text-xs font-normal text-white/45">
                            {timeAgo(app.reviewed_at ?? app.created_at)}
                        </span>
                    </p>
                    {app.review_note && (
                        <p className="text-white/70">
                            {tr('Причина:')} {formatText(app.review_note)}
                        </p>
                    )}
                    {pending && (
                        <p className="whitespace-pre-line text-white/60">
                            {app.message}
                        </p>
                    )}
                </div>
            )}

            {!data.is_owner ? (
                <p className="text-sm text-white/55">
                    {tr('Заявку подає власник сервера.')}
                </p>
            ) : data.active || pending || app?.status === 'active' ? (
                <Button variant="outline" disabled={busy} onClick={leave}>
                    {pending ? tr('Відкликати заявку') : tr('Вийти')}
                </Button>
            ) : !data.verified ? (
                <p className="flex items-start gap-2 text-sm text-white/70">
                    <ServerVerifiedBadge className="mt-0.5" />
                    {tr(
                        'Спершу підтвердьте сервер на його сторінці: партнерами стають лише підтверджені.',
                    )}
                </p>
            ) : (
                <form
                    className="space-y-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(`/servers/${slug}/partnership`, {
                            preserveScroll: true,
                            onSuccess: () => form.reset(),
                        });
                    }}
                >
                    <label className="block text-sm text-white/70">
                        {tr('Розкажіть про сервер')}
                        <textarea
                            value={form.data.message}
                            onChange={(e) =>
                                form.setData('message', e.target.value)
                            }
                            rows={4}
                            maxLength={1000}
                            placeholder={tr(
                                'Скільки працюєте, хто веде новини, які події плануєте',
                            )}
                            className="input-glass mt-1.5 w-full rounded-control px-3 py-2 text-sm text-white placeholder:text-white/40"
                        />
                    </label>
                    <FieldError message={form.errors.message} />
                    <Button
                        disabled={
                            form.processing ||
                            form.data.message.trim().length < 20
                        }
                    >
                        {tr('Подати заявку')}
                    </Button>
                </form>
            )}
        </section>
    );
}
