import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Avatar } from '@/components/ui';
import { api } from '@/lib/api';
import { useNav } from '@/lib/nav';
import { currentChat, orderRecent, type RecentChat, recentIds, stepIn } from '@/lib/recent-chats';

/** Подія для відкритої сторінки «Повідомлення»: вона перемкне чат на місці й скаже preventDefault(). */
export const OPEN_CHAT = 'gc-open-chat';

/**
 * Ctrl+Tab — останні чати, як вкладки браузера. Поки Ctrl затиснуто, Tab гортає список (Shift — назад), відпустили — чат
 * відкрився. Esc або втрата фокуса нічого не відкривають. Сам чат до того не завантажується, тож прочитаним не стає.
 */
export function ChatSwitcher() {
    const nav = useNav();
    const [items, setItems] = useState<RecentChat[] | null>(null);
    const [index, setIndex] = useState<number | null>(null);
    const cache = useRef<RecentChat[]>([]);
    const chosen = index !== null ? items?.[index] : undefined;

    const close = (): void => {
        setIndex(null);
        setItems(null);
    };
    const openChat = (chat: RecentChat | undefined): void => {
        close();
        if (!chat || chat.id === currentChat()) return;
        const handled = !window.dispatchEvent(new CustomEvent(OPEN_CHAT, { detail: chat.id, cancelable: true }));
        if (!handled) nav.go(`/messages/${chat.id}`);
    };
    const start = async (back: boolean): Promise<void> => {
        const show = (list: RecentChat[]): void => {
            const recent = orderRecent(list, recentIds());
            // Уже в чаті — перше натискання веде до попереднього; з іншої сторінки — до останнього.
            const at = recent.findIndex((c) => c.id === currentChat());
            setItems(recent);
            setIndex(at < 0 && !back ? 0 : stepIn(recent.length, Math.max(at, 0), back));
        };
        const ready = cache.current.length > 0;
        if (ready) show(cache.current);
        else setIndex(0);
        try {
            // Показуємо збережене одразу, а свіже (непрочитані, порядок) — на наступний раз, щоб список не стрибав під рукою.
            cache.current = (await api<{ conversations: RecentChat[] }>('GET', '/api/v1/messages')).conversations;
            if (!ready && held.current) show(cache.current);
        } catch {
            if (!ready) close();
        }
    };
    const held = useRef(false);
    const down = useEffectEvent((e: KeyboardEvent) => {
        if (index !== null && e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            held.current = false;
            return close();
        }
        if (e.key !== 'Tab' || !e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (index === null) {
            held.current = true;
            void start(e.shiftKey);
        } else if (items) setIndex(stepIn(items.length, index, e.shiftKey));
    });
    const up = useEffectEvent((e: KeyboardEvent) => {
        if (e.key !== 'Control' || !held.current) return;
        held.current = false;
        openChat(chosen);
    });
    // Перейшли в інше вікно з затиснутим Ctrl: відпускання вже не побачимо, тож просто закриваємо.
    const blur = useEffectEvent(() => {
        held.current = false;
        close();
    });
    useEffect(() => {
        const refresh = (): void =>
            void api<{ conversations: RecentChat[] }>('GET', '/api/v1/messages').then(
                (r) => (cache.current = r.conversations),
                () => undefined,
            );
        refresh();
        const off = window.gamecon.sync.on((e) => e.topic === 'messages' && refresh());
        const onDown = (e: KeyboardEvent): void => down(e);
        const onUp = (e: KeyboardEvent): void => up(e);
        const onBlur = (): void => blur();
        window.addEventListener('keydown', onDown, true);
        window.addEventListener('keyup', onUp, true);
        window.addEventListener('blur', onBlur);
        return () => {
            off();
            window.removeEventListener('keydown', onDown, true);
            window.removeEventListener('keyup', onUp, true);
            window.removeEventListener('blur', onBlur);
        };
    }, []);

    if (index === null) return null;
    return (
        <div className="absolute inset-0 z-[60] grid place-items-center">
            <div className="no-drag w-[360px] max-w-[92%] rounded-3xl bg-gc-pop p-2 shadow-2xl ring-1 ring-ink/10">
                <p className="sr-only" aria-live="assertive">
                    {chosen ? `${chosen.title}${chosen.unread > 0 ? `, непрочитаних: ${chosen.unread}` : ''}` : ''}
                </p>
                {items?.length === 0 && <p className="px-3 py-6 text-center text-sm text-ink/70">Чатів ще немає.</p>}
                <ul aria-label="Останні чати" className="grid gap-0.5">
                    {(items ?? []).map((c, i) => (
                        <li key={c.id}>
                            <button
                                type="button"
                                tabIndex={-1}
                                aria-current={i === index}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                    held.current = false;
                                    openChat(c);
                                }}
                                className={`flex h-12 w-full items-center gap-3 rounded-2xl px-2.5 text-left ${i === index ? 'bg-ink/15' : 'hover:bg-ink/5'}`}
                            >
                                <Avatar user={{ name: c.title, avatar_url: c.avatar_url ?? c.peer?.avatar_url }} size={34} dot={c.peer?.is_online ? 'online' : null} />
                                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c.title}</span>
                                {c.unread > 0 && <span className="rounded-full bg-gc-action px-1.5 text-[11px] font-bold text-white tabular-nums">{c.unread}</span>}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
