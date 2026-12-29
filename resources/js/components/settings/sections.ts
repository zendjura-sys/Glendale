import {
    AppWindow,
    Gamepad2,
    Gauge,
    Headset,
    LifeBuoy,
    MessageCircleQuestion,
    Mic,
    PersonStanding,
    Radio,
    Server,
    Swords,
    Volume2,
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
    LayoutTemplate,
    UserRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { useFeature, usePlugin } from '@/lib/plugins';

export type SettingsSection = {
    title: string;
    description: string;
    href: string;
    icon: LucideIcon;
    /** Веде до блока на сторінці, що вже є в меню: лише в загальному переліку. */
    deep?: boolean;
};

export type SettingsCenter = {
    /** Знак — public/images/gcid/centers/{key}.svg. */
    key: string;
    title: string;
    /** Повна назва: «GC ID Protect». */
    brand: string;
    /** Як група звалася раніше: пошук знаходить і стару назву. */
    was: string;
    items: SettingsSection[];
};

/** Блок усередині сторінки: відкриває її й підсвічує потрібне (lib/use-found.ts). */
const found = (page: string, title: string) =>
    `${page}?find=${encodeURIComponent(tr(title))}`;

/** Центри налаштувань. Ті самі назви, знаки й порядок — у застосунку (mobile/lib/settings.dart). */
const GROUPS: SettingsCenter[] = [
    {
        key: 'account',
        title: tr('Центр керування акаунтом'),
        brand: 'GC ID Account',
        was: tr('Про вас'),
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
                icon: LayoutTemplate,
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
            {
                title: tr('Акаунт'),
                description: tr('GC ID, пристрої, входи, свої дані'),
                href: '/settings/account',
                icon: MonitorSmartphone,
            },
            {
                title: tr('Підписки'),
                description: tr('Платні рівні й ваші підписки'),
                href: '/settings/subscriptions',
                icon: HeartHandshake,
            },
            {
                title: tr('Партнерство й пакети'),
                description: tr('Партнерські програми, «Студія+» і «Клан+»'),
                href: '/settings/partner',
                icon: Handshake,
            },
        ],
    },
    {
        key: 'protect',
        title: tr('Центр безпеки'),
        brand: 'GC ID Protect',
        was: tr('Приватність і безпека'),
        items: [
            {
                title: tr('Безпека'),
                description: tr('Пароль, 2FA, ключі доступу'),
                href: '/settings/security',
                icon: KeyRound,
            },
            {
                title: tr('Приватність'),
                description: tr('Що бачать інші, з порадами'),
                href: '/settings/privacy-check',
                icon: Eye,
            },
            {
                title: tr('Батьківський контроль'),
                description: tr('Нічна пауза й заявки в друзі для підлітка'),
                href: '/settings/parental',
                icon: ShieldCheck,
            },
            {
                title: tr('Застосунки'),
                description: tr('Підключені сайти й боти'),
                href: '/settings/connected-apps',
                icon: AppWindow,
            },
        ],
    },
    {
        key: 'community',
        title: tr('Ком’юніті-центр'),
        brand: 'GC ID Community',
        was: tr('Під вас'),
        items: [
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
            {
                title: tr('Анонімні питання'),
                description: tr('Хто може питати й де відповіді'),
                href: found('/settings/social', 'Анонімні питання'),
                icon: MessageCircleQuestion,
                deep: true,
            },
        ],
    },
    {
        key: 'games',
        title: tr('Ігровий центр'),
        brand: 'GC ID Games',
        was: tr('Персонаж'),
        items: [
            {
                title: tr('Граю в…'),
                description: tr('Хто бачить вашу гру й сервер'),
                href: found('/settings/privacy-check', 'Граю в…'),
                icon: Gamepad2,
                deep: true,
            },
            {
                title: tr('Тема профілю за грою'),
                description: tr('Сторінка в кольорах улюбленої гри'),
                href: found('/settings/social', 'Тема профілю за грою'),
                icon: Swords,
                deep: true,
            },
            {
                title: tr('Підключені сервери'),
                description: tr('Де працює ваш вхід GameCon'),
                href: found('/settings/account', 'Підключені сервери'),
                icon: Server,
                deep: true,
            },
            {
                title: tr('Персонаж'),
                description: tr('Обличчя, зачіска, одяг'),
                href: '/settings/character',
                icon: PersonStanding,
            },
        ],
    },
    {
        key: 'media',
        title: tr('Медіацентр'),
        brand: 'GC ID Media',
        was: tr('Відео, музика, звук'),
        items: [
            {
                title: tr('Мікрофон і динамік'),
                description: tr('Перевірити перед дзвінком'),
                href: found('/settings/notifications', 'Мікрофон і динамік'),
                icon: Mic,
                deep: true,
            },
            {
                title: tr('Звук сповіщень'),
                description: tr('Свій звук для кожної події'),
                href: found('/settings/notifications', 'Звук сповіщень'),
                icon: Volume2,
                deep: true,
            },
            {
                title: tr('Режим стримера'),
                description: tr('Ховає пошту й приватне під час ефіру'),
                href: found('/settings/appearance', 'Режим стримера'),
                icon: Radio,
                deep: true,
            },
            {
                title: tr('Економія трафіку'),
                description: tr('Легші фото й відео без автозапуску'),
                href: found('/settings/feed', 'Економія трафіку'),
                icon: Gauge,
                deep: true,
            },
        ],
    },
    {
        key: 'style',
        title: tr('Центр вигляду'),
        brand: 'GC ID Style',
        was: tr('Під вас'),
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
        ],
    },
    {
        key: 'support',
        title: tr('Центр підтримки'),
        brand: 'GC ID Support',
        was: tr('Довідка'),
        items: [
            {
                title: tr('Довідка'),
                description: tr('Відповіді на часті питання'),
                href: '/help',
                icon: LifeBuoy,
            },
            {
                title: tr('Написати в підтримку'),
                description: tr('Ваші звернення й відповіді'),
                href: '/support',
                icon: Headset,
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
];

/** Сторінки всередині розділу: у меню їх немає, але відкриваються з нього. */
export const SUBPAGES: Record<string, { title: string; parent: string }> = {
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
    const character = usePlugin('characters');
    const tickets = usePlugin('support_tickets');
    const streamer = usePlugin('streamer_mode');
    const questions = usePlugin('profile_questions');
    const playing = useFeature('playing');
    const hidden = new Set([
        ...(trash ? [] : ['/settings/trash']),
        ...(types || verify ? [] : ['/settings/account-type']),
        ...(character ? [] : ['/settings/character']),
        ...(tickets ? [] : ['/support']),
        ...(streamer ? [] : [found('/settings/appearance', 'Режим стримера')]),
        ...(questions ? [] : [found('/settings/social', 'Анонімні питання')]),
        ...(playing ? [] : [found('/settings/privacy-check', 'Граю в…')]),
        ...(links ? [] : ['/settings/links']),
        ...(subscriptions ? [] : ['/settings/subscriptions']),
    ]);

    return GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => !hidden.has(item.href)),
    })).filter((group) => group.items.length > 0);
}
