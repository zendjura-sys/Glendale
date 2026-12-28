import { router, usePage } from '@inertiajs/react';
import {
    Bell,
    BellOff,
    Bot,
    Download,
    Eye,
    EyeOff,
    Folder,
    FolderOpen,
    Gamepad2,
    Headphones,
    Mail,
    Megaphone,
    MoreHorizontal,
    Pin,
    StickyNote,
    Volume2,
    Wallpaper,
    ScrollText,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { askRally } from '@/components/families/rally';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SaveChatDialog } from './save-chat-dialog';
import { SOUND_LABELS } from '@/components/settings/notify-sound-picker';
import { api } from '@/lib/api';
import { PAUSES, pauseLabel } from '@/lib/pause';
import type { PauseFor } from '@/lib/pause';
import { getPlayerState } from '@/lib/player';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { NOTIFY_SOUNDS, playNotifySound } from '@/lib/sounds';
import type { NotifySound } from '@/lib/sounds';
import type { ConversationDetails } from '@/types';

type Props = {
    active: ConversationDetails;
    /** Канал спільноти: без особистих дій (папка, закріплення, звіти). */
    inChannel: boolean;
    hasNote: boolean;
    onFolder: () => void;
    onShared: () => void;
    onBackground: () => void;
    onNote: () => void;
    onGame: (kind: 'trivia' | 'guess' | 'tictac' | 'bingo') => void;
    /** Немає — дія недоступна. */
    onSummary?: () => void;
    onBots?: () => void;
};

/** Дія зі списком чатів: лишаємось на місці, оновлюємо тільки потрібне. */
function act(url: string, only: string[], done?: string) {
    router.post(
        url,
        {},
        {
            preserveScroll: true,
            preserveState: true,
            only,
            onSuccess: () => done && toast.success(done),
        },
    );
}

/** Свій звук цього чату на всіх пристроях; «default» — як для всіх. */
function setChatSound(url: string, sound: NotifySound | 'default') {
    api('PUT', `${url}/sound`, { sound })
        .then(() => router.reload({ only: ['active'] }))
        .catch(() => toast.error(tr('Не вдалося змінити звук чату.')));
}

/** Тиша для всієї папки: чат, доданий до неї пізніше, теж мовчатиме. */
function muteFolder(folder: string, duration: PauseFor) {
    api('PUT', '/messages/folders/mute', { folder, duration })
        .then(() => {
            router.reload({ only: ['active', 'conversations', 'counters'] });
            toast.success(
                duration === 'off'
                    ? tr('Папка знову зі сповіщеннями.')
                    : tr('Папка «{name}» мовчить.', { name: folder }),
            );
        })
        .catch(() => toast.error(tr('Не вдалося змінити сповіщення папки.')));
}

/**
 * Меню «Ще» в шапці чату. У шапці лишились тільки дзвінок, пошук і відомості, решта — тут, трьома групами:
 * що роблять із самим чатом, що в ньому є, що робити разом.
 */
