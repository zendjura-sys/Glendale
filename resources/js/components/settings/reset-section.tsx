import { router, usePage } from '@inertiajs/react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { accountTheme, applyAccent } from '@/components/gc/palette-sync';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogTitle,
} from '@/components/ui/dialog';
import { api, ApiError } from '@/lib/api';
import {
    readEasyReading,
    readTextSize,
    saveEasyReading,
    saveTextSize,
} from '@/lib/device-prefs';
import { tr } from '@/lib/i18n';
import { applyTheme } from '@/lib/theme';
import { toastUndo } from '@/lib/undo';

type Change = { label: string; from: string; to: string };

/** Розділи, які можна повернути до типових; решта (приватність, безпека, акаунт) — свідомо ні. */
const SECTIONS: Record<string, string> = {
    '/settings/appearance': 'appearance',
    '/settings/navigation': 'navigation',
    '/settings/notifications': 'notifications',
    '/settings/feed': 'feed',
};

const placementKey = (user: number) => `gc.sections.${user}`;

function readPlacement(user: number): string | null {
    try {
        const saved = localStorage.getItem(placementKey(user));

        return saved && saved !== '{}' ? saved : null;
    } catch {
        return null;
    }
}

function savePlacement(user: number, value: string | null): void {
    try {
        if (value === null) localStorage.removeItem(placementKey(user));
        else localStorage.setItem(placementKey(user), value);
    } catch {
        // Сховище заблоковане — міняти нічого.
    }
    window.dispatchEvent(new Event('gc-placement'));
}

/** Те, що зберігає цей пристрій, а не акаунт. */
function localChanges(section: string, user: number): Change[] {
    const out: Change[] = [];
    if (section === 'appearance') {
        const size = readTextSize();
        const names = {
            s: tr('Дрібний'),
            m: tr('Звичайний'),
            l: tr('Великий'),
            xl: tr('Дуже великий'),
        };
        if (size !== 'm')
            out.push({
                label: tr('Розмір тексту'),
                from: names[size],
                to: names.m,
            });
        if (readEasyReading())
            out.push({
                label: tr('Легке читання'),
                from: tr('Увімкнено'),
                to: tr('Вимкнено'),
            });
    }
    if (section === 'navigation' && readPlacement(user))
        out.push({
            label: tr('Розділи на телефоні'),
            from: tr('Свій'),
            to: tr('Типовий'),
        });

    return out;
}

/** Скидає вибір пристрою й повертає дію, що його відновлює. */
function resetLocal(section: string, user: number): () => void {
    if (section === 'appearance') {
        const size = readTextSize();
        const reading = readEasyReading();
        saveTextSize('m');
        saveEasyReading(false);

        return () => {
            saveTextSize(size);
            saveEasyReading(reading);
        };
    }
    if (section === 'navigation') {
        const placement = readPlacement(user);
        savePlacement(user, null);

        return () => savePlacement(user, placement);
    }

    return () => undefined;
}

/** Значення сервера — українською; список розділів перекладаємо по одному. */
const value = (text: string) =>
    text
        .split(', ')
        .map((part) => tr(part))
        .join(', ');

/**
 * Після скидання сторінка будується наново з типових значень. Частину вигляду перемикачі ставлять
 * на <html> самі — тут повертаємо те, що справді збережено в акаунті.
 */
export function useSectionVersion(): [number, () => void] {
    const user = usePage().props.auth.user;
    const [version, setVersion] = useState(0);
    useEffect(() => {
        if (version === 0) return;
        const root = document.documentElement;
        const skin = user.skin ?? 'gamecon';
        root.dataset.skin = skin;
        root.dataset.palette = user.palette ?? 'aurora';
        root.dataset.cvd = user.color_vision ?? 'none';
        root.classList.toggle('gc-simple', !!user.simple_ui);
        applyAccent(user.accent ?? null);
        applyTheme(accountTheme(user), skin);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- лише після скидання чи «Повернути»
    }, [version]);
    const next = useCallback(() => setVersion((v) => v + 1), []);

    return [version, next];
}

