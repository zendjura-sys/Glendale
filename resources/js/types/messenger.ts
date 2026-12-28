import type { NotifySound } from '@/lib/sounds';
import type { CallPlan } from '@/lib/call-plan';
import type { TimePoll } from '@/lib/time-poll';
import type { CallState } from '@/lib/voice';
import type { UserCard } from './social';

export type ConversationType = 'direct' | 'group';
export type MemberRole = 'owner' | 'admin' | 'member';

export type MessageType =
    | 'game'
    | 'text'
    | 'system'
    | 'sticker'
    | 'voice'
    | 'contact'
    | 'video_note'
    | 'poll'
    | 'call_plan'
    | 'time_poll';

export type ChatAttachment = {
    id: number;
    /** Колірна пляма, доки фото вантажиться (lib/tint.ts). */
    tint?: string;
    type: 'image' | 'file' | 'voice' | 'video_note';
    url: string;
    width: number | null;
    height: number | null;
    name?: string | null;
    mime?: string | null;
    size?: number | null;
    duration?: number | null;
    waveform?: number[] | null;
    /** Розшифровка голосового, якщо вже є. */
    transcript?: string | null;
    /** Документ можна переглянути на сайті (PDF, текст, аудіо, відео). */
    preview?: 'pdf' | 'text' | 'image' | 'audio' | 'video' | null;
    /** Фото «на один перегляд»: посилання немає, відкривається через /once. */
    view_once?: boolean;
    viewed_by?: number[];
};

export type StickerItem = {
    id: number;
    url: string;
    emoji: string | null;
    shortcode?: string | null;
    /** Набір сім'ї/клану/сервера — бейдж «учасник …». */
    group?: { type: string; id: number; name: string; url: string } | null;
};

/** Міні-гра в чаті (стан — на сервері). */
export type ChatGame = {
    kind: 'trivia' | 'guess' | 'tictac' | 'bingo';
    by: number;
    question?: string;
    image?: string | null;
    options?: string[];
    answer?: number;
    answers?: {
        user_id: number;
        name: string;
        option: number;
        right: boolean;
    }[];
    /** Бінго: фрази, поля гравців (номери фраз), хто що підтвердив. */
    phrases?: string[];
    boards?: Record<number, number[]>;
    marks?: Record<number, number[]>;
    lines?: Record<number, number[]>;
    winners?: { id: number; name: string }[];
    winner?: number | string | null;
    winner_name?: string | null;
    done?: boolean;
    board?: string;
    x?: number;
    x_name?: string;
    o?: number | null;
    o_name?: string | null;
    turn?: 'x' | 'o';
    line?: number[];
};

export type StickerPackItem = {
    id: number;
    slug: string;
    name: string;
    /** Набір GameCon+ */
    is_plus?: boolean;
    /** Без підписки — видно, але надіслати не можна */
    locked?: boolean;
    stickers: StickerItem[];
};

export type ContactCard = UserCard & { is_friend?: boolean };

export type OutgoingMessage =
    | {
          kind: 'text';
          body: string;
          images: File[];
          files: File[];
          publishAt?: string | null;
          vanish?: boolean;
          /** Без звуку: сповіщення прийде тихо. */
          quiet?: boolean;
          /** Одне фото «на один перегляд». */
          once?: boolean;
          card?: {
              kind: string;
              id: number;
              title: string;
              hint: string;
              href: string;
              image: string | null;
          } | null;
      }
    | { kind: 'sticker'; sticker: StickerItem }
    | { kind: 'voice'; blob: Blob; duration: number; waveform: number[] }
    | { kind: 'video_note'; blob: Blob; duration: number }
    | { kind: 'contact'; contact: ContactCard };

/** Реакції під повідомленням: user_ids — щоб позначити свою. */
export type MessageReaction = {
    emoji: string;
    count: number;
    user_ids: number[];
};

export type ChatPoll = {
    options: { text: string; count: number; voters: UserCard[] }[];
    total: number;
    multiple: boolean;
    anonymous: boolean;
    closed: boolean;
    mine: number[];
};

