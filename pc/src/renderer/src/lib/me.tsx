import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, type User } from './api';

export type Me = User & { modules?: string[]; plugins?: Record<string, boolean> };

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
            (window as unknown as { gcMe?: number }).gcMe = r.user.id;
            (window as unknown as { gcUsername?: string }).gcUsername = r.user.username;
        } catch {
            // мережа — спробуємо наступного разу
        }
    }, []);
    useEffect(() => {
        void reload();
        const timer = window.setInterval(() => void reload(), 5 * 60_000);
        // Вибір «Мій GameCon» в іншому вікні програми — одразу оновлюємо розділи.
        const off = window.gamecon.sync.on(({ topic }) => {
            if (topic === 'sections') void reload();
        });
        return () => {
            window.clearInterval(timer);
            off();
        };
    }, [reload]);
    return <MeContext.Provider value={{ me, sections: me?.modules ?? null, plugins: me?.plugins ?? null, reload }}>{children}</MeContext.Provider>;
}

export const useMe = () => useContext(MeContext);
