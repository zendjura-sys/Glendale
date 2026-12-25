import { ModuleIcon } from '@/components/gc/module-icon';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import {
    Keyboard,
    Lightbulb,
    MessageSquareHeart,
    Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { ReleaseNotes } from '@/components/gc/release-notes';
import type { ChangelogRelease } from '@/components/gc/release-notes';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const SEEN_KEY = 'gc-whats-new';
const FEEDBACK_EVENT = 'gc:feedback';
const SHORTCUTS_EVENT = 'gc:shortcuts';
const NEWS_EVENT = 'gc:whats-new';

function readSeen(): string | null {
    try {
        return window.localStorage.getItem(SEEN_KEY);
    } catch {
        return null;
    }
}

export function openFeedback() {
    window.dispatchEvent(new Event(FEEDBACK_EVENT));
}

export function openShortcuts() {
    window.dispatchEvent(new Event(SHORTCUTS_EVENT));
}

type Release = {
    version: string;
    codename: string;
    codename_note: string;
    date: string;
};

/** Версія сайту з кодовою назвою релізу — у «Що нового» й довідці. */
export function ReleaseLine({
    release,
    className,
}: {
    release: Release;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'mx-6 mb-3 flex items-start gap-3 rounded-2xl bg-white/[0.05] px-4 py-3',
                className,
            )}
        >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/20 text-sky-400">
                <Sparkles className="size-4" />
            </span>
            <div className="min-w-0">
                <p className="text-sm font-semibold text-white">
                    {tr('Версія {version}', { version: release.version })}{' '}
                    <span className="text-sky-400">«{release.codename}»</span>
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-white/55">
                    {tr(release.codename_note)}
                </p>
            </div>
        </div>
    );
}

/** «Що нового» в шапці: крапка, доки людина не відкрила список. */
export function WhatsNewButton({
    labeled = false,
    rail = false,
    onOpen,
}: {
    labeled?: boolean;
    /** Рядок бічної рейки. */
    rail?: boolean;
    /** Меню, з якого відкрили: воно має закритись. */
    onOpen?: () => void;
} = {}) {
    const latest = usePage().props.site.news;
    const [seen, setSeen] = useState<string | null>(latest);

    useEffect(() => setSeen(readSeen()), []);

    const unseen = seen !== latest;
    const show = () => {
        onOpen?.();
        window.dispatchEvent(new Event(NEWS_EVENT));
        setSeen(latest);
        try {
            window.localStorage.setItem(SEEN_KEY, latest);
        } catch {
            // Без сховища позначка просто з’явиться знову.
        }
    };

    return (
        <button
            type="button"
            onClick={show}
            aria-label={tr('Що нового')}
            title={tr('Що нового')}
            className={rail ? 'gc-rail__item' : 'relative'}
        >
            {rail ? (
                <>
                    <span className="gc-rail__icon">
                        <ModuleIcon name="sparkles" animated size={21} />
                        {unseen && (
                            <span aria-hidden className="gc-rail__dot" />
                        )}
                    </span>
                    <span className="gc-rail__label">{tr('Що нового')}</span>
                </>
            ) : (
                <>
                    <ModuleIcon name="sparkles" animated size={19} />
                    {labeled && tr('Що нового')}
                </>
            )}
            {unseen && !rail && (
                <span
                    aria-hidden
                    className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary"
                />
            )}
        </button>
    );
}