export function ChatMenu({
    active,
    inChannel,
    hasNote,
    onFolder,
    onShared,
    onBackground,
    onNote,
    onGame,
    onSummary,
    onBots,
}: Props) {
    const { modules, auth } = usePage().props;
    const soundsOn = usePlugin('chat_sounds');
    const unreadOn = usePlugin('mark_unread');
    const receiptsOn = usePlugin('read_receipts');
    const foldersOn = usePlugin('chat_folders');
    const mediaOn = usePlugin('chat_media_panel');
    const backgroundsOn = usePlugin('chat_backgrounds');
    const notesOn = usePlugin('chat_notes');
    const gamesOn = usePlugin('chat_games');
    const saveOn = usePlugin('chat_save') && !inChannel;
    // «?save=1» — зі сповіщення про готовий файл.
    const page = usePage().url;
    const [saving, setSaving] = useState(
        () => new URLSearchParams(page.split('?')[1] ?? '').get('save') === '1',
    );
    const url = `/messages/${active.id}`;

    const chat: ReactNode[] = [
        <DropdownMenuItem
            key="mute"
            onSelect={() =>
                act(
                    `${url}/mute`,
                    ['active', 'conversations', 'counters'],
                    active.is_muted
                        ? tr('Сповіщення увімкнено.')
                        : tr('Сповіщення вимкнено.'),
                )
            }
        >
            {active.is_muted ? (
                <Bell className="size-4" />
            ) : (
                <BellOff className="size-4" />
            )}
            {active.is_muted
                ? tr('Увімкнути сповіщення')
                : tr('Вимкнути сповіщення')}
        </DropdownMenuItem>,
        !inChannel && (
            <DropdownMenuItem
                key="pin"
                onSelect={() => act(`${url}/pin`, ['active', 'conversations'])}
            >
                <Pin className="size-4" />
                {active.pinned
                    ? tr('Відкріпити чат')
                    : tr('Закріпити чат угорі')}
            </DropdownMenuItem>
        ),
        unreadOn && !inChannel && (
            <DropdownMenuItem
                key="unread"
                onSelect={() => router.post(`${url}/unread`)}
            >
                <Mail className="size-4" />
                {tr('Позначити непрочитаним')}
            </DropdownMenuItem>
        ),
        foldersOn && !inChannel && (
            <DropdownMenuItem key="folder" onSelect={onFolder}>
                <Folder className="size-4" />
                {active.folder
                    ? tr('Папка: {name}', { name: active.folder })
                    : tr('Додати в папку')}
            </DropdownMenuItem>
        ),
        foldersOn && !inChannel && active.folder && active.folder_muted && (
            <DropdownMenuItem
                key="folder-mute"
                onSelect={() => muteFolder(active.folder!, 'off')}
            >
                <Bell className="size-4" />
                {[
                    tr('Увімкнути сповіщення папки'),
                    pauseLabel(active.folder_muted),
                ]
                    .filter(Boolean)
                    .join(' · ')}
            </DropdownMenuItem>
        ),
        foldersOn && !inChannel && active.folder && !active.folder_muted && (
            <DropdownMenuSub key="folder-mute">
                <DropdownMenuSubTrigger className="gap-2">
                    <BellOff className="size-4" />
                    {tr('Вимкнути сповіщення папки')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                    {PAUSES.filter((p) => p.key !== '30m').map((p) => (
                        <DropdownMenuItem
                            key={p.key}
                            onSelect={() => muteFolder(active.folder!, p.key)}
                        >
                            {p.label()}
                        </DropdownMenuItem>
                    ))}
                </DropdownMenuSubContent>
            </DropdownMenuSub>
        ),
        soundsOn && !active.is_muted && (
            <DropdownMenuSub key="sound">
                <DropdownMenuSubTrigger className="gap-2">
                    <Volume2 className="size-4" />
                    {tr('Звук чату')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                    <DropdownMenuRadioGroup value={active.sound ?? 'default'}>
                        {(['default', ...NOTIFY_SOUNDS] as const).map((s) => (
                            <DropdownMenuRadioItem
                                key={s}
                                value={s}
                                // Меню лишається відкритим: можна послухати кілька й зупинитися на своєму.
                                onSelect={(event) => {
                                    event.preventDefault();
                                    setChatSound(url, s);
                                    playNotifySound(
                                        s === 'default'
                                            ? auth.user?.notify_sound
                                            : s,
                                        true,
                                    );
                                }}
                            >
                                {s === 'default'
                                    ? tr('Як для всіх')
                                    : SOUND_LABELS[s]}
                            </DropdownMenuRadioItem>
                        ))}
                    </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
            </DropdownMenuSub>
        ),
        receiptsOn && !inChannel && (
            <DropdownMenuItem
                key="receipts"
                onSelect={() => act(`${url}/receipts`, ['active'])}
            >
                {active.share_receipts === false ? (
                    <Eye className="size-4" />
                ) : (
                    <EyeOff className="size-4" />
                )}
                {active.share_receipts === false
                    ? tr('Показувати «прочитано»')
                    : tr('Приховати «прочитано»')}
            </DropdownMenuItem>
        ),
    ];

    const content: ReactNode[] = [
        active.rally_family && (
            <DropdownMenuItem
                key="rally"
                onSelect={() =>
                    active.rally_family &&
                    askRally({ slug: active.rally_family.slug })
                }
            >
                <Megaphone className="size-4" />
                {tr('Терміновий збір')}
            </DropdownMenuItem>
        ),
        mediaOn && (
            <DropdownMenuItem key="shared" onSelect={onShared}>
                <FolderOpen className="size-4" />
                {tr('Фото, файли й посилання')}
            </DropdownMenuItem>
        ),
        saveOn && (
            <DropdownMenuItem key="save" onSelect={() => setSaving(true)}>
                <Download className="size-4" />
                {tr('Зберегти листування')}
            </DropdownMenuItem>
        ),
        onSummary && (
            <DropdownMenuItem key="summary" onSelect={onSummary}>
                <ScrollText className="size-4" />
                {tr('Підсумок від ШІ')}
            </DropdownMenuItem>
        ),
        notesOn && (
            <DropdownMenuItem key="note" onSelect={onNote}>
                <StickyNote className="size-4" />
                {hasNote ? tr('Моя нотатка') : tr('Додати нотатку')}
            </DropdownMenuItem>
        ),
        backgroundsOn && (
            <DropdownMenuItem key="background" onSelect={onBackground}>
                <Wallpaper className="size-4" />
                {tr('Фон чату')}
            </DropdownMenuItem>
        ),
        onBots && (
            <DropdownMenuItem key="bots" onSelect={onBots}>
                <Bot className="size-4" />
                {tr('Боти чату')}
            </DropdownMenuItem>
        ),
    ];

    const together: ReactNode[] = [
        modules.includes('music') && !inChannel && (
            <DropdownMenuItem
                key="music"
                onSelect={() => {
                    const track = getPlayerState().current;
                    router.post('/music/together', {
                        conversation_id: active.id,
                        track_id: track?.source === 'local' ? track.id : null,
                    });
                }}
            >
                <Headphones className="size-4" />
                {tr('Слухати музику разом')}
            </DropdownMenuItem>
        ),
        gamesOn && (
            <DropdownMenuSub key="games">
                <DropdownMenuSubTrigger className="gap-2">
                    <Gamepad2 className="size-4" />
                    {tr('Зіграти в чаті')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                    <DropdownMenuItem onSelect={() => onGame('trivia')}>
                        {tr('Ігрова вікторина')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onGame('guess')}>
                        {tr('Вгадай гру')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onGame('tictac')}>
                        {tr('Хрестики-нулики')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onGame('bingo')}>
                        {tr('Бінго вечора')}
                    </DropdownMenuItem>
                </DropdownMenuSubContent>
            </DropdownMenuSub>
        ),
    ];

    const groups = [
        { title: tr('Чат'), items: chat.filter(Boolean) },
        { title: tr('Усередині'), items: content.filter(Boolean) },
        { title: tr('Разом'), items: together.filter(Boolean) },
    ].filter((group) => group.items.length > 0);

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger
                    className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-white/60 transition outline-none hover:bg-[var(--gc-l3)] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-400 data-[state=open]:bg-[var(--gc-l3)] data-[state=open]:text-white"
                    aria-label={tr('Ще')}
                    title={tr('Ще')}
                >
                    <MoreHorizontal className="size-[18px]" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                    {groups.map((group, index) => (
                        <Fragment key={group.title}>
                            {index > 0 && <DropdownMenuSeparator />}
                            <DropdownMenuLabel className="text-xs font-medium text-white/45">
                                {group.title}
                            </DropdownMenuLabel>
                            {group.items}
                        </Fragment>
                    ))}
                </DropdownMenuContent>
            </DropdownMenu>
            {saveOn && (
                <SaveChatDialog
                    conversationId={active.id}
                    open={saving}
                    onOpenChange={setSaving}
                />
            )}
        </>
    );
}
