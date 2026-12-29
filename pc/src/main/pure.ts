/**
 * Чиста логіка головного процесу без Electron — щоб її можна було перевірити тестами (npm test).
 */

/** 1.2611.10 > 1.2611.9: порівняння версій по числах (бракує частини — вважаємо її нулем). */
export function newer(a: string, b: string): boolean {
    const x = a.split('.').map(Number);
    const y = b.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
    return false;
}

/** Пікселі червоної крапки непрочитаного (BGRA, #ED4545) зі згладженим краєм: size×size×4 байти. */
export function dotPixels(size = 16): Buffer {
    const px = Buffer.alloc(size * size * 4);
    const c = (size - 1) / 2;
    const r = size / 2 - 1;
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const d = Math.hypot(x - c, y - c);
            const a = d <= r ? 255 : d <= r + 1 ? Math.round(255 * (r + 1 - d)) : 0;
            px.set([0x45, 0x45, 0xed, a], (y * size + x) * 4);
        }
    return px;
}

/** Запит з вікна до API йде лише на /api/… сайту — без «..» (не вийти за межі API з токеном). */
export const isApiPath = (path: unknown): path is string => typeof path === 'string' && path.startsWith('/api/') && !path.split(/[?#]/)[0].split('/').includes('..');

/** Сторінка програми: відносний шлях «/…», не «//host» (адреса іншого сайту). */
export const isAppPath = (path: unknown): path is string => typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');

/** --open=/families/<slug> з аргументів запуску (ярлики, сповіщення). */
export const deepLink = (argv: string[]): string | null => {
    const path = argv.find((a) => a.startsWith('--open='))?.slice(7);
    return isAppPath(path) ? path : null;
};

/** Типові порти клієнтів, якщо в адресі сервера порту немає. */
const DEFAULT_PORTS: Record<string, number> = { ragemp: 22005, fivem: 30120, altv: 7788 };

/**
 * Адреса RP-сервера для заміру пінгу: «host:port», «host» або «fivem://connect/host:port».
 * Лише публічні імена й IPv4 — без localhost і приватних мереж (програма не сканує локальну мережу).
 */
export function pingTarget(connect: unknown, multiplayer?: string): { host: string; port: number } | null {
    if (typeof connect !== 'string') return null;
    const raw = connect.trim().replace(/^[a-z]+:\/\/(connect\/)?/i, '').split(/[/?#\s]/)[0];
    const m = raw.match(/^([a-z0-9.-]+)(?::(\d{1,5}))?$/i);
    if (!m) return null;
    const host = m[1].toLowerCase();
    const port = m[2] ? Number(m[2]) : (DEFAULT_PORTS[multiplayer ?? ''] ?? 0);
    if (port < 1 || port > 65535 || !host.includes('.') || host === 'localhost') return null;
    const ip = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
    if (ip) {
        const [a, b] = [Number(ip[1]), Number(ip[2])];
        if (a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) return null;
    }
    return { host, port };
}

/** Підсумок серії замірів: медіана успішних і відсоток втрат. */
export function pingResult(samples: (number | null)[]): { ping_ms: number; loss_pct: number } | null {
    const ok = samples.filter((s): s is number => s !== null).sort((a, b) => a - b);
    if (ok.length === 0) return null;
    return { ping_ms: Math.max(1, Math.round(ok[Math.floor((ok.length - 1) / 2)])), loss_pct: Math.round((100 * (samples.length - ok.length)) / samples.length) };
}

// ───────────── Ігри з лаунчерів (решта — у launcher-files.ts) ─────────────

export type LauncherId = 'steam' | 'epic' | 'battlenet' | 'riot' | 'ubisoft' | 'ea' | 'gog' | 'rockstar' | 'xbox' | 'lutris' | 'apps' | 'custom';
export type LibraryItem = { launcher: LauncherId; key: string; title: string; dir?: string; last_played_at?: string | null };
type Vdf = { [key: string]: string | Vdf };

/** Мінімальний розбір Valve KeyValues (libraryfolders.vdf, appmanifest_*.acf). */
export function parseVdf(text: string): Vdf {
    const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}]/g) ?? [];
    let i = 0;
    const unq = (t: string): string => t.slice(1, -1).replace(/\\\\/g, '\\').replace(/\\"/g, '"');
    const block = (): Vdf => {
        const out: Vdf = {};
        while (i < tokens.length) {
            const t = tokens[i++];
            if (t === '}') break;
            if (t === '{') continue;
            const next = tokens[i++];
            if (next === undefined) break;
            out[unq(t).toLowerCase()] = next === '{' ? block() : unq(next);
        }
        return out;
    };
    return block();
}

/** Де шукати Steam на Linux і Mac. */
export function steamFolders(platform: string, home: string): string[] {
    if (platform === 'darwin') return [`${home}/Library/Application Support/Steam`];
    // Звичайне встановлення, посилання Valve, Flatpak.
    return platform === 'linux' ? [`${home}/.local/share/Steam`, `${home}/.steam/steam`, `${home}/.var/app/com.valvesoftware.Steam/.local/share/Steam`] : [];
}

/** Теки бібліотек Steam з libraryfolders.vdf. */
export function steamLibraries(vdf: string): string[] {
    const root = parseVdf(vdf);
    const folders = (root.libraryfolders ?? root) as Vdf;
    return Object.values(folders)
        .map((v) => (typeof v === 'string' ? v : typeof v.path === 'string' ? v.path : null))
        .filter((p): p is string => !!p && /[\\/]/.test(p));
}

/** Гра з appmanifest_<id>.acf; інструменти Steam (Steamworks, Proton, redist) пропускаємо. */
export function steamManifest(acf: string): LibraryItem | null {
    const app = (parseVdf(acf).appstate ?? null) as Vdf | null;
    const id = app && typeof app.appid === 'string' ? app.appid : null;
    const name = app && typeof app.name === 'string' ? app.name.trim() : '';
    if (!id || !name || /^(Steamworks|Steam Linux Runtime|Proton|SteamVR)\b|Redistributable/i.test(name) || id === '228980') return null;
    const played = app && typeof app.lastplayed === 'string' && Number(app.lastplayed) > 0 ? new Date(Number(app.lastplayed) * 1000).toISOString() : null;
    const dir = app && typeof app.installdir === 'string' ? app.installdir : '';
    return { launcher: 'steam', key: id, title: name, ...(dir && { dir }), last_played_at: played };
}

/** Гра Epic з маніфесту .item (JSON); недовстановлене й плагіни рушія — ні. */
export function epicManifest(json: string): LibraryItem | null {
    try {
        const m = JSON.parse(json) as { AppName?: string; DisplayName?: string; bIsIncompleteInstall?: boolean; LaunchExecutable?: string; InstallLocation?: string; AppCategories?: string[] };
        if (!m.AppName || !m.DisplayName || m.bIsIncompleteInstall || !m.LaunchExecutable) return null;
        if ((m.AppCategories ?? []).some((c) => c === 'plugins' || c === 'engines')) return null;
        return { launcher: 'epic', key: m.AppName, title: m.DisplayName.trim(), ...(m.InstallLocation && { dir: m.InstallLocation }) };
    } catch {
        return null;
    }
}

const RIOT_PRODUCTS: Record<string, string> = { league_of_legends: 'League of Legends', valorant: 'VALORANT', bacon: 'Legends of Runeterra', lion: '2XKO' };

/** Ігри Riot з назв тек у ProgramData/Riot Games/Metadata (league_of_legends.live, valorant.live…). */
export function riotGames(dirs: string[]): LibraryItem[] {
    const out = new Map<string, LibraryItem>();
    for (const d of dirs) {
        const m = d.match(/^([a-z0-9_]+)\.live$/);
        if (m && RIOT_PRODUCTS[m[1]]) out.set(m[1], { launcher: 'riot', key: m[1], title: RIOT_PRODUCTS[m[1]] });
    }
    return [...out.values()];
}

/** Коди Battle.net для запуску (battlenet://<код>) за назвою з реєстру. */
const BATTLENET: [RegExp, string, string][] = [
    [/^World of Warcraft/i, 'WoW', 'World of Warcraft'],
    [/^Overwatch/i, 'Pro', 'Overwatch 2'],
    [/^Diablo IV/i, 'Fen', 'Diablo IV'],
    [/^Diablo III/i, 'D3', 'Diablo III'],
    [/^Diablo II: Resurrected/i, 'OSI', 'Diablo II: Resurrected'],
    [/^Hearthstone/i, 'WTCG', 'Hearthstone'],
    [/^Heroes of the Storm/i, 'Hero', 'Heroes of the Storm'],
    [/^StarCraft II/i, 'S2', 'StarCraft II'],
    [/^StarCraft/i, 'S1', 'StarCraft'],
    [/^Call of Duty/i, 'Viper', 'Call of Duty'],
    [/^Warcraft III/i, 'W3', 'Warcraft III: Reforged'],
];

/** Ігри Blizzard зі списку програм Windows (Publisher Blizzard). */
export function battlenetGames(uninstall: { values: Record<string, string> }[]): LibraryItem[] {
    const out = new Map<string, LibraryItem>();
    for (const { values: v } of uninstall) {
        const name = v.displayname?.trim();
        if (!/^Blizzard/i.test(v.publisher ?? '') || !name || /Battle\.net/i.test(name)) continue;
        const hit = BATTLENET.find(([re]) => re.test(name));
        if (hit) out.set(hit[1], { launcher: 'battlenet', key: hit[1], title: hit[2], ...(v.installlocation && { dir: v.installlocation }) });
    }
    return [...out.values()];
}

/** Посилання запуску для Steam, Epic і Battle.net; ключ дивний — null. */
export function launchUri(item: { launcher: string; key: string }): string | null {
    const key = encodeURIComponent(item.key);
    if (item.launcher === 'steam' && /^\d+$/.test(item.key)) return `steam://rungameid/${item.key}`;
    if (item.launcher === 'epic') return `com.epicgames.launcher://apps/${key}?action=launch&silent=true`;
    if (item.launcher === 'battlenet' && /^[A-Za-z0-9]+$/.test(item.key)) return `battlenet://${item.key}`;
    return null;
}

/** Назва гри для порівняння (вікно гри ↔ бібліотека ↔ друзі): без ™®, регістру й зайвих знаків. */
export const titleKey = (s: string): string =>
    s
        .toLowerCase()
        .replace(/[™®©]/g, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();

// ───────────── Показники для оверлею ─────────────

export type CpuTimes = { idle: number; total: number };

/** Сума часів усіх ядер (з os.cpus()). */
export function cpuTimes(cpus: { times: { user: number; nice: number; sys: number; idle: number; irq: number } }[]): CpuTimes {
    let idle = 0;
    let total = 0;
    for (const c of cpus) {
        idle += c.times.idle;
        total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
    }
    return { idle, total };
}

/** Завантаження процесора між двома замірами, %. */
export function cpuPercent(prev: CpuTimes, next: CpuTimes): number {
    const total = next.total - prev.total;
    if (total <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round(100 * (1 - (next.idle - prev.idle) / total))));
}

/** Вивід `nvidia-smi --query-gpu=utilization.gpu,temperature.gpu --format=csv,noheader,nounits`. */
export function nvidiaSmi(out: string): { gpu: number; temp: number | null } | null {
    const m = out.trim().split(/\r?\n/)[0]?.match(/^\s*(\d+)\s*,\s*(\d+)?/);
    return m ? { gpu: Math.min(100, Number(m[1])), temp: m[2] ? Number(m[2]) : null } : null;
}

/** Колонка часу кадру в CSV PresentMon: MsBetweenPresents (1.x) або FrameTime / MsBetweenDisplayChange (2.x). */
export function presentMonColumn(header: string): number {
    const cols = header.split(',').map((c) => c.trim());
    for (const name of ['MsBetweenPresents', 'FrameTime', 'MsBetweenDisplayChange']) {
        const i = cols.indexOf(name);
        if (i >= 0) return i;
    }
    return -1;
}

/** FPS і «1% low» з часів кадрів (мс). */
export function fpsStats(frameMs: number[]): { fps: number; low: number } | null {
    const ok = frameMs.filter((f) => f > 0.2 && f < 1000);
    if (ok.length < 5) return null;
    const avg = ok.reduce((s, f) => s + f, 0) / ok.length;
    const sorted = [...ok].sort((a, b) => b - a);
    const worst = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 100)));
    const lowMs = worst.reduce((s, f) => s + f, 0) / worst.length;
    return { fps: Math.round(1000 / avg), low: Math.round(1000 / lowMs) };
}

