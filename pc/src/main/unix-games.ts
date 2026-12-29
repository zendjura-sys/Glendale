import { execFile } from 'node:child_process';
import { accessSync, constants, existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { baseName, type FoundGame } from './launcher-files';
import { epicManifest, launchUri } from './pure';

/**
 * Ігри на Linux і Mac: Heroic, Lutris, ярлики системи, Epic, GOG і програми категорії «Ігри».
 * Лише читаємо чужі файли; теки приходять параметром, щоб перевіряти на тимчасових.
 */
const read = (path: string): Promise<string> => readFile(path, 'utf8').catch(() => '');
const list = (path: string): Promise<string[]> => readdir(path).catch(() => [] as string[]);
const parse = (text: string): unknown => {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
};
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : []);

// ───────────── Heroic (Epic і GOG) ─────────────

/** Де Heroic тримає налаштування: звичайне встановлення й Flatpak; на Mac — своя тека. */
export const heroicFolders = (platform: string, home: string): string[] =>
    platform === 'darwin' ? [`${home}/Library/Application Support/heroic`] : [`${home}/.config/heroic`, `${home}/.var/app/com.heroicgameslauncher.hgl/config/heroic`];

const heroicUri = (runner: string, app: string): string => `heroic://launch?${new URLSearchParams({ appName: app, runner })}`;

/** Epic у Heroic: installed.json його помічника legendary. Ключ той самий, що в Epic на Windows. */
export function heroicEpic(installed: string): FoundGame[] {
    return Object.values(obj(parse(installed))).flatMap((v) => {
        const g = obj(v);
        const [key, title, dir] = [str(g.app_name), str(g.title), str(g.install_path)];
        return key && title && !g.is_dlc ? [{ launcher: 'epic' as const, key, title, ...(dir && { dir }), run: { uri: heroicUri('legendary', key) } }] : [];
    });
}

/** GOG у Heroic: назви лежать окремо, в кеші бібліотеки; немає — беремо назву теки. */
export function heroicGog(installed: string, library: string): FoundGame[] {
    const names = new Map(rows(obj(parse(library)).games).map((g) => [str(g.app_name), str(g.title)]));
    return rows(obj(parse(installed)).installed).flatMap((g) => {
        const [key, dir] = [str(g.appName), str(g.install_path)];
        const title = names.get(key) || baseName(dir);
        return /^\d+$/.test(key) && title && !g.is_dlc ? [{ launcher: 'gog' as const, key, title, ...(dir && { dir }), run: { uri: heroicUri('gog', key) } }] : [];
    });
}

async function heroic(platform: string, home: string): Promise<FoundGame[]> {
    const found = await Promise.all(
        heroicFolders(platform, home).map(async (root) => {
            const [epic, gog, cache, old] = await Promise.all(
                ['legendaryConfig/legendary/installed.json', 'gog_store/installed.json', 'store_cache/gog_library.json', 'gog_store/library.json'].map((f) => read(join(root, f))),
            );
            return [...heroicEpic(epic), ...heroicGog(gog, cache || old)];
        }),
    );
    return found.flat();
}

// ───────────── Lutris ─────────────

/** База Lutris відкривається лише для читання; ігри Steam там — копії, їх знаходимо самі. */
export function lutrisGames(file: string): FoundGame[] {
    if (!existsSync(file)) return [];
    const db = new DatabaseSync(file, { readOnly: true });
    try {
        return db
            .prepare("SELECT id, slug, name, directory, lastplayed FROM games WHERE installed = 1 AND name <> '' AND COALESCE(runner, '') <> 'steam'")
            .all()
            .map((g) => ({
                launcher: 'lutris' as const,
                key: String(g.slug || g.id),
                title: String(g.name).trim(),
                ...(g.directory && { dir: String(g.directory) }),
                run: { uri: `lutris:rungameid/${Number(g.id)}` },
                last_played_at: Number(g.lastplayed) > 0 ? new Date(Number(g.lastplayed) * 1000).toISOString() : null,
            }));
    } finally {
        db.close();
    }
}

const lutris = (home: string): FoundGame[] =>
    [`${home}/.local/share/lutris/pga.db`, `${home}/.var/app/net.lutris.Lutris/data/lutris/pga.db`].flatMap((file) => {
        try {
            return lutrisGames(file);
        } catch {
            // Базу саме змінює Lutris або вона іншої версії — решта ігор однаково знайдеться.
            return [];
        }
    });

// ───────────── Ярлики Linux ─────────────

/** Рядок Exec за правилами freedesktop: лапки групують, \ екранує, %f, %U… не для запуску без файлу. */
export function execArgs(line: string): string[] {
    const out: string[] = [];
    for (const [, quoted, plain] of line.matchAll(/"((?:[^"\\]|\\.)*)"|([^\s"]+)/g)) {
        if (quoted !== undefined) out.push(quoted.replace(/\\(.)/g, '$1'));
        else if (!/^%[a-zA-Z]$/.test(plain)) out.push(plain.replace(/%%/g, '%'));
    }
    return out;
}

/** Самі лаунчери й магазини: вони в категорії «Ігри», але це не ігри. */
const NOT_GAMES = /^(steam|lutris|heroic|bottles|itch|playonlinux|gamehub|minigalaxy|protonup|protontricks|gamemode|mangohud|goverlay|epic games launcher|gog galaxy|battle\.net|ea app|ubisoft connect|rockstar games launcher)\b/i;
/** Ярлик чужого лаунчера: ця гра вже є в його списку. */
const FOREIGN = /steam:\/\/|lutris:|heroic:\/\/|bottles-cli|gamecon/i;

