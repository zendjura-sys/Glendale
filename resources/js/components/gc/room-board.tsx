import { router, usePage } from '@inertiajs/react';
import { PenTool } from 'lucide-react';
import { toast } from 'sonner';
import { useRealtime } from '@/hooks/use-realtime';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { useVoice } from '@/lib/voice';

/** Кнопка панелі розмови: спільна тактична дошка дзвінка чи голосової кімнати. Розмова триває. */
export function RoomBoardButton({ className }: { className: string }) {
    const voice = useVoice();
    const on = usePlugin('tactic_board');
    const me = (usePage().props.auth as { user?: { id: number } } | undefined)
        ?.user?.id;
    const room =
        voice.kind === 'call' && voice.callId
            ? `call-${voice.callId}`
            : voice.kind === 'room' && voice.roomId
              ? `room-${voice.roomId}`
              : null;

    if (!on || !room || !me || voice.status !== 'connected') return null;

    const open = () =>
        void api<{ id: number }>('POST', '/party/boards', { room })
            .then((board) => router.visit(`/party/boards/${board.id}`))
            .catch((e) =>
                toast.error(
                    e instanceof ApiError
                        ? e.message
                        : tr('Не вдалося. Спробуйте ще раз.'),
                ),
            );

    return (
        <>
            <BoardInvites userId={me} />
            <button
                type="button"
                onClick={open}
                aria-label={tr('Тактична дошка')}
                title={tr('Тактична дошка')}
                className={className}
            >
                <PenTool className="size-4" />
            </button>
        </>
    );
}

/** Хтось у розмові відкрив дошку. */
function BoardInvites({ userId }: { userId: number }) {
    useRealtime(`App.Models.User.${userId}`, {
        'board.opened': (event: { id: number; by: string }) => {
            toast(tr('Тактична дошка: запрошує {name}', { name: event.by }), {
                action: {
                    label: tr('Відкрити'),
                    onClick: () => router.visit(`/party/boards/${event.id}`),
                },
            });
        },
    });

    return null;
}
