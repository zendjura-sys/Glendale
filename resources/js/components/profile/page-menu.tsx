import type { Dispatch } from 'react';
import type { SetStateAction } from 'react';
import { Ticket, Ellipsis, Eye } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { SkinMusic } from '@/components/profile/skin-music';
import { Link, router } from '@inertiajs/react';
import {
    Ban,
    QrCode,
    PenLine,
    Swords,
    Settings,
    SlidersHorizontal,
    Flag,
    Gift,
} from 'lucide-react';
import { tr } from '@/lib/i18n';
import type { Props } from '@/components/profile/profile-types';

/** Дії сторінки в куті обкладинки: QR, меню власника чи гостя. */
export function ProfileMenu({
    profile,
    isSelf,
    guest,
    previewOn,
    modules,
    setToolsOpen,
    toolsOpen,
    duelsOn,
    blocked,
    setReportOpen,
}: {
    profile: Props['profile'];
    isSelf: boolean;
    guest: boolean;
    previewOn: boolean;
    modules: string[];
    setToolsOpen: Dispatch<SetStateAction<boolean>>;
    toolsOpen: boolean;
    duelsOn: boolean;
    blocked: boolean;
    setReportOpen: Dispatch<SetStateAction<boolean>>;
}) {
    return (
        <div className="gc-ph-tools" data-on-dark>
            {profile.skin_track?.url && (
                <SkinMusic
                    key={profile.skin_track.url}
                    track={profile.skin_track}
                />
            )}
            <Link
                href={`/${profile.username}/card`}
                aria-label="Game Card"
                title="Game Card"
            >
                <QrCode size={18} />
            </Link>
            {(isSelf || !guest) && (
                <DropdownMenu>
                    <DropdownMenuTrigger aria-label={tr('Меню профілю')}>
                        <Ellipsis size={20} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        className="gc-web-pop min-w-60 rounded-2xl p-2"
                    >
                        {isSelf ? (
                            <>
                                <DropdownMenuItem asChild>
                                    <Link href="/settings/profile">
                                        <PenLine />
                                        {tr('Редагувати профіль')}
                                    </Link>
                                </DropdownMenuItem>
                                {previewOn && (
                                    <DropdownMenuItem asChild>
                                        <Link
                                            href={`/${profile.username}?as=member`}
                                        >
                                            <Eye />
                                            {tr('Як мене бачать')}
                                        </Link>
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem asChild>
                                    <Link href="/settings/appearance">
                                        <Settings />
                                        {tr('Налаштування')}
                                    </Link>
                                </DropdownMenuItem>
                                {modules.includes('quests') && (
                                    <DropdownMenuItem asChild>
                                        <Link href="/season">
                                            <Ticket />
                                            {tr('Сезонний пропуск')}
                                        </Link>
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem
                                    onSelect={() => {
                                        setToolsOpen(!toolsOpen);
                                        if (!toolsOpen)
                                            requestAnimationFrame(() =>
                                                document
                                                    .getElementById(
                                                        'profile-tools',
                                                    )
                                                    ?.scrollIntoView({
                                                        block: 'nearest',
                                                    }),
                                            );
                                    }}
                                >
                                    <SlidersHorizontal />
                                    {tr('Інструменти сторінки')}
                                </DropdownMenuItem>
                            </>
                        ) : (
                            <>
                                {duelsOn && (
                                    <DropdownMenuItem asChild>
                                        <Link
                                            href={`/duels?to=${profile.username}`}
                                        >
                                            <Swords />
                                            {tr('Викликати на дуель')}
                                        </Link>
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem asChild>
                                    <Link
                                        href={`/plus?gift=${profile.username}#gift`}
                                    >
                                        <Gift />
                                        {tr('Подарувати GameCon+')}
                                    </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onSelect={() =>
                                        router.post(
                                            `/block/${profile.username}`,
                                            {},
                                            { preserveScroll: true },
                                        )
                                    }
                                >
                                    <Ban />
                                    {blocked
                                        ? tr('Зняти обмеження')
                                        : tr('Обмежити')}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onSelect={() => setReportOpen(true)}
                                >
                                    <Flag />
                                    {tr('Поскаржитися')}
                                </DropdownMenuItem>
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </div>
    );
}