/** «Повернути типові» внизу розділу: лише коли є що повертати, зі списком змін і «Повернути» після. */
export function ResetSection({
    path,
    onDone,
}: {
    path: string;
    onDone: () => void;
}) {
    const section = SECTIONS[path];

    return section ? (
        <Reset key={section} section={section} onDone={onDone} />
    ) : null;
}

function Reset({ section, onDone }: { section: string; onDone: () => void }) {
    const user = usePage().props.auth.user.id;
    const [changes, setChanges] = useState<Change[]>([]);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const url = `/settings/defaults/${section}`;

    const load = useCallback(async () => {
        const { changes: server } = await api<{ changes: Change[] }>(
            'GET',
            url,
        );
        const all = [...server, ...localChanges(section, user)];
        setChanges(all);

        return all;
    }, [url, section, user]);

    // Людина міняє щось на сторінці — кнопка з’являється чи зникає слідом.
    useEffect(() => {
        let timer = 0;
        const later = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => void load().catch(() => {}), 400);
        };
        later();
        const off = router.on('finish', ({ detail }) => {
            if (detail.visit.method !== 'get') later();
        });
        window.addEventListener('gc:saved', later);
        window.addEventListener('gc-placement', later);

        return () => {
            window.clearTimeout(timer);
            off();
            window.removeEventListener('gc:saved', later);
            window.removeEventListener('gc-placement', later);
        };
    }, [load]);

    const refresh = () =>
        router.reload({
            onSuccess: () => {
                onDone();
                void load().catch(() => {});
            },
        });

    const ask = async () => {
        // Список — свіжий: людина має бачити саме те, що зміниться.
        const all = await load().catch(() => null);
        if (all === null)
            return toast.error(tr('Не вдалося. Спробуйте ще раз.'));
        if (all.length > 0) setOpen(true);
    };

    const reset = async () => {
        setBusy(true);
        try {
            await api('POST', url);
            const back = resetLocal(section, user);
            setOpen(false);
            refresh();
            toastUndo(tr('Типові налаштування повернуто.'), async () => {
                await api('POST', `${url}/undo`);
                back();
                refresh();
            });
        } catch (error) {
            toast.error(
                error instanceof ApiError
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setBusy(false);
        }
    };

    if (changes.length === 0) return null;

    return (
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 px-1">
            <p className="min-w-0 flex-1 basis-56 text-[13px] leading-snug text-(--gc-text-2)">
                {tr(
                    'Щось пішло не так? Поверніть цей розділ до початкового вигляду. Решта налаштувань не зміниться.',
                )}
            </p>
            <Button variant="secondary" onClick={() => void ask()}>
                <RotateCcw />
                {tr('Повернути типові')}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogTitle>{tr('Повернути типові?')}</DialogTitle>
                    <DialogDescription>
                        {tr(
                            'Ось що зміниться. Одразу після цього все можна повернути.',
                        )}
                    </DialogDescription>
                    <ul className="max-h-[50dvh] divide-y divide-[var(--gc-hairline)] overflow-y-auto">
                        {changes.map((item) => (
                            <li key={item.label} className="py-2.5">
                                <p className="text-sm font-medium text-(--gc-text)">
                                    {tr(item.label)}
                                </p>
                                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-(--gc-text-2)">
                                    <span>{value(item.from)}</span>
                                    <ArrowRight
                                        className="size-3.5 shrink-0"
                                        aria-label={tr('стане')}
                                    />
                                    <span className="text-(--gc-text)">
                                        {value(item.to)}
                                    </span>
                                </p>
                            </li>
                        ))}
                    </ul>
                    <DialogFooter>
                        <Button
                            variant="secondary"
                            onClick={() => setOpen(false)}
                        >
                            {tr('Скасувати')}
                        </Button>
                        <Button disabled={busy} onClick={() => void reset()}>
                            {tr('Повернути типові')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
