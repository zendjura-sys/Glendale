import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { dropCopies, eaFolders, eaGame, type FoundGame, gamingRoot, gogGames, inside, packageFamily, parseReg, PlayClock, type PlayTimes, rejectExe, rockstarGames, runningGame, splitArgs, titleFromFile, ubisoftGames, xboxGame } from '../src/main/launcher-files';
import { titleKey } from '../src/main/pure';
import { readReg } from '../src/main/registry';

const reg = (body: string): string => `Windows Registry Editor Version 5.00\r\n\r\n${body.replace(/\n/g, '\r\n')}`;
const HKLM = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node';

describe('реєстр Windows', () => {
    it('рядки, лапки, кирилиця й розширювані рядки', () => {
        const hex = Buffer.from('%A%\\Гра\0', 'utf16le').toString('hex').match(/../g)!.join(',');
        const [key, second] = parseReg(reg(`[HKEY_CURRENT_USER\\A]\n"Path"="D:\\\\Мої ігри\\\\X"\n"Cmd"="\\"C:\\\\a b.exe\\" -x"\n"N"=dword:00000001\n"E"=hex(2):${hex.slice(0, 12)}\\\n  ${hex.slice(12)}\n\n[HKEY_CURRENT_USER\\B]\n@="d"\n`));
        expect(key.values).toEqual({ path: 'D:\\Мої ігри\\X', cmd: '"C:\\a b.exe" -x', e: '%A%\\Гра' });
        expect(second).toEqual({ path: 'HKEY_CURRENT_USER\\B', values: {} });
    });
    it.runIf(process.platform === 'win32')('справжній реєстр: кирилиця не ламається', async () => {
        const key = `HKCU\\Software\\GameConTest${process.pid}`;
        execFileSync('reg', ['add', key, '/v', 'Dir', '/d', 'D:\\Мої ігри\\Їжак', '/f']);
        try {
            expect((await readReg(key))[0].values.dir).toBe('D:\\Мої ігри\\Їжак');
        } finally {
            execFileSync('reg', ['delete', key, '/f']);
        }
        expect(await readReg(`${key}-немає`)).toEqual([]);
    });
});

