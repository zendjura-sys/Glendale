import { Minus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MeProvider } from './lib/me';
import { NavProvider } from './lib/nav';
import { lazyPage } from './lib/lazy-page';

// Кожне вікно (віджет, показники, студія) читає лише свій код, а не всю програму.
const AuthView = lazyPage(() => import('./views/Auth'), 'AuthView');
const DockView = lazyPage(() => import('./views/Dock'), 'DockView');
const UnifiedView = lazyPage(() => import('./views/Unified'), 'UnifiedView');
const WidgetView = lazyPage(() => import('./views/Widget'), 'WidgetView');
const StudioView = lazyPage(() => import('./studio/Studio'), 'StudioView');
const CallView = lazyPage(() => import('./views/Call'), 'CallView');
const ChatOverlayView = lazyPage(() => import('./views/ChatOverlay'), 'ChatOverlayView');
const QuickReplyView = lazyPage(() => import('./views/ChatOverlay'), 'QuickReplyView');
const HudView = lazyPage(() => import('./views/Hud'), 'HudView');
const ReplayView = lazyPage(() => import('./views/Replay'), 'ReplayView');

/** Кожне вікно знає свою роль з адреси: «/» — єдине вікно, «/widget/<id>» — віджет, «/dock» — пігулка. */
export default function App() {
    const [signedIn, setSignedIn] = useState<boolean | null>(null);
    useEffect(() => {
        void window.gamecon.session.signedIn().then(setSignedIn);
        return window.gamecon.session.onChange(setSignedIn);
    }, []);
    const route = window.location.hash.replace(/^#/, '') || '/';
    // Показники в грі й буфер повтору працюють локально — без входу й без оболонки.
    if (route === '/hud') return <HudView />;
    if (route === '/chat') return <ChatOverlayView />;
    if (route === '/reply') return <QuickReplyView />;
    if (route === '/replay') return <ReplayView />;
    if (signedIn === null) return null;
    if (route === '/dock') return <DockView />;
    if (!signedIn) {
        return route === '/' ? (
            <div className="h-full overflow-hidden rounded-[22px] pc-window">
                <div className="drag relative z-10 flex h-12 items-center justify-end gap-0.5 px-2">
                    <button type="button" aria-label="Згорнути" onClick={() => void window.gamecon.window.minimize()} className="pc-winbtn no-drag">
                        <Minus size={15} strokeWidth={1.75} />
                    </button>
                    <button type="button" aria-label="Закрити" onClick={() => void window.gamecon.window.close()} className="pc-winbtn pc-winbtn--close no-drag">
                        <X size={16} strokeWidth={1.75} />
                    </button>
                </div>
                <div className="h-[calc(100%-48px)]"><AuthView /></div>
            </div>
        ) : null;
    }
    if (route === '/call') return <MeProvider><CallView /></MeProvider>;
    if (route === '/studio') return <MeProvider><StudioView /></MeProvider>;
    const widget = route.match(/^\/widget\/([a-z_]+)$/);
    return (
        <MeProvider>
            <NavProvider widget={!!widget}>{widget ? <WidgetView id={widget[1]} /> : <UnifiedView />}</NavProvider>
        </MeProvider>
    );
}
