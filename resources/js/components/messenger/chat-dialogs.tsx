import type { User } from '@/types/auth';
import type { Dispatch } from 'react';
import type { SetStateAction } from 'react';
import type { UserCard } from '@/types';
import type { ChatViewProps } from './chat-view-types';
import { Lightbox } from '@/components/gc/media-grid';
import type { Attachment, ChatMessage } from '@/types';
import { MessageAroundDialog } from './message-around-dialog';
import { RemindDialog } from './remind-dialog';
import { ReportDialog } from './report-dialog';
import { ChatBackgroundDialog } from './chat-background';
import { AiSummaryDialog } from './ai-summary-dialog';
import { ChatBotsDialog } from './chat-bots-dialog';
import { GuestBanDialog } from './guest-ban-dialog';
import { ChatSharedDialog } from './chat-shared-dialog';
import { DocPreviewDialog } from './doc-preview';
import type { PreviewFile } from './doc-preview';
import { RestrictDialog } from './restrict-dialog';
import { NoteDialog } from './chat-extras';
import type { BubbleActions } from './message-bubble';

/** Вікна поверх розмови: фото, скарга, нагадування, медіа, фон, боти. */
export function ChatDialogs({
    lightbox,
    setLightbox,
    reportUrl,
    setReportUrl,
    active,
    around,
    setAround,
    reminding,
    setReminding,
    mediaPanelOn,
    sharedOpen,
    setSharedOpen,
    actions,
    backgroundsOn,
    backgroundOpen,
    setBackgroundOpen,
    canModerate,
    aiSummaryOn,
    summaryOpen,
    setSummaryOpen,
    botsOn,
    botsOpen,
    setBotsOpen,
    banningGuest,
    me,
    setBanningGuest,
    setMessages,
    restricting,
    setRestricting,
    previewing,
    setPreviewing,
    noteOpen,
    note,
    setNoteOpen,
    setNote,
}: {
    lightbox: { items: Attachment[]; index: number } | null;
    setLightbox: Dispatch<
        SetStateAction<{ items: Attachment[]; index: number } | null>
    >;
    reportUrl: string | null;
    setReportUrl: Dispatch<SetStateAction<string | null>>;
    active: ChatViewProps['active'];
    around: number | null;
    setAround: Dispatch<SetStateAction<number | null>>;
    reminding: ChatMessage | null;
    setReminding: Dispatch<SetStateAction<ChatMessage | null>>;
    mediaPanelOn: boolean;
    sharedOpen: boolean;
    setSharedOpen: Dispatch<SetStateAction<boolean>>;
    actions: BubbleActions;
    backgroundsOn: boolean;
    backgroundOpen: boolean;
    setBackgroundOpen: Dispatch<SetStateAction<boolean>>;
    canModerate: boolean;
    aiSummaryOn: boolean;
    summaryOpen: boolean;
    setSummaryOpen: Dispatch<SetStateAction<boolean>>;
    botsOn: boolean;
    botsOpen: boolean;
    setBotsOpen: Dispatch<SetStateAction<boolean>>;
    banningGuest: ChatMessage | null;
    me: User;
    setBanningGuest: Dispatch<SetStateAction<ChatMessage | null>>;
    setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
    restricting: UserCard | null;
    setRestricting: Dispatch<SetStateAction<UserCard | null>>;
    previewing: PreviewFile | null;
    setPreviewing: Dispatch<SetStateAction<PreviewFile | null>>;
    noteOpen: boolean;
    note: string | null;
    setNoteOpen: Dispatch<SetStateAction<boolean>>;
    setNote: Dispatch<SetStateAction<string | null>>;
}) {
    return (
        <>
            {lightbox && (
                <Lightbox
                    items={lightbox.items}
                    index={lightbox.index}
                    onClose={() => setLightbox(null)}
                />
            )}
            <ReportDialog url={reportUrl} onClose={() => setReportUrl(null)} />
            <MessageAroundDialog
                conversationId={active.id}
                messageId={around}
                onClose={() => setAround(null)}
            />
            <RemindDialog
                conversationId={active.id}
                message={reminding}
                onClose={() => setReminding(null)}
            />
            {mediaPanelOn && (
                <ChatSharedDialog
                    conversationId={active.id}
                    open={sharedOpen}
                    onOpenChange={setSharedOpen}
                    onJump={actions.onJump}
                />
            )}
            {backgroundsOn && (
                <ChatBackgroundDialog
                    conversationId={active.id}
                    open={backgroundOpen}
                    onOpenChange={setBackgroundOpen}
                    current={active.my_background ?? null}
                    shared={active.shared_background ?? null}
                    canShare={canModerate}
                />
            )}
            {aiSummaryOn && (
                <AiSummaryDialog
                    conversationId={active.id}
                    open={summaryOpen}
                    onOpenChange={setSummaryOpen}
                />
            )}
            {canModerate && botsOn && (
                <ChatBotsDialog
                    conversationId={active.id}
                    open={botsOpen}
                    onOpenChange={setBotsOpen}
                />
            )}
            <GuestBanDialog
                conversationId={active.id}
                message={banningGuest}
                canBanEverywhere={me.is_admin}
                onClose={() => setBanningGuest(null)}
                onBanned={(banned) =>
                    setMessages((current) =>
                        current.filter((m) => m.id !== banned.id),
                    )
                }
            />
            <RestrictDialog
                conversationId={active.id}
                user={restricting}
                onClose={() => setRestricting(null)}
            />
            <DocPreviewDialog
                file={previewing}
                onClose={() => setPreviewing(null)}
            />
            {noteOpen && (
                <NoteDialog
                    conversationId={active.id}
                    note={note}
                    onClose={() => setNoteOpen(false)}
                    onSaved={setNote}
                />
            )}
        </>
    );
}
