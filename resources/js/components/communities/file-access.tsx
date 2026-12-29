import { router, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { Toggle } from '@/components/gc/admin';
import { GcSegmented } from '@/components/gc/gc-segmented';
import { UserAvatar } from '@/components/gc/user-avatar';
import { formatBytes } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { UserCard } from '@/types';

export type FileAccessData = {
    on: boolean;
    upload: string;
    view: string;
    used: number;
    total: number;
    blocked: UserCard[];
};

/** Доступ до файлів: розділ увімкнено чи ні, хто додає, хто завантажує, у кого доступ забрали. */
export function FileAccess({
    base,
    access,
}: {
    base: string;
    access: FileAccessData;
}) {
    const person = useForm({ username: '', blocked: true });
    // Кожна зміна зберігається одразу: забраний доступ не має чекати на кнопку.
    const save = (change: Partial<FileAccessData>) =>
        router.put(
            `${base}/settings`,
            {
                on: access.on,
                upload: access.upload,
                view: access.view,
                ...change,
            },
            { preserveScroll: true, preserveState: true },
        );
    const revoke = (event: FormEvent) => {
        event.preventDefault();
        person.put(`${base}/person`, {
            preserveScroll: true,
            onSuccess: () => {
                person.reset();
                toast.success(tr('Доступ забрано.'));
            },
        });
    };

    return (
        <section
            aria-label={tr('Доступ до файлів')}
            className="gc-solid space-y-5 rounded-2xl p-4 sm:p-5"
        >
            <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <p className="font-medium text-white">
                        {tr('Обмін файлами')}
                    </p>
                    <p className="mt-0.5 text-sm text-white/55">
                        {access.on
                            ? tr(
                                  'Увімкнено. Файли бачать ті, кого обрано нижче.',
                              )
                            : tr(
                                  'Вимкнено: файли бачать лише керівники. Самі файли нікуди не зникають.',
                              )}
                    </p>
                </div>
                <Toggle
                    checked={access.on}
                    onChange={(on) => save({ on })}
                    label={tr('Обмін файлами')}
                />
            </div>

            {access.on && (
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <p className="mb-2 text-sm text-white/70">
                            {tr('Хто додає')}
                        </p>
                        <GcSegmented
                            value={access.upload}
                            onChange={(upload) => save({ upload })}
                            options={[
                                { key: 'members', label: tr('Учасники') },
                                { key: 'managers', label: tr('Керівники') },
                            ]}
                        />
                    </div>
                    <div>
                        <p className="mb-2 text-sm text-white/70">
                            {tr('Хто завантажує')}
                        </p>
                        <GcSegmented
                            value={access.view}
                            onChange={(view) => save({ view })}
                            options={[
                                { key: 'members', label: tr('Учасники') },
                                { key: 'everyone', label: tr('Усі') },
                            ]}
                        />
                    </div>
                </div>
            )}

            <div>
                <p className="text-sm font-medium text-white">
                    {tr('Забрати доступ в людини')}
                </p>
                <p className="mt-0.5 text-xs text-white/50">
                    {tr(
                        'Людина лишається в спільноті, але не бачить файлів і не додає нових.',
                    )}
                </p>
                <form onSubmit={revoke} className="mt-2 flex gap-2">
                    <input
                        value={person.data.username}
                        onChange={(e) =>
                            person.setData('username', e.target.value)
                        }
                        placeholder={tr('Нік')}
                        aria-label={tr('Нік')}
                        maxLength={64}
                        className="input-glass h-11 min-w-0 flex-1 rounded-xl px-3.5 text-sm text-white placeholder:text-white/30 focus:outline-none"
                    />
                    <button
                        type="submit"
                        disabled={
                            person.processing || !person.data.username.trim()
                        }
                        className="gc-solid-2 h-11 rounded-xl px-4 text-sm font-medium text-white/80 hover:text-white disabled:opacity-50"
                    >
                        {tr('Забрати')}
                    </button>
                </form>
                {person.errors.username && (
                    <p role="alert" className="mt-1 text-xs text-red-400">
                        {person.errors.username}
                    </p>
                )}
                {access.blocked.length > 0 && (
                    <ul className="mt-3 space-y-2">
                        {access.blocked.map((user) => (
                            <li
                                key={user.id}
                                className="flex items-center gap-2.5 text-sm text-white/85"
                            >
                                <UserAvatar user={user} size="xs" />
                                <span className="min-w-0 flex-1 truncate">
                                    {user.name}
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.put(
                                            `${base}/person`,
                                            {
                                                username: user.username,
                                                blocked: false,
                                            },
                                            {
                                                preserveScroll: true,
                                                preserveState: true,
                                            },
                                        )
                                    }
                                    className="rounded-lg px-2.5 py-1.5 text-sky-400 hover:text-white"
                                >
                                    {tr('Повернути доступ')}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <p className="text-xs text-white/45">
                {tr('Зайнято {used} з {total}', {
                    used: formatBytes(access.used),
                    total: formatBytes(access.total),
                })}
            </p>
        </section>
    );
}
