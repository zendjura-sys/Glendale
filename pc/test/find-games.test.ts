import { chmodSync, type Dirent, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { bestProgram, candidateTitle, gameTraces, installedPrograms, LIMITS, notGame, seemsGame, shortcutPrograms, walkFolder } from '../src/main/find-games';

const root = mkdtempSync(join(tmpdir(), 'gc-find-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const put = (path: string): string => {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '');
    return file;
};
const signal = new AbortController().signal;
/** Тека Windows без Windows: шлях → імена. */
const fake = (tree: Record<string, string[]>) => (dir: string): Promise<Dirent[]> => Promise.resolve((tree[dir] ?? []).map((n) => ({ name: n.replace(/\/$/, ''), isDirectory: () => n.endsWith('/'), isFile: () => !n.endsWith('/') }) as Dirent));

describe('що є грою', () => {
    it('встановлювачі, утиліти й магазини відсіюємо', () => {
        for (const f of ['unins000.exe', 'Setup.exe', 'vc_redist.x64.exe', 'UnityCrashHandler64.exe', 'CrashReportClient.exe', 'steam.exe', 'EpicGamesLauncher.exe', 'MyGame Setup.exe', 'dedicated server.exe', 'python.exe', 'EasyAntiCheat_Setup.exe']) expect(notGame(`D:\\x\\${f}`), f).toBe(true);
        for (const f of ['Hollow Knight.exe', 'Portal.exe', 'Report from Mars.exe', 'Terraria.exe', 'Їжачок.exe', 'Observer.exe', 'Installation 01.exe']) expect(notGame(`D:\\x\\${f}`), f).toBe(false);
    });
    it('сліди рушія — так, звичайна програма — ні', () => {
        expect(gameTraces('D:\\a\\Гра.exe', ['Гра.exe', 'Гра_Data', 'x.dll'])).toBe(true);
        expect(gameTraces('D:\\a\\a.exe', ['steam_api64.dll'])).toBe(true);
        expect(gameTraces('D:\\a\\Game\\Binaries\\Win64\\G.exe', [])).toBe(true);
        expect(gameTraces('C:\\Chrome\\chrome.exe', ['chrome.dll', 'resources.pak', 'd3dcompiler_47.dll'])).toBe(false);
    });
    it('найкраща програма теки й назва', () => {
        expect(bestProgram('D:\\Hollow Knight', ['launcher.exe', 'unins000.exe', 'hollow_knight.exe', 'tool.exe'])).toBe('hollow_knight.exe');
        expect(bestProgram('D:\\MMO', ['MMO Launcher.exe', 'unins000.exe'])).toBe('MMO Launcher.exe');
        expect(bestProgram('D:\\x', ['setup.exe'])).toBeNull();
        expect(candidateTitle('D:\\Ігри\\Козаки 3\\bin\\game.exe')).toBe('Козаки 3');
        expect(candidateTitle('/g/Hollow Knight/hollow_knight.x86_64')).toBe('Hollow Knight');
    });
});

describe('пошук у теці', () => {
    it('Unity, Unreal, кирилиця; одна гра — один запис', async () => {
        for (const f of ['Їжак/Їжак.exe', 'Їжак/UnityPlayer.dll', 'Їжак/Їжак_Data/inner.exe', 'Lyra/Lyra.exe', 'Lyra/Lyra/Binaries/Win64/Lyra-Win64-Shipping.exe', 'Lyra/Engine/Extras/Redist/x.exe', 'Утиліта/tool.exe', 'Утиліта/setup.exe', 'склад/щось.exe', 'склад/Гра/Гра.exe', 'склад/Гра/steam_api.dll', 'solo.exe']) put(`win/${f}`);
        symlinkSync(join(root, 'win'), join(root, 'win', 'коло'), 'junction');
        const { found, capped } = await walkFolder(join(root, 'win'), 'win32', signal);
        expect(Object.fromEntries(found.map((c) => [c.file.slice(root.length + 5).replace(/\\/g, '/'), c.likely]))).toEqual({
            'Їжак/Їжак.exe': true,
            'Lyra/Lyra.exe': true,
            'Утиліта/tool.exe': false,
            'склад/щось.exe': false,
            'склад/Гра/Гра.exe': true,
            'solo.exe': false,
        });
        expect(capped).toBe(false);
    });
    it('тисячі файлів: межа й скасування', async () => {
        const many = Array.from({ length: 5000 }, (_, i) => `d${i}/`);
        const read = (dir: string): Promise<Dirent[]> => fake({ [dir]: many })(dir);
        expect(await walkFolder('/x', 'win32', signal, undefined, LIMITS, read)).toMatchObject({ capped: true, seen: LIMITS.entries });
        const stop = new AbortController();
        const walk = await walkFolder('/x', 'win32', stop.signal, (seen) => seen >= 10_000 && stop.abort(), LIMITS, read);
        expect(walk.seen).toBe(10_000);
    });
    it.runIf(process.platform !== 'win32')('Linux: лише файли з правом на виконання', async () => {
        for (const f of ['Гра/Гра.x86_64', 'Гра/UnityPlayer.so', 'Гра/README', 'Інша/start.sh']) put(`lin/${f}`);
        chmodSync(join(root, 'lin/Гра/Гра.x86_64'), 0o755);
        expect((await walkFolder(join(root, 'lin'), 'linux', signal)).found).toEqual([{ file: join(root, 'lin/Гра/Гра.x86_64'), title: 'Гра', likely: true }]);
    });
});

describe('Windows: установлені програми й ярлики', () => {
    it('лише схожі на гру; іконка підказує файл', async () => {
        const read = fake({ 'D:\\G\\Stray': ['Stray.exe', 'steam_api64.dll', 'unins000.exe'], 'C:\\Word': ['word.exe'] });
        const v = (values: Record<string, string>) => ({ path: 'X', values });
        expect(await installedPrograms([v({ displayname: 'Stray', displayicon: '"D:\\G\\Stray\\Stray.exe",0' }), v({ displayname: 'Word', installlocation: 'C:\\Word\\' }), v({ displayname: 'Порожня' })], signal, read)).toEqual([{ file: 'D:\\G\\Stray\\Stray.exe', title: 'Stray', likely: true }]);
    });
    it('ярлик додаємо разом із параметрами, ярлики видалення — ні', async () => {
        const read = fake({ '/menu': ['Моя гра.lnk', 'Uninstall Гра.lnk', 'Word.lnk', 'тека/'], [join('/menu', 'тека')]: ['Друга.lnk'], 'D:\\G': ['a.exe', 'love.dll'], 'C:\\W': ['w.exe'] });
        const target = (lnk: string): string => (lnk.includes('Word') ? 'C:\\W\\w.exe' : 'D:\\G\\a.exe');
        expect((await shortcutPrograms(['/menu'], target, signal, read)).map((c) => c.title)).toEqual(['Моя гра', 'Друга']);
    });
});

it('програма на екрані: гра чи ні', async () => {
    const file = put('now/x.exe');
    expect(await seemsGame(file)).toBe(false);
    put('now/UnityPlayer.dll');
    expect(await seemsGame(file)).toBe(true);
    expect(await seemsGame(join(root, 'немає.exe'))).toBe(false);
});
