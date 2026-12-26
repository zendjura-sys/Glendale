import { ArrowLeft, EyeOff, Plus, X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Skeleton, type SkeletonLike } from '@/components/Skeletons';
import { api, type HiddenSection, hiddenSections } from '@/lib/api';
import { useMe } from '@/lib/me';
import { useNav } from '@/lib/nav';
import { useEscape } from '@/lib/escape';

/* Набір елементів для повних сторінок розділів: шапка з «Назад», вкладки, картки, кнопки, поля, модалки, тости. */

type Toast = { id: number; text: string; tone: 'ok' | 'error' };
const ToastContext = createContext<(text: string, tone?: 'ok' | 'error') => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastHost({ children }: { children: ReactNode }) {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const push = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
        const id = Date.now() + Math.random();
        setToasts((t) => [...t, { id, text, tone }]);
        window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
    }, []);
    return (
        <ToastContext.Provider value={push}>
            {children}
            {/* «Лобі v2»: статусне повідомлення — капсула вгорі по центру з кольоровою крапкою стану. */}
            <div role="status" aria-live="polite" className="pointer-events-none absolute top-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className="flex max-w-[440px] items-center gap-2.5 rounded-full border border-ink/[0.12] bg-gc-pop py-2 pr-4 pl-3.5 text-[13.5px] font-medium text-ink shadow-[0_10px_28px_-16px_rgba(0,0,0,0.55)] motion-safe:animate-[gc-pop_.2s_ease-out]"
                    >
                        <span
                            className={`size-2 shrink-0 rounded-full ${t.tone === 'ok' ? 'bg-[#10b981] shadow-[0_0_0_4px_rgba(16,185,129,0.18)]' : 'bg-[#f43f5e] shadow-[0_0_0_4px_rgba(244,63,94,0.18)]'}`}
                        />
                        {t.text}
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

/** Дані сторінки сайту через міст /api/v1/site (ті самі контролери, що й на сайті). */
export function useSite<T>(path: string | null): { data: T | null; error: string | null; reload: () => Promise<void>; loading: boolean } {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const reload = useCallback(async () => {
        if (!path) return;
        setLoading(true);
        try {
            setData(await api<T>('GET', path.startsWith('/api/') ? path : `/api/v1/site${path}`));
            setError(null);
        } catch (e) {
            setError((e as Error).message);
        }
        setLoading(false);
    }, [path]);
    useEffect(() => {
        setData(null);
        void reload();
    }, [reload]);
    return { data, error, reload, loading };
}

/** Дія на сервері з тостом; після успіху — onDone (зазвичай перезавантажити сторінку). */
export function useAction() {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const run = useCallback(
        async (method: string, path: string, body?: unknown, ok?: string, onDone?: () => unknown): Promise<boolean> => {
            setBusy(true);
            try {
                const res = await api<{ message?: string; toast?: { message?: string } }>(method, path.startsWith('/api/') ? path : `/api/v1/site${path}`, body);
                toast(ok ?? res?.toast?.message ?? res?.message ?? 'Готово.');
                await onDone?.();
                return true;
            } catch (e) {
                toast((e as Error).message, 'error');
                return false;
            } finally {
                setBusy(false);
            }
        },
        [toast],
    );
    return { run, busy };
}

export function PageHeader({ title, subtitle, image, actions }: { title: ReactNode; subtitle?: ReactNode; image?: ReactNode; actions?: ReactNode }) {
    const nav = useNav();
    return (
        <div className="flex items-center gap-3 px-5 pt-4 pb-3">
            <button
                type="button"
                onClick={nav.back}
                aria-label="Назад"
                title="Назад (Esc)"
                className="grid h-11 w-11 place-items-center rounded-xl text-ink/75 ring-1 ring-ink/10 hover:bg-ink/10"
            >
                <ArrowLeft size={19} />
            </button>
            {image}
            <div className="min-w-0 flex-1">
                <h1 className="truncate text-xl font-semibold tracking-tight">{title}</h1>
                {subtitle && <div className="truncate text-xs text-ink/65">{subtitle}</div>}
            </div>
            {actions}
            <button
                type="button"
                onClick={nav.close}
                aria-label="Закрити"
                title="До модулів"
                className="grid h-11 w-11 place-items-center rounded-xl text-ink/70 ring-1 ring-ink/10 hover:bg-ink/10"
            >
                <X size={18} />
            </button>
        </div>
    );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; badge?: number | null }[]; value: T; onChange: (id: T) => void }) {
    return (
        <div className="flex gap-1.5 overflow-x-auto px-5 pb-3">
            {tabs.map((t) => (
                <button
                    key={t.id}
                    type="button"
                    onClick={() => onChange(t.id)}
                    className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[14px] font-medium transition ${t.id === value ? 'bg-ink/[0.16] text-ink' : 'text-ink/70 hover:bg-ink/[0.08] hover:text-ink'}`}
                >
                    {t.label}
                    {!!t.badge && <span className="rounded-full bg-gc-action px-1.5 text-[11px] font-bold tabular-nums">{t.badge}</span>}
                </button>
            ))}
        </div>
    );
}

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
    return (
        <section className={`break-inside-avoid pc-card p-4 ${className}`}>
            {(title || actions) && (
                <div className="mb-3 flex items-center gap-2">
                    <h2 className="flex-1 text-sm font-semibold text-ink/85">{title}</h2>
                    {actions}
                </div>
            )}
            {children}
        </section>
    );
}

export function Button({
    children,
    onClick,
    tone = 'ghost',
    disabled,
    type = 'button',
    small,
    title,
}: {
    children: ReactNode;
    onClick?: () => void;
    tone?: 'primary' | 'ghost' | 'danger' | 'ok';
    disabled?: boolean;
    type?: 'button' | 'submit';
    small?: boolean;
    /** Підпис для кнопки лише з іконкою. */
    title?: string;
}) {
    const tones = {
        primary: 'bg-gc-action text-ink font-semibold hover:brightness-110',
        ghost: 'bg-ink/[0.08] ring-1 ring-ink/10 hover:bg-ink/[0.14]',
        danger: 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/40 hover:bg-rose-500/30',
        ok: 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30',
    };
    return (
        <button
            title={title}
            aria-label={title}
            type={type}
            disabled={disabled}
            onClick={onClick}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl ${small ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm'} transition disabled:opacity-40 ${tones[tone]}`}
        >
            {children}
        </button>
    );
}

const fieldClass = 'w-full rounded-xl bg-ink/[0.07] px-3 py-2.5 text-sm text-ink outline-none ring-1 ring-ink/10 placeholder:text-ink/55 focus:ring-2 focus:ring-gc-accent';
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
    return (
        <label className="block">
            <span className="mb-1 block text-xs text-ink/70">{label}</span>
            {children}
            {hint && <span className="mt-1 block text-[11px] text-ink/65">{hint}</span>}
        </label>
    );
}
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${fieldClass} ${p.className ?? ''}`} />;
export const TextArea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={`${fieldClass} resize-y ${p.className ?? ''}`} />;
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${fieldClass} ${p.className ?? ''} [&>option]:bg-gc-pop`} />;

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
    useEscape(onClose);
    return (
        <div role="dialog" aria-modal="true" aria-label={title} className="absolute inset-0 z-50 grid place-items-center bg-black/55 backdrop-blur-sm" onMouseDown={onClose}>
            <div className={`max-h-[88%] w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} overflow-y-auto rounded-2xl bg-gc-pop p-5 ring-1 ring-ink/10`} onMouseDown={(e) => e.stopPropagation()}>
                <div className="mb-4 flex items-center">
                    <h2 className="flex-1 text-base font-semibold">{title}</h2>
                    <button type="button" onClick={onClose} aria-label="Закрити" className="grid h-8 w-8 place-items-center rounded-lg text-ink/70 hover:bg-ink/10">
                        <X size={16} />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}

