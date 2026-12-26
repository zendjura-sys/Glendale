import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { app, shell } from 'electron';
import { cleanEnv, dropCopies, eaFolders, eaGame, type FoundGame, gamingRoot, gogGames, rockstarGames, type Run, ubisoftGames, xboxGame } from './launcher-files';
import { battlenetGames, epicManifest, launchUri, type LauncherId, type LibraryItem, riotGames, steamFolders, steamLibraries, steamManifest } from './pure';
import { readReg } from './registry';
import { linuxGames, macGames } from './unix-games';

/**
 * «Усі ігри ПК в одному місці»: знаходимо встановлені ігри лаунчерів за їхніми файлами на диску
 * (без входу в них) і запускаємо через сам лаунчер. Свої ігри людини — own-games.ts.
 */
const env = (name: string, fallback: string): string => process.env[name] ?? fallback;
const PROGRAM_DATA = env('ProgramData', 'C:\\ProgramData');
const PROGRAM_FILES_X86 = env('ProgramFiles(x86)', 'C:\\Program Files (x86)');
const read = (path: string): Promise<string> => readFile(path, 'utf8').catch(() => '');
const list = (path: string): Promise<string[]> => readdir(path).catch(() => [] as string[]);

/** Гра, яку запускає посилання клієнта. */
const byUri = (item: LibraryItem | null): FoundGame[] => {
    const uri = item && launchUri(item);
    return item && uri ? [{ ...item, run: { uri } }] : [];
};