export type BotEmbed = {
    title?: string;
    description?: string;
    url?: string;
    color?: number | null;
    author?: { name?: string; url?: string; icon_url?: string };
    fields?: { name: string; value: string; inline?: boolean }[];
    image?: { url: string };
    thumbnail?: { url: string };
    footer?: { text?: string; icon_url?: string };
    timestamp?: string;
};

export type BotComponent = {
    type: 2 | 3;
    style?: 1 | 2 | 3 | 4 | 5;
    label?: string;
    custom_id?: string;
    url?: string;
    disabled?: boolean;
    emoji?: { name?: string };
    placeholder?: string;
    options?: { label: string; value: string; description?: string }[];
    min_values?: number;
    max_values?: number;
};

export type BotComponentRow = { type: 1; components: BotComponent[] };

/** Команда бота через «/» (меню над полем введення). */
export type BotCommandItem = {
    id: number;
    app_id: number;
    bot: { name: string; app_id: number; avatar: string | null };
    name: string;
    description: string;
    options: {
        name: string;
        description: string;
        type: 3 | 4 | 5 | 6 | 10;
        required?: boolean;
        choices?: { name: string; value: string | number }[];
    }[];
};

export type ChatMessage = {
    id: number;
    conversation_id: number;
    type: MessageType;
    body: string | null;
    /** Дзвінок без відповіді: id того, хто телефонував. */
    missed_call?: number | null;
    preview?: string;
    user: UserCard | null;
    /** Повідомлення гостя без акаунта (гостьовий чат спільноти). */
    guest?: { name: string } | null;
    /** Повідомлення бота: внутрішнього (привітання, автопост) чи бота розробника (app_id). */
    bot?: {
        name: string;
        app_id?: number | null;
        avatar?: string | null;
    } | null;
    /** Бот розробника (як у Discord): картки, кнопки й списки, хто викликав команду. */
    embeds?: BotEmbed[] | null;
    components?: BotComponentRow[] | null;
    interaction?: { name: string; user: string } | null;
    /** «Бот думає…» (відкладена відповідь). */
    loading?: boolean;
    /** Видно лише мені (приховане повідомлення бота), id < 0. */
    ephemeral?: boolean;
    /** Схоже на шахрайство: пояснення, отримувач бачить розмитим. */
    scam?: string | null;
    sticker?: StickerItem | null;
    contact?: ContactCard | null;
    poll?: ChatPoll | null;
    call_plan?: CallPlan | null;
    time_poll?: TimePoll | null;
    game?: ChatGame | null;
    /** Власні емодзі :код: → адреса картинки. */
    emoji?: Record<string, string> | null;
    reply_to: {
        id: number;
        body: string | null;
        preview?: string | null;
        author: string | null;
        has_attachments: boolean;
        deleted: boolean;
    } | null;
    attachments: ChatAttachment[];
    /** Відповідь у гілці (id кореня) і лічильник гілки в кореня. */
    thread_root_id?: number | null;
    thread?: { count: number; last_at: string | null } | null;
    edited_at: string | null;
    /** Надіслано без звуку. */
    quiet?: boolean;
    publish_at?: string | null;
    expires_at?: string | null;
    created_at: string;
    starred?: boolean;
    reactions?: MessageReaction[];
    /** Роль за реакцією: кнопки під повідомленням. */
    role_pick?:
        | {
              emoji: string;
              role_id: number;
              name: string;
              color: string | null;
          }[]
        | null;
    forward?: { name: string; username: string | null } | null;
    card?: {
        kind: string;
        id: number;
        title: string;
        hint: string;
        href: string;
        image: string | null;
        /** Жанри гри чи тайтлу. */
        tags?: string[];
    } | null;
    /** Локальний стан оптимістичної відправки. */
    /** sending — іде; failed — не вийшло; queued — чекає мережі (у черзі браузера). */
    pending?: 'sending' | 'failed' | 'queued';
    local_id?: string;
};

