import { usePage } from '@inertiajs/react';
import { Eye, EyeOff, LayoutGrid, Rows3 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type LobbyCategory = {
    key: string;
    label: string;
    new?: boolean;
    subs: { key: string; label: string; new?: boolean }[];
};

/** Нова (за останні 7 днів) категорія чи підкатегорія — червона бірка «New!». */
export function isNewIn(
    catalog: LobbyCategory[],
    category: string,
    sub?: string,
): boolean {
    const c = catalog.find((x) => x.key === category);
    if (!c) return false;
    return !!c.new || (!!sub && !!c.subs.find((s) => s.key === sub)?.new);
}

function NewTag() {
    return <span className="gc-new-tag">New!</span>;
}

/** Компактна стрічка (№297): щільніші картки й менші медіа — більше на екрані. */
function CompactToggle() {
    const { auth } = usePage().props;
    const [on, setOn] = useState(!!auth.user.feed_compact);
    useEffect(() => {
        document.documentElement.classList.toggle('gc-compact', on);
    }, [on]);
    const toggle = () => {
        const next = !on;
        setOn(next);
        api('PUT', '/settings/density', { compact: next }).catch(() => {
            setOn(!next);
            toast.error(tr('Не вдалося зберегти.'));
        });
    };

    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            onClick={toggle}
            aria-label={tr('Компактно')}
            title={tr('Компактно')}
            className={cn('gc-ghost-btn', on && 'bg-(--gc-active)!')}
        >
            <Rows3 className="size-4" />
        </button>
    );
}

/** Чи показувати блок: увімкнена категорія і (якщо є) її підкатегорія. */
export function shownIn(
    selected: string[],
    category: string,
    sub?: string,
): boolean {
    if (!selected.includes(category)) return false;
    return sub ? selected.includes(`${category}.${sub}`) : true;
}

/**
 * Вибір категорій лобі: людина вмикає категорії й підкатегорії — блоки з’являються самі,
 * коли в них щось відбувається. Окремі блоки обирати не треба.
 */
export function CategoryPicker({
    selected,
    onChange,
}: {
    selected: string[];
    onChange: (next: string[]) => void;
}) {
    // Каталог розділів і їхнього функціоналу — із сервера (config/lobby.php), уже з урахуванням режиму.
    const all: LobbyCategory[] = usePage().props.engagement?.catalog ?? [];
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    const save = (next: string[]) => {
        const previous = selected;
        onChange(next);
        setSaving(true);
        api('PUT', '/settings/lobby-categories', { categories: next })
            .catch(() => {
                onChange(previous);
                toast.error(tr('Не вдалося зберегти лобі.'));
            })
            .finally(() => setSaving(false));
    };
    const toggleCategory = (c: LobbyCategory) => {
        const subs = c.subs.map((s) => `${c.key}.${s.key}`);
        if (selected.includes(c.key)) {
            save(selected.filter((k) => k !== c.key));
        } else {
            // Увімкнули категорію без жодної підкатегорії — вмикаємо всі.
            const hasSub = subs.some((k) => selected.includes(k));
            save([...selected, c.key, ...(hasSub ? [] : subs)]);
        }
    };
    const toggleSub = (key: string) =>
        save(
            selected.includes(key)
                ? selected.filter((k) => k !== key)
                : [...selected, key],
        );

    return (
        <div className={open ? 'w-full' : undefined}>
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpen((v) => !v)}
                    data-tour="categories"
                    className="gc-ghost-btn"
                >
                    <LayoutGrid className="size-4" />
                    {open ? tr('Готово') : tr('Що показувати')}
                </button>
                <CompactToggle />
            </div>
            {open && (
                <ul
                    className="mt-3 grid gap-2 sm:grid-cols-2"
                    aria-busy={saving}
                    data-test="lobby-categories"
                >
                    {all.map((c) => {
                        const on = selected.includes(c.key);
                        return (
                            <li key={c.key} className="gc-cat-group">
                                <button
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => toggleCategory(c)}
                                    className={cn(
                                        'gc-cat-chip is-main',
                                        on && 'is-on',
                                    )}
                                >
                                    {on ? (
                                        <Eye className="size-3.5" />
                                    ) : (
                                        <EyeOff className="size-3.5" />
                                    )}
                                    {tr(c.label)}
                                    {c.new && <NewTag />}
                                </button>
                                {on && c.subs.length > 1 && (
                                    <span className="flex flex-wrap gap-1">
                                        {c.subs.map((sub) => {
                                            const key = `${c.key}.${sub.key}`;
                                            const subOn =
                                                selected.includes(key);
                                            return (
                                                <button
                                                    key={key}
                                                    type="button"
                                                    aria-pressed={subOn}
                                                    onClick={() =>
                                                        toggleSub(key)
                                                    }
                                                    className={cn(
                                                        'gc-cat-chip is-sub',
                                                        subOn && 'is-on',
                                                    )}
                                                >
                                                    {tr(sub.label)}
                                                    {sub.new && <NewTag />}
                                                </button>
                                            );
                                        })}
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