/** Вікно «Що нового». Живе окремо від кнопки: меню, з якого його відкрили, закривається одразу. */
export function WhatsNewDialog() {
    const release = usePage().props.site.release;
    const [open, setOpen] = useState(false);
    const [entries, setEntries] = useState<ChangelogRelease[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        // Історію читаємо, коли її справді відкрили: сторінка не носить її з собою.
        const load = () => {
            setFailed(false);
            void api<{ entries: ChangelogRelease[] }>(
                'GET',
                '/changelog/entries?limit=3',
            )
                .then((r) => setEntries(r.entries))
                .catch(() => setFailed(true));
        };
        const onOpen = () => {
            setOpen(true);
            load();
        };
        window.addEventListener(NEWS_EVENT, onOpen);

        return () => window.removeEventListener(NEWS_EVENT, onOpen);
    }, []);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="glass-strong flex max-h-[calc(100dvh-196px)] flex-col gap-0 overflow-hidden rounded-dialog p-0 text-white sm:max-w-lg md:max-h-[85dvh]">
                <div className="flex items-center gap-2 px-6 pt-6 pb-3">
                    <Sparkles className="size-5 text-sky-400" />
                    <DialogTitle className="font-display text-lg">
                        {tr('Що нового')}
                    </DialogTitle>
                </div>
                {release && <ReleaseLine release={release} />}
                <DialogDescription className="sr-only">
                    {tr(
                        'Останні оновлення сайту, застосунку й програми для ПК',
                    )}
                </DialogDescription>
                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 pb-3">
                    {entries?.map((entry) => (
                        <ReleaseNotes
                            key={entry.id}
                            entry={entry}
                            compact
                            onNavigate={() => setOpen(false)}
                        />
                    ))}
                    {!entries && (
                        <p
                            role="status"
                            className="py-10 text-center text-sm text-white/60"
                        >
                            {failed
                                ? tr(
                                      'Не вдалося завантажити. Перевірте інтернет і відкрийте ще раз.',
                                  )
                                : tr('Завантажуємо…')}
                        </p>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-6 py-4">
                    <Link
                        href="/ideas"
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-2 text-sm font-medium text-sky-400 hover:text-white"
                    >
                        <Lightbulb className="size-4" />
                        {tr('Дошка ідей')}
                    </Link>
                    <button
                        type="button"
                        onClick={() => {
                            setOpen(false);
                            openFeedback();
                        }}
                        className="inline-flex items-center gap-2 text-sm font-medium text-sky-400 hover:text-white"
                    >
                        <MessageSquareHeart className="size-4" />
                        {tr('Розкажіть, що думаєте')}
                    </button>
                </div>
                <Link
                    href="/changelog"
                    onClick={() => setOpen(false)}
                    className="block border-t border-white/[0.06] px-6 py-3 text-center text-sm font-medium text-sky-400 hover:text-white"
                >
                    {tr('Усі оновлення')}
                </Link>
            </DialogContent>
        </Dialog>
    );
}

const KINDS = () => [
    { value: 'idea', label: tr('Ідея') },
    { value: 'bug', label: tr('Помилка') },
    { value: 'other', label: tr('Інше') },
];

