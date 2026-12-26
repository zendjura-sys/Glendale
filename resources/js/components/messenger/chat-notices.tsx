import type { Dispatch } from 'react';
import type { SetStateAction } from 'react';
import type { ChatViewProps } from './chat-view-types';
import { Phone, StickyNote } from 'lucide-react';
import { RallyBar } from '@/components/families/rally';
import { LookalikeNotice } from '@/components/gc/lookalike-notice';
import { startCall } from '@/lib/voice';
import type { CallState } from '@/lib/voice';
import type { ChatPin } from '@/types';
import { PinnedBar } from './chat-extras';
import type { BubbleActions } from './message-bubble';
import { tr } from '@/lib/i18n';

/** Смужки під шапкою: дзвінок, закріплене, збір, схожий нік, нотатка. */
export function ChatNotices({
    call,
    inThisCall,
    isGroup,
    canCall,
    active,
    pinsOn,
    pins,
    actions,
    notesOn,
    note,
    setNoteOpen,
}: {
    call: CallState | null;
    inThisCall: boolean;
    isGroup: boolean;
    canCall: boolean;
    active: ChatViewProps['active'];
    pinsOn: boolean;
    pins: ChatPin[];
    actions: BubbleActions;
    notesOn: boolean;
    note: string | null;
    setNoteOpen: Dispatch<SetStateAction<boolean>>;
}) {
    return (
        <>
            {call && !inThisCall && call.joined.length > 0 && (
                <div className="flex items-center gap-3 bg-emerald-400/[0.07] px-3 py-2 sm:px-4">
                    <Phone className="size-4 shrink-0 text-emerald-300" />
                    <span className="min-w-0 flex-1 truncate text-sm text-white/80">
                        {isGroup
                            ? tr('Іде груповий дзвінок')
                            : tr('Іде дзвінок')}{' '}
                        · {call.joined.map((p) => p.name).join(', ')}
                    </span>
                    {canCall && (
                        <button
                            type="button"
                            onClick={() =>
                                void startCall({
                                    id: active.id,
                                    title: active.title,
                                })
                            }
                            className="inline-flex h-8 shrink-0 items-center rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-white transition hover:bg-emerald-500/85"
                        >
                            {tr('Приєднатися')}
                        </button>
                    )}
                </div>
            )}

            {pinsOn && <PinnedBar pins={pins} onJump={actions.onJump} />}
            {active.rally_family && (
                <RallyBar
                    key={active.rally_family.id}
                    familyId={active.rally_family.id}
                    slug={active.rally_family.slug}
                    className="mx-3 mt-2 sm:mx-4"
                />
            )}
            {active.lookalike && active.peer && (
                <LookalikeNotice
                    lookalike={active.lookalike}
                    person={active.peer}
                    className="mx-3 mt-2 sm:mx-4"
                />
            )}
            {notesOn && note && (
                <button
                    type="button"
                    onClick={() => setNoteOpen(true)}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-white/55 sm:px-4"
                >
                    <StickyNote className="size-3.5 shrink-0 text-amber-300" />
                    <span className="truncate">{note}</span>
                </button>
            )}
        </>
    );
}
