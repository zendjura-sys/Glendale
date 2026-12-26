import { useEffect, useRef, useState } from 'react';
import { BubblesSkeleton } from '@/components/gc/skeletons';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { dayTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChatMessage } from '@/types';

/** Далеке повідомлення з розмовою навколо: не треба гортати тисячі рядків. */
export function MessageAroundDialog({
    conversationId,
    messageId,
    onClose,
}: {
    conversationId: number;
    messageId: number | null;
    onClose: () => void;
}) {
    const [messages, setMessages] = useState<ChatMessage[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const target = useRef<HTMLLIElement>(null);

    useEffect(() => {
        if (messageId === null) return;
        let live = true;
        setMessages(null);
        setError(null);
        api<{ messages: ChatMessage[] }>(
            'GET',
            `/messages/${conversationId}/around/${messageId}`,
        )
            .then((data) => live && setMessages(data.messages))
            .catch(
                (e: unknown) =>
                    live &&
                    setError(
                        e instanceof Error
                            ? e.message
                            : tr('Не вдалося завантажити.'),
                    ),
            );

        return () => {
            live = false;
        };
    }, [conversationId, messageId]);

    useEffect(() => {
        target.current?.scrollIntoView({ block: 'center' });
    }, [messages]);

    return (
        <Dialog
            open={messageId !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 sm:max-w-lg">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold text-white">
                        {tr('Повідомлення в історії')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/50">
                        {tr('Розмова навколо нього, без гортання всього чату.')}
                    </DialogDescription>
                </div>
                {error ? (
                    <p className="py-10 text-center text-sm text-white/60">
                        {error}
                    </p>
                ) : messages === null ? (
                    <BubblesSkeleton />
                ) : (
                    <ul className="-mx-2 max-h-[62dvh] space-y-1 overflow-y-auto">
                        {messages.map((message) => {
                            const image = message.attachments.find(
                                (a) =>
                                    (a.type ?? 'image') === 'image' &&
                                    !a.view_once,
                            );
                            const own = message.id === messageId;

                            return (
                                <li
                                    key={message.id}
                                    ref={own ? target : undefined}
                                    aria-current={own ? 'true' : undefined}
                                    className={cn(
                                        'rounded-xl px-3 py-2',
                                        own && 'gc-solid-2',
                                    )}
                                >
                                    <span className="flex items-baseline gap-2 text-xs text-white/50">
                                        <span className="min-w-0 truncate font-semibold text-white/80">
                                            {message.user?.first_name ??
                                                message.bot?.name ??
                                                message.guest?.name ??
                                                tr('Повідомлення')}
                                        </span>
                                        {dayTime(message.created_at)}
                                    </span>
                                    <span className="mt-0.5 block text-sm break-words whitespace-pre-wrap text-white">
                                        {message.body || message.preview}
                                    </span>
                                    {image && (
                                        <img
                                            src={image.url}
                                            alt=""
                                            width={image.width ?? undefined}
                                            height={image.height ?? undefined}
                                            loading="lazy"
                                            className="mt-1.5 h-auto max-h-48 w-auto max-w-full rounded-lg"
                                        />
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </DialogContent>
        </Dialog>
    );
}