/** Відгук адмінам: відкривається з меню, з «Що нового» чи з клавіш. */
export function FeedbackDialog() {
    const [open, setOpen] = useState(false);
    const form = useForm({ kind: 'idea', body: '', url: '' });

    useEffect(() => {
        const onOpen = () => {
            form.setData('url', window.location.pathname);
            setOpen(true);
        };
        window.addEventListener(FEEDBACK_EVENT, onOpen);

        return () => window.removeEventListener(FEEDBACK_EVENT, onOpen);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="glass-strong rounded-dialog p-6 text-white sm:max-w-md">
                <DialogTitle className="font-display text-lg">
                    {tr('Відгук адмінам')}
                </DialogTitle>
                <DialogDescription className="text-sm text-white/50">
                    {tr(
                        'Ідея, помилка чи просто думка — читаємо все. Адреса сторінки додасться сама.',
                    )}
                </DialogDescription>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.post('/feedback', {
                            preserveScroll: true,
                            onSuccess: () => {
                                setOpen(false);
                                form.reset('body');
                            },
                        });
                    }}
                    className="space-y-3"
                >
                    <div className="gc-solid-2 flex gap-1 rounded-xl p-1">
                        {KINDS().map((kind) => (
                            <button
                                key={kind.value}
                                type="button"
                                onClick={() => form.setData('kind', kind.value)}
                                aria-pressed={form.data.kind === kind.value}
                                className={cn(
                                    'h-9 flex-1 rounded-lg text-sm font-medium transition',
                                    form.data.kind === kind.value
                                        ? 'bg-white/10 text-white'
                                        : 'text-white/55 hover:text-white',
                                )}
                            >
                                {kind.label}
                            </button>
                        ))}
                    </div>
                    <textarea
                        value={form.data.body}
                        onChange={(event) =>
                            form.setData('body', event.target.value)
                        }
                        rows={5}
                        maxLength={3000}
                        placeholder={tr('Що варто покращити?')}
                        className="input-glass w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none"
                    />
                    {form.errors.body && (
                        <p className="text-xs text-red-400">
                            {form.errors.body}
                        </p>
                    )}
                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={
                                form.processing ||
                                form.data.body.trim().length < 5
                            }
                            className="btn-glow h-10 rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
                        >
                            {tr('Надіслати')}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

type Shortcut = { keys: string[]; label: string };
type ShortcutGroup = {
    id: string;
    title: string;
    paths: string[];
    items: Shortcut[];
};

/** Групи гарячих клавіш; група поточного розділу показується першою. */
const SHORTCUT_GROUPS = (): ShortcutGroup[] => [
    {
        id: 'nav',
        title: tr('Навігація'),
        paths: [],
        items: [
            { keys: ['/'], label: tr('Пошук') },
            { keys: ['Ctrl', 'K'], label: tr('Командна палітра') },
            { keys: ['G', 'F'], label: tr('Новини') },
            { keys: ['G', 'M'], label: tr('Повідомлення') },
            { keys: ['G', 'P'], label: tr('Моя сторінка') },
            { keys: ['G', 'N'], label: tr('Сповіщення') },
            { keys: ['G', 'C'], label: tr('Кіно') },
            { keys: ['G', 'U'], label: tr('Музика') },
            { keys: ['G', 'I'], label: tr('Ігри') },
            { keys: ['G', 'S'], label: tr('Налаштування') },
            { keys: ['?'], label: tr('Ця підказка') },
        ],
    },
    {
        id: 'feed',
        title: tr('Стрічка'),
        paths: ['/feed', '/posts'],
        items: [
            { keys: ['J'], label: tr('Наступний запис у стрічці') },
            { keys: ['K'], label: tr('Попередній запис') },
            { keys: ['L'], label: tr('Вподобати вибраний запис') },
        ],
    },
    {
        id: 'chat',
        title: tr('Чат'),
        paths: ['/messages'],
        items: [
            { keys: ['Enter'], label: tr('Надіслати повідомлення') },
            { keys: ['Shift', 'Enter'], label: tr('Новий рядок') },
            { keys: ['↑'], label: tr('Змінити останнє своє повідомлення') },
            { keys: ['Esc'], label: tr('Скасувати відповідь чи зміну') },
        ],
    },
    {
        id: 'player',
        title: tr('Плеєр'),
        paths: ['/music'],
        items: [
            {
                keys: ['Space'],
                label: tr('Пауза / грати (на сторінці музики)'),
            },
            { keys: ['Esc'], label: tr('Згорнути повноекранний плеєр') },
        ],
    },
];

const GO: Record<string, (username: string) => string> = {
    f: () => '/feed',
    m: () => '/messages',
    p: (username) => `/${username}`,
    n: () => '/notifications',
    s: () => '/settings/profile',
    c: () => '/cinema',
    u: () => '/music',
    i: () => '/games',
};

/** J/K: перейти до наступного чи попереднього запису стрічки й позначити його для L. */
function stepPost(step: number) {
    const list = Array.from(
        document.querySelectorAll<HTMLElement>('article.gc-post'),
    );
    if (list.length === 0) return;
    let index = list.findIndex((el) => el.hasAttribute('data-hotkey-focus'));
    if (index < 0) {
        // Ще не ходили клавішами — від запису, що зараз угорі екрана.
        index =
            list.findIndex((el) => el.getBoundingClientRect().bottom > 120) -
            (step > 0 ? 1 : 0);
    }
    const next = list[Math.min(list.length - 1, Math.max(0, index + step))];
    list.forEach((el) => el.removeAttribute('data-hotkey-focus'));
    next.setAttribute('data-hotkey-focus', '');
    const reduce = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
    ).matches;
    window.scrollTo({
        top: next.getBoundingClientRect().top + window.scrollY - 96,
        behavior: reduce ? 'auto' : 'smooth',
    });
}

