import { Link, usePage } from '@inertiajs/react';
import { Crown, Shield, Swords, Users, MessagesSquare } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

export function useChatHub() {
    const enabled = usePlugin('hub');
    return usePage().props.modules.includes('messages') && enabled;
}
export function SpaceNavigation({ current }: { current?: string }) {
    const { modules } = usePage().props;
    const chat = useChatHub();
    const links = [
        { key: 'families', href: '/families', label: tr('Сім’ї'), icon: Crown },
        {
            key: 'communities',
            href: '/communities',
            label: tr('Спільноти'),
            icon: Users,
        },
        {
            key: 'clans',
            href: '/clans?type=clan',
            label: tr('Клани'),
            icon: Swords,
        },
        {
            key: 'guild',
            href: '/clans?type=guild',
            label: tr('Гільдії'),
            icon: Shield,
        },
        {
            key: 'messages',
            href: chat ? '/hub' : '/messages',
            label: tr('Чати'),
            icon: MessagesSquare,
        },
    ].filter((i) => modules.includes(i.key === 'guild' ? 'clans' : i.key));
    return (
        <nav aria-label={tr('Ігрові об’єднання')} className="gc-space-tabs">
            {links.map(({ key, href, label, icon: Icon }) => (
                <Link
                    href={href}
                    key={key}
                    aria-current={key === current ? 'page' : undefined}
                >
                    <Icon size={17} />
                    {label}
                </Link>
            ))}
        </nav>
    );
}