/** Середній FPS за сесію гри (для «Чи потягне мій ПК»): хвилини й зважене середнє. */
export class FpsSession {
    private sum = 0;
    private lowSum = 0;
    private samples = 0;
    add(stats: { fps: number; low: number }): void {
        this.sum += stats.fps;
        this.lowSum += stats.low;
        this.samples++;
    }
    /** Підсумок, якщо мірили хоча б 5 хвилин (вибірка раз на секунду). */
    result(): { avg_fps: number; low_fps: number; minutes: number } | null {
        const minutes = Math.floor(this.samples / 60);
        if (minutes < 5) return null;
        return { avg_fps: Math.round(this.sum / this.samples), low_fps: Math.round(this.lowSum / this.samples), minutes: Math.min(720, minutes) };
    }
}

// ───────────── Повтор останніх 30 секунд ─────────────

export type Segment = { start: number; end: number };

/** Які шматки буфера взяти й скільки секунд пропустити на початку, щоб вийшли останні `seconds`. */
export function replayPlan(segments: Segment[], seconds = 30): { use: number[]; skip: number; duration: number } | null {
    const ordered = segments.map((s, i) => ({ ...s, i })).filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
    if (!ordered.length) return null;
    const use: number[] = [];
    let total = 0;
    for (let k = ordered.length - 1; k >= 0 && total < seconds; k--) {
        use.unshift(ordered[k].i);
        total += (ordered[k].end - ordered[k].start) / 1000;
    }
    const skip = Math.max(0, total - seconds);
    return { use, skip: Math.round(skip * 100) / 100, duration: Math.round(Math.min(total, seconds) * 100) / 100 };
}

