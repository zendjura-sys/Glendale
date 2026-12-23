import { Link, usePage } from '@inertiajs/react';
import { ArrowRight, ChevronDown, LifeBuoy, Settings } from 'lucide-react';
import { Fragment, useState, useSyncExternalStore } from 'react';
import { ModuleIcon } from '@/components/gc/module-icon';
import { WhatsNewButton } from '@/components/gc/site-extras';
import { groupStart } from '@/components/shell/nav-items';
import { tr } from '@/lib/i18n';
import { lineOf } from '@/lib/lines';
import { MOBILE_LABEL } from '@/lib/nav';
import { usePlugin } from '@/lib/plugins';
import type { NavEntry } from '@/types/social';

export const defaultDock = ['feed', 'messages', 'friends', 'events'];
export function dockKeys(saved: string[], items: NavEntry[]) {
    const available = (keys: string[]) =>
        [...new Set(keys)]
            .filter((k) => k !== 'profile' && items.some((i) => i.key === k))
            .slice(0, 4);
    const old = ['profile', 'feed', 'messages', 'friends'].filter((k) =>
        items.some((i) => i.key === k),
    );
    const chosen = available(saved.join() === old.join() ? defaultDock : saved);
    return chosen.length ? chosen : available(defaultDock);
}
type Zone = 'quick' | 'more' | 'carousel';
const quick = ['games', 'communities', 'music', 'families', 'tournaments'];
const subscribe = (fn: () => void) => {
    window.addEventListener('storage', fn);
    window.addEventListener('gc-placement', fn);
    return () => {
        window.removeEventListener('storage', fn);
        window.removeEventListener('gc-placement', fn);
    };
};
function useSections() {
    const { nav, auth } = usePage().props;
    const hub = usePlugin('hub');
    const user = auth.user;
    const key = 'gc.sections.' + user.id;
    const raw = useSyncExternalStore(
        subscribe,
        () => {
            try {
                return localStorage.getItem(key);
            } catch {
                return null;
            }
        },
        () => null,
    );
    let prefs: Record<string, Zone> = {};
    try {
        const parsed = JSON.parse(raw ?? '{}');
        if (parsed && typeof parsed === 'object') prefs = parsed;
    } catch {
        /* Invalid local preferences use defaults. */
    }
    const pinned = dockKeys(user.nav_tabs ?? [], nav);
    const sections = nav
        .filter((i) => i.key !== 'profile' && !pinned.includes(i.key))
        .map((i) => {
            const selected = prefs[i.key];
            const zone: Zone = ['quick', 'more', 'carousel'].includes(selected)
                ? selected
                : quick.includes(i.key)
                  ? 'quick'
                  : ['party', 'clans', 'servers'].includes(i.key)
                    ? 'carousel'
                    : 'more';
            return {
                ...i,
                zone,
                href: hub && i.key === 'messages' ? '/hub' : i.href,
            };
        });
    return { key, prefs, sections };
}
export function PlacementSettings() {
    const { key, prefs, sections } = useSections();
    const [failed, setFailed] = useState(false);
    return (
        <div className="space-y-3">
            <h2 className="font-semibold">{tr('Розділи на телефоні')}</h2>
            <p className="text-sm opacity-70">
                {tr(
                    'Для цього браузера. Закріплені внизу розділи автоматично зникають із цих списків.',
                )}
            </p>
            {sections.map((item) => (
                <label
                    key={item.key}
                    className="flex items-center gap-2 text-sm"
                >
                    <ModuleIcon name={item.icon} size={17} />
                    <span className="min-w-0 flex-1">{item.label}</span>
                    <select
                        className="gc-solid rounded-xl p-2"
                        value={item.zone}
                        onChange={(e) => {
                            try {
                                localStorage.setItem(
                                    key,
                                    JSON.stringify({
                                        ...prefs,
                                        [item.key]: e.target.value,
                                    }),
                                );
                                window.dispatchEvent(new Event('gc-placement'));
                                setFailed(false);
                            } catch {
                                setFailed(true);
                            }
                        }}
                    >
                        <option value="quick">{tr('Швидкі дії')}</option>
                        <option value="carousel">{tr('Карусель')}</option>
                        <option value="more">{tr('Більше')}</option>
                    </select>
                </label>
            ))}
            {failed && (
                <p role="alert">{tr('Браузер не дозволив зберегти зміни.')}</p>
            )}
        </div>
    );
}
function Tiles({ items, close }: { items: NavEntry[]; close?: () => void }) {
    return items.map((i) => (
        <Link
            key={i.key}
            href={i.href}
            onClick={close}
            title={i.label}
            data-line={lineOf(i.key)}
        >
            <span className="gc-bullet" aria-hidden>
                <ModuleIcon name={i.icon} size={20} />
            </span>
            <span>{MOBILE_LABEL[i.key] ?? i.label}</span>
        </Link>
    ));
}
/** Лобі на телефоні: виділені розділи смугою, решта — рівною сіткою по чотири в одній панелі. */
export function MobileSections() {
    const { sections } = useSections();
    const [open, setOpen] = useState(false);
    const top = sections.filter((i) => i.zone === 'carousel');
    const list = [
        ...sections.filter((i) => i.zone === 'quick'),
        ...sections.filter((i) => i.zone === 'more'),
    ];
    // Закритою панель показує повні ряди — тоді продовження стає рівно під ними.
    const quickCount = sections.filter((i) => i.zone === 'quick').length;
    const shown = Math.max(4, Math.ceil(quickCount / 4) * 4);
    const more = list.slice(shown);

    if (!top.length && !list.length) return null;

    return (
        <div className="gc-sections gc-sections--lobby">
            {top.length > 0 && (
                <div className="gc-sections__slides">
                    {top.map((i) => (
                        <Link
                            key={i.key}
                            href={i.href}
                            data-line={lineOf(i.key)}
                        >
                            <span className="gc-bullet" aria-hidden>
                                <ModuleIcon name={i.icon} size={20} />
                            </span>
                            <strong>{i.label}</strong>
                            <ArrowRight size={18} aria-hidden />
                        </Link>
                    ))}
                </div>
            )}
            {list.length > 0 && (
                <nav className="gc-sections__panel" aria-label={tr('Розділи')}>
                    <div className="gc-sections__head">
                        {tr('Розділи')}
                        {more.length > 0 && (
                            <button
                                type="button"
                                aria-expanded={open}
                                aria-controls="pocket-more"
                                onClick={() => setOpen(!open)}
                            >
                                {open ? tr('Згорнути') : tr('Усі')}
                                <ChevronDown size={16} aria-hidden />
                            </button>
                        )}
                    </div>
                    <div className="gc-sections__grid">
                        <Tiles items={list.slice(0, shown)} />
                    </div>
                    <div
                        className="gc-sections__more"
                        id="pocket-more"
                        inert={!open}
                        data-open={open}
                    >
                        <div className="gc-sections__grid">
                            <Tiles items={more} />
                        </div>
                    </div>
                </nav>
            )}
        </div>
    );
}
/** «Меню» нижньої панелі: усі розділи, яких немає в самій панелі, і рядок про сайт. */
export function PocketMenu({ close }: { close: () => void }) {
    const { sections } = useSections();
    return (
        <div className="gc-sections">
            <nav className="gc-sections__panel" aria-label={tr('Розділи')}>
                {sections.map((_, index) => {
                    const title =
                        index === 0
                            ? (groupStart(sections, 0) ?? tr('Усі розділи'))
                            : groupStart(sections, index);
                    if (!title) return null;
                    const next = sections.findIndex(
                        (_, i) => i > index && groupStart(sections, i) !== null,
                    );

                    return (
                        <Fragment key={title}>
                            <div className="gc-sections__head">{title}</div>
                            <div className="gc-sections__grid">
                                <Tiles
                                    items={sections.slice(
                                        index,
                                        next === -1 ? undefined : next,
                                    )}
                                    close={close}
                                />
                            </div>
                        </Fragment>
                    );
                })}
            </nav>
            <div className="gc-sections__foot">
                <Link href="/settings/navigation" onClick={close}>
                    <Settings size={17} aria-hidden />
                    {tr('Налаштувати меню')}
                </Link>
                <Link href="/help" onClick={close}>
                    <LifeBuoy size={17} aria-hidden />
                    {tr('Довідка')}
                </Link>
                <WhatsNewButton labeled onOpen={close} />
            </div>
        </div>
    );
}
