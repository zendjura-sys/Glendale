import { describe, expect, it } from 'vitest';
import {
    type ChatOverlayLine,
    FpsSession,
    chatBounds,
    visibleBounds,
    chatLine,
    chatPollPath,
    chatSettings,
    battlenetGames,
    cpuPercent,
    deepLink,
    dotPixels,
    epicManifest,
    fpsStats,
    gpuFromRenderer,
    isApiPath,
    isAppPath,
    launchUri,
    newer,
    nvidiaSmi,
    pingResult,
    pingTarget,
    presentMonColumn,
    profileFor,
    replayPlan,
    replyTargets,
    riotGames,
    steamFolders,
    steamLibraries,
    steamManifest,
    titleKey,
} from '../src/main/pure';

describe('newer — порівняння версій оновлення', () => {
    it('числа, а не рядки', () => {
        expect(newer('1.2611.10', '1.2611.9')).toBe(true);
        expect(newer('1.2611.9', '1.2611.10')).toBe(false);
        expect(newer('1.2612.0', '1.2611.99')).toBe(true);
    });
    it('та сама версія — не новіша; бракує частини — нуль', () => {
        expect(newer('1.2611.1', '1.2611.1')).toBe(false);
        expect(newer('1.2611.1.1', '1.2611.1')).toBe(true);
        expect(newer('1.2611', '1.2611.0')).toBe(false);
    });
});

describe('dotPixels — червона крапка на значку', () => {
    const size = 16;
    const px = dotPixels(size);
    const alpha = (x: number, y: number): number => px[(y * size + x) * 4 + 3];

    it('розмір size×size×4 (BGRA)', () => {
        expect(px.length).toBe(size * size * 4);
        expect([...px.subarray(0, 3)]).toEqual([0x45, 0x45, 0xed]);
    });
    it('центр непрозорий, кути прозорі, коло симетричне', () => {
        expect(alpha(8, 8)).toBe(255);
        expect(alpha(0, 0)).toBe(0);
        expect(alpha(15, 15)).toBe(0);
        expect(alpha(3, 7)).toBe(alpha(12, 8));
    });
    it('інший розмір теж працює', () => expect(dotPixels(32).length).toBe(32 * 32 * 4));
});

describe('isApiPath — що вікно може попросити в API з токеном', () => {
    it('лише /api/…', () => {
        expect(isApiPath('/api/v1/messages')).toBe(true);
        expect(isApiPath('/api/v1/site/feed?page=2')).toBe(true);
        expect(isApiPath('/admin')).toBe(false);
        expect(isApiPath('https://evil.example/api/')).toBe(false);
        expect(isApiPath(null)).toBe(false);
        expect(isApiPath(42)).toBe(false);
    });
    it('не виходить за межі /api через «..»', () => {
        expect(isApiPath('/api/../admin')).toBe(false);
        expect(isApiPath('/api/v1/../../logout')).toBe(false);
        expect(isApiPath('/api/v1/search?q=..')).toBe(true);
    });
});

describe('isAppPath / deepLink — сторінки програми', () => {
    it('відносні шляхи так, чужі адреси ні', () => {
        expect(isAppPath('/families/alpha')).toBe(true);
        expect(isAppPath('//evil.example')).toBe(false);
        expect(isAppPath('https://evil.example')).toBe(false);
        expect(isAppPath(undefined)).toBe(false);
    });
    it('--open=… з аргументів запуску', () => {
        expect(deepLink(['GameCon.exe', '--hidden', '--open=/messages/5'])).toBe('/messages/5');
        expect(deepLink(['GameCon.exe', '--open=https://evil.example'])).toBeNull();
        expect(deepLink(['GameCon.exe'])).toBeNull();
    });
});

describe('pingTarget / pingResult — пінг до RP-сервера', () => {
    it('адреси клієнтів і типові порти', () => {
        expect(pingTarget('play.nova-rp.com:22005')).toEqual({ host: 'play.nova-rp.com', port: 22005 });
        expect(pingTarget('fivem://connect/45.12.1.9:30120')).toEqual({ host: '45.12.1.9', port: 30120 });
        expect(pingTarget('rp.example.com', 'altv')).toEqual({ host: 'rp.example.com', port: 7788 });
        expect(pingTarget('rp.example.com')).toBeNull();
    });
    it('без локальної мережі й сміття', () => {
        expect(pingTarget('192.168.1.5:22005')).toBeNull();
        expect(pingTarget('127.0.0.1:30120')).toBeNull();
        expect(pingTarget('localhost:30120')).toBeNull();
        expect(pingTarget('evil host:1')).toBeNull();
        expect(pingTarget(42)).toBeNull();
    });
    it('медіана й втрати', () => {
        expect(pingResult([40, null, 60, 50])).toEqual({ ping_ms: 50, loss_pct: 25 });
        expect(pingResult([null, null])).toBeNull();
    });
});

