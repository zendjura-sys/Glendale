import {
    AppWindow,
    BadgeCheck,
    BellRing,
    Eye,
    Flag,
    Trash2,
    Handshake,
    HeartHandshake,
    KeyRound,
    Link2,
    MonitorSmartphone,
    Palette,
    PanelBottom,
    Rss,
    ShieldCheck,
    Sparkles,
    UserRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

export type SettingsSection = {
    title: string;
    description: string;
    href: string;
    icon: LucideIcon;
};

/** Розділи налаштувань за змістом. Ті самі групи й порядок — у застосунку (mobile/lib/settings.dart). */
const GROUPS: { title: string; items: SettingsSection[] }[] = [
    {
        title: tr('Про вас'),
        items: [
            {
                title: tr('Профіль'),
                description: tr('Ім’я, адреса сторінки, про себе'),
                href: '/settings/profile',
                icon: UserRound,
            },
            {
                title: tr('Моя сторінка'),
                description: tr('Вітрина, блоки, стиль, статус'),
                href: '/settings/social',
                icon: Sparkles,
            },
            {
                title: tr('Посилання'),
                description: tr('Своя сторінка /l/нік'),
                href: '/settings/links',
                icon: Link2,
            },
            {
                title: tr('Тип акаунта'),
                description: tr('Спецакаунт, склад, верифікація'),
                href: '/settings/account-type',
                icon: BadgeCheck,
            },
        ],
    },
    {
        title: tr('Під вас'),
        items: [
            {
                title: tr('Вигляд'),
                description: tr('Тема, фон, кольори, розмір тексту'),
                href: '/settings/appearance',
                icon: Palette,
            },
            {
                title: tr('Меню й розділи'),
                description: tr('Що є в меню і в якому порядку'),
                href: '/settings/navigation',
                icon: PanelBottom,
            },
            {
                title: tr('Сповіщення'),
                description: tr('Про що, коли й куди писати'),
                href: '/settings/notifications',
                icon: BellRing,
            },
            {
                title: tr('Стрічка'),
                description: tr('Чого не показувати'),
                href: '/settings/feed',
                icon: Rss,
            },
        ],
    },
    {
        title: tr('Приватність і безпека'),
        items: [
            {
                title: tr('Приватність'),
                description: tr('Що бачать інші, з порадами'),
                href: '/settings/privacy-check',
                icon: Eye,
            },
            {
                title: tr('Безпека'),
                description: tr('Пароль, 2FA, ключі доступу'),
                href: '/settings/security',
                icon: KeyRound,
            },
            {
                title: tr('Акаунт'),
                description: tr('GC ID, пристрої, входи, свої дані'),
                href: '/settings/account',
                icon: MonitorSmartphone,
            },
            {
                title: tr('Батьківський контроль'),
                description: tr('Нічна пауза й заявки в друзі для підлітка'),
                href: '/settings/parental',
                icon: ShieldCheck,
            },
            {
                title: tr('Мої скарги'),
                description: tr('На що скаржилися й що вирішили'),
                href: '/settings/reports',
                icon: Flag,
            },
            {
                title: tr('Кошик'),
                description: tr('Видалені записи й фото, 30 днів'),
                href: '/settings/trash',
                icon: Trash2,
            },
        ],
    },
    {
        title: tr('Підписки й сервіси'),
        items: [
            {
                title: tr('Підписки'),
                description: tr('Платні рівні й ваші підписки'),
                href: '/settings/subscriptions',
                icon: HeartHandshake,
            },
            {
                title: tr('Застосунки'),
                description: tr('Підключені сайти й боти'),
                href: '/settings/connected-apps',
                icon: AppWindow,
            },
            {
                title: tr('Партнерство й пакети'),
                description: tr('Партнерські програми, «Студія+» і «Клан+»'),
                href: '/settings/partner',
                icon: Handshake,
            },
        ],
    },
];

/** Сторінки всередині розділу: у меню їх немає, але відкриваються з нього. */
export const SUBPAGES: Record<string, { title: string; parent: string }> = {
    '/settings/character': {
        title: tr('Персонаж'),
        parent: '/settings/appearance',
    },
    '/settings/pixel-avatar': {
        title: tr('Піксельний аватар'),
        parent: '/settings/social',
    },
};

/** Групи без розділів, чиї плагіни вимкнено. */
export function useSettingsGroups() {
    const types = usePlugin('account_types');
    const verify = usePlugin('verification_v2');
    const links = usePlugin('bio_links');
    const subscriptions = usePlugin('author_subscriptions');
    const trash = usePlugin('trash');
    const hidden = new Set([
        ...(trash ? [] : ['/settings/trash']),
        ...(types || verify ? [] : ['/settings/account-type']),
        ...(links ? [] : ['/settings/links']),
        ...(subscriptions ? [] : ['/settings/subscriptions']),
    ]);

    return GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => !hidden.has(item.href)),
    })).filter((group) => group.items.length > 0);
}
