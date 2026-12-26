import * as DialogPrimitive from '@radix-ui/react-dialog';
import { router } from '@inertiajs/react';
import {
    Blocks,
    CornerDownLeft,
    Crown,
    PlugZap,
    Puzzle,
    Search,
    SlidersHorizontal,
    Swords,
    UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { UserAvatar } from '@/components/gc/user-avatar';
import INDEX from '@/data/admin-search.json';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type SearchSection = {
    label: string;
    href: string;
    group: string;
    words: string;
    icon: LucideIcon;
};

type ServerHit = {
    kind: string;
    title: string;
    hint: string;
    href: string;
    image: string | null;
};

type Row = {
    id: string;
    title: string;
    hint: string;
    href: string;
    icon?: LucideIcon;
    person?: ServerHit;
};

const ICONS: Record<string, LucideIcon> = {
    families: Crown,
    clans: Swords,
    communities: UsersRound,
    module: Blocks,
    plugin: Puzzle,
    integration: PlugZap,
};

const kindLabel = (kind: string) =>
    ({
        families: tr('Сім’ї'),
        clans: tr('Клани'),
        communities: tr('Спільноти'),
        module: tr('Модулі'),
        plugin: tr('Плагіни'),
        integration: tr('Інтеграції'),
    })[kind] ?? '';

/** Що ближче до початку назви — те вище. */
const rank = (title: string, query: string) => {
    const at = title.toLocaleLowerCase().indexOf(query);
    return at === 0 ? 0 : at > 0 ? 1 : 2;
};

/** Пошук по всій адмінці: розділи, поля налаштувань, люди, групи, модулі, плагіни й підключення. */
export function AdminSearch({
    open,
    onOpenChange,
    sections,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    sections: SearchSection[];
}) {
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(0);
    const [answer, setAnswer] = useState<{ q: string; hits: ServerHit[] }>({
        q: '',
        hits: [],
    });
    const list = useRef<HTMLDivElement>(null);
    const q = useDeferredValue(query.trim().toLocaleLowerCase());

    useEffect(() => {
        if (open) {
            setQuery('');
            setActive(0);
        }
    }, [open]);
    useEffect(() => {
        if (!open || q.length < 2) return;
        let live = true;
        const timer = window.setTimeout(() => {
            api<{ hits: ServerHit[] }>(
                'GET',
                `/admin/search?q=${encodeURIComponent(q)}`,
            )
                .then((r) => live && setAnswer({ q, hits: r.hits }))
                .catch(() => live && setAnswer({ q, hits: [] }));
        }, 180);
        return () => {
            live = false;
            window.clearTimeout(timer);
        };
    }, [open, q]);

    const words = q.split(/\s+/);
    const has = (text: string) =>
        words.every((w) => text.toLocaleLowerCase().includes(w));
    const found = sections
        .filter((s) => has(s.words))
        .sort((a, b) => rank(a.label, q) - rank(b.label, q))
        .slice(0, q ? 6 : 8)
        .map<Row>((s) => ({
            id: `s${s.href}`,
            title: s.label,
            hint: s.group,
            href: s.href,
            icon: s.icon,
        }));
    const fields =
        q.length < 2
            ? []
            : sections
                  .flatMap((s) =>
                      ((INDEX as Record<string, string[]>)[s.href] ?? []).map(
                          (raw) => ({ raw, label: tr(raw), section: s }),
                      ),
                  )
                  .filter(
                      (f) =>
                          f.label !== f.section.label &&
                          (has(f.label) || has(f.raw)),
                  )
                  .sort((a, b) => rank(a.label, q) - rank(b.label, q))
                  .slice(0, 8)
                  .map<Row>((f) => ({
                      id: `f${f.section.href}#${f.raw}`,
                      title: f.label,
                      hint: f.section.label,
                      href: `${f.section.href}?find=${encodeURIComponent(f.label)}`,
                      icon: SlidersHorizontal,
                  }));
    const hits = answer.q === q ? answer.hits : [];
    const row = (h: ServerHit): Row => ({
        id: `${h.kind}${h.href}`,
        title: h.title,
        hint: h.kind === 'person' ? h.hint : kindLabel(h.kind),
        href: h.href,
        icon: ICONS[h.kind],
        person: h.kind === 'person' ? h : undefined,
    });
    const blocks = [
        { title: tr('Розділи'), rows: found },
        {
            title: tr('Люди'),
            rows: hits.filter((h) => h.kind === 'person').map(row),
        },
        { title: tr('Налаштування й блоки'), rows: fields },
        {
            title: tr('Групи, модулі й підключення'),
            rows: hits.filter((h) => h.kind !== 'person').map(row),
        },
    ].filter((b) => b.rows.length > 0);
    const rows = blocks.flatMap((b) => b.rows);
    const at = Math.min(active, Math.max(0, rows.length - 1));

    const go = (href?: string) => {
        if (!href) return;
        onOpenChange(false);
        router.visit(href);
    };
    const move = (step: number) => {
        const next = (at + step + rows.length) % Math.max(1, rows.length);
        setActive(next);
        list.current
            ?.querySelectorAll('[role=option]')
            [next]?.scrollIntoView({ block: 'nearest' });
    };

    return (
        <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/50" />
                <DialogPrimitive.Content
                    aria-describedby={undefined}
                    className="gc-admin gc-admin-pop fixed inset-x-3 top-[max(0.75rem,8dvh)] z-[60] mx-auto flex max-h-[min(80dvh,640px)] max-w-xl flex-col overflow-hidden rounded-2xl text-(--gc-text) focus:outline-none"
                >
                    <DialogPrimitive.Title className="sr-only">
                        {tr('Пошук по адмінці')}
                    </DialogPrimitive.Title>
                    <label className="flex h-14 shrink-0 items-center gap-3 px-4">
                        <Search className="size-5 shrink-0 text-(--gc-text-2)" />
                        <input
                            type="search"
                            role="combobox"
                            aria-expanded
                            aria-controls="admin-search-list"
                            aria-activedescendant={
                                rows[at] ? `admin-hit-${at}` : undefined
                            }
                            aria-label={tr('Пошук по адмінці')}
                            placeholder={tr('Людина, налаштування чи розділ')}
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setActive(0);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'ArrowDown') move(1);
                                else if (e.key === 'ArrowUp') move(-1);
                                else if (e.key === 'Enter') go(rows[at]?.href);
                                else return;
                                e.preventDefault();
                            }}
                            className="min-w-0 flex-1 !border-0 !bg-transparent text-base text-(--gc-text) placeholder:text-(--gc-text-2) focus:outline-none"
                        />
                    </label>
                    <div
                        ref={list}
                        id="admin-search-list"
                        role="listbox"
                        aria-label={tr('Знайдене')}
                        data-lenis-prevent
                        className="min-h-0 flex-1 overflow-y-auto border-t border-(--gc-hairline) p-2"
                    >
                        {blocks.map((block) => (
                            <div
                                key={block.title}
                                role="group"
                                aria-label={block.title}
                                className="pb-1"
                            >
                                <div
                                    aria-hidden
                                    className="px-3 pt-2 pb-1 text-xs font-semibold text-(--gc-text-2)"
                                >
                                    {block.title}
                                </div>
                                {block.rows.map((r) => {
                                    const i = rows.indexOf(r);
                                    const Icon = r.icon;
                                    return (
                                        <button
                                            key={r.id}
                                            id={`admin-hit-${i}`}
                                            type="button"
                                            role="option"
                                            tabIndex={-1}
                                            aria-selected={i === at}
                                            onMouseMove={() => setActive(i)}
                                            onClick={() => go(r.href)}
                                            className={cn(
                                                'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left',
                                                i === at && 'bg-(--gc-l3)',
                                            )}
                                        >
                                            {r.person ? (
                                                <UserAvatar
                                                    user={{
                                                        name: r.title,
                                                        avatar_url:
                                                            r.person.image,
                                                    }}
                                                    size="xs"
                                                    showOnline={false}
                                                />
                                            ) : (
                                                Icon && (
                                                    <Icon className="size-[18px] shrink-0 text-(--gc-text-2)" />
                                                )
                                            )}
                                            <span className="min-w-0 flex-1 truncate text-sm font-medium">
                                                {r.title}
                                            </span>
                                            <span className="max-w-[45%] shrink-0 truncate text-xs text-(--gc-text-2)">
                                                {r.hint}
                                            </span>
                                            {i === at && (
                                                <CornerDownLeft className="hidden size-3.5 shrink-0 text-(--gc-text-2) sm:block" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        ))}
                        {rows.length === 0 && (
                            <p
                                role="status"
                                className="px-3 py-8 text-center text-sm text-(--gc-text-2)"
                            >
                                {answer.q === q || q.length < 2
                                    ? tr('Нічого не знайдено')
                                    : tr('Шукаємо…')}
                            </p>
                        )}
                    </div>
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
