import { createHash } from 'node:crypto';
import type { LauncherId } from './pure';

/**
 * Розбір файлів і реєстру лаунчерів Windows без Electron і без диска, щоб перевіряти тестами.
 * Файли пише чуже ПЗ, тому кожен ключ перед запуском перевіряємо.
 */

/** Як запустити гру: посилання клієнта або файл з аргументами масивом (без оболонки). */
export type Run = { uri: string } | { file: string; args: string[]; cwd?: string; shortcut?: string };
/** Гра з диска. Теку й спосіб запуску знає лише Main. */
export type FoundGame = { launcher: LauncherId; key: string; title: string; dir?: string; run: Run; last_played_at?: string | null; missing?: boolean };
export type RegKey = { path: string; values: Record<string, string> };

export const gameId = (g: { launcher: string; key: string }): string => `${g.launcher}:${g.key}`;
export const baseName = (path: string): string => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';

/** Файл `reg export`: ключі й рядкові значення (REG_SZ, REG_EXPAND_SZ); назви значень — малими. */
export function parseReg(text: string): RegKey[] {
    const out: RegKey[] = [];
    let current: RegKey | null = null;
    for (const line of text.replace(/\\\r?\n\s*/g, '').split(/\r?\n/)) {
        const key = line.match(/^\[(HKEY_.+)\]$/);
        if (key) {
            current = { path: key[1], values: {} };
            out.push(current);
            continue;
        }
        const value = line.match(/^"((?:[^"\\]|\\.)*)"=(.*)$/);
        if (!current || !value) continue;
        const unescape = (s: string): string => s.replace(/\\(.)/g, '$1');
        const name = unescape(value[1]).toLowerCase();
        const str = value[2].match(/^"((?:[^"\\]|\\.)*)"$/);
        const hex = value[2].match(/^hex\(2\):(.*)$/);
        if (str) current.values[name] = unescape(str[1]);
        else if (hex) current.values[name] = Buffer.from(hex[1].replace(/[^0-9a-f]/gi, ''), 'hex').toString('utf16le').replace(/\0.*$/s, '');
    }
    return out;
}

const winDir = (path: string): string => path.trim().replace(/^"|"$/g, '').replace(/\//g, '\\').replace(/\\+$/, '');

/** Ubisoft Connect: теки з Launcher\Installs, назви — з «Uplay Install <id>» у списку програм. */
export function ubisoftGames(installs: RegKey[], uninstall: RegKey[]): FoundGame[] {
    const names = new Map(uninstall.map((k) => [k.path.match(/\\Uplay Install (\d+)$/i)?.[1], k.values.displayname]));
    return installs.flatMap((k) => {
        const id = k.path.match(/\\Installs\\(\d+)$/i)?.[1];
        const dir = winDir(k.values.installdir ?? '');
        if (!id || !dir) return [];
        return [{ launcher: 'ubisoft' as const, key: id, title: names.get(id)?.trim() || baseName(dir), dir, run: { uri: `uplay://launch/${id}/0` } }];
    });
}

/** GOG: ігри без захисту, запускаються своїм файлом. Доповнення (dependsOn) — не окремі ігри. */
export function gogGames(keys: RegKey[]): FoundGame[] {
    return keys.flatMap((k) => {
        const id = k.path.match(/\\GOG\.com\\Games\\(\d+)$/i)?.[1];
        const v = k.values;
        const dir = winDir(v.path ?? '');
        const file = winDir(v.exe ?? '');
        if (!id || !dir || !v.gamename || !isAbsoluteExe(file) || v.dependson) return [];
        return [{ launcher: 'gog' as const, key: id, title: v.gamename.trim(), dir, run: { file, args: splitArgs(v.launchparam ?? ''), cwd: winDir(v.workingdir ?? '') || dir } }];
    });
}

/** Теки ігор EA: власний розділ реєстру й список програм. */
export function eaFolders(ea: RegKey[], uninstall: RegKey[]): { dir: string; title: string }[] {
    const out = new Map<string, { dir: string; title: string }>();
    const add = (dir: string | undefined, title: string | undefined): void => {
        const d = winDir(dir ?? '');
        if (d && !out.has(d.toLowerCase())) out.set(d.toLowerCase(), { dir: d, title: title?.trim() || baseName(d) });
    };
    for (const k of ea) add(k.values['install dir'], k.values.displayname);
    for (const k of uninstall) if (/^Electronic Arts/i.test(k.values.publisher ?? '')) add(k.values.installlocation, k.values.displayname);
    return [...out.values()];
}

/** Гра EA за __Installer/installerdata.xml: її код потрібен клієнту для запуску. */
export function eaGame(folder: { dir: string; title: string }, xml: string): FoundGame | null {
    const id = xml.match(/<contentID>\s*([\w.:-]+)\s*<\/contentID>/i)?.[1];
    if (!id) return null;
    const title = xml.match(/<gameTitle[^>]*locale="en_US"[^>]*>([^<]+)</i)?.[1];
    return { launcher: 'ea', key: id, title: title ? unxml(title).trim() : folder.title, dir: folder.dir, run: { uri: `origin2://game/launch?offerIds=${encodeURIComponent(id)}` } };
}

/** Rockstar: у команді видалення є лаунчер і код гри (-uninstall=gta5). */
export function rockstarGames(uninstall: RegKey[]): FoundGame[] {
    const out = new Map<string, FoundGame>();
    for (const { values: v } of uninstall) {
        const m = (v.uninstallstring ?? '').match(/^"?([^"]+\\Launcher\.exe)"?\s.*-uninstall=([a-z0-9_]+)\s*$/i);
        const dir = winDir(v.installlocation ?? '');
        if (!m || !dir || !v.displayname) continue;
        out.set(m[2], { launcher: 'rockstar', key: m[2], title: v.displayname.trim(), dir, run: { file: m[1], args: ['-launchTitleInFolder', dir] } });
    }
    return [...out.values()];
}

