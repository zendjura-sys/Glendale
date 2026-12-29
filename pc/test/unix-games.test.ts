import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanEnv, dropCopies } from '../src/main/launcher-files';
import { desktopGame, execArgs, findProgram, heroicEpic, heroicGog, linuxGames, lutrisGames, macGame } from '../src/main/unix-games';

const home = mkdtempSync(join(tmpdir(), 'gc-unix-'));
afterAll(() => rmSync(home, { recursive: true, force: true }));
const put = (path: string, text: string, mode = 0o644): string => {
    const file = join(home, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    chmodSync(file, mode);
    return file;
};
const entry = (lines: string): string => `[Desktop Entry]\nType=Application\n${lines}\n[Desktop Action new]\nName=Інше\nExec=evil\n`;
const any = (name: string): string => `/usr/bin/${name}`;

describe('Heroic', () => {
    it('Epic: ключ як на Windows, доповнення пропускаємо', () => {
        const file = JSON.stringify({ Quail: { app_name: 'Quail', title: 'Гра & Ко', install_path: '/g/q', is_dlc: false }, D: { app_name: 'D', title: 'DLC', is_dlc: true }, X: null });
        expect(heroicEpic(file)).toEqual([{ launcher: 'epic', key: 'Quail', title: 'Гра & Ко', dir: '/g/q', run: { uri: 'heroic://launch?appName=Quail&runner=legendary' } }]);
        expect(heroicEpic('не json')).toEqual([]);
    });
    it('GOG: назва з бібліотеки або з теки', () => {
        const installed = JSON.stringify({ installed: [{ appName: '1', install_path: '/g/Witcher' }, { appName: '2', install_path: '/g/Stardew Valley/' }, { appName: 'x;rm', install_path: '/g/x' }] });
        expect(heroicGog(installed, JSON.stringify({ games: [{ app_name: '1', title: 'The Witcher' }] })).map((g) => [g.key, g.title])).toEqual([
            ['1', 'The Witcher'],
            ['2', 'Stardew Valley'],
        ]);
        expect(heroicGog('', '')).toEqual([]);
    });
});

describe('Lutris', () => {
    it('встановлені ігри, без копій зі Steam; чужу базу не чіпаємо', () => {
        const file = put('.local/share/lutris/pga.db', '');
        const db = new DatabaseSync(file);
        db.exec("CREATE TABLE games (id INTEGER PRIMARY KEY, slug TEXT, name TEXT, runner TEXT, directory TEXT, lastplayed INTEGER, installed INTEGER)");
        db.exec("INSERT INTO games VALUES (3,'quake','Quake','linux','/g/quake',1700000000,1),(4,'cs','CS','steam','',0,1),(5,'old','Old','wine','',0,0)");
        db.close();
        expect(lutrisGames(file)).toEqual([{ launcher: 'lutris', key: 'quake', title: 'Quake', dir: '/g/quake', run: { uri: 'lutris:rungameid/3' }, last_played_at: '2023-11-14T22:13:20.000Z' }]);
        expect(lutrisGames(join(home, 'немає.db'))).toEqual([]);
    });
});

describe('ярлики Linux', () => {
    it('Exec: лапки, екранування й підстановки', () => {
        expect(execArgs('"/opt/Моя гра/run" --name "a \\"b\\"" %U 100%%')).toEqual(['/opt/Моя гра/run', '--name', 'a "b"', '100%']);
    });
    it('гра — так; лаунчер, утиліта, прихований чи чужий ярлик — ні', () => {
        const game = (extra: string): unknown => desktopGame('x', entry(extra), 'uk', any);
        expect(game('Name=SuperTuxKart\nName[uk]=Супертукс\nExec=supertuxkart %f\nCategories=Game;ArcadeGame;')).toEqual({ launcher: 'apps', key: 'x', title: 'Супертукс', run: { file: '/usr/bin/supertuxkart', args: [], cwd: undefined } });
        expect(game('Name=Steam\nExec=steam %U\nCategories=Network;Game;')).toBeNull();
        expect(game('Name=CS2\nExec=steam steam://rungameid/730\nCategories=Game;')).toBeNull();
        expect(game('Name=Files\nExec=files\nCategories=Utility;')).toBeNull();
        expect(game('Name=X\nExec=x\nCategories=Game;\nNoDisplay=true')).toBeNull();
        expect(game('Name=RetroArch\nExec=retroarch\nCategories=Game;Emulator;')).toBeNull();
    });
    it.runIf(process.platform !== 'win32')('без права на виконання гри немає', () => {
        const file = put('bin/гра', '#!/bin/sh\n');
        expect(findProgram(file)).toBeNull();
        chmodSync(file, 0o755);
        expect(findProgram(file)).toBe(file);
        expect(findProgram('гра', join(home, 'bin'))).toBe(file);
        expect(findProgram('../bin/гра', join(home, 'bin'))).toBeNull();
    });
});

describe.runIf(process.platform !== 'win32')('усе разом', () => {
    it('Flatpak і домашня тека; зламані файли не заважають', async () => {
        const run = put('games/run.sh', '#!/bin/sh\n', 0o755);
        put('.local/share/applications/mine.desktop', entry(`Name=Моя гра\nExec="${run}"\nCategories=Game;`));
        put('.local/share/flatpak/exports/share/applications/mine.desktop', entry('Name=Системна\nExec=sh\nCategories=Game;'));
        put('.var/app/com.heroicgameslauncher.hgl/config/heroic/legendaryConfig/legendary/installed.json', JSON.stringify({ A: { app_name: 'A', title: 'Flatpak' } }));
        put('.var/app/net.lutris.Lutris/data/lutris/pga.db', 'не база');
        const titles = (await Promise.all(await linuxGames(home, 'uk'))).flat().map((g) => g.title);
        expect(titles).toEqual(expect.arrayContaining(['Моя гра', 'Flatpak', 'Quake']));
        expect(titles).not.toContain('Системна');
    });
});

describe('Mac', () => {
    const info = (type: string, id = 'com.studio.game'): Record<string, unknown> => ({ CFBundleIdentifier: id, CFBundleName: 'Гра', LSApplicationCategoryType: type });
    it('категорія «Ігри» та її жанри; GOG — за своїм файлом', () => {
        expect(macGame('/Applications/G.app', info('public.app-category.games'), '')).toEqual({ launcher: 'apps', key: 'com.studio.game', title: 'Гра', dir: '/Applications/G.app', run: { file: '/Applications/G.app', args: [] } });
        expect(macGame('/Applications/G.app', info('public.app-category.puzzle-games'), '')?.key).toBe('com.studio.game');
        expect(macGame('/Applications/G.app', info('public.app-category.productivity'), '')).toBeNull();
        expect(macGame('/Applications/Steam.app', info('public.app-category.games', 'com.valvesoftware.steam'), '')).toBeNull();
        expect(macGame('/Applications/W.app', {}, JSON.stringify({ gameId: '1207', name: 'Witcher' }))).toMatchObject({ launcher: 'gog', key: '1207', title: 'Witcher' });
    });
});

describe('спільне', () => {
    it('гра Heroic, яку бачить і Lutris, — один запис', () => {
        const both = [
            { launcher: 'gog' as const, key: '1', title: 'W', dir: '/g/w', run: { uri: 'heroic://x' } },
            { launcher: 'lutris' as const, key: 'w', title: 'W', dir: '/g/w', run: { uri: 'lutris:rungameid/1' } },
        ];
        expect(dropCopies(both).map((g) => g.launcher)).toEqual(['gog']);
    });
    it('шляхи AppImage грі не передаємо', () => {
        expect(cleanEnv({ APPDIR: '/tmp/.mount_x', PATH: '/tmp/.mount_x/usr/bin:/usr/bin', LD_LIBRARY_PATH: '/tmp/.mount_x/usr/lib', HOME: '/h' })).toEqual({ PATH: '/usr/bin', HOME: '/h' });
        expect(cleanEnv({ PATH: '/usr/bin' })).toEqual({ PATH: '/usr/bin' });
    });
});