/** Гра з файлу .desktop. find каже, де лежить програма й чи дозволено її виконувати; не можна — гри немає. */
export function desktopGame(id: string, text: string, locale: string, find: (name: string) => string | null): FoundGame | null {
    const entry = text.split(/^\[/m).find((s) => s.startsWith('Desktop Entry]')) ?? '';
    const v = new Map([...entry.matchAll(/^([A-Za-z-]+(?:\[[^\]]+\])?)\s*=\s*(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
    const exec = v.get('Exec') ?? '';
    const name = v.get('Name') ?? '';
    const categories = (v.get('Categories') ?? '').split(';');
    if (v.get('Type') !== 'Application' || !categories.includes('Game') || !name || !exec) return null;
    if (['NoDisplay', 'Hidden', 'Terminal'].some((k) => v.get(k) === 'true') || categories.includes('Emulator') || categories.includes('PackageManager')) return null;
    if (NOT_GAMES.test(name) || FOREIGN.test(exec)) return null;
    const [program, ...args] = execArgs(exec.replace(/\\\\/g, '\\'));
    const file = program ? find(program) : null;
    return file ? { launcher: 'apps', key: id.slice(0, 120), title: v.get(`Name[${locale}]`) || name, run: { file, args, cwd: v.get('Path') || undefined } } : null;
}

/** Програма за повним шляхом або з PATH; без права на виконання — null. */
export function findProgram(name: string, path = process.env.PATH ?? ''): string | null {
    const places = isAbsolute(name) ? [name] : name.includes('/') ? [] : path.split(delimiter).filter(Boolean).map((d) => join(d, name));
    return (
        places.find((p) => {
            try {
                accessSync(p, constants.X_OK);
                return true;
            } catch {
                return false;
            }
        }) ?? null
    );
}

async function desktop(home: string, locale: string): Promise<FoundGame[]> {
    const dirs = [
        `${home}/.local/share`,
        `${home}/.local/share/flatpak/exports/share`,
        ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(Boolean),
        '/var/lib/flatpak/exports/share',
        '/var/lib/snapd/desktop',
    ];
    const seen = new Map<string, FoundGame | null>();
    // Той самий ярлик у домашній теці замінює системний — навіть якщо він ховає гру.
    for (const dir of new Set(dirs)) {
        const apps = join(dir, 'applications');
        const files = (await list(apps)).filter((f) => f.endsWith('.desktop') && !seen.has(f));
        await Promise.all(files.map(async (f) => seen.set(f, desktopGame(f.slice(0, -8), await read(join(apps, f)), locale, findProgram))));
    }
    return [...seen.values()].filter((g) => g !== null);
}

export async function linuxGames(home: string, locale: string): Promise<Promise<FoundGame[]>[]> {
    return [heroic('linux', home), Promise.resolve(lutris(home)), desktop(home, locale)];
}

// ───────────── Mac ─────────────

/** Info.plist → JSON; двійковий розбирає сама система. */
const plist = (file: string): Promise<Record<string, unknown>> =>
    new Promise((resolve) => execFile('/usr/bin/plutil', ['-convert', 'json', '-o', '-', file], { timeout: 5000, maxBuffer: 4_000_000 }, (error, out) => resolve(error ? {} : obj(parse(out)))));

/** Гра з .app: за файлом GOG або за категорією App Store «Ігри» (і її жанрами). */
export function macGame(app: string, info: Record<string, unknown>, gog: string): FoundGame | null {
    const run = { file: app, args: [] };
    const store = obj(parse(gog));
    const id = str(store.gameId);
    if (/^\d+$/.test(id) && str(store.name)) return { launcher: 'gog', key: id, title: str(store.name), dir: app, run };
    const title = str(info.CFBundleDisplayName) || str(info.CFBundleName) || baseName(app).replace(/\.app$/i, '');
    const key = str(info.CFBundleIdentifier);
    if (!key || !/^public\.app-category\.(.+-)?games$/.test(str(info.LSApplicationCategoryType)) || NOT_GAMES.test(title) || /^com\.valvesoftware\.|gamecon/i.test(key)) return null;
    return { launcher: 'apps', key: key.slice(0, 120), title, dir: app, run };
}

async function macApps(home: string): Promise<FoundGame[]> {
    const roots = ['/Applications', `${home}/Applications`];
    // Ігри часто лежать у теці видавця: дивимося ще на один рівень, глибше — ні.
    const nested = (await Promise.all(roots.map(async (r) => (await list(r)).filter((n) => !n.startsWith('.') && !n.endsWith('.app')).map((n) => join(r, n))))).flat();
    const apps = (await Promise.all([...roots, ...nested].map(async (d) => (await list(d)).filter((n) => n.endsWith('.app')).map((n) => join(d, n))))).flat();
    const out: FoundGame[] = [];
    for (let i = 0; i < apps.length; i += 8) {
        const part = await Promise.all(
            apps.slice(i, i + 8).map(async (app) => {
                const res = join(app, 'Contents', 'Resources');
                const gog = (await list(res)).find((n) => /^goggame-\d+\.info$/.test(n));
                return macGame(app, await plist(join(app, 'Contents', 'Info.plist')), gog ? await read(join(res, gog)) : '');
            }),
        );
        out.push(...part.filter((g) => g !== null));
    }
    return out;
}

async function macEpic(home: string): Promise<FoundGame[]> {
    const dir = `${home}/Library/Application Support/Epic/EpicGamesLauncher/Data/Manifests`;
    const items = await Promise.all((await list(dir)).filter((n) => n.endsWith('.item')).map(async (f) => epicManifest(await read(join(dir, f)))));
    return items.flatMap((item) => {
        const uri = item && launchUri(item);
        return item && uri ? [{ ...item, run: { uri } }] : [];
    });
}

export async function macGames(home: string): Promise<Promise<FoundGame[]>[]> {
    return [macEpic(home), heroic('darwin', home), macApps(home)];
}
