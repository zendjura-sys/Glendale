import { thumb } from '@/lib/thumb';
import { Link } from '@inertiajs/react';
import { Send, Award } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    ratioOf,
    VoicePlayer,
    VoiceReplyButton,
} from '@/components/lobby/media-blocks';
import { BADGE_ICONS } from '@/components/gc/achievements';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { NowData } from '@/components/lobby/use-now';

/** Досягнення друзів: хто що відкрив за тиждень — привітати можна зі сторінки друга. */
export function FriendAchievements({
    items,
}: {
    items: NonNullable<NowData['achievements']>;
}) {
    return (
        <div className="gc-now-tile gc-now-tile--list">
            <span className="gc-now-tile__kicker">{tr('Друзі відкрили')}</span>
            <ul className="mt-1 space-y-1">
                {items.slice(0, 4).map((item) => {
                    const Icon = BADGE_ICONS[item.icon] ?? Award;
                    return (
                        <li key={`${item.user.id}-${item.key}`}>
                            <Link
                                href={`/${item.user.username}`}
                                className="gc-achievement-row"
                            >
                                <UserAvatar
                                    user={item.user}
                                    size="sm"
                                    showOnline={false}
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold">
                                        {item.user.first_name ?? item.user.name}
                                    </span>
                                    <span className="block truncate text-xs text-[var(--gc-text-2)]">
                                        {item.title}
                                    </span>
                                </span>
                                <span
                                    className="gc-achievement-row__icon"
                                    aria-hidden
                                >
                                    <Icon className="size-4" />
                                </span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/** Плитка обговорення: останнє повідомлення й відповідь просто з лобі. */
export function ChatTile({ chat }: { chat: NowData['chats'][number] }) {
    const [text, setText] = useState('');
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);
    const image = chat.media?.kind === 'image' ? chat.media : null;
    const voice = chat.media?.kind === 'voice' ? chat.media : null;
    const send = (e: React.FormEvent) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        api('POST', `/messages/${chat.id}`, { body: text.trim() })
            .then(() => {
                setText('');
                setSent(true);
            })
            .catch(() => toast.error(tr('Не вдалося надіслати.')))
            .finally(() => setBusy(false));
    };

    const reply = sent ? (
        <span className="relative text-sm text-[var(--gc-live)]">
            {tr('Відповідь надіслано.')}
        </span>
    ) : (
        <form onSubmit={send} className="relative flex items-center gap-1.5">
            <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={tr('Відповісти…')}
                aria-label={tr('Відповідь у «{title}»', { title: chat.title })}
                maxLength={2000}
                className="gc-glass-m gc-glass-input"
            />
            {text.trim() ? (
                <button
                    type="submit"
                    disabled={busy}
                    className="gc-glass-s gc-glass-btn gc-glass-btn--icon"
                    aria-label={tr('Надіслати')}
                >
                    <Send className="size-4" />
                </button>
            ) : (
                <VoiceReplyButton
                    chatId={chat.id}
                    onSent={() => setSent(true)}
                />
            )}
        </form>
    );

    // Картинка — заливка всього блоку з її пропорціями; текст і поле — на склі.
    if (image) {
        return (
            <div
                className="gc-media-block"
                style={{ aspectRatio: ratioOf(image.width, image.height) }}
            >
                <img
                    src={thumb(image.url, 640)}
                    alt=""
                    className="gc-media-block__img"
                />
                <Link
                    href={chat.href}
                    className="absolute inset-0"
                    aria-label={chat.title}
                />
                <span className="gc-glass-s gc-media-block__author">
                    <span className="truncate">{chat.title}</span>
                </span>
                <div className="gc-media-block__bottom">
                    <div className="gc-glass-caption" aria-hidden />
                    <p className="gc-media-block__caption">
                        {chat.author ? `${chat.author}: ` : ''}
                        {chat.preview ?? tr('Фото')}
                    </p>
                    {reply}
                </div>
            </div>
        );
    }

    return (
        <div className="gc-now-tile">
            <Link href={chat.href} className="gc-now-tile__kicker">
                {chat.title}
                {chat.unread > 0 && ` · ${chat.unread}`}
            </Link>
            {voice ? (
                <>
                    <span className="text-sm font-semibold">
                        {chat.author ?? tr('Голосове повідомлення')}
                    </span>
                    <VoicePlayer url={voice.url} duration={voice.duration} />
                </>
            ) : (
                <Link
                    href={chat.href}
                    className="gc-now-tile__title line-clamp-2"
                >
                    {chat.author ? `${chat.author}: ` : ''}
                    {chat.preview ?? tr('Нове повідомлення')}
                </Link>
            )}
            <div className="mt-auto">{reply}</div>
        </div>
    );
}
