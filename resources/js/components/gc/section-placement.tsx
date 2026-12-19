import { Link, usePage } from '@inertiajs/react';
import { ArrowRight, ChevronUp, Info, LayoutGrid, PenLine } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { ModuleIcon } from '@/components/gc/module-icon';
import { WhatsNewButton } from '@/components/gc/site-extras';
import { tr } from '@/lib/i18n';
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
const artwork: Record<string, string> = {
    games: 'league',
    families: 'hero',
    communities: 'talk',
    music: 'listen',
    clans: 'rating',
    events: 'events',
    party: 'chat',
    servers: 'overview',
    friends: 'members',
    messages: 'chat',
    discussions: 'news',
};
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
    return (
        <>
            {items.map((i) => (
                <Link key={i.key} href={i.href} onClick={close} title={i.label}>
                    <ModuleIcon name={i.icon} size={20} />
                    <span>{MOBILE_LABEL[i.key] ?? i.label}</span>
                </Link>
            ))}
        </>
    );
}
export function MobileSections() {
    const { sections } = useSections();
    const [open, setOpen] = useState(false);
    const more = sections.filter((i) => i.zone === 'more');
    return (
        <div className="gc-pocket md:hidden">
            <div className="gc-pocket-slides">
                {sections
                    .filter((i) => i.zone === 'carousel')
                    .map((i) => (
                        <Link
                            key={i.key}
                            href={i.href}
                            style={{
                                backgroundImage:
                                    'linear-gradient(90deg,#0d1229ed,transparent),url(/images/family-sections/' +
                                    (artwork[i.key] ?? 'overview') +
                                    '.webp)',
                            }}
                        >
                            <ModuleIcon name={i.icon} size={21} />
                            <strong>{i.label}</strong>
                            <span>
                                {tr('Перейти')} <ArrowRight size={15} />
                            </span>
                        </Link>
                    ))}
            </div>
            <div className="gc-pocket-grid gc-pocket-quick">
                <Tiles items={sections.filter((i) => i.zone === 'quick')} />
                {more.length > 0 && (
                    <button
                        type="button"
                        aria-expanded={open}
                        aria-controls="pocket-more"
                        onClick={() => setOpen(!open)}
                    >
                        {open ? (
                            <ChevronUp size={20} />
                        ) : (
                            <LayoutGrid size={20} />
                        )}
                        <span>{open ? tr('Згорнути') : tr('Більше')}</span>
                    </button>
                )}
            </div>
            <div
                className="gc-pocket-expand"
                id="pocket-more"
                inert={!open}
                data-open={open}
            >
                <div className="gc-pocket-grid">
                    <Tiles items={more} />
                </div>
            </div>
        </div>
    );
}
export function PocketMenu({
    close,
    create,
}: {
    close: () => void;
    create: () => void;
}) {
    const { sections } = useSections();
    const { modules } = usePage().props;
    const [about, setAbout] = useState(false);
    return (
        <div className="space-y-4 p-4">
            {modules.includes('feed') && (
                <button
                    className="flex items-center gap-3 py-2"
                    onClick={() => {
                        close();
                        create();
                    }}
                >
                    <PenLine size={18} />
                    {tr('Створити запис')}
                </button>
            )}
            <div className="gc-pocket-grid">
                <Tiles
                    items={sections.filter((i) => i.zone === 'more')}
                    close={close}
                />
            </div>
            <button
                className="flex w-full items-center gap-3 py-2"
                aria-expanded={about}
                onClick={() => setAbout(!about)}
            >
                <Info size={18} />
                {tr('Про GameCon')}
            </button>
            {about && (
                <div className="flex items-center gap-3">
                    <WhatsNewButton labeled />
                    <Link href="/help">{tr('Довідка')}</Link>
                </div>
            )}
        </div>
    );
}
