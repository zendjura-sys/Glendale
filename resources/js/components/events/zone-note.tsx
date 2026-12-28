import { zoneNote } from '@/lib/event-time';

/** Біля поля часу: чий це час. Видно лише тим, у кого годинник іде не за Києвом. */
export function ZoneNote({ at }: { at: string }) {
    const note = zoneNote(at);

    return note === null ? null : (
        <span className="mt-1 block text-xs text-white/55 sm:col-span-2">
            {note}
        </span>
    );
}