function typing(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) return false;

    return (
        el.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
    );
}

/** Гарячі клавіші сайту й підказка до них (клавіша «?»). */
export function KeyboardShortcuts({ username }: { username: string }) {
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState('');
    const { url } = usePage();
    const q = filter.trim().toLowerCase();
    const groups = SHORTCUT_GROUPS()
        .map((g) => ({
            ...g,
            items: q
                ? g.items.filter(
                      (i) =>
                          i.label.toLowerCase().includes(q) ||
                          i.keys.join(' ').toLowerCase().includes(q),
                  )
                : g.items,
        }))
        .filter((g) => g.items.length > 0)
        .sort(
            (a, b) =>
                Number(b.paths.some((p) => url.startsWith(p))) -
                Number(a.paths.some((p) => url.startsWith(p))),
        );

    useEffect(() => {
        let pendingG = 0;
        const onKey = (event: KeyboardEvent) => {
            if (
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                typing(event.target)
            ) {
                return;
            }
            const key = event.key.toLowerCase();
            if (event.key === '?') {
                event.preventDefault();
                setFilter('');
                setOpen(true);

                return;
            }
            if (key === '/') {
                event.preventDefault();
                window.dispatchEvent(
                    new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }),
                );

                return;
            }
            if (key === 'j' || key === 'k') {
                event.preventDefault();
                stepPost(key === 'j' ? 1 : -1);

                return;
            }
            if (key === 'l') {
                document
                    .querySelector('article.gc-post[data-hotkey-focus]')
                    ?.dispatchEvent(new CustomEvent('gc:like'));

                return;
            }
            if (key === 'g') {
                pendingG = Date.now();

                return;
            }
            if (pendingG && Date.now() - pendingG < 1200 && GO[key]) {
                event.preventDefault();
                pendingG = 0;
                router.visit(GO[key](username));
            }
        };
        const onOpen = () => {
            setFilter('');
            setOpen(true);
        };
        window.addEventListener('keydown', onKey);
        window.addEventListener(SHORTCUTS_EVENT, onOpen);

        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener(SHORTCUTS_EVENT, onOpen);
        };
    }, [username]);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="glass-strong rounded-dialog p-6 text-white sm:max-w-md">
                <DialogTitle className="flex items-center gap-2 font-display text-lg">
                    <Keyboard className="size-5 text-sky-400" />
                    {tr('Гарячі клавіші')}
                </DialogTitle>
                <DialogDescription className="text-sm text-white/50">
                    {tr(
                        'Працюють, коли курсор не в полі введення. Клавіші цього розділу — першими.',
                    )}
                </DialogDescription>
                <input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder={tr('Знайти дію…')}
                    autoFocus
                    className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/35"
                />
                <div className="-mr-2 max-h-[60vh] space-y-4 overflow-y-auto pr-2">
                    {groups.map((group) => (
                        <section key={group.id}>
                            <h3 className="mb-1.5 text-xs font-semibold text-white/45">
                                {group.title}
                            </h3>
                            <ul className="space-y-1.5">
                                {group.items.map((item) => (
                                    <li
                                        key={item.label}
                                        className="gc-solid-2 flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm text-white/80"
                                    >
                                        {item.label}
                                        <span className="flex shrink-0 gap-1">
                                            {item.keys.map((key) => (
                                                <kbd
                                                    key={key}
                                                    className="gc-solid-2 min-w-7 rounded-md px-1.5 py-0.5 text-center font-sans text-xs text-white"
                                                >
                                                    {key}
                                                </kbd>
                                            ))}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                    {groups.length === 0 && (
                        <p className="py-4 text-center text-sm text-white/45">
                            {tr('Нічого не знайшли')}
                        </p>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
