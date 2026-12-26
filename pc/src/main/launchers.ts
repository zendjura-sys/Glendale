import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { shell } from 'electron';
import { battlenetGames, epicManifest, launchUri, type LibraryItem, riotGames, steamFolders, steamLibraries, steamManifest } from './pure';

/**
 * «Усі ігри ПК в одному місці»: знаходимо встановлені ігри Steam, Epic, Battle.net і Riot
 * за їхніми файлами на диску (без входу в лаунчери) і запускаємо через сам лаунчер.
 */
const env = (name: string, fallback: string): string => process.env[name] ?? fallback;
const PROGRAM_DATA = env('ProgramData', 'C:\\ProgramData');
const PROGRAM_FILES_X86 = env('ProgramFiles(x86)', 'C:\\Program Files (x86)');

const run = (file: string, args: string[]): Promise<string> =>
    new Promise((resolve) => execFile(file, args, { windowsHide: true, timeout: 15_000, maxBuffer: 8 * 1024 * 1024 }, (_e, out) => resolve(String(out ?? ''))));

async function steamOnWindows(): Promise<string> {
    const reg = await run('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath']);
    return reg.match(/SteamPath\s+REG_SZ\s+(.+)/)?.[1]?.trim().replace(/\//g, '\\') ?? join(PROGRAM_FILES_X86, 'Steam');
}

async function steam(): Promise<LibraryItem[]> {
    const root = process.platform === 'win32' ? await steamOnWindows() : (steamFolders(process.platform, homedir()).find((d) => existsSync(join(d, 'steamapps'))) ?? '');
    if (!root) return [];
    const vdf = await readFile(join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8').catch(() => '');
    const libraries = [...new Set([root, ...steamLibraries(vdf)])];
    const out: LibraryItem[] = [];
    for (const lib of libraries) {
        const dir = join(lib, 'steamapps');
        const files = await readdir(dir).catch(() => [] as string[]);
        for (const f of files.filter((n) => /^appmanifest_\d+\.acf$/.test(n))) {
            const item = steamManifest(await readFile(join(dir, f), 'utf8').catch(() => ''));
            if (item) out.push(item);
        }
    }
    return out;
}

async function epic(): Promise<LibraryItem[]> {
    const dir = join(PROGRAM_DATA, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
    const files = await readdir(dir).catch(() => [] as string[]);
    const out: LibraryItem[] = [];
    for (const f of files.filter((n) => n.endsWith('.item'))) {
        const item = epicManifest(await readFile(join(dir, f), 'utf8').catch(() => ''));
        if (item) out.push(item);
    }
    return out;
}

async function riot(): Promise<LibraryItem[]> {
    return riotGames(await readdir(join(PROGRAM_DATA, 'Riot Games', 'Metadata')).catch(() => [] as string[]));
}

async function battlenet(): Promise<LibraryItem[]> {
    const keys = ['HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'];
    const outs = await Promise.all(keys.map((k) => run('reg', ['query', k, '/s'])));
    return battlenetGames(outs.join('\n'));
}

/** Усі знайдені ігри; на Linux і Mac поки лише Steam. Дублікати за лаунчером і ключем прибрано. */
export async function scanGames(): Promise<LibraryItem[]> {
    const sources = process.platform === 'win32' ? [steam(), epic(), battlenet(), riot()] : [steam()];
    const all = (await Promise.all(sources.map((p) => p.catch(() => [] as LibraryItem[])))).flat();
    const seen = new Set<string>();
    return all.filter((g) => {
        const k = `${g.launcher}:${g.key}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

/** Запуск гри її лаунчером. Riot — через RiotClientServices з --launch-product. */
export async function launchGame(item: { launcher: string; key: string }): Promise<boolean> {
    const uri = launchUri(item);
    if (uri) {
        await shell.openExternal(uri);
        return true;
    }
    if (item.launcher === 'riot' && /^[a-z0-9_]+$/.test(item.key)) {
        const installs = await readFile(join(PROGRAM_DATA, 'Riot Games', 'RiotClientInstalls.json'), 'utf8').catch(() => '{}');
        const client = (JSON.parse(installs) as { rc_default?: string }).rc_default ?? 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe';
        if (!existsSync(client)) return false;
        spawn(client, [`--launch-product=${item.key}`, '--launch-patchline=live'], { detached: true, stdio: 'ignore' }).unref();
        return true;
    }
    return false;
}