describe('бібліотека ігор ПК', () => {
    it('Steam: теки бібліотек і маніфест', () => {
        const vdf = `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"D:\\\\SteamLibrary"\n\t}\n}`;
        expect(steamLibraries(vdf)).toEqual(['C:\\Program Files (x86)\\Steam', 'D:\\SteamLibrary']);
        const acf = '"AppState"\n{\n\t"appid"\t\t"730"\n\t"name"\t\t"Counter-Strike 2"\n\t"LastPlayed"\t\t"1700000000"\n}';
        expect(steamManifest(acf)).toEqual({ launcher: 'steam', key: '730', title: 'Counter-Strike 2', last_played_at: new Date(1700000000000).toISOString() });
        expect(steamManifest('"AppState" { "appid" "228980" "name" "Steamworks Common Redistributables" }')).toBeNull();
    });

    it('Steam на Linux і Mac шукаємо в домашній теці', () => {
        expect(steamFolders('linux', '/home/o')).toContain('/home/o/.local/share/Steam');
        expect(steamFolders('darwin', '/Users/o')).toEqual(['/Users/o/Library/Application Support/Steam']);
        expect(steamFolders('win32', 'C:')).toEqual([]);
    });
    it('Epic, Riot, Battle.net', () => {
        expect(epicManifest(JSON.stringify({ AppName: 'Fortnite', DisplayName: 'Fortnite', LaunchExecutable: 'x.exe' }))).toEqual({ launcher: 'epic', key: 'Fortnite', title: 'Fortnite' });
        expect(epicManifest(JSON.stringify({ AppName: 'X', DisplayName: 'X', LaunchExecutable: 'x', bIsIncompleteInstall: true }))).toBeNull();
        expect(epicManifest('не json')).toBeNull();
        expect(riotGames(['valorant.live', 'league_of_legends.live', 'riot_client.live'])).toHaveLength(2);
        const reg = 'HKEY_LOCAL_MACHINE\\...\\Overwatch\n    DisplayName    REG_SZ    Overwatch\n    Publisher    REG_SZ    Blizzard Entertainment\nHKEY_LOCAL_MACHINE\\...\\Other\n    DisplayName    REG_SZ    Overwatch Fan Tool\n    Publisher    REG_SZ    Someone';
        expect(battlenetGames(reg)).toEqual([{ launcher: 'battlenet', key: 'Pro', title: 'Overwatch 2' }]);
    });
    it('запуск і порівняння назв', () => {
        expect(launchUri({ launcher: 'steam', key: '730' })).toBe('steam://rungameid/730');
        expect(launchUri({ launcher: 'steam', key: '730; rm' })).toBeNull();
        expect(launchUri({ launcher: 'battlenet', key: 'Pro' })).toBe('battlenet://Pro');
        expect(launchUri({ launcher: 'riot', key: 'valorant' })).toBeNull();
        expect(titleKey('Tom Clancy’s Rainbow Six® Siege')).toBe(titleKey('tom clancy s rainbow six siege'));
    });
});

