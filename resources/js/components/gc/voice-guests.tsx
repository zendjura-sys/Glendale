import { Copy, UserX, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { clockTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type GuestRoom = {
    id: number;
    guests?: { id: number; name: string }[];
    guest_link?: { url: string; expires_at: string } | null;
    can_invite?: boolean;
};

const failed = (e: unknown) =>
    toast.error(
        e instanceof ApiError ? e.message : tr('Не вдалося виконати дію'),
    );

function copy(url: string) {
    navigator.clipboard.writeText(url).then(
        () => toast.success(tr('Посилання для гостя скопійовано.')),
        () => toast.error(tr('Не вдалося скопіювати.')),
    );
}

/** Створити посилання (або взяти чинне) й одразу скопіювати. */
export function inviteGuest(room: GuestRoom, reload: () => void) {
    api<{ url: string }>('POST', `/voice/rooms/${room.id}/guest-link`)
        .then(({ url }) => {
            copy(url);
            reload();
        })
        .catch(failed);
}

/** Гості кімнати й посилання для них: бачать усі, прибирає й закриває господар. */
export function VoiceGuests<T>({
    room,
    speaking,
    onState,
}: {
    room: GuestRoom;
    speaking: string[];
    onState: (state: T) => void;
}) {
    const guests = room.guests ?? [];
    if (guests.length === 0 && !room.guest_link) return null;
    const act = (path: string) =>
        void api<T>('DELETE', `/voice/rooms/${room.id}/${path}`)
            .then(onState)
            .catch(failed);

    return (
        <div className="mb-1 space-y-0.5 pl-8 text-xs">
            {guests.map((g) => (
                <div
                    key={g.id}
                    className="flex min-h-8 items-center gap-2 rounded-lg px-1.5"
                >
                    <span
                        className={cn(
                            'min-w-0 truncate',
                            speaking.includes(`g${g.id}`) && 'font-semibold',
                        )}
                    >
                        {g.name}
                    </span>
                    <span className="gc-solid-2 rounded-chip px-2 py-0.5 text-(--gc-text-2)">
                        {tr('Гість')}
                    </span>
                    {room.can_invite && (
                        <button
                            type="button"
                            onClick={() => act(`guests/${g.id}`)}
                            aria-label={tr('Прибрати гостя {name}', {
                                name: g.name,
                            })}
                            title={tr('Прибрати гостя')}
                            className="ml-auto inline-flex size-8 items-center justify-center rounded-lg text-red-400 hover:bg-(--gc-l3)"
                        >
                            <UserX className="size-4" />
                        </button>
                    )}
                </div>
            ))}
            {room.guest_link && (
                <div className="flex min-h-8 items-center gap-1 px-1.5 text-(--gc-text-2)">
                    <span className="min-w-0 flex-1">
                        {tr('Посилання для гостей діє до {time}', {
                            time: clockTime(room.guest_link.expires_at),
                        })}
                    </span>
                    <button
                        type="button"
                        onClick={() =>
                            room.guest_link && copy(room.guest_link.url)
                        }
                        aria-label={tr('Скопіювати посилання для гостей')}
                        title={tr('Скопіювати посилання для гостей')}
                        className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-(--gc-l3)"
                    >
                        <Copy className="size-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => act('guest-link')}
                        aria-label={tr('Закрити посилання для гостей')}
                        title={tr('Закрити посилання для гостей')}
                        className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-(--gc-l3)"
                    >
                        <X className="size-4" />
                    </button>
                </div>
            )}
        </div>
    );
}
