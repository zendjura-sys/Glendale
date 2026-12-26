import { AnimatedLucideIcon } from '@/components/AnimatedLucideIcon';
import gameConMark from '@/assets/gamecon.png';
import { Bell, BellOff, Download, House, LayoutGrid, Maximize2, Minimize2, Minus, PictureInPicture2, Search, Settings, Square, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Avatar, IconButton } from '@/components/ui';
import { ToastHost } from '@/components/kit';
import { IncomingCalls } from '@/components/IncomingCalls';
import { PcCopySync } from '@/components/PcCopy';
import { UpdateNotice } from '@/components/UpdateNotice';
import { PageGuard } from '@/components/PageGuard';
import { PlayerBar } from '@/components/PlayerBar';
import { HomeCarousels } from '@/components/HomeCarousels';
import { useSettings } from '@/lib/layout';
import { useNav } from '@/lib/nav';
import { pageFor } from '@/pages';
import { ModeSwitchPanel, MoreInGameCon } from '@/components/MyGameCon';
import { pausedLabel } from '@/components/Presence';
import { useMe } from '@/lib/me';
import { availableModules, defaultSize, type ModuleDef, orderModules } from '@/modules/registry';
import { CommandPalette, PALETTE_OPEN } from '@/components/CommandPalette';
import { ChatSwitcher } from '@/components/ChatSwitcher';
import { ColorVisionSync } from '@/components/ColorVision';
import { SettingsPanel } from './Settings';
import { useEscape } from '@/lib/escape';

/**
 * Режим А — одне вікно, зібране як сайт: плаваюча шапка (вона ж зона перетягування), рейка розділів,
 * що розкривається при наведенні, і сітка обраних модулів.
 */