describe('показники оверлею', () => {
    it('CPU, nvidia-smi, PresentMon', () => {
        expect(cpuPercent({ idle: 100, total: 200 }, { idle: 150, total: 400 })).toBe(75);
        expect(cpuPercent({ idle: 1, total: 1 }, { idle: 1, total: 1 })).toBe(0);
        expect(nvidiaSmi('87, 71\n')).toEqual({ gpu: 87, temp: 71 });
        expect(nvidiaSmi('')).toBeNull();
        expect(presentMonColumn('Application,ProcessID,MsBetweenPresents')).toBe(2);
        expect(presentMonColumn('Application,FrameTime')).toBe(1);
        expect(presentMonColumn('a,b')).toBe(-1);
    });
    it('FPS і 1% low', () => {
        const frames = [...Array(99).fill(10), 50];
        expect(fpsStats(frames)).toEqual({ fps: Math.round(1000 / 10.4), low: 20 });
        expect(fpsStats([10, 10])).toBeNull();
        const s = new FpsSession();
        for (let i = 0; i < 299; i++) s.add({ fps: 120, low: 80 });
        expect(s.result()).toBeNull();
        s.add({ fps: 120, low: 80 });
        expect(s.result()).toEqual({ avg_fps: 120, low_fps: 80, minutes: 5 });
    });
    it('відеокарта з рядка рендерера', () => {
        expect(gpuFromRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('NVIDIA GeForce RTX 3060');
        expect(gpuFromRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBeNull();
        expect(gpuFromRenderer(null)).toBeNull();
    });
});

describe('повтор і профілі', () => {
    it('останні 30 секунд із шматків по 10 с', () => {
        const segs = [0, 1, 2, 3].map((k) => ({ start: k * 10000, end: (k + 1) * 10000 + 0 }));
        expect(replayPlan(segs)).toEqual({ use: [1, 2, 3], skip: 0, duration: 30 });
        expect(replayPlan([{ start: 0, end: 12000 }, { start: 12000, end: 24000 }, { start: 24000, end: 36000 }])).toEqual({ use: [0, 1, 2], skip: 6, duration: 30 });
        expect(replayPlan([])).toBeNull();
    });
    it('профіль гри поверх типового', () => {
        const p = profileFor({ '*': { hud: true }, 'Counter-Strike 2': { corner: 'bl' } }, 'COUNTER-STRIKE 2');
        expect(p.hud).toBe(true);
        expect(p.corner).toBe('bl');
        expect(profileFor(undefined, null).hud).toBe(false);
    });
});

describe('чати поверх гри', () => {
    const line = (over: Partial<ChatOverlayLine> = {}): ChatOverlayLine => ({ id: 1, conversation_id: 7, kind: 'family', title: 'Чат сім’ї', author: 'Марко', text: 'Збір о 20:00', hidden: null, created_at: '', ...over });
    it('типово вимкнено; чужі значення не проходять', () => {
        expect(chatSettings(null).on).toBe(false);
        expect(chatSettings({ on: 'так', kinds: ['clan', 'zzz'], corner: 'center', opacity: 5, seconds: 0 })).toMatchObject({ on: false, kinds: ['clan'], corner: 'tl', opacity: 1, seconds: 3 });
    });
    it('запит: курсор лише після першого разу, дозволи окремо', () => {
        const s = chatSettings({ kinds: ['family', 'direct'], quietFocus: true });
        expect(chatPollPath(s, null)).toBe('/api/v1/site/pc/chat-overlay?kinds%5B%5D=family&kinds%5B%5D=direct');
        const url = chatPollPath({ ...s, quietFocus: false, quietStreamer: false }, 42);
        expect(url).toContain('after=42&during_focus=1&during_stream=1');
        expect(isApiPath(url)).toBe(true);
    });
    it('текст ховається: лише від кого, зникаюче, режим стримера', () => {
        const s = chatSettings(null);
        expect(chatLine(line(), s, false)).toEqual({ from: 'Марко', where: 'Чат сім’ї', text: 'Збір о 20:00' });
        expect(chatLine(line(), { ...s, hideText: true }, false).text).toBe('Нове повідомлення');
        expect(chatLine(line({ text: null, hidden: 'disappearing' }), s, false).text).toBe('Зникаюче повідомлення');
        expect(JSON.stringify(chatLine(line(), s, true))).not.toMatch(/Марко|Збір|сім/);
        expect(JSON.stringify(chatLine(line({ author: null, title: null, text: null, hidden: 'streamer' }), s, false))).toContain('Нове повідомлення');
    });
    it('місце: кожен кут у межах екрана, під показниками гри', () => {
        const area = { x: 1920, y: 0, width: 1920, height: 1080 };
        expect(chatBounds(area, 'br', null)).toEqual({ x: 3468, y: 748, width: 360, height: 320 });
        expect(chatBounds(area, 'tr', 'tr').y).toBeGreaterThan(chatBounds(area, 'tr', 'tl').y);
    });
    it('кому відповісти: останній чат перший, без повторів', () => {
        const list = [line({ id: 1, conversation_id: 7 }), line({ id: 2, conversation_id: 8 }), line({ id: 3, conversation_id: 7 })];
        expect(replyTargets(list).map((l) => l.conversation_id)).toEqual([7, 8]);
    });
});

describe('visibleBounds — вікно чату після від’єднаного монітора', () => {
    const left = { x: 0, y: 0, width: 1920, height: 1040 };
    const right = { x: 1920, y: 0, width: 2560, height: 1400 };
    const chat = { x: 3000, y: 200, width: 480, height: 680 };
    it('лишає вікно там, де його залишили', () => {
        expect(visibleBounds(chat, [left, right])).toEqual(chat);
    });
    it('монітор зник — вікно посередині головного екрана', () => {
        expect(visibleBounds(chat, [left])).toEqual({ x: 720, y: 180, width: 480, height: 680 });
    });
    it('заголовок поза екраном або вікно більше за екран — вміщує', () => {
        expect(visibleBounds({ ...chat, x: 100, y: -300 }, [left]).y).toBe(180);
        expect(visibleBounds({ x: 0, y: 0, width: 900, height: 2000 }, [left]).height).toBe(1040);
    });
});
