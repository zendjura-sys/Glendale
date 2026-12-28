import { Deferred, Head, Link, router, useForm } from '@inertiajs/react';
import {
    CalendarClock,
    CircleCheck,
    CloudDownload,
    ExternalLink,
    History,
    Laptop,
    LoaderCircle,
    Monitor,
    Smartphone,
    Terminal,
    TriangleAlert,
    Undo2,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/gc/admin';
import { ListSkeleton } from '@/components/gc/skeletons';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { dayTime, timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Run = {
    state: 'running' | 'done' | 'failed';
    action: 'update' | 'rollback';
    by: 'site' | 'console';
    started_at: string;
    finished_at: string | null;
    from: string;
    to: string;
    version?: string;
};
type Status = {
    pending: boolean;
    running: boolean;
    last: Run | null;
    history: Run[];
    log: string;
    step: number;
    planned_at: number | null;
};
type Build = {
    platform: 'apk' | 'windows' | 'macos' | 'linux';
    version: string;
    url: string;
    built_at: string;
    site: string | null;
};
type Props = {
    ready: boolean;
    owner: boolean;
    two_factor: boolean;
    nick: string;
    current: string | null;
    version: string;
    status: Status;
    news?: string[] | null;
    builds?: Build[] | null;
};

const runText = (run: Run) =>
    run.action === 'rollback'
        ? run.state === 'done'
            ? tr('Повернуто попередню версію')
            : tr('Не вдалося повернути попередню версію')
        : run.state === 'done'
          ? tr('Сайт оновлено')
          : tr('Оновлення не вдалося, працює попередня версія');

/** Адмінка → Оновлення сайту: оновити, повернути попередню версію, журнал. Запускає лише власник сервера. */
export default function AdminUpdate(props: Props) {
    const { ready, owner, two_factor, nick, current, version, news, builds } =
        props;
    const [status, setStatus] = useState(props.status);
    const [closed, setClosed] = useState(false);
    const [ask, setAsk] = useState<Run['action'] | null>(null);
    const log = useRef<HTMLPreElement>(null);
    const busy = status.pending || status.running;
    useEffect(() => setStatus(props.status), [props.status]);

    // Поки йде оновлення — питаємо стан кожні 3 секунди. На час заміни сайт закритий, тоді просто чекаємо далі.
    useEffect(() => {
        if (!busy) return;
        const timer = window.setInterval(async () => {
            try {
                const response = await fetch('/admin/update/status', {
                    headers: { Accept: 'application/json' },
                });
                if (!response.ok) throw new Error();
                const next = (await response.json()) as Status;
                setClosed(false);
                setStatus(next);
                if (!next.pending && !next.running)
                    router.reload({
                        only: ['current', 'version', 'news', 'status'],
                    });
            } catch {
                setClosed(true);
            }
        }, 3000);
        return () => window.clearInterval(timer);
    }, [busy]);
    useEffect(() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight;
    }, [status.log]);

    const last = status.last;

    return (
        <>
            <Head title={tr('Оновлення сайту — Адмін-панель')} />
            <PageHeader
                title={tr('Оновлення сайту')}
                description={tr(
                    'Сервер сам зробить копію бази, збере нову версію, замінить сайт і перевірить його в браузері. Якщо щось піде не так — поверне попередню версію.',
                )}
                actions={
                    owner && two_factor ? (
                        <>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setAsk('rollback')}
                                className="gc-solid-2 inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium disabled:opacity-50"
                            >
                                <Undo2 className="size-4" />
                                {tr('Повернути попередню')}
                            </button>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setAsk('update')}
                                className="btn-glow inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
                            >
                                <CloudDownload className="size-4" />
                                {tr('Оновити сайт')}
                            </button>
                        </>
                    ) : undefined
                }
            />

            <div className="space-y-4">
                {!ready && (
                    <section className="gc-solid rounded-2xl p-4 sm:p-5">
                        <h2 className="font-display text-base font-semibold">
                            {tr('Кнопку ще не увімкнено на сервері')}
                        </h2>
                        <p className="mt-1.5 max-w-prose text-sm text-(--gc-text-2)">
                            {tr(
                                'Сайт навмисне не може сам змінювати свій код. Один раз виконайте на сервері цю команду — вона поставить службу оновлення й запише, хто власник.',
                            )}
                        </p>
                        <pre className="gc-solid-2 mt-3 overflow-x-auto rounded-xl p-3 font-mono text-xs">
                            sudo bash /var/www/gamecon/deploy/update/install.sh{' '}
                            {nick}
                        </pre>
                        <p className="mt-2 text-sm text-(--gc-text-2)">
                            {tr(
                                'Після цього з’явиться і коротка команда для сервера: gamecon-update.',
                            )}
                        </p>
                    </section>
                )}
                {ready && !owner && (
                    <p className="gc-solid rounded-2xl p-4 text-sm">
                        {tr(
                            'Оновлювати сайт може лише власник. Тут ви бачите стан і журнал.',
                        )}
                    </p>
                )}
                {owner && !two_factor && (
                    <p className="gc-solid rounded-2xl p-4 text-sm">
                        {tr('Спершу увімкніть двоетапний вхід:')}{' '}
                        <Link href="/settings/security" className="underline">
                            {tr('Безпека акаунта')}
                        </Link>
                    </p>
                )}

                <section className="gc-solid rounded-2xl p-4 sm:p-5">
                    <h2 className="font-display text-base font-semibold">
                        {tr('Зараз працює')}
                    </h2>
                    <p className="mt-1.5 text-lg font-semibold">{version}</p>
                    <p className="mt-1 text-sm wrap-anywhere text-(--gc-text-2)">
                        {current ?? tr('Версію не записано')}
                    </p>
                    <div role="status" className="mt-3 text-sm">
                        {busy ? (
                            <span className="flex items-center gap-2">
                                <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" />
                                {closed
                                    ? tr(
                                          'Сайт на мить закрито: замінюються файли.',
                                      )
                                    : status.pending
                                      ? tr('Чекаємо, поки сервер почне…')
                                      : tr(
                                            'Іде оновлення. Сторінку можна закрити.',
                                        )}
                            </span>
                        ) : (
                            last && (
                                <span className="flex items-center gap-2">
                                    {last.state === 'done' ? (
                                        <CircleCheck className="size-4 shrink-0 text-emerald-400" />
                                    ) : (
                                        <TriangleAlert className="size-4 shrink-0 text-amber-400" />
                                    )}
                                    {runText(last)}
                                    {last.finished_at &&
                                        ` · ${timeAgo(last.finished_at)}`}
                                </span>
                            )
                        )}
                    </div>
                    {status.running && status.last?.action === 'update' && (
                        <Steps step={status.step} />
                    )}
                </section>

                {!!status.planned_at && !busy && (
                    <section className="gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-4 sm:p-5">
                        <CalendarClock className="size-5 shrink-0 text-[var(--gc-accent)]" />
                        <p className="min-w-0 flex-1 basis-56 text-sm">
                            <span className="block font-semibold">
                                {tr('Оновлення заплановано: {time}', {
                                    time: dayTime(
                                        new Date(
                                            status.planned_at * 1000,
                                        ).toISOString(),
                                    ),
                                })}
                            </span>
                            <span className="text-(--gc-text-2)">
                                {tr(
                                    'За 15 хвилин до нього люди побачать оголошення, за хвилину до нього воно зникне.',
                                )}
                            </span>
                        </p>
                        {owner && (
                            <button
                                type="button"
                                onClick={() =>
                                    router.delete('/admin/update/plan', {
                                        preserveScroll: true,
                                    })
                                }
                                className="gc-solid-2 h-11 rounded-xl px-4 text-sm font-medium"
                            >
                                {tr('Скасувати')}
                            </button>
                        )}
                    </section>
                )}

                {builds && builds.length > 0 && <Builds items={builds} />}

                {ready && !busy && (
                    <section className="gc-solid rounded-2xl p-4 sm:p-5">
                        <h2 className="mb-2 font-display text-base font-semibold">
                            {tr('Що додасть оновлення')}
                        </h2>
                        <Deferred
                            data="news"
                            fallback={<ListSkeleton rows={3} />}
                        >
                            <News items={news} />
                        </Deferred>
                    </section>
                )}

                {status.log && (
                    <section className="gc-solid rounded-2xl p-4 sm:p-5">
                        <h2 className="mb-2 font-display text-base font-semibold">
                            {tr('Журнал останнього запуску')}
                        </h2>
                        <pre
                            ref={log}
                            tabIndex={0}
                            aria-label={tr('Журнал останнього запуску')}
                            data-lenis-prevent
                            className="gc-solid-2 max-h-80 overflow-auto rounded-xl p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap"
                        >
                            {status.log}
                        </pre>
                    </section>
                )}

                {status.history.length > 0 && (
                    <section className="gc-solid rounded-2xl p-4 sm:p-5">
                        <h2 className="mb-1 flex items-center gap-2 font-display text-base font-semibold">
                            <History className="size-4 text-(--gc-text-2)" />
                            {tr('Історія')}
                        </h2>
                        <ul className="divide-y divide-(--gc-hairline) text-sm">
                            {status.history.map((run) => (
                                <li key={run.started_at} className="py-2.5">
                                    <span className="flex flex-wrap justify-between gap-x-3">
                                        <span className="font-medium">
                                            {runText(run)}
                                        </span>
                                        <span className="text-(--gc-text-2)">
                                            {timeAgo(run.started_at)} ·{' '}
                                            {run.by === 'site'
                                                ? tr('з адмінки')
                                                : tr('із сервера')}
                                        </span>
                                    </span>
                                    <span className="mt-0.5 block wrap-anywhere text-(--gc-text-2)">
                                        {run.version && `${run.version} · `}
                                        {run.to}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>

            <Confirm action={ask} onClose={() => setAsk(null)} />
        </>
    );
}

/** Кроки оновлення простими словами; подробиці — у журналі нижче. */
function Steps({ step }: { step: number }) {
    const names = [
        tr('Копія бази'),
        tr('Збірка нової версії'),
        tr('Заміна файлів'),
        tr('Перевірка в браузері'),
    ];
    return (
        <ol className="mt-4 grid gap-2 sm:grid-cols-4">
            {names.map((name, i) => (
                <li
                    key={name}
                    aria-current={i === step ? 'step' : undefined}
                    className={cn(
                        'flex items-center gap-2 text-sm sm:flex-col sm:items-start',
                        i > step && 'text-(--gc-text-2)',
                        i === step && 'font-semibold',
                    )}
                >
                    <span
                        className={cn(
                            'h-1.5 w-8 shrink-0 rounded-full sm:w-full',
                            i < step && 'bg-emerald-400',
                            i === step &&
                                'bg-primary motion-safe:animate-pulse',
                            i > step && 'bg-white/15',
                        )}
                    />
                    {name}
                </li>
            ))}
        </ol>
    );
}

/** Нові збірки застосунків на GitHub. Блок є лише тоді, коли є що викласти. */
function Builds({ items }: { items: Build[] }) {
    const names: Record<Build['platform'], [string, LucideIcon]> = {
        apk: ['Android', Smartphone],
        windows: ['Windows', Monitor],
        macos: ['macOS', Laptop],
        linux: ['Linux', Terminal],
    };
    return (
        <section className="gc-solid rounded-2xl p-4 sm:p-5">
            <h2 className="font-display text-base font-semibold">
                {tr('Вийшли нові версії застосунків')}
            </h2>
            <p className="mt-1 text-sm text-(--gc-text-2)">
                {tr(
                    'Завантажте файл із GitHub (потрібен вхід у ваш акаунт) і викладіть його на сайт — кнопка зникне сама.',
                )}{' '}
                <Link href="/admin/design" className="underline">
                    {tr('Завантажити файл')}
                </Link>
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {items.map((b) => {
                    const [name, Icon] = names[b.platform];
                    return (
                        <li key={b.platform} className="flex gap-1.5">
                            <a
                                href={b.url}
                                target="_blank"
                                rel="noreferrer"
                                className="gc-solid-2 flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-3.5 py-2 hover:bg-white/[0.12]"
                            >
                                <Icon className="size-5 shrink-0" />
                                <span className="min-w-0 flex-1 text-sm">
                                    <span className="block font-semibold">
                                        {name} {b.version}
                                    </span>
                                    <span className="block text-(--gc-text-2)">
                                        {b.site
                                            ? tr('На сайті: {v}', {
                                                  v: b.site,
                                              })
                                            : timeAgo(b.built_at)}
                                    </span>
                                </span>
                                <ExternalLink className="size-4 shrink-0 text-(--gc-text-2)" />
                            </a>
                            <button
                                type="button"
                                aria-label={tr('Сховати {name} {v}', {
                                    name,
                                    v: b.version,
                                })}
                                title={tr('Сховати до наступної версії')}
                                onClick={() =>
                                    router.post(
                                        '/admin/update/builds/hide',
                                        {
                                            platform: b.platform,
                                            version: b.version,
                                        },
                                        {
                                            preserveScroll: true,
                                            only: ['builds'],
                                        },
                                    )
                                }
                                className="flex w-11 shrink-0 items-center justify-center rounded-xl text-(--gc-text-2) hover:bg-white/[0.08]"
                            >
                                <X className="size-4" />
                            </button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

function News({ items }: { items?: string[] | null }) {
    if (!items)
        return (
            <p className="text-sm text-(--gc-text-2)">
                {tr('Не вдалося дізнатися. Оновити все одно можна.')}
            </p>
        );
    if (items.length === 0)
        return (
            <p className="text-sm text-(--gc-text-2)">
                {tr('Нічого нового: працює остання версія.')}
            </p>
        );
    return (
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {items.map((item, i) => (
                <li key={i} className="wrap-anywhere">
                    {item}
                </li>
            ))}
        </ul>
    );
}

/** Повторне підтвердження: код двоетапного входу щоразу, навіть якщо людина щойно увійшла. */
function Confirm({
    action,
    onClose,
}: {
    action: Run['action'] | null;
    onClose: () => void;
}) {
    const form = useForm({ code: '', when: 'now' });
    const planned = action === 'update' && form.data.when !== 'now';
    const close = () => {
        form.reset();
        form.clearErrors();
        onClose();
    };
    return (
        <Dialog
            open={action !== null}
            onOpenChange={(open) => !open && close()}
        >
            <DialogContent>
                <DialogTitle>
                    {action === 'rollback'
                        ? tr('Повернути попередню версію?')
                        : tr('Оновити сайт?')}
                </DialogTitle>
                <DialogDescription>
                    {action === 'rollback'
                        ? tr(
                              'Сайт повернеться до версії перед останнім оновленням за кілька секунд. Дані людей лишаться нинішніми.',
                          )
                        : tr(
                              'Збірка триває кілька хвилин, сайт у цей час працює. Закритий він буде лише на секунди заміни. Версія зросте на 1 за кожне нове завдання й отримає кодове слово.',
                          )}
                </DialogDescription>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.transform((data) => ({ ...data, action }));
                        form.post('/admin/update', {
                            preserveScroll: true,
                            onSuccess: close,
                        });
                    }}
                    className="space-y-3"
                >
                    {action === 'update' && (
                        <fieldset>
                            <legend className="mb-1.5 text-sm">
                                {tr('Коли')}
                            </legend>
                            <div className="gc-solid-2 grid grid-cols-3 gap-1 rounded-xl p-1">
                                {(
                                    [
                                        ['now', tr('Зараз')],
                                        ['soon', tr('За 17 хв')],
                                        ['night', tr('О 4:00')],
                                    ] as const
                                ).map(([key, label]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        aria-pressed={form.data.when === key}
                                        onClick={() =>
                                            form.setData('when', key)
                                        }
                                        className={cn(
                                            'h-10 rounded-lg text-sm font-medium',
                                            form.data.when === key
                                                ? 'gc-on'
                                                : 'text-(--gc-text-2) hover:text-(--gc-text)',
                                        )}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                            {planned && (
                                <p className="mt-2 text-sm text-(--gc-text-2)">
                                    {tr(
                                        'За 15 хвилин до оновлення на сайті й у застосунку з’явиться оголошення. За хвилину до оновлення воно зникне саме.',
                                    )}
                                </p>
                            )}
                        </fieldset>
                    )}
                    <label className="block text-sm">
                        <span className="mb-1.5 block">
                            {tr('Код двоетапного входу')}
                        </span>
                        <input
                            autoFocus
                            required
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={form.data.code}
                            onChange={(e) =>
                                form.setData('code', e.target.value)
                            }
                            aria-invalid={!!form.errors.code}
                            className="input-glass h-11 w-full rounded-xl px-3 text-base tracking-widest"
                        />
                    </label>
                    {form.errors.code && (
                        <p role="alert" className="text-sm text-red-400">
                            {form.errors.code}
                        </p>
                    )}
                    <button
                        type="submit"
                        disabled={form.processing || !form.data.code.trim()}
                        className="btn-glow h-11 w-full rounded-xl text-sm font-semibold disabled:opacity-50"
                    >
                        {action === 'rollback'
                            ? tr('Повернути попередню')
                            : planned
                              ? tr('Запланувати')
                              : tr('Оновити сайт')}
                    </button>
                </form>
            </DialogContent>
        </Dialog>
    );
}
