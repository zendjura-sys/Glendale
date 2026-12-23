import { usePage } from '@inertiajs/react';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { tr } from '@/lib/i18n';
import { useUnreadMessages } from '@/lib/inbox';
import { usePlugin } from '@/lib/plugins';

export type NavItem = {
    key: string;
    href: string;
    icon: string;
    label: string;
    badge: number;
};

/** Чи відкрито розділ зараз (для підсвітки в рейці, шапці й нижній панелі). */
export function useIsActive() {
    const { currentUrl } = useCurrentUrl();
    const { auth } = usePage().props;

    return (href: string, key?: string) => {
        if (
            key === 'messages' &&
            (currentUrl.startsWith('/messages') ||
                currentUrl.startsWith('/hub'))
        )
            return true;
        if (key === 'profile') {
            return currentUrl === `/${auth.user?.username}`;
        }

        return (
            currentUrl === href ||
            currentUrl.startsWith(`${href}/`) ||
            currentUrl.startsWith(`${href}?`) ||
            // Сторінки сімей і спільнот мають короткі адреси: /f/… і /c/….
            (key === 'families' && currentUrl.startsWith('/f/')) ||
            (key === 'communities' && currentUrl.startsWith('/c/'))
        );
    };
}

/** Розділи режиму людини в її порядку, з лічильниками непрочитаного. */
export function useNavItems(): NavItem[] {
    const { nav, counters } = usePage().props;
    const unreadMessages = useUnreadMessages();
    const hub = usePlugin('hub');

    return nav
        .filter((i) => i.key !== 'profile')
        .map((item) => ({
            ...item,
            href: item.key === 'messages' && hub ? '/hub' : item.href,
            label: item.key === 'messages' ? tr('Чати') : item.label,
            badge:
                item.key === 'friends'
                    ? (counters?.friend_requests ?? 0)
                    : item.key === 'messages'
                      ? unreadMessages
                      : 0,
        }));
}

/** Сторінка завантаження програми: не розділ режиму, тож додається до кнопок шапки окремо. */
export const APP_LINK = 'app';
/** Скільки кнопок уміщається в шапці (стільки ж дозволяє сервер). */
export const MAX_QUICK = 6;

/** Усе, що можна закріпити в шапці, і те, що закріплено зараз. */
export function useQuickLinks(): { all: NavItem[]; chosen: NavItem[] } {
    const saved = usePage().props.auth.user.header_tabs ?? [];
    const all = [
        {
            key: APP_LINK,
            href: '/app',
            icon: 'monitor-down',
            label: tr('Програма'),
            badge: 0,
        },
        ...useNavItems().filter((i) => i.key !== 'cards'),
    ];

    return {
        all,
        chosen: saved
            .map((key) => all.find((i) => i.key === key))
            .filter((i) => i !== undefined)
            .slice(0, MAX_QUICK),
    };
}