// ───────────── Профілі оверлею для кожної гри ─────────────

export type HudMetric = 'fps' | 'ping' | 'cpu' | 'gpu' | 'ram';
export type GameProfile = {
    hud: boolean;
    corner: 'tl' | 'tr' | 'bl' | 'br';
    opacity: number;
    metrics: HudMetric[];
    /** Автозапуск при старті гри: буфер повтору й «Не турбувати». */
    replay: boolean;
    focus: boolean;
};
export const DEFAULT_PROFILE: GameProfile = { hud: false, corner: 'tr', opacity: 0.85, metrics: ['fps', 'ping', 'cpu', 'gpu'], replay: false, focus: true };

/** Профіль гри: власний (за назвою), інакше типовий «*», інакше заводський. */
export function profileFor(profiles: Record<string, Partial<GameProfile>> | undefined, game: string | null): GameProfile {
    const base = { ...DEFAULT_PROFILE, ...(profiles?.['*'] ?? {}) };
    if (!game || !profiles) return base;
    const key = titleKey(game);
    const own = Object.entries(profiles).find(([k]) => k !== '*' && titleKey(k) === key)?.[1];
    return { ...base, ...(own ?? {}) };
}

/** Відеокарта з рядка рендерера Chromium: «ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)» → «NVIDIA GeForce RTX 3060». */
export function gpuFromRenderer(renderer: unknown): string | null {
    if (typeof renderer !== 'string' || !renderer.trim()) return null;
    const plain = renderer.replace(/\s*\((0x[0-9a-f]+|TM|R)\)/gi, '');
    const inner = plain.match(/^ANGLE \((?:[^,]+),\s*([^,]+?)(?:\s+(?:Direct3D|OpenGL|Vulkan)\S*.*?)?(?:,|\))/)?.[1] ?? plain;
    const clean = inner.replace(/\s+(vs|ps)_\d_\d.*$/i, '').trim();
    return /Microsoft Basic Render|SwiftShader|llvmpipe/i.test(clean) ? null : clean.slice(0, 80);
}

