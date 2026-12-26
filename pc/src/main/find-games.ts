import type { Dirent } from 'node:fs';
import { access, constants, readdir, stat } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { baseName, inside, type RegKey, titleFromFile } from './launcher-files';

/**
 * Пошук ігор без клієнта: ярлики, список установлених програм і тека, яку людина вибрала сама.
 * Нічого не запускаємо й нікуди не надсилаємо: дивимося лише на імена файлів поруч із програмою.
 */
export type Candidate = { file: string; title: string; likely: boolean };
export type Listing = (dir: string) => Promise<Dirent[]>;

export const LIMITS = { entries: 60_000, depth: 6, found: 300 };

const list: Listing = (dir) => readdir(dir, { withFileTypes: true }).catch(() => [] as Dirent[]);

/** Встановлювачі, видалення, збирачі помилок, бібліотеки й магазини — точно не гра. */
const NOT_GAME =
    /^(unins|uninst|setup|install(er)?([_-]|\.exe$|\.sh$)|update|patch(er)?\b|vc_?redist|vcredist|dxsetup|dxwebsetup|directx|dotnet|ndp\d|oalinst|physx|crash|unitycrash|bugsplat|sentry|report(er|client)?\.exe$|cefprocess|subprocess|helper|python|java|node\b|ffmpeg|7z|winrar|easyanticheat|eac_|battleye|be_?service|quicksfv|steam(service|webhelper)?\.exe|steam\.exe|epicgameslauncher|epicwebhelper|battle\.net|galaxyclient|riotclient|eadesktop|ealauncher|origin\.exe|upc\.exe|ubisoftconnect|rockstarservice|playniclient|playnite|gamecon)|(un)?install(er)?(\.exe|\.sh)?$|setup(\.exe)?$|updater(\.exe)?$|crash(handler|reporter|reportclient)?(32|64)?(\.exe)?$|redist|\b(helper|service|server|editor|config|settings|configurator|benchmark|diagnostics?|repair)(\.exe|\.sh)?$/i;
/** Меню перед грою: беремо, лише якщо самої гри поруч немає. */
const LAUNCHER = /launcher|launch\b/i;
const SKIP_DIR = /^(\.|\$|windows$|system volume information$|node_modules$|program data$|_?commonredist$|_?redist(ributables)?$|directx$|engine$|support$|mono$|__macosx$|.+_data$)/i;

export const notGame = (file: string): boolean => NOT_GAME.test(baseName(file));