export type ConversationSummary = {
    id: number;
    type: ConversationType;
    title: string;
    avatar_url: string | null;
    peer: UserCard | null;
    members_count: number;
    unread: number;
    is_muted: boolean;
    /** Заглушено сам чат, а не його папку. */
    own_muted?: boolean;
    pinned?: boolean;
    /** Свій звук чату; null — як для всіх. */
    sound?: NotifySound | null;
    folder?: string | null;
    last_message: {
        id: number;
        type: MessageType;
        body: string | null;
        preview?: string;
        author: string | null;
        is_own: boolean;
        has_attachments: boolean;
        created_at: string;
    } | null;
};

export type ConversationMember = UserCard & {
    role: MemberRole;
    timeout_until?: string | null;
};

export type ConversationDetails = {
    id: number;
    type: ConversationType;
    title: string;
    avatar_url: string | null;
    peer:
        | (UserCard & { last_seen_at: string | null; gender: string | null })
        | null;
    /** Незнайомець, схожий на друга чи лідера глядача. */
    lookalike?: import('./social').Lookalike | null;
    /** Чат сім’ї, де працює терміновий збір. */
    rally_family?: { id: number; slug: string } | null;
    can_write: boolean;
    /** Запит на листування: людина ще не прийняла цю розмову. */
    request?: boolean;
    /** Чиї фото показувати відкрито: підлітку в групі та в запиті на листування. */
    photos_from?: number[] | null;
    is_muted: boolean;
    /** Особиста бесіда з ботом: хто це і чи не вимкнула його людина. */
    bot?: import('@/components/messenger/direct-bot-bar').DirectBot | null;
    share_receipts?: boolean;
    slow_seconds?: number;
    automod?: {
        links: boolean;
        caps: boolean;
        flood: boolean;
        words: string[];
    } | null;
    pinned?: boolean;
    /** Свій звук чату; null — як для всіх. */
    sound?: NotifySound | null;
    folder?: string | null;
    /** Уся папка мовчить: час завершення, «on» або null. */
    folder_muted?: string | null;
    my_role: MemberRole;
    read_up_to: number;
    members: ConversationMember[];
    members_count: number;
    /** Дзвінок, що триває в бесіді, і чи можна дзвонити. */
    call?: CallState | null;
    can_call?: boolean;
    calls_enabled?: boolean;
    /** Чому не можна писати (канал «Оголошення» тощо). */
    locked_text?: string | null;
    /** «Поки вас не було»: зведена непрочитаного в групі. */
    catch_up?: CatchUp | null;
    /** Де людина зупинилася на мить відкриття; far — непрочитаного понад 200. */
    unread_mark?: {
        after: number;
        first_id: number;
        count: number;
        far: boolean;
    } | null;
    /** Тайм-аут від адміністраторів: до коли не можна писати. */
    timeout_until?: string | null;
    /** Фон чату (особистий або спільний) і що вибрано. */
    background?: { preset: string | null; image: string | null } | null;
    my_background?: string | null;
    shared_background?: string | null;
    /** Особиста нотатка до бесіди й закріплені повідомлення. */
    note?: string | null;
    pins?: ChatPin[];
    can_pin?: boolean;
    /** Ролі спільноти для @згадок (канал спільноти). */
    mention_roles?: MentionRole[];
};

export type MentionRole = {
    id: number;
    name: string;
    slug: string;
    color: string | null;
    can: boolean;
};

export type ChatPin = { id: number; preview: string; author: string | null };

export type ChatHistory = {
    messages: ChatMessage[];
    has_more: boolean;
};

export type InboxEvent = {
    conversation_id: number;
    message: ChatMessage | null;
    is_muted: boolean;
    /** Свій звук чату; null — як для всіх. */
    sound?: NotifySound | null;
    unread_total: number;
};

export type CatchUpItem = {
    id: number;
    author: string | null;
    text: string | null;
    link: string | null;
    reactions: number;
    created_at: string;
};

export type CatchUp = {
    count: number;
    people: number;
    first_id: number;
    sections: {
        key: 'mentions' | 'plans' | 'popular' | 'links';
        items: CatchUpItem[];
    }[];
};