// ───────────── Чати поверх гри ─────────────

export type ChatKind = 'family' | 'clan' | 'direct';
export type Corner = 'tl' | 'tr' | 'bl' | 'br';
/** Налаштування «Чати поверх гри» (живуть лише на цьому ПК: місце й прозорість залежать від екрана). */
export type ChatOverlaySettings = {
    on: boolean;
    kinds: ChatKind[];
    corner: Corner;
    opacity: number;
    /** Не показувати текст, лише від кого. */
    hideText: boolean;
    /** Мовчати, поки в грі діє автоматичне «Не турбувати». Увімкнене вручну мовчить завжди. */
    quietFocus: boolean;
    /** Мовчати в режимі стримера; інакше лише «Нове повідомлення» без імені й тексту. */
    quietStreamer: boolean;
    seconds: number;
};
/** Рядок, який віддає сервер: author = null у режимі стримера, text = null, коли текст показувати не можна. */
export type ChatOverlayLine = {
    id: number;
    conversation_id: number;
    kind: ChatKind;
    title: string | null;
    author: string | null;
    text: string | null;
    hidden: 'disappearing' | 'view_once' | 'suspicious' | 'streamer' | null;
    created_at: string;
};

/** Терміновий збір сім’ї, на який людина ще не відповіла (зі сервера; решту полів вікну не треба). */
export type OverlayRally = { id: number; place: string; note: string | null; author: string; family: { slug: string; name: string }; expires_at: string };

