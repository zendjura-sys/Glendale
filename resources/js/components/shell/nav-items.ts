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
    group?: NavGroup | null;
};

export type NavGroup = 'people' | 'play' | 'media';

/** Блоки меню: за ними потрібний розділ видно, не читаючи весь список. */
export const NAV_GROUPS: Record<NavGroup, string> = {
    people: tr('Спілкування'),
    play: tr('Ігровий світ'),
    media: tr('Медіа'),
};

/** Підпис блоку, якщо з цього пункту він починається. */
export function groupStart(
    items: { group?: NavGroup | null }[],
    index: number,
): string | null {
    const group = items[index]?.group;

    return group && items[index - 1]?.group !== group
        ? NAV_GROUPS[group]
        : null;
}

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

/** Скільки кнопок уміщається в шапці (стільки ж дозволяє сервер). */
export const MAX_QUICK = 3;

/** Усе, що можна закріпити в шапці, і те, що закріплено зараз. */
export function useQuickLinks(): { all: NavItem[]; chosen: NavItem[] } {
    const saved = usePage().props.auth.user.header_tabs ?? [];
    const all = useNavItems().filter((i) => i.key !== 'cards');

    return {
        all,
        chosen: saved
            .map((key) => all.find((i) => i.key === key))
            .filter((i) => i !== undefined)
            .slice(0, MAX_QUICK),
    };
}