describe('лаунчери', () => {
    it('Ubisoft: назва зі списку програм або з теки', () => {
        const installs = parseReg(reg(`[${HKLM}\\Ubisoft\\Launcher\\Installs\\635]\n"InstallDir"="D:/Ubi/Rainbow Six/"\n\n[${HKLM}\\Ubisoft\\Launcher\\Installs\\720]\n"InstallDir"="D:/Ubi/Anno 1800/"\n\n[${HKLM}\\Ubisoft\\Launcher\\Installs\\x;calc]\n"InstallDir"="D:/x"`));
        const uninstall = parseReg(reg(`[${HKLM}\\Uninstall\\Uplay Install 635]\n"DisplayName"="Rainbow Six® Siege"`));
        expect(ubisoftGames(installs, uninstall)).toEqual([
            { launcher: 'ubisoft', key: '635', title: 'Rainbow Six® Siege', dir: 'D:\\Ubi\\Rainbow Six', run: { uri: 'uplay://launch/635/0' } },
            { launcher: 'ubisoft', key: '720', title: 'Anno 1800', dir: 'D:\\Ubi\\Anno 1800', run: { uri: 'uplay://launch/720/0' } },
        ]);
    });
    it('GOG: свій файл і параметри; доповнення пропускаємо', () => {
        const base = `"path"="D:\\\\GOG\\\\Witcher"\n"exe"="D:\\\\GOG\\\\Witcher\\\\bin\\\\w.exe"\n"workingDir"="D:\\\\GOG\\\\Witcher\\\\bin"`;
        const keys = parseReg(reg(`[${HKLM}\\GOG.com\\Games\\1]\n"gameName"="The Witcher"\n"launchParam"="-a \\"b c\\""\n${base}\n\n[${HKLM}\\GOG.com\\Games\\2]\n"gameName"="DLC"\n"dependsOn"="1"\n${base}`));
        expect(gogGames(keys)).toEqual([{ launcher: 'gog', key: '1', title: 'The Witcher', dir: 'D:\\GOG\\Witcher', run: { file: 'D:\\GOG\\Witcher\\bin\\w.exe', args: ['-a', 'b c'], cwd: 'D:\\GOG\\Witcher\\bin' } }]);
    });
    it('EA: код гри з її файлу; без коду — не гра', () => {
        const uninstall = parseReg(reg(`[${HKLM}\\Uninstall\\{1}]\n"Publisher"="Electronic Arts"\n"DisplayName"="Battlefield"\n"InstallLocation"="D:\\\\EA\\\\BF\\\\"\n\n[${HKLM}\\Uninstall\\{2}]\n"Publisher"="Інший"\n"InstallLocation"="D:\\\\Z"`));
        const folders = eaFolders(parseReg(reg(`[${HKLM}\\EA Games\\BF]\n"Install Dir"="D:\\\\EA\\\\BF"\n"DisplayName"="BF"`)), uninstall);
        expect(folders).toEqual([{ dir: 'D:\\EA\\BF', title: 'BF' }]);
        const xml = '<DiPManifest><contentIDs><contentID>1026023</contentID></contentIDs><gameTitle locale="en_US">Battlefield &amp; Co</gameTitle></DiPManifest>';
        expect(eaGame(folders[0], xml)).toMatchObject({ key: '1026023', title: 'Battlefield & Co', run: { uri: 'origin2://game/launch?offerIds=1026023' } });
        expect(eaGame(folders[0], '')).toBeNull();
    });
    it('Rockstar: лаунчер і код із команди видалення', () => {
        const keys = parseReg(reg(`[X_NOT]\n[${HKLM}\\Uninstall\\{5}]\n"DisplayName"="Grand Theft Auto V"\n"InstallLocation"="D:\\\\R\\\\GTA V"\n"UninstallString"="\\"C:\\\\Program Files\\\\Rockstar Games\\\\Launcher\\\\Launcher.exe\\" -enableFullMode -uninstall=gta5"\n\n[${HKLM}\\Uninstall\\Launcher]\n"DisplayName"="Rockstar Games Launcher"\n"InstallLocation"="C:\\\\L"\n"UninstallString"="C:\\\\L\\\\uninstall.exe"`));
        expect(rockstarGames(keys)).toEqual([{ launcher: 'rockstar', key: 'gta5', title: 'Grand Theft Auto V', dir: 'D:\\R\\GTA V', run: { file: 'C:\\Program Files\\Rockstar Games\\Launcher\\Launcher.exe', args: ['-launchTitleInFolder', 'D:\\R\\GTA V'] } }]);
    });
    it('Xbox: тека диска, сімейство пакунка й код програми', () => {
        // Відомий приклад: видавець Microsoft дає 8wekyb3d8bbwe.
        const ms = 'CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US';
        expect(packageFamily('Microsoft.WindowsCalculator', ms)).toBe('Microsoft.WindowsCalculator_8wekyb3d8bbwe');
        const root = (path: string): Buffer => Buffer.concat([Buffer.from('RGBX'), Buffer.from([1, 0, 0, 0]), Buffer.from(`${path}\0`, 'utf16le')]);
        expect(gamingRoot(root('XboxGames'))).toBe('XboxGames');
        expect(gamingRoot(root('..\\Windows'))).toBeNull();
        expect(gamingRoot(Buffer.from('щось інше'))).toBeNull();
        const config = `<Game><Identity Name="Microsoft.Halo" Publisher="${ms}" Version="1.0"/><ExecutableList><Executable Name="halo.exe" Id="Game"/></ExecutableList><ShellVisuals DefaultDisplayName="Halo &amp; Co"/></Game>`;
        expect(xboxGame('C:\\XboxGames\\Halo\\Content', 'Halo', config, '<Package><Applications><Application Id="HaloApp" Executable="x"/></Applications></Package>')).toMatchObject({
            key: 'Microsoft.Halo_8wekyb3d8bbwe',
            title: 'Halo & Co',
            run: { file: 'explorer.exe', args: ['shell:AppsFolder\\Microsoft.Halo_8wekyb3d8bbwe!HaloApp'] },
        });
        expect(xboxGame('C:\\x', 'x', config.replace('Microsoft.Halo', 'a&quot; b'), '')).toBeNull();
        expect(xboxGame('C:\\x', 'x', config.replace(/<ExecutableList>.*<\/ExecutableList>/, ''), '')).toBeNull();
    });
    it('одна тека в Steam і в магазині видавця — одна гра, різні теки — дві', () => {
        const g = (launcher: string, dir: string): FoundGame => ({ launcher, key: dir, title: 'GTA V', dir, run: { uri: 'x://y' } }) as FoundGame;
        expect(dropCopies([g('steam', 'D:\\Steam\\steamapps\\common\\GTAV'), g('rockstar', 'd:\\steam\\steamapps\\common\\gtav'), g('rockstar', 'E:\\GTAV')]).map((x) => x.dir)).toEqual(['D:\\Steam\\steamapps\\common\\GTAV', 'E:\\GTAV']);
    });
});