/** Файл .GamingRoot у корені диска: «RGBX», число й тека ігор Xbox у UTF-16. */
export function gamingRoot(data: Buffer): string | null {
    if (data.length < 10 || data.toString('latin1', 0, 4) !== 'RGBX') return null;
    const path = data.toString('utf16le', 8, 8 + ((data.length - 8) & ~1)).replace(/\0.*$/s, '').replace(/^\\+|\\+$/g, '');
    return path && !/[:/]|(^|\\)\.\.(\\|$)/.test(path) ? path : null;
}

const unxml = (s: string): string => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e] as string);
const attr = (tag: string | undefined, name: string): string => unxml(tag?.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1] ?? '');

/** Назва сімейства пакунка Windows: ім’я + перші 8 байтів SHA-256 видавця (UTF-16) у base32. */
export function packageFamily(name: string, publisher: string): string {
    const bytes = createHash('sha256').update(Buffer.from(publisher, 'utf16le')).digest().subarray(0, 8);
    const bits = [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('') + '0';
    return `${name}_${bits.match(/.{5}/g)!.map((b) => '0123456789abcdefghjkmnpqrstvwxyz'[parseInt(b, 2)]).join('')}`;
}

/** Гра Xbox / Game Pass за MicrosoftGame.config; код програми точніший в appxmanifest.xml. */
export function xboxGame(dir: string, folder: string, config: string, manifest: string): FoundGame | null {
    const identity = config.match(/<Identity\b[^>]*>/i)?.[0];
    const exe = config.match(/<Executable\b[^>]*>/i)?.[0];
    const name = attr(identity, 'Name');
    const publisher = attr(identity, 'Publisher');
    const app = attr(manifest.match(/<Application\b[^>]*>/i)?.[0], 'Id') || attr(exe, 'Id') || 'Game';
    if (!exe || !publisher || !/^[A-Za-z0-9.-]+$/.test(name) || !/^[A-Za-z0-9.]+$/.test(app)) return null;
    const title = attr(config.match(/<ShellVisuals\b[^>]*>/i)?.[0], 'DefaultDisplayName');
    const family = packageFamily(name, publisher);
    return { launcher: 'xbox', key: family, title: title && !/^ms-resource:/i.test(title) ? title : folder, dir, run: { file: 'explorer.exe', args: [`shell:AppsFolder\\${family}!${app}`] } };
}

/** Гра зі Steam чи Epic, яку магазин видавця теж вважає своєю (та сама тека), — один запис, а не два. */
export function dropCopies(games: FoundGame[]): FoundGame[] {
    const stores = games.filter((g) => (g.launcher === 'steam' || g.launcher === 'epic' || g.launcher === 'gog') && g.dir).map((g) => g.dir!);
    return games.filter((g) => !['ubisoft', 'ea', 'rockstar', 'lutris', 'apps'].includes(g.launcher) || !g.dir || !stores.some((s) => inside(g.dir!, s) || inside(s, g.dir!)));
}

const slashed = (path: string): string => path.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
/** Чи лежить шлях у теці (або це вона сама), без огляду на регістр і вид скісних. */
export const inside = (path: string, dir: string): boolean => slashed(path) === slashed(dir) || slashed(path).startsWith(`${slashed(dir)}\\`);

export const isAbsoluteExe = (path: string): boolean => /^[a-z]:\\.+\.exe$/i.test(path);

/** Рядок параметрів ярлика → масив: лапки групують, пробіли ділять. */
export function splitArgs(line: string): string[] {
    return [...line.matchAll(/(?:[^\s"]+|"[^"]*")+/g)].map((m) => m[0].replace(/"/g, ''));
}

/** Чому файл не можна додати як гру; null — можна. */
export function rejectExe(path: string, systemRoot: string, own: string): string | null {
    if (/^\\\\/.test(path)) return 'Гра має бути на цьому комп’ютері, а не в мережі.';
    if (!isAbsoluteExe(path)) return 'Потрібен файл гри (.exe) або ярлик на нього.';
    if (inside(path, systemRoot)) return 'Це програма Windows, а не гра.';
    if (slashed(path) === slashed(own)) return 'Це сам GameCon.';
    return null;
}

/** Назва з імені файлу: «Hollow_Knight-Win64-Shipping.exe» → «Hollow Knight». */
export function titleFromFile(path: string): string {
    const name = baseName(path)
        .replace(/\.(exe|lnk|app|appimage|x86_64|sh)$/i, '')
        .replace(/[-_ ]?(win(32|64)|x64|x86|shipping|launcher)\b/gi, '')
        .replace(/ — ярлик$| - Shortcut$/i, '')
        .replace(/[_]+/g, ' ')
        .trim();
    return (name || baseName(path)).slice(0, 160);
}

/** Яка гра з бібліотеки зараз на екрані: за текою файлу (найглибша), інакше за назвою вікна. */
export function runningGame<T extends { title: string; dir?: string }>(games: T[], exe: string | null, title: string, titleKey: (s: string) => string): T | null {
    if (exe) {
        const byDir = games.filter((g) => g.dir && inside(exe, g.dir)).sort((a, b) => b.dir!.length - a.dir!.length)[0];
        if (byDir) return byDir;
    }
    const key = titleKey(title);
    return key ? (games.find((g) => titleKey(g.title) === key) ?? null) : null;
}

export type PlayTimes = Record<string, { s: number; at: string }>;

/** Час у грі: однаково для всіх лаунчерів і своїх ігор. Сон комп’ютера не рахуємо. */
export class PlayClock {
    private last = 0;
    private dirty = 0;
    constructor(
        readonly times: PlayTimes,
        private readonly save: (times: PlayTimes) => void,
    ) {}
    tick(id: string | null, now: number): void {
        const s = this.last ? (now - this.last) / 1000 : 0;
        this.last = id ? now : 0;
        if (id && s > 0 && s <= 15) {
            this.times[id] = { s: (this.times[id]?.s ?? 0) + s, at: new Date(now).toISOString() };
            this.dirty += s;
        }
        if (this.dirty >= 60 || (!id && this.dirty > 0)) this.flush();
    }
    flush(): void {
        if (!this.dirty) return;
        this.dirty = 0;
        this.save(this.times);
    }
    minutes(id: string): number {
        return Math.floor((this.times[id]?.s ?? 0) / 60);
    }
}

/** GameCon з AppImage додає до шляхів свою теку. Грі вона не потрібна: чужі бібліотеки ламають запуск. */
export function cleanEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
    const own = env.APPDIR;
    if (!own) return env;
    const out: Record<string, string | undefined> = { ...env };
    for (const [name, value] of Object.entries(env)) {
        if (!value?.includes(own)) continue;
        const rest = value.split(':').filter((p) => p && !p.startsWith(own));
        if (rest.length) out[name] = rest.join(':');
        else delete out[name];
    }
    return out;
}
