import type { LucideIcon } from 'lucide-react';
import type {
    ChatHistory,
    ConversationDetails,
    ConversationSummary,
} from '@/types';

export type ChatViewProps = {
    active: ConversationDetails;
    history: ChatHistory;
    conversations: ConversationSummary[];
    draft?: string | null;
    onRead: (conversationId: number) => void;
    onOpenInfo: () => void;
    onTypingChange: (name: string | null) => void;
    /** Бесіда — канал спільноти: свій значок, тема замість кількості учасників, без дій вхідних. */
    channel?: {
        icon: LucideIcon;
        topic: string | null;
        onBack: () => void;
        onSettings?: () => void;
        /** Надіслати повідомлення «реакція — роль» (керівники спільноти). */
        onRolePick?: () => void;
    };
    /** Куди веде «Назад» на телефоні (Хаб повертає до свого списку). */
    backHref?: string;
};
