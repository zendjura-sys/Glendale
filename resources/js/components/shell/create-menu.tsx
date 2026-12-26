import { Link, usePage } from '@inertiajs/react';
import { Clapperboard, PencilLine, Plus, Podcast, Radio } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { openComposer } from '@/components/gc/live-dock';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

function Text({
    icon: Icon,
    title,
    hint,
}: {
    icon: LucideIcon;
    title: string;
    hint: string;
}) {
    return (
        <>
            <Icon className="mt-0.5 size-[18px] shrink-0 self-start" />
            <span className="min-w-0">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="block text-xs text-muted-foreground">
                    {hint}
                </span>
            </span>
        </>
    );
}

/** «Створити» в шапці: допис, момент, прямий чи голосовий ефір (лише те, що є в режимі людини). */
export function CreateMenu() {
    const { modules } = usePage().props;
    const livecast = usePlugin('livecast');
    const shows = usePlugin('live_shows');
    const links = [
        modules.includes('moments') && {
            href: '/moments',
            icon: Clapperboard,
            title: tr('Момент'),
            hint: tr('Коротке відео з гри чи життя'),
        },
        livecast && {
            href: '/livecast',
            icon: Radio,
            title: tr('Прямий ефір'),
            hint: tr('Показати гру чи камеру наживо'),
        },
        shows && {
            href: '/shows',
            icon: Podcast,
            title: tr('Голосовий ефір'),
            hint: tr('Розмова, до якої можна зайти'),
        },
    ].filter((l) => l !== false);
    const row = 'gap-3 rounded-xl px-3 py-2.5';

    if (!modules.includes('feed')) return null;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger className="gc-create" data-tour="create">
                <Plus className="size-[18px]" strokeWidth={2.25} />
                <span className="gc-create__label">{tr('Створити')}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                sideOffset={14}
                className="gc-web-pop w-72 rounded-2xl p-1.5"
            >
                <DropdownMenuItem className={row} onSelect={openComposer}>
                    <Text
                        icon={PencilLine}
                        title={tr('Запис')}
                        hint={tr('Текст, фото, відео чи опитування')}
                    />
                </DropdownMenuItem>
                {links.map((l) => (
                    <DropdownMenuItem key={l.href} asChild className={row}>
                        <Link href={l.href}>
                            <Text icon={l.icon} title={l.title} hint={l.hint} />
                        </Link>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