/** Рядок збору для показу поверх гри; від’ємний id не перетнеться з повідомленнями. */
export function rallyLine(r: OverlayRally, key: string | null): ChatOverlayLine {
    const text = [r.place, r.note].filter(Boolean).join(' — ');
    return { id: -r.id, conversation_id: 0, kind: 'family', title: r.family.name, author: `${r.author} кличе на збір`, text: key ? `${text}. ${key}: їду чи не можу` : text, hidden: null, created_at: r.expires_at };
}

export type RallyNote = { id: string; kind?: string; text?: string; url?: string | null; read?: boolean; created_at?: string };

/** Свіже сповіщення про збір, якого ще не показували: старші за 15 хвилин уже ні до чого. */
export function freshRally(notes: RallyNote[], seen: ReadonlySet<string>, now: number): RallyNote | null {
    return notes.find((n) => n.kind === 'family_rally' && !n.read && !seen.has(n.id) && now - Date.parse(n.created_at ?? '') < 15 * 60_000) ?? null;
}

const CHAT_KINDS: ChatKind[] = ['family', 'clan', 'direct'];
export const DEFAULT_CHAT: ChatOverlaySettings = { on: false, kinds: CHAT_KINDS, corner: 'tl', opacity: 0.9, hideText: false, quietFocus: false, quietStreamer: true, seconds: 8 };

const clamp = (v: unknown, min: number, max: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : or);

/** Налаштування зі сховища або з вікна: лише відомі поля й допустимі значення. */
export function chatSettings(raw: unknown): ChatOverlaySettings {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ChatOverlaySettings, unknown>>;
    const bool = (key: 'on' | 'hideText' | 'quietFocus' | 'quietStreamer'): boolean => (typeof r[key] === 'boolean' ? (r[key] as boolean) : DEFAULT_CHAT[key]);
    return {
        on: bool('on'),
        kinds: Array.isArray(r.kinds) ? CHAT_KINDS.filter((k) => (r.kinds as unknown[]).includes(k)) : DEFAULT_CHAT.kinds,
        corner: ['tl', 'tr', 'bl', 'br'].includes(r.corner as string) ? (r.corner as Corner) : DEFAULT_CHAT.corner,
        opacity: clamp(r.opacity, 0.3, 1, DEFAULT_CHAT.opacity),
        hideText: bool('hideText'),
        quietFocus: bool('quietFocus'),
        quietStreamer: bool('quietStreamer'),
        seconds: Math.round(clamp(r.seconds, 3, 30, DEFAULT_CHAT.seconds)),
    };
}

/** Запит нових повідомлень; без курсора сервер віддає лише точку відліку (старе в грі не висипаємо). */
export function chatPollPath(s: ChatOverlaySettings, cursor: number | null): string {
    const q = new URLSearchParams();
    for (const k of s.kinds) q.append('kinds[]', k);
    if (cursor !== null) q.set('after', String(cursor));
    if (!s.quietFocus) q.set('during_focus', '1');
    if (!s.quietStreamer) q.set('during_stream', '1');
    return `/api/v1/site/pc/chat-overlay?${q}`;
}

