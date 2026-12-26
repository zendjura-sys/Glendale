import { Minus, Pin, PinOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ToastHost } from '@/components/kit';
import { Chat } from '@/pages/messages/MessagesPage';

const synced = async (): Promise<void> => window.gamecon.sync.emit('messages');

/** Один чат в окремому вікні: свій рядок для перетягування, «Поверх усіх вікон», а далі звичайний чат. */
export function ConversationView({ id }: { id: number }) {
    const [pinned, setPinned] = useState(false);
    useEffect(() => void window.gamecon.conversation.pin().then(setPinned), []);
    const pin = pinned ? 'Не тримати поверх вікон' : 'Поверх усіх вікон';
    return (
        <div className="pc-window flex h-full flex-col overflow-hidden rounded-[22px]">
            <div className="drag relative z-10 flex h-11 shrink-0 items-center gap-0.5 pr-1.5 pl-4">
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white/75">GameCon</span>
                <button type="button" aria-label={pin} title={pin} aria-pressed={pinned} onClick={() => void window.gamecon.conversation.pin(!pinned).then(setPinned)} className="pc-winbtn">
                    {pinned ? <Pin size={15} strokeWidth={1.75} className="fill-current" /> : <PinOff size={15} strokeWidth={1.75} />}
                </button>
                <button type="button" aria-label="Згорнути" onClick={() => void window.gamecon.window.minimize()} className="pc-winbtn">
                    <Minus size={15} strokeWidth={1.75} />
                </button>
                <button type="button" aria-label="Закрити" onClick={() => void window.gamecon.window.close()} className="pc-winbtn pc-winbtn--close">
                    <X size={16} strokeWidth={1.75} />
                </button>
            </div>
            <div className="pc-chatwin relative min-h-0 flex-1">
                <ToastHost>
                    <Chat id={id} onGone={() => void window.gamecon.window.close()} onChanged={synced} />
                </ToastHost>
            </div>
        </div>
    );
}
