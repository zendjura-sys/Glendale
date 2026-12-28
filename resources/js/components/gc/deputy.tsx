import { router } from '@inertiajs/react';
import { UserCog } from 'lucide-react';
import { useState } from 'react';
import { btnGhost, btnPrimary } from '@/components/families/ui';
import { selectClass } from '@/components/gc/admin';
import { inputClass } from '@/components/servers/server-form';
import { plural } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

export type DeputyData = {
    leader: boolean;
    max_days: number;
    current: {
        user: UserCard | null;
        to: string;
        permissions: string[];
    } | null;
    permissions: { key: string; label: string; money: boolean }[];
    /** Лідер записав відпустку до цього дня. */
    absence_to: string | null;
};

const day = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
    });

const kyivDay = (plus = 0) =>
    new Date(Date.now() + plus * 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Europe/Kyiv',
    });

/** «Заступник на час»: лідер передає вибрані права до певного дня, ранг не змінюється. */
export function DeputyPanel({
    kind,
    id,
    data,
    people,
}: {
    kind: 'family' | 'clan';
    id: number;
    data: DeputyData;
    people: { id: number; name: string }[];
}) {
    const url = `/deputy/${kind}/${id}`;
    const { current } = data;
    const [open, setOpen] = useState(false);
    const [user, setUser] = useState('');
    const [to, setTo] = useState(() => data.absence_to ?? kyivDay(6));
    const [rights, setRights] = useState(() =>
        data.permissions.filter((p) => !p.money).map((p) => p.key),
    );
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const options = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
        onError: setErrors,
        onSuccess: () => {
            setErrors({});
            setOpen(false);
        },
    };
    const name =
        people.find((p) => p.id === current?.user?.id)?.name ??
        current?.user?.name ??
        '';

    return (
        <section
            className="gc-solid space-y-3 rounded-2xl p-3 shadow-none!"
            data-deputy
        >
            <div className="flex flex-wrap items-center gap-3">
                <UserCog
                    className="size-5 shrink-0 text-[var(--gc-text-2)]"
                    aria-hidden
                />
                <div className="min-w-0 flex-1 basis-52">
                    <div className="text-sm font-semibold text-[var(--gc-text)]">
                        {current
                            ? data.leader
                                ? tr('{name} — заступник до {date}', {
                                      name,
                                      date: day(current.to),
                                  })
                                : tr('Ви заступник до {date}', {
                                      date: day(current.to),
                                  })
                            : data.absence_to
                              ? tr('Ви їдете. Хто замість вас?')
                              : tr('Заступник на час')}
                    </div>
                    {current ? (
                        <details className="text-xs text-[var(--gc-text-2)]">
                            <summary className="w-fit cursor-pointer py-1">
                                {current.permissions.length}{' '}
                                {plural(current.permissions.length, [
                                    'право',
                                    'права',
                                    'прав',
                                ])}
                            </summary>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                {current.permissions.map((p) => (
                                    <li key={p}>{tr(p)}</li>
                                ))}
                            </ul>
                        </details>
                    ) : (
                        <p className="text-xs text-[var(--gc-text-2)]">
                            {tr(
                                'Передайте права до певного дня. Ранг не зміниться, права зникнуть самі.',
                            )}
                        </p>
                    )}
                </div>
                {current ? (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => router.delete(url, options)}
                        className={btnGhost}
                    >
                        {data.leader ? tr('Завершити') : tr('Відмовитися')}
                    </button>
                ) : (
                    <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpen(!open)}
                        className={data.absence_to ? btnPrimary : btnGhost}
                    >
                        {open ? tr('Згорнути') : tr('Обрати людину')}
                    </button>
                )}
            </div>

            {open && !current && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.post(
                            url,
                            { user_id: Number(user), to, permissions: rights },
                            options,
                        );
                    }}
                    className="space-y-3"
                >
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs text-[var(--gc-text-2)]">
                            {tr('Хто')}
                            <select
                                required
                                value={user}
                                onChange={(e) => setUser(e.target.value)}
                                className={cn(selectClass, 'mt-1 h-10 w-full')}
                            >
                                <option value="">{tr('Оберіть…')}</option>
                                {people.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="block text-xs text-[var(--gc-text-2)]">
                            {tr('Останній день')}
                            <input
                                type="date"
                                required
                                min={kyivDay()}
                                max={kyivDay(data.max_days - 1)}
                                value={to}
                                onChange={(e) => setTo(e.target.value)}
                                className={cn(inputClass, 'mt-1 h-10')}
                            />
                        </label>
                    </div>
                    <fieldset>
                        <legend className="text-xs text-[var(--gc-text-2)]">
                            {tr('Що зможе')}
                        </legend>
                        <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
                            {data.permissions.map((p) => (
                                <label
                                    key={p.key}
                                    className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm"
                                >
                                    <input
                                        type="checkbox"
                                        checked={rights.includes(p.key)}
                                        onChange={(e) =>
                                            setRights(
                                                e.target.checked
                                                    ? [...rights, p.key]
                                                    : rights.filter(
                                                          (k) => k !== p.key,
                                                      ),
                                            )
                                        }
                                        className="size-4 shrink-0 accent-gc-indigo"
                                    />
                                    <span>
                                        {tr(p.label)}
                                        {p.money && (
                                            <span className="block text-xs text-amber-400">
                                                {tr(
                                                    'Гроші. Позначайте, лише якщо довіряєте',
                                                )}
                                            </span>
                                        )}
                                    </span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    {Object.values(errors)[0] && (
                        <p role="alert" className="text-sm text-red-400">
                            {Object.values(errors)[0]}
                        </p>
                    )}
                    <button
                        type="submit"
                        disabled={busy}
                        className={btnPrimary}
                    >
                        {tr('Передати права')}
                    </button>
                </form>
            )}
        </section>
    );
}