/** Що намалювати: режим стримера ховає ім’я й текст, «лише від кого» та зникаючі повідомлення ховають текст. */
export function chatLine(line: ChatOverlayLine, s: ChatOverlaySettings, streaming: boolean): { from: string; where: string | null; text: string } {
    if (streaming || line.author === null) return { from: 'GameCon', where: null, text: 'Нове повідомлення' };
    const note = { disappearing: 'Зникаюче повідомлення', view_once: 'Фото на один перегляд', suspicious: 'Підозріле повідомлення', streamer: 'Нове повідомлення' };
    return { from: line.author, where: line.kind === 'direct' ? null : line.title, text: line.hidden ? note[line.hidden] : s.hideText || line.text === null ? 'Нове повідомлення' : line.text };
}

/** Вікно повідомлень у куті; якщо там уже показники гри, стає під ними (чи над ними). */
/** Стільки чатів водночас живе в окремих вікнах: кожне — окремий процес із пам’яттю. */
export const CHAT_WINDOWS = 4;

/**
 * Місце вікна, яке людина справді побачить: монітор могли від’єднати, а роздільність змінити.
 * Смужка заголовка не на жодному екрані — вікно стає посередині першого.
 */
export function visibleBounds(want: { x: number; y: number; width: number; height: number }, areas: { x: number; y: number; width: number; height: number }[]): { x: number; y: number; width: number; height: number } {
    const seen = areas.find((a) => want.x + want.width >= a.x + 80 && want.x <= a.x + a.width - 80 && want.y >= a.y - 8 && want.y <= a.y + a.height - 40);
    const area = seen ?? areas[0];
    const width = Math.min(want.width, area.width);
    const height = Math.min(want.height, area.height);
    if (seen) return { x: want.x, y: want.y, width, height };
    return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}

export function chatBounds(area: { x: number; y: number; width: number; height: number }, corner: Corner, hud: Corner | null): { x: number; y: number; width: number; height: number } {
    const width = Math.min(360, area.width - 24);
    const height = Math.min(320, area.height - 24);
    const shift = hud === corner ? 124 : 0;
    return {
        x: corner.endsWith('l') ? area.x + 12 : area.x + area.width - width - 12,
        y: corner.startsWith('t') ? area.y + 12 + shift : area.y + area.height - height - 12 - shift,
        width,
        height,
    };
}

/** Чати для швидкої відповіді: останній, що писав, перший; кожен чат один раз. */
export function replyTargets(history: ChatOverlayLine[]): ChatOverlayLine[] {
    const seen = new Set<number>();
    return [...history]
        .sort((a, b) => b.id - a.id)
        .filter((l) => !seen.has(l.conversation_id) && seen.add(l.conversation_id))
        .slice(0, 5);
}

/** Економія батареї: сама (коли без зарядки), завжди чи ніколи. */
export type Saver = 'auto' | 'always' | 'never';
export const savesPower = (saver: Saver, onBattery: boolean): boolean => saver === 'always' || (saver !== 'never' && onBattery);

/** Типові налаштування програми, які скидає «Повернути типові» (T86). */
export const BASIC_SETTINGS = { overlay: 'auto' as const, launchAtLogin: false, saver: 'auto' as Saver, modules: ['feed', 'messenger', 'friends', 'activity'] as ('feed' | 'messenger' | 'friends' | 'activity')[] };

/** Обведене на екрані: частки від 0 до 1, тож масштаб 150 % і різні монітори нічого не зсувають. */
export type Area = { x: number; y: number; width: number; height: number };
export function cropArea(area: Area, size: { width: number; height: number }): Area | null {
    if (![area.x, area.y, area.width, area.height].every(Number.isFinite)) return null;
    const clamp = (n: number): number => Math.min(1, Math.max(0, n));
    const x = Math.round(clamp(area.x) * size.width);
    const y = Math.round(clamp(area.y) * size.height);
    const width = Math.round(clamp(area.x + area.width) * size.width) - x;
    const height = Math.round(clamp(area.y + area.height) * size.height) - y;
    return width >= 4 && height >= 4 ? { x, y, width, height } : null;
}

/** Прямокутник між двома точками вікна (тягнути можна в будь-який бік) → частки вікна. */
export function dragArea(from: { x: number; y: number }, to: { x: number; y: number }, size: { width: number; height: number }): Area {
    return { x: Math.min(from.x, to.x) / size.width, y: Math.min(from.y, to.y) / size.height, width: Math.abs(to.x - from.x) / size.width, height: Math.abs(to.y - from.y) / size.height };
}