describe('своя гра', () => {
    it('параметри ярлика — масивом', () => {
        expect(splitArgs('-windowed --name="Мій герой" "D:\\Мої ігри\\a.dat" & calc')).toEqual(['-windowed', '--name=Мій герой', 'D:\\Мої ігри\\a.dat', '&', 'calc']);
        expect(splitArgs('')).toEqual([]);
    });
    it('не гра: системна програма, мережа, не .exe, сам GameCon', () => {
        const check = (p: string): string | null => rejectExe(p, 'C:\\Windows', 'C:\\Apps\\GameCon.exe');
        expect(check('D:\\Мої ігри\\Моя гра.exe')).toBeNull();
        for (const p of ['C:\\Windows\\System32\\cmd.exe', 'c:/windows/explorer.exe', '\\\\nas\\g\\a.exe', 'D:\\a.bat', 'a.exe', 'C:\\Apps\\gamecon.exe']) expect(check(p), p).not.toBeNull();
        expect(check('C:\\Windows Games\\a.exe')).toBeNull();
    });
    it('назва з файлу', () => {
        expect(titleFromFile('D:\\Hollow_Knight-Win64-Shipping.exe')).toBe('Hollow Knight');
        expect(titleFromFile('C:\\Стіл\\Козаки.lnk')).toBe('Козаки');
    });
});

describe('час у грі', () => {
    it('гра на екрані: найглибша тека, інакше назва вікна', () => {
        const games = [{ title: 'A', dir: 'D:\\G' }, { title: 'B', dir: 'D:\\G\\B' }, { title: 'VALORANT' }];
        expect(runningGame(games, 'd:\\g\\b\\bin\\x.exe', 'Щось', titleKey)?.title).toBe('B');
        expect(runningGame(games, 'D:\\Games\\x.exe', 'Щось', titleKey)).toBeNull();
        expect(runningGame(games, null, 'Valorant™', titleKey)?.title).toBe('VALORANT');
        expect(inside('D:\\Game2\\a.exe', 'D:\\Game')).toBe(false);
    });
    it('рахує секунди, сон комп’ютера — ні, зберігає раз на хвилину й у кінці', () => {
        const saves: number[] = [];
        const clock = new PlayClock({}, (t: PlayTimes) => saves.push(Math.round(t.g.s)));
        let now = 1_000_000;
        for (let i = 0; i < 31; i++) clock.tick('g', (now += 3000));
        expect(saves).toEqual([60]);
        clock.tick('g', (now += 3_600_000));
        clock.tick(null, (now += 3000));
        expect(saves).toEqual([60, 90]);
        expect(clock.minutes('g')).toBe(1);
        expect(clock.minutes('інша')).toBe(0);
    });
});
