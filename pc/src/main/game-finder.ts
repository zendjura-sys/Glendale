import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { app, dialog, shell, type BrowserWindow } from 'electron';
import { type Candidate, installedPrograms, seemsGame, shortcutPrograms, walkFolder } from './find-games';
import { baseName, type FoundGame, inside } from './launcher-files';
import type { OwnDraft, OwnGames } from './own-games';
import { uninstallList } from './registry';

export type FoundItem = { id: string; title: string; file: string; folder: string; icon: string | null; likely: boolean };
export type FindResult = { items: FoundItem[]; capped: boolean; hidden: number } | { error: string } | null;
type Store = { get(key: string): unknown; set(key: string, value: unknown): void };
type Asked = { file: string; title: string };

/** Скільки гра має бути на екрані, перш ніж питати. */
const ASK_AFTER_MS = 60_000;
const REMEMBER = 500;

/**
 * Пошук ігор без клієнта. Шляхи лишаються в Main: вікно бачить назву, ім’я файлу й теки та номер запису.
 * У список потрапляє лише те, що людина позначила; решту запам’ятовуємо й більше не пропонуємо.
 */
export class GameFinder {
    private running: AbortController | null = null;
    private found = new Map<string, Candidate>();
    private playing: { file: string; since: number; checked: boolean } | null = null;
    constructor(
        private readonly deps: { store: Store; own: OwnGames; library: () => Promise<FoundGame[]>; progress: (seen: number, found: number) => void; ask: (title: string) => void },
    ) {}

    private files(key: string): string[] {
        const saved = this.deps.store.get(key);
        return Array.isArray(saved) ? (saved as string[]) : [];
    }
    private remember(key: string, files: string[]): void {
        this.deps.store.set(key, [...new Set([...this.files(key), ...files.map((f) => f.toLowerCase())])].slice(-REMEMBER));
    }

    stop(): void {
        this.running?.abort();
    }

    /** installed — ярлики й список програм Windows; folder — тека, яку людина зараз вибере. null — скасовано. */
    async find(kind: unknown, win: BrowserWindow | null): Promise<FindResult> {
        this.stop();
        const control = new AbortController();
        this.running = control;
        let found: Candidate[] = [];
        let capped = false;
        if (kind === 'folder') {
            const options = { title: 'Тека з іграми', properties: ['openDirectory', 'dontAddToRecent'] as ('openDirectory' | 'dontAddToRecent')[] };
            const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
            const dir = res.filePaths[0];
            if (res.canceled || !dir) return null;
            if (/^\\\\/.test(dir)) return { error: 'Виберіть теку на цьому комп’ютері, а не в мережі.' };
            const walk = await walkFolder(dir, process.platform, control.signal, slow(this.deps.progress));
            [found, capped] = [walk.found, walk.capped];
        } else if (process.platform === 'win32') {
            const menu = join('Microsoft', 'Windows', 'Start Menu', 'Programs');
            const dirs = [join(process.env.ProgramData ?? 'C:\\ProgramData', menu), join(app.getPath('appData'), menu), app.getPath('desktop'), join(process.env.PUBLIC ?? 'C:\\Users\\Public', 'Desktop')];
            const target = (lnk: string): string | null => {
                try {
                    return shell.readShortcutLink(lnk).target || null;
                } catch {
                    return null;
                }
            };
            found = [...(await shortcutPrograms(dirs, target, control.signal)), ...(await installedPrograms(await uninstallList(), control.signal))];
        }
        if (control.signal.aborted) return null;
        return { ...(await this.offer(found)), capped };
    }

    /** Лишити те, чого ще немає у списку й від чого людина не відмовилася. */
    private async offer(found: Candidate[]): Promise<{ items: FoundItem[]; hidden: number }> {
        const library = await this.deps.library();
        const rejected = new Set(this.files('games.rejected'));
        const seen = new Set<string>();
        const items: FoundItem[] = [];
        let hidden = 0;
        this.found.clear();
        for (const c of found.sort((a, b) => Number(b.likely) - Number(a.likely) || a.title.localeCompare(b.title))) {
            const file = this.deps.own.target(c.file);
            if (!file || seen.has(file.toLowerCase()) || library.some((g) => g.dir && inside(file, g.dir))) continue;
            seen.add(file.toLowerCase());
            if (rejected.has(file.toLowerCase())) {
                hidden++;
                continue;
            }
            const id = randomUUID();
            this.found.set(id, { ...c, file: c.file });
            items.push({ id, title: c.title, file: baseName(file), folder: baseName(file.replace(/[\\/][^\\/]*$/, '')), icon: await this.deps.own.icon(file), likely: c.likely });
        }
        return { items, hidden };
    }

    /** Додати позначені; непозначені більше не пропонувати. */
    add(chosen: unknown): { added: number; skipped: number } {
        const ids = new Set(Array.isArray(chosen) ? chosen : []);
        let added = 0;
        const no: string[] = [];
        for (const [id, c] of this.found) {
            if (ids.has(id)) added += Number(this.deps.own.add(c.file, c.title));
            else no.push(this.deps.own.target(c.file) ?? c.file);
        }
        const skipped = this.found.size - no.length - added;
        this.found.clear();
        this.remember('games.rejected', no);
        return { added, skipped };
    }

    /** Знову пропонувати те, від чого відмовилися. */
    forgetRejected(): void {
        this.deps.store.set('games.rejected', []);
    }

    /** Кожні кілька секунд: файл невідомої гри на екрані або null. Питаємо про кожну один раз. */
    async watch(file: string | null, title: string, now = Date.now()): Promise<void> {
        if (!file) {
            this.playing = null;
            return;
        }
        if (this.playing?.file !== file) this.playing = { file, since: now, checked: false };
        if (this.playing.checked || now - this.playing.since < ASK_AFTER_MS) return;
        this.playing.checked = true;
        const key = file.toLowerCase();
        if (this.files('games.asked').includes(key) || this.files('games.rejected').includes(key) || !this.deps.own.target(file) || !(await seemsGame(file))) return;
        this.remember('games.asked', [file]);
        const ask: Asked = { file, title: title.trim().slice(0, 160) || baseName(file) };
        this.deps.store.set('games.ask', ask);
        this.deps.ask(ask.title);
    }

    private asked(): Asked | null {
        const ask = this.deps.store.get('games.ask') as Asked | null;
        return ask && typeof ask.file === 'string' && typeof ask.title === 'string' ? ask : null;
    }
    /** Питання, на яке ще не відповіли: чернетка для вікна «Додати гру». */
    async question(): Promise<OwnDraft | null> {
        const ask = this.asked();
        if (!ask) return null;
        const draft = await this.deps.own.take(ask.file);
        if (!('error' in draft)) return { ...draft, title: ask.title };
        this.deps.store.set('games.ask', null);
        return null;
    }
    /** Людина відповіла. «Не гра» — більше не пропонувати й у пошуку. */
    answer(isGame: unknown): void {
        const ask = this.asked();
        if (ask && isGame !== true) this.remember('games.rejected', [ask.file]);
        this.deps.store.set('games.ask', null);
    }
}

/** Вікну досить кількох повідомлень на секунду. */
function slow(send: (seen: number, found: number) => void): (seen: number, found: number) => void {
    let last = 0;
    return (seen, found) => {
        const now = Date.now();
        if (now - last < 200) return;
        last = now;
        send(seen, found);
    };
}