async function steamOnWindows(): Promise<string> {
    const [key] = await readReg('HKCU\\Software\\Valve\\Steam');
    return key?.values.steampath?.replace(/\//g, '\\') || join(PROGRAM_FILES_X86, 'Steam');
}

async function steam(): Promise<FoundGame[]> {
    // На Linux Steam буває і звичайний, і з Flatpak — дивимося обидва.
    const roots = process.platform === 'win32' ? [await steamOnWindows()] : steamFolders(process.platform, homedir()).filter((d) => existsSync(join(d, 'steamapps')));
    const libraries = [...new Set((await Promise.all(roots.map(async (root) => [root, ...steamLibraries(await read(join(root, 'steamapps', 'libraryfolders.vdf')))]))).flat())];
    const out: FoundGame[] = [];
    for (const lib of libraries) {
        const dir = join(lib, 'steamapps');
        for (const f of (await list(dir)).filter((n) => /^appmanifest_\d+\.acf$/.test(n))) {
            const item = steamManifest(await read(join(dir, f)));
            out.push(...byUri(item && { ...item, dir: item.dir && join(dir, 'common', item.dir) }));
        }
    }
    return out;
}

async function epic(): Promise<FoundGame[]> {
    const dir = join(PROGRAM_DATA, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
    const files = (await list(dir)).filter((n) => n.endsWith('.item'));
    return (await Promise.all(files.map(async (f) => byUri(epicManifest(await read(join(dir, f))))))).flat();
}

async function riot(): Promise<FoundGame[]> {
    const games = riotGames(await list(join(PROGRAM_DATA, 'Riot Games', 'Metadata')));
    if (!games.length) return [];
    let file = 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe';
    try {
        file = (JSON.parse(await read(join(PROGRAM_DATA, 'Riot Games', 'RiotClientInstalls.json'))) as { rc_default?: string }).rc_default ?? file;
    } catch {
        // Файлу немає — типове місце.
    }
    return games.map((g) => ({ ...g, run: { file, args: [`--launch-product=${g.key}`, '--launch-patchline=live'] } }));
}

async function ea(uninstall: Awaited<ReturnType<typeof readReg>>): Promise<FoundGame[]> {
    const folders = eaFolders((await Promise.all(['EA Games', 'Electronic Arts'].map((k) => readReg(`HKLM\\SOFTWARE\\WOW6432Node\\${k}`)))).flat(), uninstall);
    const games = await Promise.all(folders.map(async (f) => eaGame(f, await read(join(f.dir, '__Installer', 'installerdata.xml')))));
    return games.filter((g) => g !== null);
}

/** Ігри Xbox: файл .GamingRoot у корені кожного диска каже, де їхня тека. Диск, що не відповідає, пропускаємо. */
async function xbox(): Promise<FoundGame[]> {
    const drives = [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map(async (letter) => {
        const root = await Promise.race([readFile(`${letter}:\\.GamingRoot`).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
        const folder = root && gamingRoot(root);
        if (!folder) return [];
        const base = join(`${letter}:\\`, folder);
        const games = await Promise.all(
            (await list(base)).map(async (name) => {
                const dir = join(base, name, 'Content');
                const config = await read(join(dir, 'MicrosoftGame.config'));
                return config ? xboxGame(dir, name, config, await read(join(dir, 'appxmanifest.xml'))) : null;
            }),
        );
        return games.filter((g) => g !== null);
    });
    return (await Promise.all(drives)).flat();
}

async function windowsStores(): Promise<Promise<FoundGame[]>[]> {
    const software = 'HKLM\\SOFTWARE\\WOW6432Node';
    const uninstallKey = 'Microsoft\\Windows\\CurrentVersion\\Uninstall';
    const uninstall = (await Promise.all([`${software}\\${uninstallKey}`, `HKLM\\SOFTWARE\\${uninstallKey}`, `HKCU\\Software\\${uninstallKey}`].map(readReg))).flat();
    return [
        steam(),
        epic(),
        riot(),
        xbox(),
        ea(uninstall),
        Promise.resolve(battlenetGames(uninstall).flatMap(byUri)),
        Promise.resolve(rockstarGames(uninstall)),
        readReg(`${software}\\GOG.com\\Games`).then(gogGames),
        readReg(`${software}\\Ubisoft\\Launcher\\Installs`).then((k) => ubisoftGames(k, uninstall)),
    ];
}

/** Усі знайдені ігри. Дублікати за лаунчером і ключем прибрано. */
export async function scanGames(): Promise<FoundGame[]> {
    const sources = process.platform === 'win32' ? await windowsStores() : [steam(), ...(await (process.platform === 'darwin' ? macGames(homedir()) : linuxGames(homedir(), app.getLocale().split('-')[0])))];
    const all = dropCopies((await Promise.all(sources.map((p) => p.catch(() => [] as FoundGame[])))).flat());
    return [...new Map(all.map((g) => [`${g.launcher}:${g.key}`, g])).values()];
}

/** Офіційні сторінки клієнтів — для підказки, коли клієнта немає. */
const CLIENT_SITES: Partial<Record<LauncherId, string>> = {
    steam: 'https://store.steampowered.com/about/',
    epic: 'https://store.epicgames.com/download',
    battlenet: 'https://download.battle.net/',
    riot: 'https://www.riotgames.com/',
    ubisoft: 'https://www.ubisoft.com/ubisoft-connect/download',
    ea: 'https://www.ea.com/ea-app',
    rockstar: 'https://socialclub.rockstargames.com/rockstar-games-launcher',
    xbox: 'https://www.xbox.com/apps/xbox-app-for-pc',
    lutris: 'https://lutris.net/downloads',
};
export function openClientSite(launcher: unknown): void {
    // На Linux ігри Epic і GOG запускає Heroic.
    const heroic = process.platform === 'linux' && (launcher === 'epic' || launcher === 'gog');
    const url = heroic ? 'https://heroicgameslauncher.com/downloads' : typeof launcher === 'string' ? CLIENT_SITES[launcher as LauncherId] : undefined;
    if (url) void shell.openExternal(url);
}

/** client — немає лаунчера, missing — немає файлу гри, failed — система не дала запустити. */
export type LaunchResult = { ok: true } | { ok: false; reason: 'client' | 'missing' | 'failed' };

/** Програма окремо від GameCon: закрили GameCon — гра лишається. Помилку системи повертаємо кодом. */
const start = (run: Extract<Run, { file: string }>): Promise<string | null> =>
    new Promise((resolve) => {
        const child = spawn(run.file, run.args, { cwd: run.cwd && existsSync(run.cwd) ? run.cwd : undefined, env: cleanEnv(process.env), detached: true, stdio: 'ignore', shell: false });
        child.once('error', (e: NodeJS.ErrnoException) => resolve(e.code ?? 'failed'));
        child.once('spawn', () => {
            child.unref();
            resolve(null);
        });
    });

export async function launchGame(game: FoundGame): Promise<LaunchResult> {
    const { run } = game;
    if ('uri' in run) {
        if (!app.getApplicationNameForProtocol(`${run.uri.split(':')[0]}://`)) return { ok: false, reason: 'client' };
        return shell.openExternal(run.uri).then(
            () => ({ ok: true }) as const,
            () => ({ ok: false, reason: 'failed' }) as const,
        );
    }
    const system = game.launcher === 'xbox';
    if (!system && !existsSync(run.file)) return { ok: false, reason: game.launcher === 'riot' || game.launcher === 'rockstar' ? 'client' : 'missing' };
    if (process.platform === 'darwin' && run.file.endsWith('.app')) return (await shell.openPath(run.file)) ? { ok: false, reason: 'failed' } : { ok: true };
    const error = await start(run);
    if (!error) return { ok: true };
    // Гра просить права адміністратора: хай спитає сама Windows. Параметри збереже лише ярлик.
    const asks = run.shortcut && existsSync(run.shortcut) ? run.shortcut : run.args.length ? null : run.file;
    if (process.platform === 'win32' && error === 'EACCES' && asks && !(await shell.openPath(asks))) return { ok: true };
    return { ok: false, reason: 'failed' };
}
