import { formatText } from '@/components/gc/inline-format';
import { Head, router } from '@inertiajs/react';
import { Hourglass, Lock, Mail, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api } from '@/lib/api';
import { LOCALE, tr } from '@/lib/i18n';
import type { UserCard } from '@/types';

type Capsule = {
    id: number;
    to_type: 'self' | 'user' | 'family';
    to: string | null;
    author: UserCard;
    open_at: string;
    opened: boolean;
    body: string | null;
    mine: boolean;
};

type Props = {
    received: Capsule[];
    waiting: number;
    sent: Capsule[];
    friends: UserCard[];
    families: { id: number; name: string; tag: string }[];
};

const date = (iso: string): string =>
    new Date(iso).toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });

/** Капсула часу: лист собі, другу чи сім’ї, що відкриється через місяць, рік чи в річницю сім’ї. */
export default function CapsulesPage({
    received,
    waiting,
    sent,
    friends,
    families,
}: Props) {
    const [to, setTo] = useState<'self' | 'user' | 'family'>('self');
    const [toId, setToId] = useState<number | ''>('');
    const [when, setWhen] = useState('year');
    const [day, setDay] = useState('');
    const [body, setBody] = useState('');
    const [busy, setBusy] = useState(false);

    const send = (): void => {
        setBusy(true);
        void api('POST', '/capsules', {
            to_type: to,
            to_id: to === 'self' ? null : toId || null,
            body,
            when: when === 'date' ? day : when,
        })
            .then(() => {
                toast.success(
                    tr('Капсулу закрито. Відкриється в обраний день.'),
                );
                setBody('');
                router.reload();
            })
            .catch((e: Error) =>
                toast.error(e.message || tr('Не вдалося зберегти')),
            )
            .finally(() => setBusy(false));
    };
    const remove = (id: number): void => {
        void api('DELETE', `/capsules/${id}`).then(() => router.reload());
    };

    return (
        <>
            <Head title={tr('Капсула часу')} />
            <div className="mx-auto max-w-3xl space-y-3.5">
                <section className="gc-solid space-y-3 rounded-2xl p-5">
                    <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-white">
                        <Hourglass className="size-6 text-amber-300" />{' '}
                        {tr('Капсула часу')}
                    </h1>
                    <p className="text-sm text-white/55">
                        {tr(
                            'Напишіть лист у майбутнє. До дня відкриття його не прочитає ніхто, крім вас.',
                        )}
                    </p>
                    <div
                        className="flex flex-wrap gap-1.5"
                        role="radiogroup"
                        aria-label={tr('Кому')}
                    >
                        {(
                            [
                                ['self', 'Собі'],
                                ['user', 'Другу'],
                                ['family', 'Сім’ї'],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                role="radio"
                                aria-checked={to === key}
                                disabled={
                                    key === 'family' && families.length === 0
                                }
                                onClick={() => {
                                    setTo(key);
                                    setToId('');
                                    if (
                                        key !== 'family' &&
                                        when === 'anniversary'
                                    )
                                        setWhen('year');
                                }}
                                className={`gc-chip text-xs ring-1 ${to === key ? 'bg-[color-mix(in_oklab,var(--gc-accent)_30%,transparent)] text-white ring-[var(--gc-accent)]' : 'bg-white/[0.05] ring-white/10'}`}
                            >
                                {tr(label)}
                            </button>
                        ))}
                    </div>
                    {to !== 'self' && (
                        <select
                            value={toId}
                            onChange={(e) =>
                                setToId(Number(e.target.value) || '')
                            }
                            aria-label={
                                to === 'user' ? tr('Друг') : tr('Сім’я')
                            }
                            className="w-full rounded-xl bg-white/[0.05] px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-[var(--gc-accent)]"
                        >
                            <option value="">
                                {to === 'user'
                                    ? tr('Оберіть друга')
                                    : tr('Оберіть сім’ю')}
                            </option>
                            {to === 'user'
                                ? friends.map((f) => (
                                      <option key={f.id} value={f.id}>
                                          {f.name}
                                      </option>
                                  ))
                                : families.map((f) => (
                                      <option key={f.id} value={f.id}>
                                          [{f.tag}] {f.name}
                                      </option>
                                  ))}
                        </select>
                    )}
                    <textarea
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        maxLength={2000}
                        rows={5}
                        placeholder={tr('Привіт з минулого! Пам’ятаєш, як…')}
                        aria-label={tr('Текст листа')}
                        className="w-full rounded-xl bg-white/[0.05] px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-[var(--gc-accent)]"
                    />
                    <div
                        className="flex flex-wrap items-center gap-1.5"
                        role="radiogroup"
                        aria-label={tr('Коли відкрити')}
                    >
                        {(
                            [
                                ['month', 'Через місяць'],
                                ['year', 'Через рік'],
                                ...(to === 'family'
                                    ? ([
                                          ['anniversary', 'У річницю сім’ї'],
                                      ] as const)
                                    : []),
                                ['date', 'Свою дату'],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                role="radio"
                                aria-checked={when === key}
                                onClick={() => setWhen(key)}
                                className={`gc-chip text-xs ring-1 ${when === key ? 'bg-[color-mix(in_oklab,var(--gc-accent)_30%,transparent)] text-white ring-[var(--gc-accent)]' : 'bg-white/[0.05] ring-white/10'}`}
                            >
                                {tr(label)}
                            </button>
                        ))}
                        {when === 'date' && (
                            <input
                                type="date"
                                value={day}
                                onChange={(e) => setDay(e.target.value)}
                                aria-label={tr('Дата відкриття')}
                                className="rounded-xl bg-white/[0.05] px-3 py-1.5 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-[var(--gc-accent)]"
                            />
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={send}
                        disabled={
                            busy ||
                            body.trim() === '' ||
                            (to !== 'self' && toId === '') ||
                            (when === 'date' && day === '')
                        }
                        className="gc-pill-primary inline-flex items-center gap-2"
                    >
                        <Lock className="size-4" /> {tr('Закрити капсулу')}
                    </button>
                </section>

                <section className="gc-solid space-y-2 rounded-2xl p-5">
                    <h2 className="font-semibold text-white">
                        {tr('Відкриті для мене')}
                    </h2>
                    {waiting > 0 && (
                        <p className="text-sm text-amber-200/80">
                            {tr(
                                'Ще закритих для вас: {n}. Відкриються в свій день.',
                                { n: waiting },
                            )}
                        </p>
                    )}
                    {received.length === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr('Поки жодна капсула не відкрилася.')}
                        </p>
                    ) : (
                        received.map((c) => (
                            <article
                                key={c.id}
                                className="rounded-xl bg-white/[0.04] p-3"
                            >
                                <header className="mb-1.5 flex items-center gap-2 text-sm">
                                    <UserAvatar
                                        user={c.author}
                                        size="sm"
                                        showOnline={false}
                                    />
                                    <span className="font-medium text-white">
                                        {c.author.name}
                                    </span>
                                    <span className="ml-auto text-xs text-white/45">
                                        {date(c.open_at)}
                                    </span>
                                </header>
                                <p className="text-sm whitespace-pre-line text-white/85">
                                    {formatText(c.body)}
                                </p>
                            </article>
                        ))
                    )}
                </section>

                <section className="gc-solid space-y-2 rounded-2xl p-5">
                    <h2 className="font-semibold text-white">
                        {tr('Мої капсули')}
                    </h2>
                    {sent.length === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr('Ви ще не закривали капсул.')}
                        </p>
                    ) : (
                        sent.map((c) => (
                            <div
                                key={c.id}
                                className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3 text-sm"
                            >
                                {c.opened ? (
                                    <Mail className="size-4 text-emerald-300" />
                                ) : (
                                    <Lock className="size-4 text-white/40" />
                                )}
                                <span className="flex-1 truncate text-white/85">
                                    {c.to_type === 'self' ? tr('Собі') : c.to} ·{' '}
                                    {formatText(c.body)}
                                </span>
                                <span className="text-xs text-white/45">
                                    {c.opened
                                        ? tr('Відкрита')
                                        : tr('Відкриється {date}', {
                                              date: date(c.open_at),
                                          })}
                                </span>
                                {!c.opened && (
                                    <button
                                        type="button"
                                        onClick={() => remove(c.id)}
                                        aria-label={tr('Видалити капсулу')}
                                        className="text-white/40 hover:text-red-300"
                                    >
                                        <Trash2 className="size-4" />
                                    </button>
                                )}
                            </div>
                        ))
                    )}
                </section>
            </div>
        </>
    );
}