/** Чи є поруч сліди ігрового рушія або магазину ігор. Звичайні програми таких файлів не мають. */
export function gameTraces(file: string, names: string[]): boolean {
    const path = file.replace(/\\/g, '/');
    if (/\/binaries\/(win(64|32|gdk)|linux|mac)\//i.test(path) || /-(win64|win32|linux)-shipping(\.exe)?$/i.test(path)) return true;
    const base = baseName(file).replace(/\.(exe|x86_64|x86|sh)$/i, '').toLowerCase();
    return names.some((name) => {
        const n = name.toLowerCase();
        return (
            /^(unityplayer\.(dll|so)|gameassembly\.(dll|so)|(lib)?steam_api(64)?\.(dll|so)|steam_appid\.txt|galaxy(64)?\.dll|eossdk-.*|data\.win|game\.unx|game\.ios|bink2?w(32|64)\.dll|love\.dll|gameinfo|renpy|goggame-\d+\.(info|ico|dll)|(lib)?fmod(ex|studio|l|studiol)?(64)?\.(dll|so))$/.test(n) ||
            n === `${base}_data` ||
            n === `${base}.pck`
        );
    });
}

/** Найкраща програма з теки: схожа на назву теки; меню запуску — лише коли іншої немає. */
export function bestProgram(dir: string, files: string[]): string | null {
    const key = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const folder = key(baseName(dir));
    const score = (f: string): number => {
        const name = key(titleFromFile(f));
        return (LAUNCHER.test(f) ? -10 : 0) + (name && folder && (folder.includes(name) || name.includes(folder)) ? 5 : 0) + (/shipping|x64|win64|x86_64/i.test(f) ? 1 : 0);
    };
    return files.filter((f) => !notGame(f)).sort((a, b) => score(b) - score(a) || a.length - b.length || a.localeCompare(b))[0] ?? null;
}

/** Назва: з теки, якщо сам файл зветься game.exe чи start.sh; Unreal тримає файл глибоко в Binaries. */
export function candidateTitle(file: string): string {
    const own = titleFromFile(file);
    // «hollow_knight» у теці «Hollow Knight» — беремо гарніше написання теки.
    const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const folder = baseName(file.split(/[\\/]/).slice(0, -1).join('/'));
    if (folder && plain(folder) === plain(own)) return folder.replace(/_+/g, ' ').slice(0, 160);
    if (!/^(game|start|play|run|main|app|client|nw|launch(er)?|bin)$/i.test(own)) return own;
    const parts = file.split(/[\\/]/).slice(0, -1).filter((p) => p && !/^(binaries|bin|bin32|bin64|win64|win32|x64|x86|game|release|build)$/i.test(p));
    return (parts.pop() ?? own).replace(/_+/g, ' ').slice(0, 160);
}

async function isProgram(entry: Dirent, dir: string, platform: string): Promise<boolean> {
    if (platform === 'darwin') return entry.isDirectory() && entry.name.endsWith('.app');
    if (!entry.isFile()) return false;
    if (platform === 'win32') return /\.exe$/i.test(entry.name);
    // На Linux програма може бути без розширення: її видає право на виконання. Бібліотеки теж його мають.
    if (!/^[^.]+$|\.(sh|x86_64|x86|appimage)$/i.test(entry.name) || /^(gameinfo|readme|license|version)$/i.test(entry.name)) return false;
    return access(join(dir, entry.name), constants.X_OK).then(() => true, () => false);
}

export type Walk = { found: Candidate[]; seen: number; capped: boolean };

/** Обійти вибрану теку: рівень за рівнем, з межею й скасуванням. За посиланнями на інші теки не ходимо. */
export async function walkFolder(root: string, platform: string, signal: AbortSignal, progress: (seen: number, found: number) => void = () => undefined, limits = LIMITS, read: Listing = list): Promise<Walk> {
    const out: Walk = { found: [], seen: 0, capped: false };
    let level = [root];
    for (let depth = 0; level.length && !signal.aborted; depth++) {
        const next: string[] = [];
        for (const dir of level) {
            if (signal.aborted) break;
            const entries = await read(dir);
            out.seen += entries.length;
            const programs: string[] = [];
            for (const e of entries) if (await isProgram(e, dir, platform)) programs.push(e.name);
            const names = entries.map((e) => e.name);
            // У самій вибраній теці ігри можуть лежати поруч, глибше — одна гра на теку.
            const picks = dir === root || platform === 'darwin' ? programs.filter((p) => !notGame(p)) : [bestProgram(dir, programs)];
            let likely = false;
            for (const name of picks) {
                if (!name) continue;
                const file = join(dir, name);
                const traces = platform === 'darwin' || gameTraces(file, names);
                likely ||= traces;
                out.found.push({ file, title: candidateTitle(file), likely: traces });
            }
            // Гру вже знайшли — її внутрішні теки не потрібні.
            if (!likely || dir === root) next.push(...entries.filter((e) => e.isDirectory() && !e.name.endsWith('.app') && !SKIP_DIR.test(e.name)).map((e) => join(dir, e.name)));
            progress(out.seen, out.found.length);
            if (out.seen >= limits.entries || out.found.length >= limits.found) {
                out.capped = true;
                out.found = outermost(out.found, root);
                return out;
            }
        }
        if (depth >= limits.depth && next.length) {
            out.capped = true;
            break;
        }
        level = next;
    }
    out.found = outermost(out.found, root);
    return out;
}

/** Програма всередині теки гри — її частина (Unreal тримає саму гру в Binaries), а не друга гра. */
function outermost(found: Candidate[], root: string): Candidate[] {
    const under = (inner: Candidate, outer: Candidate): boolean => dirname(outer.file) !== root && dirname(inner.file).startsWith(dirname(outer.file) + sep);
    const engine = (c: Candidate): boolean => /[\\/]binaries[\\/]/i.test(c.file);
    const marked = found.map((c) => ({ ...c, likely: c.likely || found.some((o) => o.likely && engine(o) && under(o, c)) }));
    return marked.filter((c) => !marked.some((o) => o !== c && under(c, o) && (o.likely || !c.likely)));
}

/** Програми зі списку встановлених: файл іконки або найкращий файл теки. Лише ті, що схожі на гру. */
export async function installedPrograms(uninstall: RegKey[], signal: AbortSignal, read: Listing = list): Promise<Candidate[]> {
    const out: Candidate[] = [];
    for (const { values: v } of uninstall) {
        if (signal.aborted) break;
        const icon = (v.displayicon ?? '').replace(/^"|"?(,-?\d+)?$/g, '');
        const dir = (v.installlocation ?? '').replace(/^"|"$/g, '').replace(/[\\/]+$/, '') || (/\.exe$/i.test(icon) ? icon.replace(/\\[^\\]*$/, '') : '');
        if (!dir || !v.displayname || v.systemcomponent) continue;
        const names = (await read(dir)).map((e) => e.name);
        const iconName = /\.exe$/i.test(icon) && inside(icon, dir) && !notGame(icon) && !LAUNCHER.test(baseName(icon)) ? icon : null;
        const best = bestProgram(dir, names.filter((n) => /\.exe$/i.test(n)));
        const file = iconName ?? (best && `${dir}\\${best}`);
        if (file && gameTraces(file, names)) out.push({ file, title: v.displayname.trim().slice(0, 160), likely: true });
    }
    return out;
}

/** Ярлики з меню «Пуск» і стола: шлях до .lnk і файл, на який він веде. */
export async function shortcutPrograms(dirs: string[], target: (lnk: string) => string | null, signal: AbortSignal, read: Listing = list): Promise<Candidate[]> {
    const out: Candidate[] = [];
    let level = dirs;
    for (let depth = 0; depth < 4 && !signal.aborted; depth++) {
        const next: string[] = [];
        for (const dir of level) {
            for (const e of await read(dir)) {
                const path = join(dir, e.name);
                if (e.isDirectory()) next.push(path);
                if (signal.aborted || !/\.lnk$/i.test(e.name) || notGame(e.name.replace(/\.lnk$/i, ''))) continue;
                const file = target(path);
                if (!file || !/\.exe$/i.test(file) || notGame(file)) continue;
                const names = (await read(file.replace(/[\\/][^\\/]*$/, ''))).map((n) => n.name);
                if (gameTraces(file, names)) out.push({ file: path, title: titleFromFile(e.name), likely: true });
            }
        }
        level = next;
    }
    return out;
}

/** Чи схожа на гру програма, яка зараз на екрані. */
export async function seemsGame(file: string, read: Listing = list): Promise<boolean> {
    if (notGame(file) || !(await stat(file).catch(() => null))?.isFile()) return false;
    return gameTraces(file, (await read(dirname(file))).map((e) => e.name));
}
