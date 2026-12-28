import { randomUUID } from 'node:crypto';
import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { app, dialog, shell, type BrowserWindow } from 'electron';
import { baseName, type FoundGame, inside, rejectExe, splitArgs, titleFromFile } from './launcher-files';

/**
 * Свої ігри людини: файл вона вибирає у вікні системи або перетягує у програму.
 * Шлях лишається тут, у Main: вікно знає лише номер запису й ім’я файлу, сервер — лише назву.
 */
type Target = { file: string; args: string[]; cwd: string; shortcut?: string };
type Own = { id: string; title: string } & Target;
export type OwnDraft = { token: string; title: string; file: string; icon: string | null };
type Store = { get(key: string): unknown; set(key: string, value: unknown): void };

const MAX = 100;
const COVER = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/;
const COVER_MAX = 400_000;

export class OwnGames {
    private picked = new Map<string, Target>();
    constructor(private readonly store: Store) {}

    private all(): Own[] {
        const saved = this.store.get('games.own');
        return Array.isArray(saved) ? (saved as Own[]) : [];
    }
    private coverFile = (id: string): string => join(app.getPath('userData'), 'game-covers', `${id}.jpg`);

    async list(): Promise<(FoundGame & { cover: string | null; file: string })[]> {
        return Promise.all(
            this.all().map(async (g) => {
                const missing = !existsSync(g.file);
                const own = await readFile(this.coverFile(g.id)).then((b) => `data:image/jpeg;base64,${b.toString('base64')}`, () => null);
                return {
                    launcher: 'custom' as const,
                    key: g.id,
                    title: g.title,
                    dir: gameFolder(g.file),
                    run: { file: g.file, args: g.args, cwd: g.cwd, shortcut: g.shortcut },
                    missing,
                    cover: own ?? (missing ? null : await icon(g.file)),
                    file: baseName(g.file),
                };
            }),
        );
    }

    async pick(win: BrowserWindow | null): Promise<OwnDraft | { error: string } | null> {
        const options = {
            title: 'Файл гри',
            properties: ['openFile', 'dontAddToRecent'] as ('openFile' | 'dontAddToRecent')[],
            ...(process.platform === 'win32' && { filters: [{ name: 'Гра або ярлик', extensions: ['exe', 'lnk'] }] }),
        };
        const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
        return res.canceled || !res.filePaths[0] ? null : this.take(res.filePaths[0]);
    }

    /** Перевірити файл і запам’ятати його до «Зберегти»; назад — лише номер, назва й іконка. */
    async take(path: unknown): Promise<OwnDraft | { error: string }> {
        if (typeof path !== 'string' || !path) return { error: 'Потрібен файл гри з цього комп’ютера.' };
        const target = resolve(path);
        if ('error' in target) return target;
        const token = randomUUID();
        this.picked.set(token, target);
        if (this.picked.size > 10) this.picked.delete([...this.picked.keys()][0]);
        return { token, title: titleFromFile(path), file: baseName(target.file), icon: await icon(target.file) };
    }

    /** Нова гра (token), нова назва чи обкладинка (id) або новий файл для наявної (id + token). cover: null — прибрати. */
    async save(input: { id?: unknown; token?: unknown; title?: unknown; cover?: unknown }): Promise<{ ok: true } | { ok: false; message: string }> {
        const games = this.all();
        const title = String(input?.title ?? '').trim().slice(0, 160);
        const target = this.picked.get(String(input?.token ?? ''));
        const old = games.find((g) => g.id === input?.id);
        if (!title) return { ok: false, message: 'Вкажіть назву гри.' };
        if (!old && !target) return { ok: false, message: 'Виберіть файл гри ще раз.' };
        if (target && games.some((g) => g !== old && g.file.toLowerCase() === target.file.toLowerCase() && g.args.join(' ') === target.args.join(' '))) return { ok: false, message: 'Ця гра вже є у списку.' };
        if (!old && games.length >= MAX) return { ok: false, message: `Можна додати до ${MAX} своїх ігор.` };
        const game: Own = { ...(old ?? { id: randomUUID() }), ...(target ?? {}), title } as Own;
        const cover = typeof input.cover === 'string' ? input.cover.match(COVER)?.[1] : undefined;
        if (input.cover === null) await rm(this.coverFile(game.id), { force: true });
        if (cover && cover.length <= COVER_MAX) {
            await mkdir(dirname(this.coverFile(game.id)), { recursive: true });
            await writeFile(this.coverFile(game.id), Buffer.from(cover, 'base64'));
        }
        this.store.set('games.own', old ? games.map((g) => (g === old ? game : g)) : [...games, game]);
        this.picked.delete(String(input.token ?? ''));
        return { ok: true };
    }

    /** Файл, який справді запуститься (ярлик — його ціль); не можна запускати — null. */
    target(path: string): string | null {
        const target = resolve(path);
        return 'error' in target ? null : target.file;
    }
    icon = icon;
    /** Гра зі знайдених: людина її позначила. false — уже є, місця немає або файл зник. */
    add(path: string, title: string): boolean {
        const games = this.all();
        const target = resolve(path);
        if ('error' in target || games.length >= MAX || games.some((g) => g.file.toLowerCase() === target.file.toLowerCase())) return false;
        this.store.set('games.own', [...games, { id: randomUUID(), title, ...target }]);
        return true;
    }

    /** Прибрати зі списку; файли гри не чіпаємо. */
    async remove(id: unknown): Promise<void> {
        const game = this.all().find((g) => g.id === id);
        if (!game) return;
        this.store.set('games.own', this.all().filter((g) => g.id !== id));
        await rm(this.coverFile(game.id), { force: true });
    }
}

const icon = (file: string): Promise<string | null> => app.getFileIcon(file, { size: 'large' }).then((i) => (i.isEmpty() ? null : i.toDataURL()), () => null);

/** Тека гри — щоб рахувати час, навіть коли файл запускає інший. Спільна тека (Завантаження, стіл) не годиться. */
function gameFolder(file: string): string {
    const dir = dirname(file);
    const shared = (['home', 'desktop', 'downloads', 'documents'] as const).some((name) => inside(dir, app.getPath(name)) && inside(app.getPath(name), dir));
    return shared || dirname(dir) === dir ? file : dir;
}

function resolve(path: string): Target | { error: string } {
    let target: Target = { file: path, args: [], cwd: dirname(path) };
    if (process.platform === 'win32') {
        if (/\.url$/i.test(path)) return { error: 'Це ярлик лаунчера: така гра з’явиться у списку сама.' };
        if (/\.lnk$/i.test(path)) {
            try {
                const link = shell.readShortcutLink(path);
                target = { file: link.target, args: splitArgs(link.args ?? ''), cwd: link.cwd || dirname(link.target), shortcut: path };
            } catch {
                return { error: 'Не вдалося прочитати ярлик. Виберіть сам файл гри (.exe).' };
            }
        }
        const error = rejectExe(target.file, process.env.SystemRoot ?? 'C:\\Windows', process.execPath);
        if (error) return { error };
    }
    try {
        const stat = statSync(target.file);
        const mac = process.platform === 'darwin' && target.file.endsWith('.app');
        if (!mac && !stat.isFile()) return { error: 'Потрібен файл гри, а не тека.' };
        if (process.platform !== 'win32') accessSync(target.file, constants.X_OK);
    } catch {
        return { error: existsSync(target.file) ? 'Цей файл не можна запустити.' : 'Файлу гри вже немає на місці.' };
    }
    return target;
}
