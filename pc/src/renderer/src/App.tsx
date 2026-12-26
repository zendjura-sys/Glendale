import { Minus, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { MeProvider } from './lib/me';
import { forgetChats } from './lib/recent-chats';
import { NavProvider } from './lib/nav';
import { lazyPage } from './lib/lazy-page';

// Кожне вікно (віджет, показники, студія) читає лише свій код, а не всю програму.
const AuthView = lazyPage(() => import('./views/Auth'), 'AuthView');
const IntroView = lazyPage(() => import('./views/Intro'), 'IntroView');
const DockView = lazyPage(() => import('./views/Dock'), 'DockView');
const UnifiedView = lazyPage(() => import('./views/Unified'), 'UnifiedView');
const WidgetView = lazyPage(() => import('./views/Widget'), 'WidgetView');
const StudioView = lazyPage(() => import('./studio/Studio'), 'StudioView');
const CallView = lazyPage(() => import('./views/Call'), 'CallView');
const ChatOverlayView = lazyPage(() => import('./views/ChatOverlay'), 'ChatOverlayView');
const QuickReplyView = lazyPage(() => import('./views/ChatOverlay'), 'QuickReplyView');
const ConversationView = lazyPage(() => import('./views/Conversation'), 'ConversationView');
const HudView = lazyPage(() => import('./views/Hud'), 'HudView');
const SnipView = lazyPage(() => import('./views/Snip'), 'SnipView');
const DrawOverlayView = lazyPage(() => import('./components/ScreenDrawing'), 'DrawOverlayView');
const ReplayView = lazyPage(() => import('./views/Replay'), 'ReplayView');

/** Кожне вікно знає свою роль з адреси: «/» — єдине вікно, «/widget/<id>» — віджет, «/dock» — пігулка. */
export default function App() {
    const [signedIn, setSignedIn] = useState<boolean | null>(null);
    useEffect(() => {
        void window.gamecon.session.signedIn().then(setSignedIn);
        return window.gamecon.session.onChange((on) => {
            if (!on) forgetChats();
            setSignedIn(on);
        });
    }, []);
    const [intro, setIntro] = useState<boolean | null>(null);
    useEffect(() => {
        void window.gamecon.intro.needed().then(setIntro);
        const again = (): void => setIntro(true);
        window.addEventListener('gc-intro', again);
        return () => window.removeEventListener('gc-intro', again);
    }, []);
    const route = window.location.hash.replace(/^#/, '') || '/';
    // Показники в грі й буфер повтору працюють локально — без входу й без оболонки.
    if (route === '/hud') return <HudView />;
    if (route === '/chat') return <ChatOverlayView />;
    if (route === '/reply') return <QuickReplyView />;
    if (route === '/snip') return <SnipView />;
    if (route === '/draw') return <DrawOverlayView />;
    if (route === '/replay') return <ReplayView />;
    if (signedIn === null) return null;
    if (route === '/dock') return <DockView />;
    if (!signedIn) {
        return route === '/' ? (
            <Framed>
                <AuthView />
            </Framed>
        ) : null;
    }
    if (route === '/' && intro === null) return null;
    if (route === '/' && intro) {
        return (
            <Framed>
                <IntroView onDone={() => (setIntro(false), void window.gamecon.intro.done())} />
            </Framed>
        );
    }
    if (route === '/call') return <MeProvider><CallView /></MeProvider>;
    if (route === '/studio') return <MeProvider><StudioView /></MeProvider>;
    const conversation = route.match(/^\/conversation\/(\d+)$/);
    if (conversation) {
        return (
            <MeProvider>
                <NavProvider widget>
                    <ConversationView id={Number(conversation[1])} />
                </NavProvider>
            </MeProvider>
        );
    }
    const widget = route.match(/^\/widget\/([a-z_]+)$/);
    return (
        <MeProvider>
            <NavProvider widget={!!widget}>{widget ? <WidgetView id={widget[1]} /> : <UnifiedView />}</NavProvider>
        </MeProvider>
    );
}

/** Вікно без шапки програми: лише рядок для перетягування з «Згорнути» й «Закрити». */
function Framed({ children }: { children: ReactNode }) {
    return (
        <div className="pc-window h-full overflow-hidden rounded-[22px]">
            <div className="drag relative z-10 flex h-12 items-center justify-end gap-0.5 px-2">
                <button type="button" aria-label="Згорнути" onClick={() => void window.gamecon.window.minimize()} className="pc-winbtn no-drag">
                    <Minus size={15} strokeWidth={1.75} />
                </button>
                <button type="button" aria-label="Закрити" onClick={() => void window.gamecon.window.close()} className="pc-winbtn pc-winbtn--close no-drag">
                    <X size={16} strokeWidth={1.75} />
                </button>
            </div>
            <div className="h-[calc(100%-48px)]">{children}</div>
        </div>
    );
}
