import type { Room } from 'livekit-client';
import { MicOff } from 'lucide-react';
import { type RefObject, useEffect, useState } from 'react';
import { Button } from '@/components/kit';
import { watchMutedMic } from '@/lib/talking-muted';

/** «Вас не чути»: людина говорить, а мікрофон вимкнено. Звук міряється в програмі й нікуди не йде. */
export function TalkingMuted({ room, live, muted, pttKey, onUnmute, onNever }: { room: RefObject<Room | null>; live: boolean; muted: boolean; pttKey: string | null; onUnmute: () => void; onNever: () => void }) {
    const [shown, setShown] = useState(false);
    useEffect(() => {
        if (!live || !muted) return;
        const stop = watchMutedMic(
            () => [...(room.current?.localParticipant.audioTrackPublications.values() ?? [])].find((p) => p.source === 'microphone' && room.current?.localParticipant.permissions?.canPublish !== false)?.track,
            () => setShown(true),
        );
        return () => {
            stop();
            setShown(false);
        };
    }, [room, live, muted]);
    useEffect(() => {
        if (!shown) return;
        const timer = window.setTimeout(() => setShown(false), 10_000);
        return () => window.clearTimeout(timer);
    }, [shown]);
    if (!shown || !muted) return null;
    return (
        <div role="status" className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-gc-pop p-2.5 text-sm text-ink ring-1 ring-ink/10">
            <MicOff size={16} className="text-amber-400" />
            <span className="mr-auto">{pttKey ? `Вас не чути. Говоріть, затиснувши ${pttKey}` : 'Вас не чути'}</span>
            {!pttKey && (
                <Button small tone="primary" onClick={onUnmute}>
                    Увімкнути
                </Button>
            )}
            <button type="button" onClick={onNever} className="px-1.5 text-xs text-ink/65 hover:text-ink">
                Більше не показувати
            </button>
        </div>
    );
}
