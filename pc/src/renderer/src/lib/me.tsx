import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, type User } from './api';

export type Me = User & { modules?: string[]; menu_order?: string[]; header_tabs?: string[]; unread_notifications?: number; paused_until?: string | null; plugins?: Record<string, boolean>; prefs?: { streamer_mode?: boolean; streamer_mode_active?: boolean; color_vision?: string }; mode_look?: { theme: string; motion: boolean } | null };

const MeContext = createContext<{ me: Me | null; sections: string[] | null; plugins: Record<string, boolean> | null; reload: () => Promise<void> }>({
    me: null,
    sections: null,
    plugins: null,
    reload: async () => undefined,
});

/** Хто увійшов і які розділи йому увімкнено (режим, модулі, плагіни — з сервера). */
export function MeProvider({ children }: { children: ReactNode }) {
    const [me, setMe] = useState<Me | null>(null);
    const reload = useCallback(async (): Promise<void> => {
        try {
            const r = await api<{ user: Me }>('GET', '/api/v1/me');
            setMe(r.user);
            // Режим стримера: особисте ([data-private]) розмите, сповіщення без імен (як на сайті й у застосунку).
            const streamer = r.user.prefs?.streamer_mode_active === true || r.user.prefs?.streamer_mode === true;
            if (document.documentElement.classList.contains('gc-streamer') !== streamer) {
                document.documentElement.classList.toggle('gc-streamer', streamer);
                window.gamecon.sync.emit('streamer', streamer);
            }
            // Вигляд режиму (група 1): «Мінімал» — без анімацій.
            document.documentElement.classList.toggle('gc-calm', r.user.mode_look?.motion === false);
            (window as unknown as { gcMe?: number }).gcMe = r.user.id;
            (window as unknown as { gcUsername?: string }).gcUsername = r.user.username;
        } catch {
            // мережа — спробуємо наступного разу
        }
    }, []);
    useEffect(() => {
        void reload();
        // Раз на хвилину — щоб режим стримера вмикався з початком ефіру й вимикався після.
        const timer = window.setInterval(() => void reload(), 60_000);
        // Вибір «Мій GameCon» в іншому вікні програми — одразу оновлюємо розділи.
        const off = window.gamecon.sync.on(({ topic }) => {
            if (topic === 'sections' || topic === 'streamer-check') void reload();
        });
        return () => {
            window.clearInterval(timer);
            off();
        };
    }, [reload]);
    return <MeContext.Provider value={{ me, sections: me?.modules ?? null, plugins: me?.plugins ?? null, reload }}>{children}</MeContext.Provider>;
}

export const useMe = () => useContext(MeContext);