/** Стан завантаження сторінки чи блоку: скелетон його справжньої будови, а в разі помилки шлях назад. */
export function Loading({ error, id, like }: { error?: string | null; id: string; like: SkeletonLike }) {
    const nav = useNav();
    if (!error) return <Skeleton id={id} like={like} />;
    const hidden = hiddenSections.get(error);
    if (hidden) return <HiddenSectionCard section={hidden} />;
    // Помилка (сторінки немає, немає доступу) — не лишаємо людину в тупику: є шлях назад.
    return (
        <div data-no-skeleton className="grid h-60 place-items-center text-center">
            <div>
                <p className="mb-4 max-w-md text-sm text-ink/70">
                    {/could not be found|not found|No query results/i.test(error) ? 'Цю сторінку не знайдено — можливо, її видалили або посилання застаріло.' : error}
                </p>
                <button type="button" onClick={nav.back} className="inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-sm text-ink/80 ring-1 ring-ink/15 hover:bg-ink/10">
                    <ArrowLeft size={15} /> Назад
                </button>
            </div>
        </div>
    );
}

export const money = (n: number | string | null | undefined, unit = '$'): string => `${Math.round(Number(n ?? 0)).toLocaleString('uk-UA')} ${unit}`;
export const when = (iso: string | null | undefined, time = true): string =>
    iso ? new Date(iso).toLocaleString('uk-UA', time ? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

/** Приватна картинка з API (докази): завантажується через Main з токеном. */
export function PrivateImage({ src, className, onClick }: { src: string; className?: string; onClick?: (data: string) => void }) {
    const [data, setData] = useState<string | null>(null);
    useEffect(() => {
        let alive = true;
        const path = apiPath(src);
        void window.gamecon.blob(path).then((d) => alive && setData(d));
        return () => {
            alive = false;
        };
    }, [src]);
    return data ? (
        <img src={data} alt="" draggable={false} onClick={() => onClick?.(data)} className={`${className ?? ''} ${onClick ? 'cursor-zoom-in' : ''}`} />
    ) : (
        <div aria-hidden className={`${className ?? ''} rounded-xl bg-ink/[0.09] motion-safe:animate-pulse`} />
    );
}

/** Bento-кладка для карток сторінки: кожна картка — своєї висоти, без порожнечі й розтягування. */
export function Masonry({ children, min = 320 }: { children: ReactNode; min?: number }) {
    return (
        <div className="gap-4 [&>*]:mb-4" style={{ columnWidth: min, columnGap: 16 }}>
            {children}
        </div>
    );
}

/** Компактна плитка-показник (баланс, варни…). */
export function StatTile({ label, value, hint, alert, accent }: { label: string; value: ReactNode; hint?: string; alert?: boolean; accent?: boolean }) {
    return (
        <div className={`rounded-xl px-3.5 py-3 ring-1 ${accent ? 'bg-gc-accent/[0.07] ring-gc-accent/20' : 'bg-ink/[0.04] ring-ink/[0.06]'}`}>
            <div className={`text-lg leading-tight font-bold ${alert ? 'text-rose-300' : ''}`}>{value}</div>
            <div className="mt-0.5 text-xs text-ink/65">{label}</div>
            {hint && <div className="text-[11px] text-ink/65">{hint}</div>}
        </div>
    );
}

/** Адреса сайту → API з токеном: вкладення чатів — /api/v1/messages/…, решта — через міст /api/v1/site. */
export function apiPath(src: string): string {
    if (!src.startsWith('/') || src.startsWith('/api/')) return src;
    if (src.startsWith('/messages/attachments/')) return `/api/v1${src}`;
    return `/api/v1/site${src}`;
}

/** Картинка: публічна — напряму, приватна (відносна адреса) — через Main з токеном. */
export function SmartImage({ src, className, onClick }: { src: string; className?: string; onClick?: (data: string) => void }) {
    if (src.startsWith('http')) return <img src={src} alt="" draggable={false} onClick={() => onClick?.(src)} className={`${className ?? ''} ${onClick ? 'cursor-zoom-in' : ''}`} />;
    return <PrivateImage src={src} className={className} onClick={onClick} />;
}

/** Завантажити файл (приватний — через Main) і зберегти. */
export async function downloadFile(src: string, name: string): Promise<void> {
    const data = src.startsWith('http') ? src : await window.gamecon.blob(apiPath(src));
    if (!data) return;
    const a = document.createElement('a');
    a.href = data;
    a.download = name;
    a.click();
}

/** Обкладинка з запасним варіантом: не завантажилась — градієнт з іконкою, а не «бита» картинка. */
export function Cover({ src, className, fallback }: { src: string | null | undefined; className?: string; fallback?: ReactNode }) {
    const [broken, setBroken] = useState(false);
    if (!src || broken) return <div className={`grid place-items-center bg-ink/[0.07] text-ink/65 ${className ?? ''}`}>{fallback}</div>;
    return <img src={src} alt="" draggable={false} onError={() => setBroken(true)} className={`object-cover ${className ?? ''}`} />;
}

/** Розділ схований режимом людини: що це й «Додати» — розділ стає поверх режиму, сторінка відкривається знову. */
function HiddenSectionCard({ section }: { section: HiddenSection }) {
    const nav = useNav();
    const { reload } = useMe();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const add = async (): Promise<void> => {
        setBusy(true);
        try {
            await api('POST', '/api/v1/site/settings/sections/add', { key: section.key });
            await reload();
            window.gamecon.sync.emit('sections');
            const path = nav.path;
            nav.close();
            if (path) window.setTimeout(() => nav.go(path), 0);
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        }
    };
    return (
        <div className="grid h-72 place-items-center text-center">
            <div className="max-w-md">
                <EyeOff className="mx-auto mb-3 text-gc-accent" size={26} />
                <p className="text-base font-semibold">Розділ «{section.name}» схований вашим режимом</p>
                {section.description && <p className="mt-1 text-sm text-ink/70">{section.description}</p>}
                <p className="mt-2 text-xs text-ink/65">Додайте його — він з’явиться поверх вашого режиму. Прибрати можна будь-коли в налаштуваннях.</p>
                {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
                <div className="mt-4 flex justify-center gap-2">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void add()}
                        className="inline-flex h-9 items-center gap-2 rounded-full bg-gc-action px-4 text-sm font-semibold text-ink disabled:opacity-50"
                    >
                        <Plus size={15} /> {busy ? 'Додаю…' : `Додати «${section.name}»`}
                    </button>
                    <button type="button" onClick={nav.back} className="inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-sm text-ink/70 ring-1 ring-ink/15 hover:bg-ink/10">
                        <ArrowLeft size={15} /> Назад
                    </button>
                </div>
            </div>
        </div>
    );
}

type Ask = { title: string; value: string; hint?: string; resolve: (text: string | null) => void };
let showAsk: ((ask: Ask) => void) | null = null;

/** Запитати рядок тексту. Замість window.prompt: у програмі його немає. null — людина передумала. */
export const askText = (title: string, value = '', hint?: string): Promise<string | null> =>
    new Promise((resolve) => (showAsk ? showAsk({ title, value, hint, resolve }) : resolve(null)));

/** Місце для вікна askText — одне на вікно програми. */
export function AskHost() {
    const [ask, setAsk] = useState<Ask | null>(null);
    useEffect(() => {
        showAsk = (next) =>
            setAsk((prev) => {
                prev?.resolve(null);
                return next;
            });
        return () => {
            showAsk = null;
        };
    }, []);
    if (!ask) return null;
    const done = (text: string | null): void => {
        ask.resolve(text);
        setAsk(null);
    };
    return (
        <div className="no-drag fixed inset-0 z-[120]">
        <Modal title={ask.title} onClose={() => done(null)}>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    done(ask.value.trim());
                }}
                className="space-y-4"
            >
                <Input autoFocus aria-label={ask.title} value={ask.value} placeholder={ask.hint} onChange={(e) => setAsk({ ...ask, value: e.target.value })} />
                <div className="flex justify-end gap-2">
                    <Button onClick={() => done(null)}>Скасувати</Button>
                    <Button type="submit" tone="primary">
                        Готово
                    </Button>
                </div>
            </form>
        </Modal>
        </div>
    );
}
