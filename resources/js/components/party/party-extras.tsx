import { Link, router } from '@inertiajs/react';
import {
    CalendarSync,
    Copy,
    Image as ImageIcon,
    Newspaper,
    PenTool,
    Share2,
    Star,
    Ticket,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

type Mate = {
    id: number;
    name: string;
    avatar_url: string | null;
    given: string[];
};
export type PartyExtrasData = {
    inside: boolean;
    invite_card: { image: string; text: string } | null;
    pass: boolean;
    pass_url: string | null;
    board: { id: number | null } | null;
    repeat: { on: boolean; possible: boolean } | null;
    summary: {
        post_id: number | null;
        can_post: boolean;
        consent: boolean;
        is_host: boolean;
    } | null;
    review: {
        tags: { key: string; label: string }[];
        mates: Mate[];
    } | null;
};

function failed(e: unknown) {
    toast.error(
        e instanceof Error && e.message
            ? e.message
            : tr('Не вдалося. Спробуйте ще раз.'),
    );
}

const chip =
    'inline-flex h-9 items-center gap-2 rounded-full bg-white/[0.06] px-3.5 text-sm text-white/85 ring-1 ring-white/10 hover:bg-white/10';

/** Єдина картка паті: паті-пас, картка-запрошення, тактична дошка, повтор, підсумок і оцінки тімейтів. */
export function PartyExtras({
    partyId,
    href,
    initial,
}: {
    partyId: number;
    href: string;
    initial: PartyExtrasData;
}) {
    const [data, setData] = useState(initial);
    const [passUrl, setPassUrl] = useState(initial.pass_url);

    const copy = (text: string, done: string) =>
        void navigator.clipboard
            .writeText(text)
            .then(() => toast.success(done));
    const pass = () =>
        passUrl
            ? copy(passUrl, tr('Паті-пас скопійовано'))
            : void api<{ url: string }>('POST', `/party/${partyId}/pass`)
                  .then((r) => {
                      setPassUrl(r.url);
                      copy(r.url, tr('Паті-пас скопійовано'));
                  })
                  .catch(failed);
    const share = () => {
        if (!data.invite_card) return;
        const url = `${window.location.origin}${href}`;
        const text = `${data.invite_card.text} — ${url}`;
        if (navigator.share) {
            void navigator
                .share({ title: data.invite_card.text, text, url })
                .catch(() => undefined);
        } else {
            copy(text, tr('Запрошення скопійовано'));
        }
    };
    const board = () =>
        data.board?.id
            ? router.visit(`/party/boards/${data.board.id}`)
            : void api<{ id: number }>('POST', '/party/boards', {
                  map: 'mirage',
                  party: partyId,
              })
                  .then((b) => router.visit(`/party/boards/${b.id}`))
                  .catch(failed);
    const put = (path: string, body: Record<string, unknown>) =>
        void api<PartyExtrasData>('PUT', `/party/${partyId}/${path}`, body)
            .then(setData)
            .catch(failed);
    const review = (mate: Mate, tag: string) => {
        const tags = mate.given.includes(tag)
            ? mate.given.filter((t) => t !== tag)
            : [
                  ...mate.given.filter((t) =>
                      tag === 'toxic' ? false : t !== 'toxic',
                  ),
                  tag,
              ];
        if (tags.length === 0) return;
        void api<PartyExtrasData>(
            'POST',
            `/party/${partyId}/review/${mate.id}`,
            { tags },
        )
            .then(setData)
            .catch(failed);
    };
    const summary = () =>
        void api<{ href: string }>('POST', `/party/${partyId}/summary`)
            .then((r) => router.visit(r.href))
            .catch(failed);

    const hasActions =
        data.invite_card || data.pass || data.board || data.repeat;

    return (
        <>
            {hasActions && (
                <section className="gc-solid space-y-3 rounded-2xl p-3.5 sm:p-4">
                    {data.invite_card && (
                        <img
                            src={data.invite_card.image}
                            alt={data.invite_card.text}
                            className="aspect-[1200/630] w-full rounded-xl object-cover ring-1 ring-white/10"
                            loading="lazy"
                        />
                    )}
                    <div className="flex flex-wrap gap-2">
                        {data.invite_card && (
                            <button
                                type="button"
                                onClick={share}
                                className={chip}
                            >
                                <Share2 className="size-4" />
                                {tr('Поділитися карткою')}
                            </button>
                        )}
                        {data.invite_card && (
                            <a
                                href={data.invite_card.image}
                                download={`party-${partyId}.png`}
                                className={chip}
                            >
                                <ImageIcon className="size-4" />
                                {tr('Зберегти картинку')}
                            </a>
                        )}
                        {data.pass && (
                            <button
                                type="button"
                                onClick={pass}
                                className={chip}
                            >
                                <Ticket className="size-4" />
                                {tr('Паті-пас')}
                                <Copy className="size-3.5 text-white/45" />
                            </button>
                        )}
                        {data.board && (
                            <button
                                type="button"
                                onClick={board}
                                className={chip}
                            >
                                <PenTool className="size-4" />
                                {tr('Тактична дошка')}
                            </button>
                        )}
                        {data.repeat && (
                            <button
                                type="button"
                                aria-pressed={data.repeat.on}
                                disabled={!data.repeat.possible}
                                onClick={() =>
                                    put('repeat', { on: !data.repeat?.on })
                                }
                                className={`${chip} ${data.repeat.on ? 'bg-indigo-500/25 ring-indigo-400/70' : ''} disabled:opacity-40`}
                                title={
                                    data.repeat.possible
                                        ? undefined
                                        : tr('Спершу вкажіть час паті')
                                }
                            >
                                <CalendarSync className="size-4" />
                                {data.repeat.on
                                    ? tr('Повторюється щотижня')
                                    : tr('Повторювати щотижня')}
                            </button>
                        )}
                    </div>
                    {data.pass && (
                        <p className="text-xs text-white/40">
                            {tr(
                                'Паті-пас — одне посилання на вечір: голосова кімната, тактична дошка й чат паті.',
                            )}
                        </p>
                    )}
                </section>
            )}

            {data.review && data.review.mates.length > 0 && (
                <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                    <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                        <Star className="size-5 text-indigo-300" />
                        {tr('Як зіграли тімейти?')}
                    </h2>
                    <p className="mb-2 text-sm text-white/50">
                        {tr('На профілі видно лише підсумок — без ваших імен.')}
                    </p>
                    <div className="divide-y divide-white/[0.06]">
                        {data.review.mates.map((m) => (
                            <div
                                key={m.id}
                                className="flex flex-wrap items-center gap-2 py-2"
                            >
                                <span className="min-w-0 flex-1 truncate text-white">
                                    {m.name}
                                </span>
                                {data.review!.tags.map((t) => (
                                    <button
                                        key={t.key}
                                        type="button"
                                        aria-pressed={m.given.includes(t.key)}
                                        onClick={() => review(m, t.key)}
                                        className={`h-8 rounded-full px-3 text-sm ring-1 ${
                                            m.given.includes(t.key)
                                                ? t.key === 'toxic'
                                                    ? 'bg-rose-500/20 text-rose-100 ring-rose-400/60'
                                                    : 'bg-emerald-500/20 text-emerald-100 ring-emerald-400/60'
                                                : 'bg-white/[0.05] text-white/70 ring-white/10'
                                        }`}
                                    >
                                        {tr(t.label)}
                                    </button>
                                ))}
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {data.summary && (
                <section className="gc-solid flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5 sm:p-4">
                    <div className="min-w-0">
                        <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                            <Newspaper className="size-5 text-indigo-300" />
                            {tr('Підсумок паті')}
                        </h2>
                        <p className="text-sm text-white/50">
                            {data.summary.is_host
                                ? tr(
                                      'Хто був і скільки грали — у вашу стрічку. Лише тих, хто погодився.',
                                  )
                                : tr(
                                      'Автор може опублікувати підсумок у стрічці.',
                                  )}
                        </p>
                    </div>
                    {data.summary.post_id ? (
                        <Link
                            href={`/posts/${data.summary.post_id}`}
                            className={chip}
                        >
                            {tr('Відкрити підсумок')}
                        </Link>
                    ) : data.summary.is_host ? (
                        <button
                            type="button"
                            disabled={!data.summary.can_post}
                            onClick={summary}
                            className="gc-pill-primary"
                        >
                            {tr('Опублікувати підсумок')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            aria-pressed={data.summary.consent}
                            onClick={() =>
                                put('summary-consent', {
                                    ok: !data.summary?.consent,
                                })
                            }
                            className={`${chip} ${data.summary.consent ? 'bg-indigo-500/25 ring-indigo-400/70' : ''}`}
                        >
                            {data.summary.consent
                                ? tr('Мене можна згадати')
                                : tr('Згадати мене в підсумку')}
                        </button>
                    )}
                </section>
            )}
        </>
    );
}