export function UnifiedView() {
    const [settings, saveSettings] = useSettings();
    const { me, sections, plugins } = useMe();
    const paused = pausedLabel(me?.paused_until);
    const bell = paused === null ? 'Сповіщення' : `Сповіщення на паузі ${paused}`.trim();
    const [panel, setPanel] = useState(false);
    const [modeOpen, setModeOpen] = useState(false);
    useEscape(() => setModeOpen(false), modeOpen);
    const modules = orderModules(availableModules(sections, plugins).filter((m) => settings?.modules.includes(m.id)), me?.menu_order);
    const nav = useNav();
    const page = nav.path ? pageFor(nav.path) : null;

    const isOpen = (m: ModuleDef): boolean => !!m.page && !!nav.path?.startsWith(m.page);
    const open = (m: ModuleDef): void =>
        m.page ? nav.go(m.page) : (nav.close(), void window.setTimeout(() => document.getElementById(`module-${m.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50));
    // Три кнопки шапки — ті самі, що людина вибрала на сайті.
    const available = availableModules(sections, plugins);
    const quick = (me?.header_tabs ?? ['messages', 'music', 'friends']).map((key) => available.find((m) => m.section === key && m.page)).filter((m) => m !== undefined);

    return (
        <div className="pc-window relative h-full overflow-hidden rounded-[22px]">
            <header className="pc-panel drag absolute inset-x-3 top-3 z-20 flex h-14 items-center gap-3 rounded-[20px] pr-2.5 pl-3">
                <button type="button" title="GameCon: головна" onClick={nav.close} className="no-drag flex shrink-0 items-center gap-2.5 rounded-xl pr-2">
                    <img src={gameConMark} alt="" draggable={false} className="size-9" />
                    <span className="text-[17px] font-bold tracking-tight">GameCon</span>
                </button>
                <button
                    type="button"
                    onClick={() => window.dispatchEvent(new Event(PALETTE_OPEN))}
                    className="no-drag flex h-9 max-w-80 min-w-40 flex-1 items-center gap-2.5 rounded-xl bg-ink/[0.08] px-3 text-left text-[13.5px] text-ink/75 hover:bg-ink/[0.13]"
                >
                    <Search size={16} className="shrink-0" />
                    <span className="flex-1 truncate">Пошук або дія</span>
                    <kbd className="shrink-0 rounded-md bg-ink/10 px-1.5 py-0.5 font-sans text-[11px] text-ink/70">Ctrl K</kbd>
                </button>
                <div className="flex-1" />
                <UpdateBadge />
                {quick.length > 0 && (
                    <nav aria-label="Швидкі кнопки" className="no-drag flex items-center rounded-full bg-ink/[0.08] p-0.5">
                        {quick.map((m) => (
                            <button key={m.id} type="button" onClick={() => open(m)} aria-current={isOpen(m) ? 'page' : undefined} className="pc-pill">
                                <AnimatedLucideIcon icon={m.icon} size={17} />
                                <span className="max-[1120px]:hidden">{m.section === 'messages' ? 'Чати' : m.title}</span>
                            </button>
                        ))}
                    </nav>
                )}
                <button type="button" aria-label={bell} title={bell} onClick={() => nav.go('/notifications')} className="pc-winbtn no-drag bg-ink/[0.08]">
                    {paused === null ? <Bell size={17} strokeWidth={1.75} /> : <BellOff size={17} strokeWidth={1.75} className="text-amber-400" />}
                </button>
                <button type="button" aria-label="Перейти в режим віджетів" title="Режим віджетів: кожен блок окремим вікном на робочому столі" onClick={() => void window.gamecon.layout.setMode('widgets')} className="pc-winbtn no-drag bg-ink/[0.08]">
                    <PictureInPicture2 size={17} strokeWidth={1.75} />
                </button>
                <span aria-hidden className="h-6 w-px bg-ink/15" />
                <div className="no-drag -ml-1 flex">
                    <button type="button" className="pc-winbtn" onClick={() => void window.gamecon.window.minimize()} aria-label="Згорнути">
                        <Minus size={15} strokeWidth={1.75} />
                    </button>
                    <button type="button" className="pc-winbtn" onClick={() => void window.gamecon.window.toggleMaximize()} aria-label="Розгорнути">
                        <Square size={12} strokeWidth={1.75} />
                    </button>
                    <button type="button" className="pc-winbtn pc-winbtn--close" onClick={() => void window.gamecon.window.close()} aria-label="Закрити">
                        <X size={16} strokeWidth={1.75} />
                    </button>
                </div>
            </header>
            {/* Рейка розділів: при наведенні показує назви. Правий клік або «Режим» унизу — перемикач режиму. */}
            <nav
                aria-label="Розділи"
                className="pc-panel pc-rail no-drag"
                onContextMenu={(e) => {
                    e.preventDefault();
                    setModeOpen(true);
                }}
            >
                <RailButton label="Головна" active={!nav.path} onClick={nav.close}>
                    <AnimatedLucideIcon icon={House} active={!nav.path} />
                </RailButton>
                <div className="pc-rail__list">
                    {modules.map((m) => (
                        <RailButton key={m.id} label={m.title} active={isOpen(m)} onClick={() => open(m)}>
                            <AnimatedLucideIcon icon={m.icon} active={isOpen(m)} />
                        </RailButton>
                    ))}
                </div>
                <RailButton label="Режим GameCon" onClick={() => setModeOpen(true)}>
                    <AnimatedLucideIcon icon={LayoutGrid} />
                </RailButton>
                <RailButton label="Налаштування" onClick={() => setPanel(true)}>
                    <AnimatedLucideIcon icon={Settings} />
                </RailButton>
                {me && (
                    <RailButton label={me.name} active={nav.path === '/profile'} onClick={() => nav.go('/profile')}>
                        <Avatar user={me} size={30} />
                    </RailButton>
                )}
            </nav>
            <div className="flex h-full min-w-0 flex-col pt-20 pl-[92px]">
                {/* Сторінка розділу (повністю в програмі) — поверх сітки модулів. */}
                {page && (
                    <div className="relative mr-3 mb-3 min-h-0 flex-1 overflow-hidden rounded-[20px]">
                        <ToastHost>
                            <PageGuard key={nav.path} onBack={nav.back}>
                                {page}
                            </PageGuard>
                        </ToastHost>
                    </div>
                )}
                {/* Bento-сітка модулів. */}
                <main className={`min-h-0 flex-1 overflow-y-auto pt-1 pr-3 pb-3 ${page ? 'hidden' : ''}`}>
                    {/* Угорі головної — каруселі кіно, ігор і музики. */}
                    <HomeCarousels />
                    {modules.length === 0 ? (
                        <button type="button" onClick={() => setPanel(true)} className="mx-auto mt-24 flex items-center gap-2 rounded-xl px-4 py-3 text-ink/70 ring-1 ring-ink/10 hover:bg-ink/5">
                            <LayoutGrid size={16} /> Оберіть модулі в налаштуваннях
                        </button>
                    ) : (
                        <div className="grid grid-flow-dense auto-rows-[104px] grid-cols-12 gap-3">
                            {modules.map((m) => {
                                const size = settings?.sizes?.[m.id] ?? defaultSize(m);
                                const next = size === 's' ? 'm' : size === 'm' ? 'l' : 's';
                                return (
                                    <div key={m.id} id={`module-${m.id}`} className={SPAN[size]}>
                                        {m.render(
                                            <>
                                                <IconButton label={`Розмір плитки: ${SIZE_LABEL[next]}`} onClick={() => void saveSettings({ sizes: { ...(settings?.sizes ?? {}), [m.id]: next } })}>
                                                    {size === 'l' ? <Minimize2 size={15} strokeWidth={1.6} /> : <Maximize2 size={15} strokeWidth={1.6} />}
                                                </IconButton>
                                                <IconButton label="Відкріпити у віджет" onClick={() => void window.gamecon.layout.detach(m.id)}>
                                                    <PictureInPicture2 size={15} strokeWidth={1.6} />
                                                </IconButton>
                                            </>,
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {/* Унизу головної — розділи, сховані режимом: «Додати» ставить їх у док. */}
                    <div className="mt-4 max-w-md">
                        <MoreInGameCon />
                    </div>
                </main>
                {/* Плеєр — унизу вікна на всіх сторінках, поки щось у черзі. */}
                <PlayerBar hidden={!!nav.path?.startsWith('/music')} />
            </div>
            <IncomingCalls />
            <UpdateNotice />
            <PcCopySync />
            {panel && <SettingsPanel onClose={() => setPanel(false)} />}
            <CommandPalette />
            {(!sections || sections.includes('messages')) && <ChatSwitcher />}
            <ColorVisionSync />
            {modeOpen && (
                <div className="absolute inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm" onClick={() => setModeOpen(false)}>
                    <div className="no-drag max-h-[85%] w-[420px] max-w-[92%] overflow-y-auto rounded-2xl bg-gc-pop p-4 ring-1 ring-ink/10" onClick={(e) => e.stopPropagation()}>
                        <ModeSwitchPanel onDone={() => setModeOpen(false)} />
                    </div>
                </div>
            )}
        </div>
    );
}

/** Bento: компактна (1/3 ширини, низька), звичайна (1/3, вища) і велика (2/3, найвища); на вузькому вікні — по половині. */
const SPAN = {
    s: 'col-span-4 row-span-2 max-[1180px]:col-span-6',
    m: 'col-span-4 row-span-4 max-[1180px]:col-span-6',
    l: 'col-span-8 row-span-5 max-[1180px]:col-span-12',
} as const;
const SIZE_LABEL = { s: 'компактна', m: 'звичайна', l: 'велика' } as const;

function RailButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
    return (
        <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined} className="pc-rail__item">
            <span className="pc-rail__icon">{children}</span>
            <span className="pc-rail__label">{label}</span>
        </button>
    );
}

type Update = Awaited<ReturnType<typeof window.gamecon.update.state>>;

/**
 * Оновлення в шапці, як у Discord: поки качається — тонке кільце прогресу; готово — зелена кнопка
 * «Перезапустити». Не натиснув — програма оновиться сама, коли сховається в трей чи під час виходу.
 */
function UpdateBadge() {
    const [state, setState] = useState<Update>(null);
    useEffect(() => {
        void window.gamecon.update.state().then(setState);
        return window.gamecon.update.onChange(setState);
    }, []);
    if (!state) return null;
    if (state.phase === 'downloading') {
        const pct = Math.round(state.progress * 100);
        return (
            <span className="flex items-center gap-1.5 text-xs text-ink/65" role="status" aria-live="polite" title={`Завантажуємо оновлення${state.version ? ` ${state.version}` : ''}`}>
                <svg viewBox="0 0 20 20" className="size-4 -rotate-90" aria-hidden>
                    <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
                    <circle cx="10" cy="10" r="8" fill="none" stroke="#3ba55d" strokeWidth="2.5" strokeDasharray={`${(pct / 100) * 50.3} 50.3`} strokeLinecap="round" />
                </svg>
                Оновлення {pct}%
            </span>
        );
    }
    return (
        <button
            type="button"
            onClick={() => void window.gamecon.update.install()}
            title={`Нова версія${state.version ? ` ${state.version}` : ''} готова — встановиться й сама, коли згорнете програму`}
            className="no-drag flex h-7 items-center gap-1.5 rounded-lg bg-[#3ba55d] px-2.5 text-xs font-semibold text-ink hover:bg-[#2d8b4c]"
        >
            <Download size={14} strokeWidth={2} /> Перезапустити
        </button>
    );
}
