import { isValidElement, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { apiPath, money } from '@/components/kit';
import { ago } from '@/lib/api';
import { mmss } from '@/lib/player';
import { hasPage, pageFor, resolvePage } from '@/pages';

/** Назва компонента сторінки й її пропси для шляху. */
const page = (path: string): { name: string; props: Record<string, unknown> } | null => {
    const el = resolvePage(path);
    if (!isValidElement(el)) return null;
    const e = el as ReactElement<Record<string, unknown>, { name: string }>;
    return { name: e.type.name, props: e.props };
};

describe('resolvePage — адреси сайту → сторінки програми', () => {
    it.each([
        ['/feed', 'FeedPage'],
        ['/families', 'FamiliesList'],
        ['/cinema', 'CinemaList'],
        ['/party', 'PartyBoard'],
        ['/photos', 'PhotosPage'],
        ['/notifications', 'NotificationsPage'],
        ['/messages', 'MessagesPage'],
        ['/hub', 'HubPage'],
        ['/quests', 'QuestsPage'],
        ['/posts/26', 'PostPage'],
    ])('%s → %s', (path, name) => expect(page(path)?.name).toBe(name));

    it('параметри зі шляху', () => {
        expect(page('/pc/report?family=alpha')).toMatchObject({ name: 'DraftReportPage', props: { family: 'alpha' } });
        expect(page('/cinema/dune')).toMatchObject({ name: 'MovieView', props: { slug: 'dune' } });
        expect(page('/albums/14')).toMatchObject({ name: 'AlbumPage', props: { id: 14 } });
        expect(page('/messages/7?answer=3')).toMatchObject({ name: 'MessagesPage', props: { initial: 7, answer: 3 } });
        expect(page('/hub/guild-2')).toMatchObject({ name: 'HubPage', props: { initial: 'guild-2' } });
        expect(page('/hub/clan-3?room=41')).toMatchObject({ name: 'MessagesPage', props: { initial: 41 } });
        expect(page('/u/olena.kovalenko')).toMatchObject({ name: 'ProfilePage', props: { username: 'olena.kovalenko' } });
        expect(page('/families/alpha?tab=events')).toMatchObject({ name: 'FamilyPage', props: { slug: 'alpha', initialTab: 'events' } });
        expect(page('/articles/new')).toMatchObject({ name: 'ArticleEditor', props: { slug: null } });
        expect(page('/articles/guide/edit')).toMatchObject({ name: 'ArticleEditor', props: { slug: 'guide' } });
    });

    it('сторінки, якої ще немає, вікно не ховає, а пропонує сайт', () => {
        expect(((pageFor('/tournaments/3') as ReactElement).type as { name: string }).name).toBe('OnSitePage');
        expect(pageFor('/')).toBeNull();
    });

    it('службові адреси сайту — не сторінки програми', () => {
        expect(resolvePage('/servers/compare')).toBeNull();
        expect(resolvePage('/clans/create')).toBeNull();
        expect(resolvePage('/admin')).toBeNull();
        expect(hasPage('/nowhere')).toBe(false);
        expect(hasPage(null)).toBe(false);
        expect(hasPage('/games/cs2')).toBe(true);
    });
});

describe('kit — допоміжні функції', () => {
    it('apiPath: адреса сайту → API з токеном', () => {
        expect(apiPath('/api/v1/me')).toBe('/api/v1/me');
        expect(apiPath('/messages/attachments/5')).toBe('/api/v1/messages/attachments/5');
        expect(apiPath('/families/alpha')).toBe('/api/v1/site/families/alpha');
        expect(apiPath('https://cdn.example/a.png')).toBe('https://cdn.example/a.png');
    });
    it('money округлює й додає одиницю', () => {
        expect(money(1499.6).replace(/\s/g, ' ')).toBe('1 500 $');
        expect(money(null, '₴')).toBe('0 ₴');
    });
    it('mmss і ago', () => {
        expect(mmss(0)).toBe('0:00');
        expect(mmss(125.9)).toBe('2:05');
        expect(ago(null)).toBe('');
        expect(ago(new Date().toISOString())).toBe('щойно');
        expect(ago(new Date(Date.now() - 5 * 60_000).toISOString())).toBe('5 хв тому');
        expect(ago(new Date(Date.now() - 3 * 3600_000).toISOString())).toBe('3 год тому');
    });
});

describe('Ctrl+K — дії й знахідки відкривають сторінки програми', () => {
    it('людина з пошуку сайту («/нік») відкривається профілем програми', async () => {
        const { pcPath } = await import('@/components/CommandPalette');
        expect(pcPath({ kind: 'user', href: '/vasya' })).toBe('/u/vasya');
        expect(pcPath({ kind: 'game', href: '/games/cs2' })).toBe('/games/cs2');
    });

    it('відповідь ШІ-помічника: посилання [Назва](/шлях) стають переходами', async () => {
        const { answerParts } = await import('@/components/CommandPalette');
        expect(answerParts('Є паті — [Знайти паті](/party). **Удачі**')).toEqual([
            { text: 'Є паті — ' },
            { label: 'Знайти паті', href: '/party' },
            { text: '. Удачі' },
        ]);
    });

    it.each(['/party', '/families/create', '/livecast', '/cinema', '/messages'])('дія %s має сторінку в програмі', (href) => {
        expect(hasPage(href)).toBe(true);
    });
});

describe('Режим для дальтоників', () => {
    it('невідомий режим — звичайні кольори', async () => {
        const { normalizeColorVision } = await import('@/components/ColorVision');
        expect(normalizeColorVision('deuteranopia')).toBe('deuteranopia');
        expect(normalizeColorVision('rainbow')).toBe('none');
        expect(normalizeColorVision(undefined)).toBe('none');
    });
});

describe('Сезонні події на ПК', () => {
    it('днів до кінця свята й назви завдань', async () => {
        const { daysLeft, metricName, EVENT_THEMES } = await import('@/components/SiteEvent');
        const now = Date.parse('2026-12-20T10:00:00Z');
        expect(daysLeft('2026-12-22T09:00:00Z', now)).toBe(2);
        expect(daysLeft('2026-12-01T00:00:00Z', now)).toBe(0);
        expect(metricName('photos')).toBe('Фото');
        expect(EVENT_THEMES.anniversary).toHaveLength(3);
    });
});

describe('Скіни профілю на ПК', () => {
    it('підказка, як відкрити закритий скін', async () => {
        const { skinLockHint } = await import('@/components/ProfileSkins');
        expect(skinLockHint({ unlock: 'plus', level: null })).toBe('У GameCon+');
        expect(skinLockHint({ unlock: 'level', level: 10 })).toBe('З 10 рівня профілю');
    });
});

describe('Профіль і соціальне на ПК', () => {
    it('рідкісність карток гравців — ті самі назви, що на сайті', async () => {
        const { RARITY } = await import('@/components/ProfileSocial');
        expect(Object.keys(RARITY)).toEqual(['common', 'rare', 'epic', 'legend']);
        expect(RARITY.legend.label).toBe('Легендарна');
    });
});

describe('orderModules («Лобі v2»: свій порядок розділів)', () => {
    it('ставить розділи за збереженим порядком, решта — після', async () => {
        const { orderModules } = await import('../src/renderer/src/modules/registry');
        const list = [{ section: 'feed' }, { section: 'friends' }, { section: null }, { section: 'families' }];
        expect(orderModules(list, ['families', 'feed']).map((m) => m.section)).toEqual(['families', 'feed', 'friends', null]);
        expect(orderModules(list, [])).toBe(list);
    });
});
